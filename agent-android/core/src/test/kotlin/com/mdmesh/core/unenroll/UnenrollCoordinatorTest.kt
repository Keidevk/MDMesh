package com.mdmesh.core.unenroll

import android.content.ComponentName
import com.mdmesh.core.config.ConfigApplier
import com.mdmesh.core.kiosk.KioskApplier
import com.mdmesh.core.kiosk.KioskHomeSwitch
import com.mdmesh.core.store.ConfigStateStore
import com.mdmesh.core.store.InMemoryConfigStateStore
import com.mdmesh.core.store.InMemoryKioskStateStore
import com.mdmesh.core.store.InMemoryUnenrollStateStore
import com.mdmesh.core.store.UnenrollState
import com.mdmesh.core.store.UnenrollStateStore
import com.mdmesh.kiosk.KioskController
import com.mdmesh.kiosk.KioskResult
import com.mdmesh.policy.AppPermissionOutcome
import com.mdmesh.policy.AppRuntimePermissions
import com.mdmesh.policy.PolicyOutcome
import com.mdmesh.policy.ReleasablePolicy
import com.mdmesh.policy.ResolvedToggles
import com.mdmesh.policy.TogglePolicy
import com.mdmesh.policy.factoryresetprotection.FactoryResetProtectionPolicy
import com.mdmesh.proto.CommandStatus
import com.mdmesh.proto.ConfigAppPermissions
import com.mdmesh.proto.ConfigApplyPayload
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class UnenrollCoordinatorTest {

    private class ReleasingToggle(
        override val capabilityKey: String,
        private val outcome: PolicyOutcome = PolicyOutcome.Applied,
    ) : TogglePolicy, ReleasablePolicy {
        var releases = 0
        var enabled: Boolean? = null
        override fun isSupported() = true
        override fun setEnabled(enabled: Boolean): PolicyOutcome {
            this.enabled = enabled
            return outcome
        }
        override fun release(): PolicyOutcome {
            releases++
            return outcome
        }
    }

    private class PlainToggle(
        override val capabilityKey: String,
        private val outcome: PolicyOutcome = PolicyOutcome.Applied,
    ) : TogglePolicy {
        var enabled: Boolean? = null
        override fun isSupported() = true
        override fun setEnabled(enabled: Boolean): PolicyOutcome {
            this.enabled = enabled
            return outcome
        }
    }

    private class FakeKiosk : KioskController {
        var exits = 0
        override fun enter(homeComponent: ComponentName, allowedPackages: List<String>, features: Int) = KioskResult.Ok
        override fun exit(): KioskResult {
            exits++
            return KioskResult.Ok
        }
        override fun isLocked(context: android.content.Context) = false
        override fun allowedPackages(): List<String> = emptyList()
    }

    private object NoHome : KioskHomeSwitch {
        override fun setClaimEnabled(enabled: Boolean) = Unit
        override fun showLauncher() = Unit
        override fun showOemHome() = Unit
    }

    private class FakeTarget(
        var owner: Boolean = true,
        var clears: Boolean = true,
    ) : UnenrollTarget {
        var clearCalls = 0
        override fun isDeviceOwner() = owner
        override fun clearDeviceOwner(): Boolean {
            clearCalls++
            if (clears) owner = false
            return clears
        }
        override fun releaseExtras(): List<String> = emptyList()
    }

    private class FakeFrp(private val outcome: PolicyOutcome = PolicyOutcome.Applied) : FactoryResetProtectionPolicy {
        var releases = 0
        override val capabilityKey = FactoryResetProtectionPolicy.CAPABILITY_KEY
        override fun isSupported() = true
        override fun apply(enabled: Boolean, accounts: List<String>): PolicyOutcome = PolicyOutcome.Applied
        override fun release(): PolicyOutcome {
            releases++
            return outcome
        }
    }

    private class FakePermissions : AppRuntimePermissions {
        val released = mutableListOf<Pair<String, String>>()
        override fun set(packageName: String, permission: String, state: String): AppPermissionOutcome =
            AppPermissionOutcome.Applied
        override fun release(packageName: String, permission: String): AppPermissionOutcome {
            released += packageName to permission
            return AppPermissionOutcome.Applied
        }
    }

    @Suppress("LongParameterList") // Test harness: one default fake per collaborator.
    private class Harness(
        val toggle: ReleasingToggle = ReleasingToggle("camera"),
        val plain: PlainToggle = PlainToggle("wifi"),
        val kioskController: FakeKiosk = FakeKiosk(),
        val target: FakeTarget = FakeTarget(),
        val frp: FakeFrp = FakeFrp(),
        val permissions: FakePermissions = FakePermissions(),
        val stateStore: InMemoryUnenrollStateStore = InMemoryUnenrollStateStore(),
    ) {
        val config: ConfigStateStore = InMemoryConfigStateStore()
        var cleanups = 0
        var reports = 0
        val coordinator: UnenrollCoordinator
        val applier: ConfigApplier

        init {
            val kiosk = KioskApplier(
                kioskController, InMemoryKioskStateStore(), NoHome, ComponentName("a", "b"),
            ) { false }
            applier = ConfigApplier(
                { ResolvedToggles(mapOf("camera" to toggle, "wifi" to plain)) },
                kiosk,
                {},
                config,
                setPowerMode = {},
                appPermissions = permissions,
                factoryResetProtection = frp,
                isUnenrolled = { stateStore.state != UnenrollState.NONE },
            )
            coordinator = UnenrollCoordinator(
                applier,
                target,
                stateStore,
                UnenrollCleanup { cleanups++ },
                UnenrollScheduler { reports++ },
            )
        }

        fun seedDocument() {
            config.save(
                ConfigApplyPayload(
                    revision = "r1",
                    policies = mapOf("camera" to false, "wifi" to false),
                    appPermissions = listOf(
                        ConfigAppPermissions("org.example", mapOf("android.permission.CAMERA" to "deny")),
                    ),
                ),
            )
        }
    }

    @Test
    fun `unroll releases policies, kiosk, permissions and FRP then clears Device Owner`() = runTest {
        val h = Harness()
        h.seedDocument()
        val outcome = h.coordinator.run("cmd-1")
        assertTrue(outcome.toString(), outcome is UnenrollOutcome.Done)
        assertEquals(1, h.toggle.releases)
        assertEquals(true, h.plain.enabled)
        assertEquals(1, h.kioskController.exits)
        assertEquals(listOf("org.example" to "android.permission.CAMERA"), h.permissions.released)
        assertEquals(1, h.frp.releases)
        assertEquals(1, h.target.clearCalls)
        assertFalse(h.target.isDeviceOwner())
        assertEquals(UnenrollState.UNENROLLED, h.stateStore.state)
        assertEquals("cmd-1", h.stateStore.commandId)
        assertEquals(1, h.reports)
        assertNull(h.config.load())
        assertNull(h.config.revision())
    }

    @Test
    fun `a failed clear keeps the managed state and returns failed`() = runTest {
        val h = Harness(target = FakeTarget(clears = false))
        h.seedDocument()
        val outcome = h.coordinator.run("cmd-1")
        assertTrue(outcome.toString(), outcome is UnenrollOutcome.Failed)
        assertEquals(UnenrollState.NONE, h.stateStore.state)
        assertNull(h.stateStore.commandId)
        assertEquals(0, h.reports)
        assertNull(h.config.load())
    }

    @Test
    fun `not Device Owner is unsupported and touches nothing`() = runTest {
        val h = Harness(target = FakeTarget(owner = false))
        h.seedDocument()
        val outcome = h.coordinator.run("cmd-1")
        assertTrue(outcome.toString(), outcome is UnenrollOutcome.Unsupported)
        assertEquals(0, h.toggle.releases)
        assertEquals(0, h.target.clearCalls)
        assertEquals(UnenrollState.NONE, h.stateStore.state)
        assertNotNull(h.config.load())
    }

    @Test
    fun `release failures are reported as notes but the unenroll still completes`() = runTest {
        val failing = ReleasingToggle("camera", PolicyOutcome.Failed("denied"))
        val h = Harness(toggle = failing, plain = PlainToggle("wifi", PolicyOutcome.Failed("nope")))
        h.seedDocument()
        val outcome = h.coordinator.run("cmd-1") as UnenrollOutcome.Done
        assertTrue(outcome.detail!!.contains("policy camera: denied"))
        assertTrue(outcome.detail!!.contains("policy wifi: nope"))
        assertEquals(UnenrollState.UNENROLLED, h.stateStore.state)
    }

    @Test
    fun `configuration is not applied after unenroll started`() = runTest {
        val h = Harness(stateStore = InMemoryUnenrollStateStore(UnenrollState.UNENROLLED))
        val result = h.applier.apply(ConfigApplyPayload(revision = "r2", policies = mapOf("camera" to false)))
        assertTrue(result.outcomes.values.single().startsWith("failed:"))
        assertNull(h.plain.enabled)
        assertNull(h.applier.reapplyPersisted())
        assertNull(h.applier.applyAfterInstall("org.example"))
    }

    @Test
    fun `recover resumes an in-progress unenroll and returns a done result`() = runTest {
        val h = Harness(stateStore = InMemoryUnenrollStateStore(UnenrollState.IN_PROGRESS, "cmd-9"))
        h.seedDocument()
        val result = h.coordinator.recover()
        assertNotNull(result)
        assertEquals("cmd-9", result!!.commandId)
        assertEquals(CommandStatus.DONE, result.status)
        assertEquals(UnenrollState.UNENROLLED, h.stateStore.state)
        assertEquals(1, h.target.clearCalls)
    }

    @Test
    fun `recover re-queues the done result while waiting for the server`() = runTest {
        val h = Harness(stateStore = InMemoryUnenrollStateStore(UnenrollState.UNENROLLED, "cmd-9"))
        val result = h.coordinator.recover()
        assertEquals("cmd-9", result?.commandId)
        assertEquals(CommandStatus.DONE, result?.status)
        assertEquals(0, h.target.clearCalls)
        assertEquals(UnenrollState.UNENROLLED, h.stateStore.state)
    }

    @Test
    fun `completing after the report erases local state and is idempotent`() = runTest {
        val h = Harness(stateStore = InMemoryUnenrollStateStore(UnenrollState.UNENROLLED, "cmd-9"))
        h.coordinator.completeAfterReport()
        h.coordinator.completeAfterReport()
        assertEquals(UnenrollState.COMPLETED, h.stateStore.state)
        assertEquals(1, h.cleanups)
    }

    @Test
    fun `an unauthorized check-in completes only while the result was pending`() = runTest {
        val pending = Harness(stateStore = InMemoryUnenrollStateStore(UnenrollState.UNENROLLED, "cmd-9"))
        assertFalse(pending.coordinator.completeOnUnauthorized("error.agent.command.wiped"))
        assertEquals(0, pending.cleanups)
        assertTrue(pending.coordinator.completeOnUnauthorized("error.agent.unauthorized"))
        assertEquals(UnenrollState.COMPLETED, pending.stateStore.state)
        assertEquals(1, pending.cleanups)

        val fresh = Harness()
        assertFalse(fresh.coordinator.completeOnUnauthorized("error.agent.unauthorized"))
        assertEquals(UnenrollState.NONE, fresh.stateStore.state)
    }
}

