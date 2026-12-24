package com.mdmesh.agent.unenroll

import android.content.Context
import android.content.Intent
import com.mdmesh.agent.service.CheckInService
import com.mdmesh.agent.service.WakeKeepAlive
import com.mdmesh.core.store.ConfigStateStore
import com.mdmesh.core.store.DeviceIdStore
import com.mdmesh.core.store.EnrollTokenStore
import com.mdmesh.core.sync.CheckInWorker
import com.mdmesh.core.sync.ConfigReapplyWorker
import com.mdmesh.core.sync.PendingResults
import com.mdmesh.core.transport.TransportManager
import com.mdmesh.core.unenroll.UnenrollCleanup
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Erases everything that made this device an enrolled MDMesh device once the unenroll result was taken by the
 * server: credentials, enrollment token, queued results, stored configuration, scheduled work, the wake socket and
 * the foreground service. Every step is best-effort and idempotent; [UnenrollStateStore] already marks the device
 * COMPLETED, so even a failed cleanup can't enroll it again or re-apply its old configuration.
 */
@Singleton
class AppUnenrollCleanup @Inject constructor(
    @ApplicationContext private val context: Context,
    private val deviceIdStore: DeviceIdStore,
    private val enrollTokenStore: EnrollTokenStore,
    private val pendingResults: PendingResults,
    private val configStore: ConfigStateStore,
    private val transport: TransportManager,
) : UnenrollCleanup {

    override suspend fun cleanup() {
        withContext(NonCancellable) {
            runCatching { transport.stop() }
            runCatching { deviceIdStore.clear() }
            runCatching { enrollTokenStore.clearAll() }
            runCatching { pendingResults.clear() }
            runCatching { configStore.clear() }
            runCatching { CheckInWorker.cancelPeriodic(context) }
            runCatching { ConfigReapplyWorker.cancelAll(context) }
            runCatching { WakeKeepAlive.cancel(context) }
            runCatching { context.stopService(Intent(context, CheckInService::class.java)) }
            Unit
        }
    }
}
