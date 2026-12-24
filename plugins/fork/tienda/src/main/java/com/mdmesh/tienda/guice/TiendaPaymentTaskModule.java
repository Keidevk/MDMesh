package com.mdmesh.tienda.guice;

import com.google.inject.Inject;
import com.hmdm.plugin.PluginTaskModule;
import com.hmdm.util.BackgroundTaskRunnerService;
import com.mdmesh.tienda.persistence.TiendaDAO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.util.concurrent.TimeUnit;

/**
 * Background task for the shop's payment automation: checks unpaid installments and sends payment reminders one day
 * before they are due and blocks the sold device with the MDMesh-agent Custom Kiosk once an installment is overdue.
 */
public class TiendaPaymentTaskModule implements PluginTaskModule {

    private static final Logger logger = LoggerFactory.getLogger(TiendaPaymentTaskModule.class);

    private final TiendaDAO dao;
    private final BackgroundTaskRunnerService taskRunner;

    @Inject
    public TiendaPaymentTaskModule(TiendaDAO dao, BackgroundTaskRunnerService taskRunner) {
        this.dao = dao;
        this.taskRunner = taskRunner;
    }

    @Override
    public void init() {
        taskRunner.submitRepeatableTask(this::run, 1, 5, TimeUnit.MINUTES);
    }

    private void run() {
        try {
            dao.runPaymentAutomation();
        } catch (Exception e) {
            logger.error("Tienda payment automation task failed", e);
        }
    }
}
