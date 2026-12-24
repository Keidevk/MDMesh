package com.mdmesh.core.unenroll

import com.mdmesh.core.config.ConfigApplier
import com.mdmesh.core.store.UnenrollState
import com.mdmesh.core.store.UnenrollStateStore
import com.mdmesh.proto.CommandResult
import com.mdmesh.proto.CommandStatus
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/** What one `device.unenroll` attempt did. */
sealed interface UnenrollOutcome {
    data class Done(val detail: String?) : UnenrollOutcome
    data class Failed(val detail: String) : UnenrollOutcome
    data class Unsupported(val detail: String) : UnenrollOutcome
}

/** The Device Owner surface `device.unenroll` needs; Android in production, a fake in tests. */
interface UnenrollTarget {
    fun isDeviceOwner(): Boolean

    /** Calls `clearDeviceOwnerApp` and returns whether the app is no longer Device Owner. May throw. */
    fun clearDeviceOwner(): Boolean

    /** Lifts agent-specific leftovers that aren't config sections (lock-task allowlist, HOME claim, restrictions). */
    fun releaseExtras(): List<String>
}

/** Local cleanup after the server has taken the unenroll result: credentials, tokens, pending work. */
fun interface UnenrollCleanup {
    suspend fun cleanup()
}

/** Schedules the check-in that carries the unenroll result; production queues a one-shot check-in after this cycle. */
fun interface UnenrollScheduler {
    fun reportNow()
}

/**
 * The check-in loop's view of the unenroll state machine. Kept as an interface with a no-op default so the
 * Android-free sync tests that don't exercise unenroll need no extra wiring.
 */
interface UnenrollSync {
    val state: UnenrollState

    /** Builds a `done` result to re-queue for an unenroll whose result was not queued before a process death. */
    suspend fun recover(): CommandResult?

    /** The server took the result and no other results are waiting: erase local state and stop. */
    suspend fun completeAfterReport()

    /**
     * A refused check-in while the result was pending: the server revokes the secret only after taking a done result.
     */
    suspend fun completeOnUnauthorized(message: String?): Boolean

    object None : UnenrollSync {
        override val state: UnenrollState = UnenrollState.NONE
        override suspend fun recover(): CommandResult? = null
        override suspend fun completeAfterReport() = Unit
        override suspend fun completeOnUnauthorized(message: String?): Boolean = false
    }
}

/**
 * Coordinates releasing Device Owner for `device.unenroll` and the durable post-steps around it.
 *
 * The release runs under [ConfigApplier.exclusive] so no `config.apply` (or boot re-apply) can interleave. The
 * state transitions are persisted before and after each irreversible step, so a process death mid-way is resumed by
 * the next check-in ([recover]) instead of leaving the device half managed or losing the result.
 */
@Singleton
class UnenrollCoordinator @Inject constructor(
    private val applier: ConfigApplier,
    private val target: UnenrollTarget,
    private val store: UnenrollStateStore,
    private val cleanup: UnenrollCleanup,
    private val scheduler: UnenrollScheduler,
) : UnenrollSync {

    override val state: UnenrollState get() = store.state

    /** Handles a freshly delivered `device.unenroll` command. */
    suspend fun run(commandId: String): UnenrollOutcome = when (store.state) {
        UnenrollState.UNENROLLED, UnenrollState.COMPLETED ->
            UnenrollOutcome.Done("The device is already unenrolled")
        UnenrollState.IN_PROGRESS -> {
            // Retry of a command whose first attempt died mid-flight: keep going with the stored id (same handler).
            if (store.commandId == null) store.commandId = commandId
            finish()
        }
        UnenrollState.NONE -> if (!target.isDeviceOwner()) {
            UnenrollOutcome.Unsupported("unenroll requires Device Owner")
        } else {
            store.commandId = commandId
            store.state = UnenrollState.IN_PROGRESS
            finish()
        }
    }

    /**
     * Releases everything and clears Device Owner with the configuration lock held. On a failed clear the state
     * returns to [UnenrollState.NONE] so the device stays managed and the server can re-apply its configuration.
     */
    @Suppress("TooGenericExceptionCaught") // Any platform failure becomes a failed result; the device stays managed.
    private suspend fun finish(): UnenrollOutcome {
        val outcome = try {
            applier.exclusive {
                // If the process died after clearDeviceOwnerApp but before saving UNENROLLED, Android already
                // released us: record the success without trying to release again.
                if (!target.isDeviceOwner()) {
                    store.state = UnenrollState.UNENROLLED
                    return@exclusive UnenrollOutcome.Done("Device Owner already released")
                }
                val notes = applier.releaseAllLocked().toMutableList()
                notes += runCatching { target.releaseExtras() }
                    .getOrElse { listOf("extras: ${it.message ?: it.javaClass.simpleName}") }
                if (!target.clearDeviceOwner()) {
                    store.state = UnenrollState.NONE
                    store.commandId = null
                    UnenrollOutcome.Failed(
                        (notes + "Android did not release Device Owner").joinToString("; "),
                    )
                } else {
                    store.state = UnenrollState.UNENROLLED
                    UnenrollOutcome.Done(notes.joinToString("; ").ifEmpty { null })
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (t: Throwable) {
            store.state = UnenrollState.NONE
            store.commandId = null
            UnenrollOutcome.Failed(t.message ?: "unenroll failed (${t.javaClass.simpleName})")
        }
        if (outcome is UnenrollOutcome.Done) {
            runCatching { scheduler.reportNow() }
        }
        return outcome
    }

    override suspend fun recover(): CommandResult? {
        return when (store.state) {
            UnenrollState.IN_PROGRESS -> {
                val id = store.commandId ?: run {
                    store.reset()
                    return null
                }
                val outcome = if (!target.isDeviceOwner()) {
                    store.state = UnenrollState.UNENROLLED
                    UnenrollOutcome.Done("Device Owner already released")
                } else {
                    finish()
                }
                outcome.toResult(id)
            }
            UnenrollState.UNENROLLED -> store.commandId?.let { id ->
                CommandResult(
                    commandId = id,
                    status = CommandStatus.DONE,
                    detail = "The device is unenrolled",
                    completedAt = Instant.now().toString(),
                )
            }
            else -> null
        }
    }

    override suspend fun completeAfterReport() {
        if (store.state != UnenrollState.UNENROLLED) return
        store.state = UnenrollState.COMPLETED
        eraseLocalState()
    }

    override suspend fun completeOnUnauthorized(message: String?): Boolean {
        val refusedPending = store.state == UnenrollState.UNENROLLED && message?.contains("unauthorized") == true
        // The server revokes the secret only when it records the done result: the refusal proves it was taken.
        if (refusedPending) completeAfterReport()
        return refusedPending
    }

    private suspend fun eraseLocalState() {
        withContext(NonCancellable) {
            runCatching { cleanup.cleanup() }
        }
    }

    private fun UnenrollOutcome.toResult(commandId: String): CommandResult = when (this) {
        is UnenrollOutcome.Done -> CommandResult(
            commandId = commandId,
            status = CommandStatus.DONE,
            detail = detail,
            completedAt = Instant.now().toString(),
        )
        is UnenrollOutcome.Failed -> CommandResult(
            commandId = commandId,
            status = CommandStatus.FAILED,
            detail = detail,
            completedAt = Instant.now().toString(),
        )
        is UnenrollOutcome.Unsupported -> CommandResult(
            commandId = commandId,
            status = CommandStatus.UNSUPPORTED,
            detail = detail,
            completedAt = Instant.now().toString(),
        )
    }
}
