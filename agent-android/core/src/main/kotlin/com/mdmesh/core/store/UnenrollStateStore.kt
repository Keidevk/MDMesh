package com.mdmesh.core.store

import android.content.Context
import android.content.SharedPreferences
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.distinctUntilChanged

/**
 * Where the agent is in an admin-requested unenroll (`device.unenroll`):
 *
 *  - [NONE]: enrolled and managed normally.
 *  - [IN_PROGRESS]: the handler started releasing policies and Device Owner; if the process dies here, the next
 *    check-in resumes and reports the result.
 *  - [UNENROLLED]: Device Owner is released; the `done` result is still waiting for a check-in (the credentials are
 *    kept only to report it).
 *  - [COMPLETED]: the server took the result (or refused the check-in as unauthorized after taking it); credentials
 *    and local state were erased and nothing is scheduled until a new provisioning.
 */
enum class UnenrollState {
    NONE,
    IN_PROGRESS,
    UNENROLLED,
    COMPLETED,
}

interface UnenrollStateStore {
    var state: UnenrollState

    /** The `device.unenroll` command being handled/reported, for recovery and result re-queuing. */
    var commandId: String?

    fun stateFlow(): Flow<UnenrollState>

    /** Back to [UnenrollState.NONE] (a new provisioning, or a failed unenroll attempt that was reported). */
    fun reset() {
        state = UnenrollState.NONE
        commandId = null
    }
}

/** Synchronous (SharedPreferences, commit) so a process death cannot lose a state transition. */
class SharedPrefsUnenrollStateStore(context: Context) : UnenrollStateStore {
    private val prefs = context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    override var state: UnenrollState
        get() = parse(prefs.getString(KEY_STATE, null))
        set(v) { prefs.edit().putString(KEY_STATE, v.name).commit() }

    override var commandId: String?
        get() = prefs.getString(KEY_COMMAND, null)
        set(v) { prefs.edit().apply { if (v == null) remove(KEY_COMMAND) else putString(KEY_COMMAND, v) }.commit() }

    override fun stateFlow(): Flow<UnenrollState> = callbackFlow {
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
            if (key == null || key == KEY_STATE) trySend(state)
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        trySend(state)
        awaitClose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }.distinctUntilChanged()

    override fun reset() {
        prefs.edit().remove(KEY_STATE).remove(KEY_COMMAND).commit()
    }

    private fun parse(raw: String?): UnenrollState =
        raw?.let { runCatching { UnenrollState.valueOf(it) }.getOrNull() } ?: UnenrollState.NONE

    private companion object {
        const val FILE = "mdm_unenroll"
        const val KEY_STATE = "state"
        const val KEY_COMMAND = "commandId"
    }
}

class InMemoryUnenrollStateStore(
    initialState: UnenrollState = UnenrollState.NONE,
    initialCommandId: String? = null,
) : UnenrollStateStore {
    private val flow = MutableStateFlow(initialState)
    override var state: UnenrollState = initialState
        set(v) {
            field = v
            flow.value = v
        }

    override var commandId: String? = initialCommandId

    override fun stateFlow(): Flow<UnenrollState> = flow

    override fun reset() {
        state = UnenrollState.NONE
        commandId = null
    }
}
