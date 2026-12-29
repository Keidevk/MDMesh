package com.mdmesh.agent

import android.app.Application
import androidx.hilt.work.HiltWorkerFactory
import androidx.work.Configuration
import com.mdmesh.agent.service.WakeKeepAlive
import com.mdmesh.core.store.AgentDataStores
import com.mdmesh.core.store.UnenrollState
import com.mdmesh.core.sync.CheckInWorker
import dagger.hilt.android.HiltAndroidApp
import javax.inject.Inject

/**
 * Hilt application root. Also supplies the Hilt-aware [HiltWorkerFactory] so
 * WorkManager can construct injected workers ([CheckInWorker]), and schedules the
 * periodic check-in on startup.
 */
@HiltAndroidApp
class MdmApplication : Application(), Configuration.Provider {

    @Inject lateinit var workerFactory: HiltWorkerFactory

    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder()
            .setWorkerFactory(workerFactory)
            .build()

    override fun onCreate() {
        super.onCreate()
        // Unenrolled: nothing to schedule. The app is a plain, unmanaged app until it is installed/provisioned again.
        if (AgentDataStores.stores(this).unenrollStateStore().state == UnenrollState.COMPLETED) return
        CheckInWorker.schedule(this)   // periodic reconcile (WorkManager floor)
        CheckInWorker.scheduleOnProcessStart(this) // prompt check-in on every cold start (install, reboot, kill)
        WakeKeepAlive.schedule(this)   // doze-proof reconcile heartbeat
    }
}
