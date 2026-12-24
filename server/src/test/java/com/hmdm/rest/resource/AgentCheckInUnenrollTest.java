/* MDMesh: fork of Headwind MDM. Apache-2.0. */
package com.hmdm.rest.resource;

import com.hmdm.persistence.AgentCommandDAO;
import com.hmdm.persistence.UnsecureDAO;
import com.hmdm.persistence.domain.AgentCommand;
import com.hmdm.persistence.domain.Device;
import com.hmdm.rest.json.Response;
import com.hmdm.rest.json.agent.AgentCheckInRequest;
import com.hmdm.rest.json.agent.AgentCheckInResponse;
import com.hmdm.rest.json.agent.AgentCommandResult;
import com.hmdm.rest.resource.support.ApkHashResolver;
import com.hmdm.rest.resource.support.AppReconciler;
import com.hmdm.rest.resource.support.ConfigAppInstaller;
import com.hmdm.rest.resource.support.ConfigReconciler;
import com.hmdm.rest.resource.support.InstallHashes;
import com.hmdm.rest.resource.support.KioskLockoutAlert;
import com.hmdm.rest.resource.support.RolloutRequeuer;
import com.hmdm.util.CryptoUtil;
import org.junit.Before;
import org.junit.Test;

import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

/**
 * An unenroll marks the device when device.unenroll is delivered; a failed/unsupported result unmarks it, a done
 * result revokes the device secret, and an unenrolled device gets no new commands or reconciliation.
 */
public class AgentCheckInUnenrollTest {

    private static final String SECRET = "s3cret";
    private static final String DEVICE = "dev-1";

    private String pendingType;
    private String secondType;
    private Long unenrolledAt;
    private boolean abandonResult;
    private boolean reconciled;
    private final List<String> calls = new ArrayList<>();
    private AgentResource resource;

    @Before
    public void setUp() throws Exception {
        UnsecureDAO unsecureDAO = new UnsecureDAO(null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, "unused", 0, null) {
            @Override public Device getDeviceByNumber(String number) {
                if (!DEVICE.equals(number)) return null;
                Device d = new Device();
                d.setNumber(DEVICE);
                d.setCustomerId(1);
                d.setUnenrolledAt(unenrolledAt);
                return d;
            }
        };
        AgentCommandDAO commands = new AgentCommandDAO(null, null, null, null) {
            @Override public String getDeviceSecretHash(String n) { return CryptoUtil.getSHA256String(SECRET); }
            @Override public void touchLastUpdate(String n) { }
            @Override public void expireStale(String n, long a, long b) { }
            @Override public void updateDeviceCapabilities(String n, String json) { }
            @Override public String getDeviceCapabilities(String n) { return null; }
            @Override public void markResultWithTime(String n, Integer id, String status, String detail, Long at) { }
            @Override public void recordConfigApplyDone(String n, Integer id) { }
            @Override public List<AgentCommand> listPending(String n) {
                List<AgentCommand> list = new ArrayList<>();
                if (pendingType != null) list.add(command(9, pendingType));
                if (secondType != null) list.add(command(10, secondType));
                return list;
            }
            @Override public boolean claimForDelivery(Integer id, Long at) { return true; }
            @Override public int abandonDelivered(String n, String type, long before, long now, String detail) {
                return abandonResult ? 1 : 0;
            }
            @Override public void markUnenrolled(String n, long at) { calls.add("markUnenrolled:" + n); }
            @Override public boolean clearUnenrolledForCommand(String n, Integer id) {
                calls.add("clearUnenrolledForCommand:" + id);
                return true;
            }
            @Override public boolean completeUnenroll(String n, Integer id, long ts) {
                calls.add("completeUnenroll:" + id);
                return true;
            }
            @Override public boolean clearUnenrolledBefore(String n, long cutoff) {
                calls.add("clearUnenrolledBefore");
                return true;
            }
        };
        ConfigReconciler reconciler = new ConfigReconciler(null, null, null) {
            @Override public boolean reconcile(Device d, Set<String> t, String rev, String agentVersion,
                                               String configAgentVersion, long now, long receivedAt) {
                reconciled = true;
                return false;
            }
        };
        RolloutRequeuer requeuer = new RolloutRequeuer(null) {
            @Override public boolean requeue(Device d, long now) { return false; }
        };
        String files = Files.createTempDirectory("files").toString();
        InstallHashes hashes = new InstallHashes(new ApkHashResolver(files, "https://mdm.example.com"), unsecureDAO);
        resource = new AgentResource(unsecureDAO, null, commands,
                new ConfigAppInstaller(null, null, null, null), reconciler, new AppReconciler(null, null, null, null),
                requeuer, hashes, new KioskLockoutAlert(null, null, null), null);
    }

    private static AgentCommand command(int id, String type) {
        AgentCommand c = new AgentCommand();
        c.setId(id);
        c.setDeviceNumber(DEVICE);
        c.setType(type);
        c.setStatus("pending");
        return c;
    }

    private List<com.hmdm.rest.json.agent.AgentCommand> checkIn(AgentCommandResult... results) {
        AgentCheckInRequest req = new AgentCheckInRequest();
        req.setDeviceId(DEVICE);
        if (results.length > 0) {
            List<AgentCommandResult> list = new ArrayList<>();
            Collections.addAll(list, results);
            req.setResults(list);
        }
        Response r = resource.checkin("Bearer " + SECRET, null, req);
        assertEquals(Response.ResponseStatus.OK, r.getStatus());
        return ((AgentCheckInResponse) r.getData()).getCommands();
    }

    private static AgentCommandResult result(String status) {
        AgentCommandResult res = new AgentCommandResult();
        res.setCommandId("9");
        res.setStatus(status);
        return res;
    }

    @Test
    public void deliveringAnUnenrollMarksTheDeviceAndStopsTheBatch() {
        pendingType = "device.unenroll";
        secondType = "device.lock";
        List<com.hmdm.rest.json.agent.AgentCommand> sent = checkIn();
        assertEquals(1, sent.size());
        assertEquals("device.unenroll", sent.get(0).getType());
        assertEquals(Collections.singletonList("markUnenrolled:" + DEVICE), calls);
    }

    @Test
    public void aFailedOrUnsupportedResultUnmarksTheUnenrolledDevice() {
        unenrolledAt = System.currentTimeMillis() - 30_000L;
        checkIn(result("failed"));
        checkIn(result("unsupported"));
        assertEquals(java.util.Arrays.asList("clearUnenrolledForCommand:9", "clearUnenrolledForCommand:9"), calls);
    }

    @Test
    public void aDoneResultKeepsTheMarkAndRevokesTheSecret() {
        unenrolledAt = System.currentTimeMillis() - 30_000L;
        checkIn(result("done"));
        assertEquals(Collections.singletonList("completeUnenroll:9"), calls);
    }

    @Test
    public void aDoneResultAfterALostAcknowledgementStillCompletesTheUnenroll() {
        unenrolledAt = System.currentTimeMillis() - AgentResource.UNENROLL_GRACE_MS - 60_000L;
        checkIn(result("done"));
        assertEquals(Collections.singletonList("completeUnenroll:9"), calls);
    }

    @Test
    public void aCheckInLongAfterDeliveryWithoutAResultClearsTheMark() {
        unenrolledAt = System.currentTimeMillis() - AgentResource.UNENROLL_GRACE_MS - 60_000L;
        abandonResult = true;
        checkIn();
        assertEquals(java.util.Arrays.asList("clearUnenrolledBefore"), calls);
    }

    @Test
    public void anUnenrolledDeviceGetsNoPendingCommandsAndNoReconciliation() {
        unenrolledAt = System.currentTimeMillis() - 30_000L;
        pendingType = "device.lock";
        assertTrue(checkIn().isEmpty());
        assertTrue(calls.toString(), calls.isEmpty());
        assertTrue(!reconciled);
    }
}
