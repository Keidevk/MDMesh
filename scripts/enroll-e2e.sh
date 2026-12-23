#!/usr/bin/env bash
#
# Full enrollment audit against a running MDMesh control plane and its PostgreSQL database.
#
# Covers: token minting + hashed storage; QR/agent request fields; happy-path enroll;
# initial config.apply with Enhanced FRP; ack + configStatus inSync + enrolled-since;
# token expiry/reuse/maxUses/concurrency/revoke; lost-response retry + resumeOnly;
# multi-tenant configuration isolation and spoofed request fields; persistence rollback;
# and a real database lock timeout.
#
# Prerequisites: seeded server (admin login works), admin can manage devices, psql on PATH.
# Usage:
#   PGUSER=... PGPASSWORD=... PGDATABASE=... scripts/enroll-e2e.sh [BASE_URL]
# Defaults: BASE_URL=http://localhost:8080, PGHOST=127.0.0.1 PGPORT=5432 PGUSER=mdmesh PGPASSWORD=mdmesh PGDATABASE=mdmesh.
set -euo pipefail

BASE="${1:-${BASE_URL:-http://localhost:8080}}"
export PGHOST="${PGHOST:-127.0.0.1}"
export PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-mdmesh}"
export PGPASSWORD="${PGPASSWORD:-mdmesh}"
export PGDATABASE="${PGDATABASE:-mdmesh}"

CJ="$(mktemp)"
WORK="$(mktemp -d)"
CFG_ID=""
BASE_CFG=""
OTHER_CUST=""
OTHER_CFG=""
TRIGGER_NAME=""
FUNC_NAME=""
TRIGGER_CREATED=0
LOCK_PID=""

cleanup() {
  set +e
  [ -z "$LOCK_PID" ] || kill "$LOCK_PID" 2>/dev/null || true
  if [ "$TRIGGER_CREATED" = 1 ]; then
    psql -X -q -v ON_ERROR_STOP=1 -c "DROP TRIGGER IF EXISTS $TRIGGER_NAME ON devices; DROP FUNCTION IF EXISTS $FUNC_NAME();" >/dev/null 2>&1 || true
  fi
  if [ -n "$CFG_ID" ]; then
    for id in $(psql -X -qAt -c "SELECT id FROM devices WHERE configurationid = $CFG_ID" 2>/dev/null || true); do
      curl -sS -b "$CJ" -X DELETE "$BASE/rest/private/devices/$id" >/dev/null 2>&1 || true
    done
    psql -X -q -c "DELETE FROM agentenrollmenttoken WHERE configurationid = $CFG_ID" >/dev/null 2>&1 || true
    curl -sS -b "$CJ" -X DELETE "$BASE/rest/private/configurations/$CFG_ID" >/dev/null 2>&1 || true
  fi
  [ -z "$OTHER_CFG" ] || psql -X -q -c "DELETE FROM configurations WHERE id = $OTHER_CFG" >/dev/null 2>&1 || true
  [ -z "$OTHER_CUST" ] || psql -X -q -c "DELETE FROM customers WHERE id = $OTHER_CUST" >/dev/null 2>&1 || true
  rm -rf "$CJ" "$WORK"
}
trap cleanup EXIT

PASS=0
FAIL=0
chk() {
  if [ "$2" = "$3" ]; then
    echo "  PASS: $1"
    PASS=$((PASS + 1))
  else
    echo "  FAIL: $1 (got '$2' want '$3')"
    FAIL=$((FAIL + 1))
  fi
}
field() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
psqlq() { psql -X -qAt -v ON_ERROR_STOP=1 -c "$1"; }
mint() { curl -sS -b "$CJ" -X POST -H 'Content-Type: application/json' -d "$1" "$BASE/rest/private/agent/v1/token"; }
tok_hash() { printf '%s' "$1" | sha256sum | awk '{print toupper($1)}'; }
dev_count() { psqlq "SELECT count(*) FROM devices"; }
token_row() { psqlq "SELECT used::text || ':' || usecount || ':' || maxuses || ':' || coalesce(configurationid::text, '') || ':' || (revokedat IS NOT NULL)::text FROM agentenrollmenttoken WHERE token = '$(tok_hash "$1")'"; }

CAPS='{"policy":["wifi","camera","factoryResetProtection"],"appManagement":["runtimePermissions"],"device":["configApply","lock","wipe"],"remoteControl":{"tier":"none"},"oem":{"vendor":"generic","knox":false}}'

enroll() { # token attempt hardwareId [resumeOnly]
  TOKEN="$1" ATTEMPT="${2:-}" HWID="${3:-}" RESUME="${4:-false}" CAPS="$CAPS" python3 -c '
import json, os
body = {
  "protocolVersion": "1.9",
  "enrollToken": os.environ["TOKEN"],
  "agent": {"version": "0.6.0", "package": "com.mdmesh.agent"},
  "device": {"androidSdkInt": 34, "isDeviceOwner": True},
  "capabilities": json.loads(os.environ["CAPS"]),
}
if os.environ.get("ATTEMPT"): body["enrollAttempt"] = os.environ["ATTEMPT"]
if os.environ.get("HWID"): body["hardwareId"] = os.environ["HWID"]
if os.environ.get("RESUME") == "true": body["resumeOnly"] = True
print(json.dumps(body))' | curl -sS -X POST -H 'Content-Type: application/json' -d @- "$BASE/rest/public/agent/v1/enroll"
}

checkin() { # deviceId secret bodyJson
  curl -sS -X POST -H "Authorization: Bearer $2" -H 'Content-Type: application/json' -d "$3" "$BASE/rest/public/agent/v1/checkin"
}

echo "== login and temporary FRP configuration =="
MD5=$(printf '%s' "${ADMIN_PW:-admin}" | md5sum | awk '{print toupper($1)}')
LOGIN=$(curl -sS -c "$CJ" -H 'Content-Type: application/json' -d "{\"login\":\"admin\",\"password\":\"$MD5\"}" "$BASE/rest/public/auth/login")
chk "admin login" "$(echo "$LOGIN" | field "d['status']")" "OK"
[ "$(echo "$LOGIN" | field "d['status']")" = OK ] || { echo "cannot continue without admin login"; exit 1; }

BASE_CFG=$(curl -sS -b "$CJ" "$BASE/rest/private/configurations/search" | field "d['data'][0]['id']")
BASE_CFG_SRC=$(curl -sS -b "$CJ" "$BASE/rest/private/configurations/$BASE_CFG")
CFG_NAME="enroll-e2e-$(date +%s)-$$"
cfg_body() {
  CFG_SRC="$BASE_CFG_SRC" CFG_NAME="$CFG_NAME" python3 -c '
import json, os
c = json.loads(os.environ["CFG_SRC"])["data"]
for k in ("id", "qrCodeKey", "selected"):
    c.pop(k, None)
c["name"] = os.environ["CFG_NAME"]
c["description"] = "enroll-e2e temporary configuration"
c["applications"] = []
c["kioskMode"] = False
c["mainAppId"] = None
c["contentAppId"] = None
c["factoryResetProtection"] = True
c["factoryResetProtectionAccounts"] = "admin@acme.test, ops@acme.test"
c["camera"] = False
c["wifi"] = False
print(json.dumps(c))'
}
NEWCFG=$(curl -sS -b "$CJ" -X PUT -H 'Content-Type: application/json' -d "$(cfg_body)" "$BASE/rest/private/configurations")
CFG_ID=$(echo "$NEWCFG" | field "d['data']['id']")
chk "temporary configuration created" "$(echo "$NEWCFG" | field "d['status']")" "OK"
CFG_GET=$(curl -sS -b "$CJ" "$BASE/rest/private/configurations/$CFG_ID")
chk "FRP fields persisted on configuration" \
  "$(echo "$CFG_GET" | field "str(d['data']['factoryResetProtection']) + ':' + str(d['data']['factoryResetProtectionAccounts'])")" \
  "True:admin@acme.test, ops@acme.test"

echo "== happy path: mint -> hashed at rest -> enroll -> config.apply/FRP -> ack -> inSync =="
DEV0=$(dev_count)
M1=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":1,\"validHours\":1}")
TOK1=$(echo "$M1" | field "d['data']['token']")
chk "mint token OK" "$(echo "$M1" | field "d['status']")" "OK"
chk "minted token limits echoed" "$(echo "$M1" | field "str(d['data']['maxUses']) + ':' + str(d['data'].get('expiresAt', 0) > d['data'].get('createdAt', 0))")" "1:True"
H1=$(tok_hash "$TOK1")
chk "token stored only as SHA-256 hash" "$(psqlq "SELECT (token = '$H1')::text || ':' || (token <> '$TOK1')::text || ':' || usecount || ':' || used::text FROM agentenrollmenttoken WHERE token = '$H1'")" "true:true:0:false"

ATT1="e2eHappy$(date +%s%N)"
E1=$(enroll "$TOK1" "$ATT1" "hw-e2e-happy")
chk "happy enroll OK" "$(echo "$E1" | field "d['status']")" "OK"
DID1=$(echo "$E1" | field "d['data']['deviceId']")
SEC1=$(echo "$E1" | field "d['data']['deviceSecret']")
chk "enroll response has configuration name + resumeSupported" \
  "$(echo "$E1" | field "str(d['data']['configurationName']) + ':' + str(d['data']['resumeSupported'])")" \
  "$CFG_NAME:True"
chk "enroll secret is 64 hex chars" "$(printf '%s' "$SEC1" | grep -cE '^[0-9a-f]{64}$')" "1"
chk "device row persisted in token customer/config with secret hash, envelope time and attempt" \
  "$(psqlq "SELECT customerid || ':' || configurationid || ':' || (agentsecrethash = '$(tok_hash "$SEC1")')::text || ':' || (enrolltime > 0)::text || ':' || coalesce(hardwareid, '') || ':' || (agentenrollattempthash IS NOT NULL)::text FROM devices WHERE number = '$DID1'")" \
  "1:$CFG_ID:true:true:hw-e2e-happy:true"
chk "token use consumed and marked used" "$(token_row "$TOK1")" "true:1:1:$CFG_ID:false"
chk "happy path created one device" "$(dev_count)" "$((DEV0 + 1))"

C1_BODY=$(DID="$DID1" CAPS="$CAPS" python3 -c '
import json, os
print(json.dumps({
  "protocolVersion": "1.13",
  "deviceId": os.environ["DID"],
  "hardwareId": "hw-e2e-happy",
  "capabilities": json.loads(os.environ["CAPS"]),
  "state": {"battery": 77, "charging": True, "locked": False, "kioskActive": False,
            "androidRelease": "14", "lastBootAt": 1000, "agentVersion": "0.6.0"},
}))')
C1=$(checkin "$DID1" "$SEC1" "$C1_BODY")
chk "first check-in OK" "$(echo "$C1" | field "d['status']")" "OK"
chk "first check-in delivers config.apply" "$(echo "$C1" | field "str([c['type'] for c in d['data']['commands']].count('config.apply'))")" "1"
CMD1=$(echo "$C1" | field "[c['commandId'] for c in d['data']['commands'] if c['type'] == 'config.apply'][0]")
REV1=$(echo "$C1" | field "[c['payload']['revision'] for c in d['data']['commands'] if c['type'] == 'config.apply'][0]")
chk "config.apply carries the FRP enabled section and accounts" \
  "$(echo "$C1" | field "json.dumps([c['payload']['factoryResetProtection'] for c in d['data']['commands'] if c['type'] == 'config.apply'][0], sort_keys=True)")" \
  '{"accounts": ["admin@acme.test", "ops@acme.test"], "enabled": true}'
chk "config.apply carries initial policies (camera=false, wifi=false)" \
  "$(echo "$C1" | field "json.dumps({k: v for k, v in [c['payload']['policies'] for c in d['data']['commands'] if c['type'] == 'config.apply'][0].items() if k in ('camera','wifi')}, sort_keys=True)")" \
  '{"camera": false, "wifi": false}'
chk "config.apply revision is 64 lowercase hex" "$(printf '%s' "$REV1" | grep -cE '^[0-9a-f]{64}$')" "1"
chk "config.apply config id matches temporary config" "$(echo "$C1" | field "[c['payload']['configurationId'] for c in d['data']['commands'] if c['type'] == 'config.apply'][0]")" "$CFG_ID"
chk "first authenticated check-in closes the retry attempt" "$(psqlq "SELECT (agentenrollattempthash IS NULL)::text FROM devices WHERE number = '$DID1'")" "true"

ACK_BODY=$(DID="$DID1" CAPS="$CAPS" CMD="$CMD1" REV="$REV1" python3 -c '
import json, os
print(json.dumps({
  "protocolVersion": "1.13",
  "deviceId": os.environ["DID"],
  "capabilities": json.loads(os.environ["CAPS"]),
  "results": [{"commandId": os.environ["CMD"], "status": "done",
               "detail": json.dumps({"revision": os.environ["REV"], "outcomes": {"factoryResetProtection": "applied"}}),
               "completedAt": "2026-01-01T00:00:00Z"}],
  "state": {"battery": 77, "charging": True, "locked": False, "kioskActive": False,
            "androidRelease": "14", "lastBootAt": 1000, "agentVersion": "0.6.0",
            "appliedConfigRevision": os.environ["REV"]},
}))')
ACK=$(checkin "$DID1" "$SEC1" "$ACK_BODY")
chk "ack check-in OK" "$(echo "$ACK" | field "d['status']")" "OK"
chk "config.apply command marked done" "$(psqlq "SELECT status || ':' || (completedat IS NOT NULL)::text FROM agentcommand WHERE id = $CMD1 AND devicenumber = '$DID1'")" "done:true"
chk "device_state stores applied revision" "$(psqlq "SELECT appliedconfigrevision FROM device_state WHERE devicenumber = '$DID1'")" "$REV1"
STATUS1=$(curl -sS -b "$CJ" "$BASE/rest/private/agent/v1/devices/$DID1/configStatus")
chk "configStatus is inSync with current revision" \
  "$(echo "$STATUS1" | field "str(d['data']['inSync']) + ':' + str(d['data']['currentRevision'] == d['data']['appliedRevision']) + ':' + str(d['data']['appliedRevision'] == '$REV1')")" \
  "True:True:True"
ENROLLED=$(curl -sS -b "$CJ" "$BASE/rest/private/agent/v1/devices/enrolled?since=0&limit=50")
chk "enrolled-since lists the device with lastUpdate after enrollTime" \
  "$(echo "$ENROLLED" | field "any(x['number'] == '$DID1' and x['lastUpdate'] > x['enrollTime'] for x in d['data']['devices'])")" "True"
C2_BODY=$(DID="$DID1" CAPS="$CAPS" REV="$REV1" python3 -c '
import json, os
print(json.dumps({
  "protocolVersion": "1.13",
  "deviceId": os.environ["DID"],
  "capabilities": json.loads(os.environ["CAPS"]),
  "state": {"battery": 77, "charging": True, "locked": False, "kioskActive": False,
            "androidRelease": "14", "lastBootAt": 1000, "agentVersion": "0.6.0",
            "appliedConfigRevision": os.environ["REV"]},
}))')
C2=$(checkin "$DID1" "$SEC1" "$C2_BODY")
chk "in-sync check-in does not re-send config.apply" \
  "$(echo "$C2" | field "str([c['type'] for c in d['data']['commands']].count('config.apply'))")" "0"

echo "== token reuse =="
R1=$(enroll "$TOK1" "e2eOther$(date +%s%N)" "hw-e2e-reuse")
chk "second attempt on single-use token refused as used" "$(echo "$R1" | field "d['message']")" "error.agent.token.used"
chk "reuse created no device" "$(dev_count)" "$((DEV0 + 1))"

echo "== lost response retry (same enrollAttempt) + resumeOnly =="
DEV_RETRY0=$(dev_count)
TOK2=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":1,\"validHours\":1}" | field "d['data']['token']")
ATT2="e2eRetry$(date +%s%N)"
E2A=$(enroll "$TOK2" "$ATT2" "hw-e2e-retry")
E2B=$(enroll "$TOK2" "$ATT2" "hw-e2e-retry")
chk "retry answers OK" "$(echo "$E2B" | field "d['status']")" "OK"
chk "retry returns the same device id" "$(echo "$E2B" | field "d['data']['deviceId']")" "$(echo "$E2A" | field "d['data']['deviceId']")"
chk "retry returns the same secret" "$(echo "$E2B" | field "d['data']['deviceSecret']")" "$(echo "$E2A" | field "d['data']['deviceSecret']")"
chk "retry created exactly one device" "$(dev_count)" "$((DEV_RETRY0 + 1))"
chk "retry took exactly one use" "$(token_row "$TOK2")" "true:1:1:$CFG_ID:false"
R2=$(enroll "$TOK2" "e2eRetryOther$(date +%s%N)" "hw-e2e-retry")
chk "another attempt on retried single-use token refused" "$(echo "$R2" | field "d['message']")" "error.agent.token.used"
DID2=$(echo "$E2A" | field "d['data']['deviceId']")
SEC2=$(echo "$E2A" | field "d['data']['deviceSecret']")
CHECK2_BODY=$(DID="$DID2" CAPS="$CAPS" python3 -c '
import json, os
print(json.dumps({"protocolVersion":"1.13","deviceId":os.environ["DID"],"capabilities":json.loads(os.environ["CAPS"])}))')
chk "retried device can check in" "$(checkin "$DID2" "$SEC2" "$CHECK2_BODY" | field "d['status']")" "OK"
R3=$(enroll "$TOK2" "$ATT2" "hw-e2e-retry")
chk "retry window closes at first check-in" "$(echo "$R3" | field "d['message']")" "error.agent.token.used"

TOK3=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":2,\"validHours\":1}" | field "d['data']['token']")
ATT3="e2eResume$(date +%s%N)"
E3=$(enroll "$TOK3" "$ATT3" "hw-e2e-resume")
DID3=$(echo "$E3" | field "d['data']['deviceId']")
SEC3=$(echo "$E3" | field "d['data']['deviceSecret']")
RS1=$(enroll "$TOK3" "$ATT3" "hw-e2e-resume" "true")
chk "resumeOnly before first check-in returns same device and secret" \
  "$(echo "$RS1" | field "str(d['status']) + ':' + d['data']['deviceId'] + ':' + d['data']['deviceSecret']")" \
  "OK:$DID3:$SEC3"
chk "resumeOnly consumed no extra use" "$(token_row "$TOK3")" "false:1:2:$CFG_ID:false"
CHECK3_BODY=$(DID="$DID3" CAPS="$CAPS" python3 -c '
import json, os
print(json.dumps({"protocolVersion":"1.13","deviceId":os.environ["DID"],"capabilities":json.loads(os.environ["CAPS"])}))')
chk "resumed device can check in" "$(checkin "$DID3" "$SEC3" "$CHECK3_BODY" | field "d['status']")" "OK"
RS2=$(enroll "$TOK3" "$ATT3" "hw-e2e-resume" "true")
chk "resumeOnly after first check-in is not resumable" "$(echo "$RS2" | field "d['message']")" "error.agent.enrollment.notResumable"

echo "== expiry, maxUses and concurrency =="
TOK4=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":1,\"validHours\":1}" | field "d['data']['token']")
psqlq "UPDATE agentenrollmenttoken SET expiresat = (EXTRACT(EPOCH FROM NOW()) * 1000)::bigint - 1000 WHERE token = '$(tok_hash "$TOK4")'" >/dev/null
EXP_BEFORE=$(dev_count)
EXP=$(enroll "$TOK4" "e2eExpired$(date +%s%N)" "hw-e2e-expired")
chk "expired token refused as expired" "$(echo "$EXP" | field "d['message']")" "error.agent.token.expired"
chk "expired token created no device" "$(dev_count)" "$EXP_BEFORE"
chk "expired token use not consumed" "$(token_row "$TOK4")" "false:0:1:$CFG_ID:false"

TOK5=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":2,\"validHours\":1}" | field "d['data']['token']")
BATCH0=$(dev_count)
chk "batch code enroll #1 OK" "$(enroll "$TOK5" "e2eBatch1$(date +%s%N)" "hw-b1" | field "d['status']")" "OK"
chk "batch code enroll #2 OK" "$(enroll "$TOK5" "e2eBatch2$(date +%s%N)" "hw-b2" | field "d['status']")" "OK"
BATCH3=$(enroll "$TOK5" "e2eBatch3$(date +%s%N)" "hw-b3")
chk "batch code enroll #3 refused" "$(echo "$BATCH3" | field "d['message']")" "error.agent.token.used"
chk "batch code created exactly two devices" "$(dev_count)" "$((BATCH0 + 2))"
chk "batch token row used=2/2" "$(token_row "$TOK5")" "true:2:2:$CFG_ID:false"

TOK6=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":3,\"validHours\":1}" | field "d['data']['token']")
CONC0=$(dev_count)
PAR="$WORK/conc"; mkdir -p "$PAR"
for i in 1 2 3 4 5 6 7 8; do
  (enroll "$TOK6" "e2eConc${i}$(date +%s%N)" "hw-conc-$i" | field "d['status'] + ':' + str(d.get('message'))" > "$PAR/$i") &
done
wait
chk "8 concurrent enrolls: exactly 3 succeed" "$(grep -h '^OK:' "$PAR"/* | wc -l | tr -d ' ')" "3"
chk "8 concurrent enrolls: exactly 5 get token.used" "$(grep -h 'ERROR:error.agent.token.used' "$PAR"/* | wc -l | tr -d ' ')" "5"
chk "8 concurrent enrolls: created 3 devices" "$(dev_count)" "$((CONC0 + 3))"
chk "concurrent token row used=3/3" "$(token_row "$TOK6")" "true:3:3:$CFG_ID:false"

echo "== request field isolation =="
TOK7=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":1,\"validHours\":1}" | field "d['data']['token']")
SPOOF_BODY=$(TOKEN="$TOK7" CAPS="$CAPS" python3 -c '
import json, os
body = {
  "protocolVersion": "1.9",
  "enrollToken": os.environ["TOKEN"],
  "enrollAttempt": "e2eSpoof" + str(int(__import__("time").time() * 1000000)),
  "hardwareId": "hw-e2e-spoof",
  "customerId": 999999,
  "configurationId": 999999,
  "agent": {"version": "0.6.0", "package": "com.mdmesh.agent"},
  "device": {"androidSdkInt": 34, "isDeviceOwner": True},
  "capabilities": json.loads(os.environ["CAPS"]),
}
print(json.dumps(body))')
SPOOF=$(curl -sS -X POST -H 'Content-Type: application/json' -d "$SPOOF_BODY" "$BASE/rest/public/agent/v1/enroll")
chk "spoofed request fields ignored, enrollment succeeds" "$(echo "$SPOOF" | field "d['status']")" "OK"
DID_SPOOF=$(echo "$SPOOF" | field "d['data']['deviceId']")
chk "device stays in the token's customer and configuration" \
  "$(psqlq "SELECT customerid || ':' || configurationid FROM devices WHERE number = '$DID_SPOOF'")" \
  "1:$CFG_ID"

echo "== revoke all codes =="
TOK8=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":5,\"validHours\":1}" | field "d['data']['token']")
REVOKE=$(curl -sS -b "$CJ" -X POST "$BASE/rest/private/agent/v1/token/revoke-all")
chk "revoke-all OK and reports stopped codes" "$(echo "$REVOKE" | field "str(d['status']) + ':' + str(d['data']['revoked'] >= 1)")" "OK:True"
chk "revoked token refuses enrollment" "$(enroll "$TOK8" "e2eRevoked$(date +%s%N)" "hw-revoked" | field "d['message']")" "error.agent.token.used"
chk "revoked token row has revokedAt" "$(token_row "$TOK8")" "false:0:5:$CFG_ID:true"
TOK9=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":1,\"validHours\":1}" | field "d['data']['token']")
chk "token minted after revoke-all works" "$(enroll "$TOK9" "e2eAfterRevoke$(date +%s%N)" "hw-after-revoke" | field "d['status']")" "OK"

echo "== persistence failure inside enrollment transaction =="
TOK10=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":1,\"validHours\":1}" | field "d['data']['token']")
FAIL0=$(dev_count)
FUNC_NAME="enroll_e2e_fail_$$"
TRIGGER_NAME="enroll_e2e_fail_trg_$$"
psqlq "CREATE OR REPLACE FUNCTION $FUNC_NAME() RETURNS trigger LANGUAGE plpgsql AS \$\$ BEGIN IF NEW.hardwareid = 'e2e-fail-marker' THEN RAISE EXCEPTION 'e2e induced persistence failure'; END IF; RETURN NEW; END \$\$;" >/dev/null
psqlq "CREATE TRIGGER $TRIGGER_NAME BEFORE UPDATE ON devices FOR EACH ROW EXECUTE FUNCTION $FUNC_NAME();" >/dev/null
TRIGGER_CREATED=1
FAILED=$(enroll "$TOK10" "e2eFail$(date +%s%N)" "e2e-fail-marker")
chk "induced DB failure answers retryable enrollment.failed" "$(echo "$FAILED" | field "d['message']")" "error.agent.enrollment.failed"
chk "failed enrollment kept no device" "$(dev_count)" "$FAIL0"
chk "failed enrollment spent no token use" "$(token_row "$TOK10")" "false:0:1:$CFG_ID:false"
psqlq "DROP TRIGGER $TRIGGER_NAME ON devices; DROP FUNCTION $FUNC_NAME();" >/dev/null
TRIGGER_CREATED=0
RETRY_OK=$(enroll "$TOK10" "e2eFailRetry$(date +%s%N)" "hw-e2e-after-fail")
chk "same token enrolls after the failed transaction rolled back" "$(echo "$RETRY_OK" | field "d['status']")" "OK"

echo "== real lock timeout =="
TOK11=$(mint "{\"configurationId\":$CFG_ID,\"maxUses\":1,\"validHours\":1}" | field "d['data']['token']")
TID11=$(psqlq "SELECT id FROM agentenrollmenttoken WHERE token = '$(tok_hash "$TOK11")'")
LOCK0=$(dev_count)
psql -X -q -c "BEGIN; SELECT id FROM agentenrollmenttoken WHERE id = $TID11 FOR UPDATE; SELECT pg_sleep(19); COMMIT;" > "$WORK/lock.log" 2>&1 &
LOCK_PID=$!
sleep 1
LOCK_RES=$(enroll "$TOK11" "e2eLocked$(date +%s%N)" "hw-e2e-locked")
wait "$LOCK_PID" 2>/dev/null || true
LOCK_PID=""
chk "token lock timeout answers retryable enrollment.inProgress" "$(echo "$LOCK_RES" | field "d['message']")" "error.agent.enrollment.inProgress"
chk "lock timeout kept no device" "$(dev_count)" "$LOCK0"
chk "lock timeout spent no token use" "$(token_row "$TOK11")" "false:0:1:$CFG_ID:false"

echo "== multi-tenant configuration ownership =="
# Creating a second customer switches the install to multi-tenant rules (device limits apply);
# run this last, after all device-creating cases.
OTHER_NAME="enroll-e2e-other-$(date +%s)-$$"
OTHER_FILES="enroll-e2e-other-files-$(date +%s)-$$"
OTHER_CUST=$(psqlq "INSERT INTO customers (name, filesdir, prefix, devicelimit) VALUES ('$OTHER_NAME', '$OTHER_FILES', '$OTHER_NAME', 3) RETURNING id")
OTHER_CFG=$(psqlq "INSERT INTO configurations (name, customerid) VALUES ('$OTHER_NAME-cfg', $OTHER_CUST) RETURNING id")
CROSS=$(mint "{\"configurationId\":$OTHER_CFG,\"maxUses\":1,\"validHours\":1}")
chk "cannot mint token bound to another customer's configuration" "$(echo "$CROSS" | field "str(d['status']) + ':' + str(d['message'])")" "ERROR:error.configuration.not.found"
chk "cross-tenant mint persisted no token" "$(psqlq "SELECT count(*) FROM agentenrollmenttoken WHERE configurationid = $OTHER_CFG")" "0"

echo "===== RESULT: PASS=$PASS FAIL=$FAIL ====="
[ "$FAIL" -eq 0 ]
