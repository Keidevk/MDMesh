import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../api/client';
import { getConfigurations, type Configuration } from '../api/configurations';
import { mintEnrollToken, revokeAllEnrollTokens } from '../api/enroll';
import { getUpdateStatus, type UpdateStatus } from '../api/updates';
import { Link } from 'react-router';
import { ARRIVAL_LABEL, arrivalNews, useArrivals, type Arrival } from '../enroll/arrivals';
import { addressProblem, wifiProblem } from '../enroll/checks';
import { agentApkUrl, buildProvisioningPayload, serverBaseUrl, type WifiSecurity } from '../enroll/provisioning';
import {
  Button,
  Callout,
  Card,
  CardHeader,
  CopyField,
  Field,
  Grid,
  GridCell,
  IconAlert,
  IconSync,
  IconWarning,
  Input,
  KeyValueList,
  MOBILE_QUERY,
  NumberedSteps,
  PageHeader,
  Select,
  Skeleton,
  TabPanel,
  Tabs,
  Toggle,
  useMediaQuery,
  useToast,
  type KeyValueItem,
  LinkButton,
  Modal,
} from '../ui';
import { paths } from '../routes';
// Not from the barrel: QrPanel pulls in `qrcode`, which stays in this page's chunk.
import { QrPanel } from '../ui/QrPanel';
import './EnrollPage.css';

/** This browser's default enrollment configuration (written by Settings; same key as the v0.3 console). */
const DEFAULT_CONFIG_KEY = 'mdmesh-default-config';
const SECURITY_VALUES: WifiSecurity[] = ['WPA', 'WEP', 'NONE', 'EAP'];
/**
 * The installers bake a verified release's signing checksum into the build. Without it, enroll/provisioning.ts
 * falls back to the debug agent's package and checksum (we only read the flag here; the payload is built there).
 */
const RELEASE_BUILD = !!(import.meta.env as Record<string, string | undefined>).VITE_AGENT_CHECKSUM;
const SERVER_SETTING = 'Usar la configuración predeterminada del servidor';
const METHOD_TABS = 'v2-enroll-method';

type Method = 'qr' | 'token';
interface Minted {
  value: string;
  expiresAt?: number;
  /** When the server made it (server clock). */
  createdAt?: number;
  /** The devices it enrolls, as the server says (1 from a server whose tokens are all single-use). */
  maxUses: number;
  /** The server applied the chosen devices and validity; false: it predates them, and made a single-use 24 h code. */
  limitsApplied: boolean;
}

/**
 * How many devices one code enrolls: one, a code to send to a customer, or a batch set up together. A code for several
 * works for anyone who has it until it expires, so it is bounded both ways.
 */
const USES_OPTIONS = [1, 10, 25, 100];
/** How long a code is valid. */
const VALID_OPTIONS: { hours: number; label: string }[] = [
  { hours: 24, label: '24 horas' },
  { hours: 72, label: '3 días' },
  { hours: 168, label: '7 días' },
  { hours: 720, label: '30 días' },
];

function usesText(n: number): string {
  return n === 1 ? 'Un dispositivo y luego deja de funcionar' : `Hasta ${n} dispositivos y luego deja de funcionar`;
}

/** Codes for a batch this page replaced that may still work: how many, and when the last of them expires. */
interface Replaced {
  count: number;
  until?: number;
}

/** What to say about the codes this page replaced. */
function replacedText(r: Replaced): string {
  if (r.count === 1) {
    return `El código de un lote que reemplazaste sigue funcionando ${r.until ? `hasta ${fmtExpiry(r.until)}` : 'hasta que expire'}, para cualquiera que lo tenga.`;
  }
  return `Los ${r.count} códigos de un lote que reemplazaste siguen funcionando ${r.until ? `hasta ${fmtExpiry(r.until)}` : 'hasta que expiren'}, para cualquiera que los tenga.`;
}

/** Why stopping the codes failed, in words. */
function revokeError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.httpStatus === 404 || err.httpStatus === 405)
      return "Este servidor no puede detener códigos. Actualízalo o espera a que los códigos venzan.";
    if (err.message === 'error.permission.denied')
      return "Tu cuenta no puede detener códigos: necesita permiso para editar dispositivos.";
    return err.message || "No se pudieron detener los códigos.";
  }
  return "No se pudieron detener los códigos.";
}

function readDefault(): string {
  try {
    return localStorage.getItem(DEFAULT_CONFIG_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Sentences for the token errors the server is known to send; anything else is shown as it comes (classic). */
function tokenError(err: unknown): string {
  if (err instanceof ApiError && err.httpStatus === 0) return 'No se puede llegar al servidor.';
  if (err instanceof ApiError) {
    if (err.message === 'error.configuration.not.found')
      return "Esa configuración ya no existe o tu cuenta no puede usarla. Elige otra.";
    if (err.message === 'error.permission.denied')
      return "Tu cuenta no puede inscribir dispositivos: necesita permiso para editar dispositivos.";
    if (err.message === 'error.agent.token.maxUses') return 'Un código puede inscribir de 1 a 1000 dispositivos.';
    if (err.message === 'error.agent.token.validHours') return 'Un código puede ser válido de 1 hora a 30 días.';
    return err.message || 'No se pudo crear un código.';
  }
  return 'No se pudo crear un código.';
}

/** Token expiry, short enough for the summary box: a token lives 30 days at most, so no year ("Oct 16, 1:54 PM"). */
function fmtExpiry(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** "in 7 days", "in 24 hours", "in 5 minutes", "in under a minute". */
function untilText(ms: number, now: number): string {
  const min = Math.floor((ms - now) / 60_000);
  if (min < 1) return 'en menos de un minuto';
  if (min < 60) return `en ${min} minuto${min === 1 ? '' : 's'}`;
  const hr = Math.round(min / 60);
  if (hr >= 48) return `en ${Math.round(hr / 24)} días`;
  return `en ${hr} hora${hr === 1 ? '' : 's'}`;
}

/** The clock, every `everyMs`, and also right at `at` (a code's expiry), so an expired code is never left up. */
function useNow(everyMs: number, at?: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  useEffect(() => {
    if (at == null) return;
    const ms = at - Date.now();
    if (ms <= 0 || ms > 2 ** 31 - 1) return;
    const t = setTimeout(() => setNow(Date.now()), ms + 50);
    return () => clearTimeout(t);
  }, [at]);
  return now;
}

/** How long a configuration choice must settle before a token is minted for it (arrowing through the select). */
const MINT_SETTLE_MS = 300;

function qrSteps(wifiInCode: boolean): ReactNode[] {
  return [
    'Restablece el dispositivo de fábrica o empieza con uno nuevo recién sacado de la caja.',
    'En la primera pantalla de bienvenida, toca el mismo punto seis veces.',
    wifiInCode
      ? 'Escanea este código cuando se abra la cámara.'
      : 'Escanea este código cuando se abra la cámara. Conéctate a Wi-Fi si el dispositivo lo pide.',
    'Espera unos minutos mientras se instala el agente. Luego el dispositivo aparece abajo y en Dispositivos.',
  ];
}

/** How long a piece of arrival news stays in the live region: read by then, and not left for browse mode to find. */
const NEWS_MS = 7000;

interface News {
  id: number;
  text: string;
  /** When it leaves the live region. */
  until: number;
}

/**
 * What a screen reader hears about the devices enrolling: each new device or change of state once, as it happens
 * (several at once counted), and that the page stopped looking. Each piece is its own keyed node that leaves after
 * {@link NEWS_MS}, as the toasts' announcements do: the same sentence twice (a second stop, two "Scanner: Online."
 * looks apart) is a new node, so it is read again. `active` false (no code yet, a server without the list): nothing.
 * `clear` empties it (Look again: the stop it says no longer holds).
 */
function useArrivalNews(arrivals: Arrival[], active: boolean, watching: boolean): { news: News[]; clear: () => void } {
  const [news, setNews] = useState<News[]>([]);
  const seq = useRef(0);
  const seen = useRef<Arrival[]>([]);
  const wasWatching = useRef(watching);
  useEffect(() => {
    if (!active) return;
    const lines = arrivalNews(seen.current, arrivals);
    seen.current = arrivals;
    if (wasWatching.current && !watching) lines.push('Se dejó de buscar dispositivos nuevos después de 30 minutos.');
    wasWatching.current = watching;
    if (!lines.length) return;
    const id = ++seq.current;
    setNews((n) => [...n.slice(-4), { id, text: lines.join(' '), until: Date.now() + NEWS_MS }]);
  }, [arrivals, active, watching]);
  useEffect(() => {
    if (!news.length) return;
    const t = setTimeout(
      () => setNews((n) => n.filter((x) => x.until > Date.now())),
      Math.max(0, news[0].until - Date.now()) + 1,
    );
    return () => clearTimeout(t);
  }, [news]);
  const clear = useCallback(() => setNews([]), []);
  return { news, clear };
}

/** Enroll. Classic: pages/EnrollPage.tsx. */
export function EnrollPage() {
  const toast = useToast();
  const mobile = useMediaQuery(MOBILE_QUERY);

  const [method, setMethod] = useState<Method>('qr');
  const [defaultId] = useState(readDefault);
  const [cfgId, setCfgId] = useState(defaultId);
  const [uses, setUses] = useState(1);
  const [validHours, setValidHours] = useState(24);
  /** null while loading. */
  const [configs, setConfigs] = useState<Configuration[] | null>(null);
  const [configsFailed, setConfigsFailed] = useState(false);

  const [wifiOn, setWifiOn] = useState(false);
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiSec, setWifiSec] = useState<WifiSecurity>('WPA');
  /** The configuration the Wi-Fi fields were filled from (null: nothing saved there, or typed by hand). */
  const [wifiFrom, setWifiFrom] = useState<string | null>(null);

  const [token, setToken] = useState<Minted | null>(null);
  const [minting, setBusy] = useState(false);
  /** The first code waits for the configuration list, so a stored default that is gone is never minted for. */
  const [mintReady, setMintReady] = useState(false);
  const busy = minting || !mintReady;
  const [tokError, setTokError] = useState<string | null>(null);
  const mintSeq = useRef(0);
  const minted = useRef(false);
  /** The code last shown, to tell whether a new one replaces a code for a batch that still works. */
  const shown = useRef<Minted | null>(null);
  const [replaced, setReplaced] = useState<Replaced | null>(null);
  const [stopOpen, setStopOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [stopError, setStopError] = useState<string | null>(null);
  const now = useNow(30_000, token?.expiresAt);
  /** Server time of the first code made on this visit: devices enrolled since then show up on the page. */
  const [since, setSince] = useState<number | undefined>(undefined);
  const { arrivals, watching, unsupported: arrivalsUnsupported, watchAgain } = useArrivals(since);
  const { news: arrivalSaid, clear: clearArrivalNews } = useArrivalNews(arrivals, since != null && !arrivalsUnsupported, watching);
  const arrivalsHead = useRef<HTMLHeadingElement>(null);
  const lookAgain = () => {
    clearArrivalNews();
    watchAgain();
    // "Look again" goes away when the page looks again: keep focus on the list instead of losing it to the page.
    arrivalsHead.current?.focus();
  };

  const [update, setUpdate] = useState<UpdateStatus | null>(null);

  const loadConfigs = useCallback(() => {
    setConfigsFailed(false);
    setConfigs(null);
    getConfigurations()
      .then((list) => setConfigs([...list].sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => {
        setConfigs([]);
        setConfigsFailed(true);
      });
  }, []);

  useEffect(() => {
    loadConfigs();
  }, [loadConfigs]);

  // The mirrored agent's version, for the footer. Only meaningful when the code points at the release mirror.
  useEffect(() => {
    if (!RELEASE_BUILD) return;
    let cancelled = false;
    void getUpdateStatus().then((s) => {
      if (!cancelled) setUpdate(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = useMemo(() => configs?.find((c) => String(c.id) === cfgId) ?? null, [configs, cfgId]);

  // A stored default that is no longer in the list (deleted, or not usable by this account) falls back to the
  // server setting instead of minting against a dead id, and is forgotten so the next visit doesn't fall back again.
  const stale = !!configs && !configsFailed && !!cfgId && !selected;
  useEffect(() => {
    if (!stale) return;
    try {
      if (localStorage.getItem(DEFAULT_CONFIG_KEY) === cfgId) localStorage.removeItem(DEFAULT_CONFIG_KEY);
    } catch {
      /* storage unavailable */
    }
    setCfgId('');
  }, [stale, cfgId]);
  // Once the list has answered (or failed) and the choice is a real one, codes can be minted.
  useEffect(() => {
    if (configs && !stale) setMintReady(true);
  }, [configs, stale]);

  // Choosing a configuration fills the Wi-Fi fields from its saved enrollment Wi-Fi (still editable). The server
  // setting keeps what is there, but it no longer came from a configuration.
  useEffect(() => {
    if (!selected) {
      if (configs) setWifiFrom(null);
      return;
    }
    const ssid = typeof selected.wifiSSID === 'string' ? selected.wifiSSID : '';
    const sec = typeof selected.wifiSecurityType === 'string' ? selected.wifiSecurityType : '';
    setWifiSsid(ssid);
    setWifiPass(typeof selected.wifiPassword === 'string' ? selected.wifiPassword : '');
    setWifiSec((SECURITY_VALUES as string[]).includes(sec) ? (sec as WifiSecurity) : 'WPA');
    setWifiOn(!!ssid.trim());
    setWifiFrom(ssid.trim() ? selected.name : null);
  }, [selected, configs]);

  /**
   * Mint a token for `maxUses` devices, valid `hours`, bound to configuration `id` ('' = none: the server's setting
   * for new devices). The latest call wins. `keep` leaves the current code up while a new one for the SAME choices is
   * minted ("New code"); changing a choice clears it, so a code never carries a token for other choices.
   */
  const generate = useCallback(async (id: string, keep: boolean, maxUses: number, hours: number) => {
    const seq = ++mintSeq.current;
    const n = Number(id);
    // A new code doesn't stop the one it replaces. For a batch that one keeps working for anyone who has it: say so,
    // and offer to stop it (a single-use code is less of a worry, and the page never showed it to anyone else).
    const prev = shown.current;
    shown.current = null;
    if (prev && prev.maxUses > 1 && !(prev.expiresAt && prev.expiresAt <= Date.now())) {
      setReplaced((r) => ({
        count: (r?.count ?? 0) + 1,
        until: Math.max(r?.until ?? 0, prev.expiresAt ?? 0) || undefined,
      }));
    }
    setBusy(true);
    setTokError(null);
    if (!keep) setToken(null);
    try {
      const res = await mintEnrollToken(Number.isFinite(n) && n > 0 ? n : undefined, { maxUses, validHours: hours });
      if (seq !== mintSeq.current) return;
      const applied = typeof res.maxUses === 'number';
      const devices = typeof res.maxUses === 'number' ? res.maxUses : 1;
      if (res.token) {
        const createdAt = typeof res.createdAt === 'number' ? res.createdAt : undefined;
        const next = { value: res.token, expiresAt: res.expiresAt, createdAt, maxUses: devices, limitsApplied: applied };
        shown.current = next;
        setToken(next);
        if (createdAt != null) setSince((s) => s ?? createdAt);
      } else setTokError('El servidor no devolvió un token.');
    } catch (err) {
      if (seq === mintSeq.current) setTokError(tokenError(err));
    } finally {
      if (seq === mintSeq.current) setBusy(false);
    }
  }, []);

  // The token binds the device to the configuration and its limits server-side: mint again whenever a choice changes.
  // The first code is minted at once; a later choice waits until it settles, so arrowing through a select mints one
  // token (each lives until it expires), not one per option passed. The old code goes at once: it is for other choices.
  useEffect(() => {
    if (!mintReady) return;
    if (minted.current) {
      ++mintSeq.current; // drop an answer still on its way for the previous choice
      setToken(null);
      setTokError(null);
      setBusy(true);
    }
    const t = setTimeout(
      () => {
        minted.current = true;
        void generate(cfgId, false, uses, validHours);
      },
      minted.current ? MINT_SETTLE_MS : 0,
    );
    return () => clearTimeout(t);
  }, [cfgId, uses, validHours, generate, mintReady]);

  const newCode = () => void generate(cfgId, true, uses, validHours);

  /** Stop every code that still works, then make a new one for the current choices (the shown one stopped too). */
  const stopAll = async () => {
    setStopping(true);
    setStopError(null);
    try {
      const res = await revokeAllEnrollTokens();
      shown.current = null;
      setReplaced(null);
      setStopOpen(false);
      const n = typeof res.revoked === 'number' ? res.revoked : null;
      toast.push(
        'ok',
        'Códigos detenidos',
        n === null ? 'Todos los códigos de inscripción dejaron de funcionar. Hay un código nuevo listo.' : `${n} código${n === 1 ? '' : 's'} ${n === 1 ? 'dejó' : 'dejaron'} de funcionar. Hay un código nuevo listo.`,
      );
      void generate(cfgId, false, uses, validHours);
    } catch (err) {
      setStopError(revokeError(err));
    } finally {
      setStopping(false);
    }
  };
  const openStop = () => {
    setStopError(null);
    setStopOpen(true);
  };

  const givesName = selected?.name ?? (cfgId ? `Configuración #${cfgId}` : 'Predeterminada del servidor');
  // What the code does, not what was asked: an older server ignores both choices and makes a single-use 24 h code.
  const limitsIgnored = !!token && !token.limitsApplied && (uses !== 1 || validHours !== 24);
  let devicesHelp: string;
  if (limitsIgnored) {
    devicesHelp =
      'Este servidor crea códigos de un solo uso, válidos por 24 horas, sin importar lo que se elija aquí. Actualízalo para configurar un lote con un solo código.';
  } else if (uses === 1) {
    devicesHelp = 'Un dispositivo y luego el código deja de funcionar: el que se envía a un cliente.';
  } else {
    devicesHelp = `Cualquiera que tenga este código puede inscribir hasta ${uses} dispositivos hasta que venza o hasta que detengas todos los códigos. Compártelo solo con quien los configure.`;
  }
  const ssid = wifiSsid.trim();
  const wifiIssue = wifiOn ? wifiProblem({ ssid: wifiSsid, password: wifiPass, security: wifiSec }) : null;
  const wifiInCode = wifiOn && !!ssid && !wifiIssue;
  // The code carries this page's address (see enroll/provisioning.ts); compare it with the server's own setting, which
  // every configuration carries.
  const serverSetting = useMemo(
    () => configs?.map((c) => c.baseUrl).find((v): v is string => typeof v === 'string' && v.trim() !== '') ?? null,
    [configs],
  );
  const address = useMemo(() => addressProblem(serverBaseUrl(), serverSetting), [serverSetting]);
  const expired = !!token?.expiresAt && token.expiresAt <= now;
  const payload = useMemo(
    () =>
      token
        ? buildProvisioningPayload(
            token.value,
            wifiInCode ? { ssid: wifiSsid, password: wifiPass, security: wifiSec } : undefined,
          )
        : null,
    [token, wifiInCode, wifiSsid, wifiPass, wifiSec],
  );

  let expiresValue: ReactNode = busy ? (
    <>
      <Skeleton width="12em" />
      <span className="v2-visually-hidden">Creando un código…</span>
    </>
  ) : (
    '—'
  );
  if (token?.expiresAt) {
    expiresValue = expired ? (
      <span className="v2-enroll__expired">Venció {fmtExpiry(token.expiresAt)}</span>
    ) : (
      `${fmtExpiry(token.expiresAt)} (${untilText(token.expiresAt, now)})`
    );
  }
  const facts = (withWifi: boolean): KeyValueItem[] => [
    // What the code carries, named plainly (the picker's "Use the server default" is an instruction, not a name).
    { key: 'configuration', label: 'Configuración', value: givesName },
    ...(withWifi && wifiOn
      ? [{ key: 'wifi', label: 'Se conecta a Wi-Fi', value: wifiIssue ? 'No está en el código (ver Wi-Fi arriba)' : ssid || 'Aún no hay nombre de red' }]
      : []),
    { key: 'use', label: 'Uso', value: usesText(token?.maxUses ?? uses) },
    { key: 'expires', label: 'Vence', value: expiresValue },
  ];

  const agentVersion = RELEASE_BUILD && update?.apk?.available ? update.apk.version : null;

  const configHelp = configsFailed ? (
    <>
      No se pudieron cargar las configuraciones, así que el código usa la predeterminada del servidor.{' '}
      <LinkButton tone="inline" onClick={loadConfigs}>
        Reintentar
      </LinkButton>
    </>
  ) : (
    'Los dispositivos nuevos empiezan con ella. El código está vinculado a ella, así que elígela antes de compartirlo.'
  );

  const chooseCard = (
    <Card gap={16} aria-labelledby="v2-enroll-choose" className="v2-enroll__choose">
      <CardHeader number={1} title="Elige lo que recibe el dispositivo" titleId="v2-enroll-choose" />
      <Field label="Configuración" help={configHelp}>
        <Select value={cfgId} onChange={(e) => setCfgId(e.target.value)} disabled={configs === null}>
          {configs === null ? (
            <option value={cfgId}>Cargando configuraciones…</option>
          ) : (
            <>
              <option value="">{SERVER_SETTING}</option>
              {configsFailed && cfgId ? <option value={cfgId}>{`Configuración #${cfgId}`}</option> : null}
              {configs.map((c) => (
                <option key={String(c.id)} value={String(c.id)}>
                  {c.name}
                  {String(c.id) === defaultId ? ' (predeterminada)' : ''}
                </option>
              ))}
            </>
          )}
        </Select>
      </Field>

      <div className="v2-enroll__limits">
        <Field label="Dispositivos" help={devicesHelp}>
          <Select value={String(uses)} onChange={(e) => setUses(Number(e.target.value))}>
            {USES_OPTIONS.map((n) => (
              <option key={n} value={String(n)}>
                {n === 1 ? 'Un dispositivo' : `Hasta ${n} dispositivos`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Válido por">
          <Select value={String(validHours)} onChange={(e) => setValidHours(Number(e.target.value))}>
            {VALID_OPTIONS.map((o) => (
              <option key={o.hours} value={String(o.hours)}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="v2-enroll__wifi">
        <div className="v2-enroll__wifirow">
          <div className="v2-enroll__wifitext">
            <span id="v2-enroll-wifi" className="v2-enroll__wifilabel">
              Conectarse a Wi-Fi durante la configuración
            </span>
            <span id="v2-enroll-wifi-help" className="v2-enroll__help">
              Solo es necesario si el dispositivo no puede llegar al servidor por datos móviles.
            </span>
          </div>
          <Toggle
            checked={wifiOn}
            onChange={setWifiOn}
            showState={false}
            aria-labelledby="v2-enroll-wifi"
            aria-describedby="v2-enroll-wifi-help"
          />
        </div>
        {wifiOn ? (
          <>
            <div className="v2-enroll__wifigrid">
              <Field label="Nombre de la red">
                <Input
                  value={wifiSsid}
                  onChange={(e) => setWifiSsid(e.target.value)}
                  placeholder="Oficina-WiFi"
                  autoComplete="off"
                  spellCheck={false}
                />
              </Field>
              <Field label="Seguridad">
                <Select
                  value={wifiSec}
                  aria-describedby={wifiIssue ? 'v2-enroll-wifi-issue' : undefined}
                  onChange={(e) => setWifiSec(e.target.value as WifiSecurity)}
                >
                  <option value="WPA">WPA / WPA2</option>
                  <option value="WEP">WEP</option>
                  <option value="NONE">Abierta</option>
                  {wifiSec === 'EAP' ? <option value="EAP">EAP (de la configuración)</option> : null}
                </Select>
              </Field>
              {wifiSec !== 'NONE' ? (
                <Field label="Contraseña de Wi-Fi" className="v2-enroll__wide">
                  <Input
                    type="password"
                    value={wifiPass}
                    onChange={(e) => setWifiPass(e.target.value)}
                    autoComplete="new-password"
                    aria-describedby={wifiIssue ? 'v2-enroll-wifi-issue' : undefined}
                  />
                </Field>
              ) : null}
            </div>
            {/* One live region for both notes, there while Wi-Fi is on: a note that appears or changes as the admin
                types is read out, which a region created with its text often is not. */}
            <div role="status" id={wifiIssue ? 'v2-enroll-wifi-issue' : undefined} className="v2-enroll__wifinote">
              {wifiIssue ? (
                <Callout tone="warn" icon={<IconWarning size={16} />}>
                  {wifiIssue}
                </Callout>
              ) : wifiSec !== 'NONE' ? (
                <Callout tone="warn" icon={<IconWarning size={16} />}>
                  La contraseña de Wi-Fi se escribe en el código QR. Cualquiera que fotografíe el código puede leerla.
                </Callout>
              ) : null}
            </div>
            <span className="v2-enroll__help">
              {wifiFrom ? `Completado desde ${wifiFrom}. ` : ''}Los cambios aquí solo afectan a este código.
            </span>
          </>
        ) : null}
      </div>
    </Card>
  );

  const qrPanel =
    payload && !expired ? (
      <QrPanel
        value={payload}
        label={`Código QR de inscripción para ${givesName}`}
        onNewCode={newCode}
        newCodeBusy={busy}
        fullScreenTitle={`Escanea para inscribir: ${givesName}`}
        fullScreenNote={`${(token?.maxUses ?? 1) === 1 ? 'Un solo uso' : `Para hasta ${token?.maxUses} dispositivos`}.${
          token?.expiresAt ? ` Vence ${fmtExpiry(token.expiresAt)}.` : ''
        }`}
      />
    ) : (
      <div className="v2-qr">
        <div className="v2-qr__frame v2-enroll__qrwait" role="status">
          {busy ? (
            <>
              <Skeleton height="100%" className="v2-enroll__qrskel" />
              <span className="v2-visually-hidden">Creando un código…</span>
            </>
          ) : expired ? (
            'Este código ha vencido.'
          ) : (
            'Aún no hay código.'
          )}
        </div>
        <div className="v2-qr__actions">
          <Button icon={<IconSync size={14} />} onClick={newCode} disabled={busy}>
            {busy ? 'Creando un código…' : 'Nuevo código'}
          </Button>
        </div>
      </div>
    );

  const enrollCard = (
    <Card gap={16} aria-labelledby="v2-enroll-device" className="v2-enroll__device">
      <CardHeader
        number={2}
        title="Inscribir el dispositivo"
        titleId="v2-enroll-device"
        actions={
          <Tabs
            size="md"
            idBase={METHOD_TABS}
            aria-label="Método"
            value={method}
            onChange={setMethod}
            items={[
              { key: 'qr', label: 'Código QR' },
              { key: 'token', label: 'Token' },
            ]}
          />
        }
      />
      {/* Pre-flight problems, not failures: amber (nothing has gone wrong yet; the admin can still fix it here). */}
      {address ? (
        <Callout tone="warn" icon={<IconWarning size={16} />} role="status">
          {address.text}
        </Callout>
      ) : null}
      {tokError ? (
        <Callout tone="alert" role="alert" icon={<IconAlert />} className="v2-errorstate">
          <span className="v2-errorstate__text">{tokError}</span>
          <Button size="sm" onClick={newCode} disabled={busy}>
            Reintentar
          </Button>
        </Callout>
      ) : null}
      {expired && !busy ? (
        <Callout tone="warn" icon={<IconWarning size={16} />} role="status">
          Este código ha vencido. Crea uno nuevo antes de inscribir un dispositivo.
        </Callout>
      ) : null}
      {replaced && !(replaced.until && replaced.until <= now) ? (
        <Callout tone="warn" icon={<IconWarning size={16} />} role="status">
          {replacedText(replaced)}{' '}
          <LinkButton tone="inline" onClick={openStop}>
            Detener todos los códigos
          </LinkButton>
        </Callout>
      ) : null}
      <TabPanel idBase={METHOD_TABS} tabKey={method} className="v2-enroll__panel">
        {method === 'qr' ? (
          <div className="v2-enroll__qrtab">
            <div className="v2-enroll__cols">
              {qrPanel}
              <KeyValueList variant="facts" items={facts(true)} className="v2-enroll__facts" />
            </div>
            <details className="v2-enroll__how">
              <summary>Cómo escanear el código</summary>
              <NumberedSteps steps={qrSteps(wifiInCode)} />
            </details>
          </div>
        ) : (
          <div className="v2-enroll__token">
            {token && !expired ? (
              <Field label="Token de inscripción">
                <CopyField
                  value={token.value}
                  onCopied={() => toast.push('ok', 'Token copiado', 'Token de inscripción copiado al portapapeles.')}
                />
              </Field>
            ) : busy ? (
              <div role="status" className="v2-enroll__tokenwait">
                <Skeleton height="control" />
                <span className="v2-visually-hidden">Creando un token…</span>
              </div>
            ) : (
              <span className="v2-enroll__tokenwait" role="status">
                {expired ? 'Este token ha vencido.' : 'Aún no hay token.'}
              </span>
            )}
            <div>
              <Button icon={<IconSync size={14} />} onClick={newCode} disabled={busy}>
                {busy && token ? 'Creando un token…' : 'Nuevo token'}
              </Button>
            </div>
            <KeyValueList variant="facts" items={facts(false)} />
            <p className="v2-enroll__note">
              Para aprovisionamiento sin interfaz o por script: pásalo como{' '}
              <span className="v2-mono">com.mdmesh.ENROLL_TOKEN</span>, con{' '}
              <span className="v2-mono">com.mdmesh.SERVER_URL</span> configurado con la dirección del servidor. Escanear el código QR
              es la forma habitual.
            </p>
          </div>
        )}
      </TabPanel>
      {/* Not the list: a look every 5 s would re-read all of it. Each new device or change of state, once. */}
      <div className="v2-visually-hidden" role="status">
        {arrivalSaid.map((n) => (
          <p key={n.id}>{n.text}</p>
        ))}
      </div>
    </Card>
  );

  const arrivalsCard = (
    <Card gap={12} aria-labelledby="v2-enroll-arrivals" className="v2-enroll__arrivals">
      <div className="v2-cardhead">
        <div className="v2-cardhead__text">
          <h2 id="v2-enroll-arrivals" className="v2-cardhead__title v2-enroll__arrivalshead" tabIndex={-1} ref={arrivalsHead}>
            Inscritos mientras esta página está abierta
          </h2>
        </div>
      </div>
      {!watching ? (
        <span className="v2-enroll__help">
          Se dejó de buscar dispositivos nuevos después de 30 minutos.{' '}
          <LinkButton tone="inline" onClick={lookAgain}>
            Buscar de nuevo
          </LinkButton>
        </span>
      ) : null}
      {arrivals.length === 0 ? (
        watching ? (
          <span className="v2-enroll__help">Aún no hay dispositivos. Un dispositivo aparece aquí en segundos tras inscribirse.</span>
        ) : null
      ) : (
        <ul className="v2-enroll__arrivallist" aria-labelledby="v2-enroll-arrivals">
          {arrivals.map((a) => (
            <li key={a.number}>
              <Link to={paths.device(a.number)}>{a.name}</Link>
              <span className={`v2-enroll__arrival v2-enroll__arrival--${a.state}`}>{ARRIVAL_LABEL[a.state]}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  const codesCard = (
    <Card gap={12} aria-labelledby="v2-enroll-codes" className="v2-enroll__codes">
      <CardHeader
        title="Códigos de inscripción"
        titleId="v2-enroll-codes"
        actions={
          <Button size="sm" variant="danger" onClick={openStop}>
            Detener todos los códigos
          </Button>
        }
      />
      <span className="v2-enroll__help">
        ¿Compartiste un código más de lo previsto? Detén todos los códigos que aún funcionan; los dispositivos ya inscritos siguen inscritos.
      </span>
      {!RELEASE_BUILD ? (
        <Callout tone="warn" icon={<IconWarning size={16} />}>
          No se encontró una versión verificada del agente al compilar esta consola, así que el código espera la
          compilación de depuración del agente. Aloja un APK de agente de depuración en la dirección del agente que
          aparece abajo, o vuelve a ejecutar el instalador cuando se publique una versión.
        </Callout>
      ) : null}
      <dl className="v2-enroll__foot">
        <div>
          <dt>Servidor</dt>
          <dd className="v2-mono">{serverBaseUrl()}</dd>
        </div>
        <div>
          <dt>Agente</dt>
          <dd className="v2-mono">{agentApkUrl()}</dd>
        </div>
        {agentVersion ? (
          <div>
            <dt>Versión</dt>
            <dd>{agentVersion}</dd>
          </div>
        ) : null}
      </dl>
    </Card>
  );

  // Devices enrolled with a code from this page show once there is a code, on a server that can list them.
  const showArrivals = since != null && !arrivalsUnsupported;
  const setupCells = [
    <GridCell key="choose" span={6}>
      {chooseCard}
    </GridCell>,
    <GridCell key="enroll" span={6}>
      {enrollCard}
    </GridCell>,
  ];

  return (
    <>
      <PageHeader title="Inscribir un dispositivo" subtitle="Configura un dispositivo Android nuevo o restablecido de fábrica para que Celluclock lo administre." />
      <Grid className="v2-enroll">
        {/* QR first on phones: the person is usually holding the device to scan. */}
        {mobile ? setupCells.reverse() : setupCells}
        {showArrivals ? <GridCell span={6}>{arrivalsCard}</GridCell> : null}
        <GridCell span={showArrivals ? 6 : 12}>{codesCard}</GridCell>
      </Grid>
      <Modal
        open={stopOpen}
        size="sm"
        role="alertdialog"
        title="¿Detener todos los códigos de inscripción?"
        description="Todos los códigos que aún funcionan se detienen ahora: este, los códigos que reemplazaste y los que crearon otros administradores, impresos o compartidos también. Los dispositivos ya inscritos siguen inscritos. Se crea un código nuevo para tus selecciones."
        onClose={() => {
          if (!stopping) setStopOpen(false);
        }}
        footer={
          <>
            <Button size="lg" disabled={stopping} onClick={() => setStopOpen(false)}>
              Cancelar
            </Button>
            <Button size="lg" variant="danger-primary" disabled={stopping} onClick={() => void stopAll()}>
              {stopping ? 'Deteniendo…' : 'Detener todos los códigos'}
            </Button>
          </>
        }
      >
        {stopError ? (
          <Callout tone="alert" role="alert">
            {stopError}
          </Callout>
        ) : null}
      </Modal>
    </>
  );
}
