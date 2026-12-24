package com.mdmesh.core.command.handlers

import android.app.admin.DevicePolicyManager
import android.os.Build
import android.os.UserManager
import com.mdmesh.core.command.CommandHandler
import com.mdmesh.core.command.CommandResults
import com.mdmesh.core.unenroll.UnenrollCoordinator
import com.mdmesh.core.unenroll.UnenrollOutcome
import com.mdmesh.core.unenroll.UnenrollTarget
import com.mdmesh.policy.wifi.DpmHandle
import com.mdmesh.proto.CommandEnvelope
import com.mdmesh.proto.CommandResult
import com.mdmesh.proto.DeviceAction

/**
 * `device.unenroll` — release the device from Device Owner management without a factory reset. Gated by the
 * `device.unenroll` capability token. The actual release lives in [UnenrollCoordinator]; this handler maps its
 * outcome to the protocol result.
 */
class DeviceUnenrollHandler(private val coordinator: UnenrollCoordinator) : CommandHandler {
    override val type: String = DeviceAction.UNENROLL

    override suspend fun handle(command: CommandEnvelope): CommandResult =
        when (val outcome = coordinator.run(command.commandId)) {
            is UnenrollOutcome.Done -> CommandResults.done(command, outcome.detail)
            is UnenrollOutcome.Failed -> CommandResults.failed(command, outcome.detail)
            is UnenrollOutcome.Unsupported -> CommandResults.unsupported(command, outcome.detail)
        }
}

/**
 * Android implementation of [UnenrollTarget]. `clearDeviceOwnerApp` is deprecated since API 26 and documented as a
 * implemented as a testing API, but it is still the only way a Device Owner app can release ownership without a
 * factory reset; Android only allows the device owner package itself to call it. Some policies are only cleaned
 * best-effort by the framework, so [com.mdmesh.core.config.ConfigApplier.releaseAllLocked] and [releaseExtras]
 * explicitly undo this agent's policies first, then `clearDeviceOwner` removes the admin binding.
 */
class DpmUnenrollTarget(private val handle: DpmHandle) : UnenrollTarget {

    override fun isDeviceOwner(): Boolean = handle.dpm.isDeviceOwnerApp(handle.admin.packageName)

    override fun clearDeviceOwner(): Boolean {
        if (!isDeviceOwner()) return true
        @Suppress("DEPRECATION") // clearDeviceOwnerApp: deprecated API 26, still the documented-only way to release DO.
        handle.dpm.clearDeviceOwnerApp(handle.admin.packageName)
        return !isDeviceOwner()
    }

    override fun releaseExtras(): List<String> {
        val notes = mutableListOf<String>()
        val dpm = handle.dpm
        val admin = handle.admin
        fun attempt(what: String, block: () -> Unit) {
            runCatching(block).onFailure { notes += "$what: ${it.message ?: it.javaClass.simpleName}" }
        }
        // Kiosk/lock-task leftovers that may outlive a crash before the exit journal is settled.
        attempt("lock task allowlist") { dpm.setLockTaskPackages(admin, emptyArray()) }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            attempt("lock task features") { dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_NONE) }
        }
        attempt("HOME preference") { dpm.clearPackagePersistentPreferredActivities(admin, admin.packageName) }
        attempt("create-windows restriction") { dpm.clearUserRestriction(admin, UserManager.DISALLOW_CREATE_WINDOWS) }
        attempt("volume restriction") { dpm.clearUserRestriction(admin, UserManager.DISALLOW_ADJUST_VOLUME) }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            attempt("process protection") { dpm.setUserControlDisabledPackages(admin, emptyList()) }
        }
        return notes
    }
}
