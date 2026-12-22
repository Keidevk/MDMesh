/*
 * MDMesh: fork of Headwind MDM. Apache-2.0.
 */
package com.hmdm.task;

import com.google.inject.Inject;
import com.google.inject.name.Named;
import com.hmdm.persistence.UnsecureDAO;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Runs once at startup on a private-mode (single-customer) install. Repairs existing databases where the initial
 * seeded account is still Admin: ensures role id 1 (Super-Admin) and its permission exist, then assigns that role to
 * the account named admin (or the oldest account if it was renamed). Idempotent and independent of Liquibase so it
 * also fixes installs whose DATABASECHANGELOG already recorded the equivalent migration.
 *
 * <p>Shared-mode installs are skipped: there admin is an organization admin and the separate superadmin account is
 * the global one.</p>
 */
public class InitialAdminRoleRepair implements Runnable {

    private static final Logger log = LoggerFactory.getLogger(InitialAdminRoleRepair.class);

    private final UnsecureDAO unsecureDAO;
    private final String usageScenario;

    @Inject
    public InitialAdminRoleRepair(UnsecureDAO unsecureDAO, @Named("usage.scenario") String usageScenario) {
        this.unsecureDAO = unsecureDAO;
        this.usageScenario = usageScenario;
    }

    @Override
    public void run() {
        if (!"private".equalsIgnoreCase(usageScenario)) {
            return;
        }
        try {
            unsecureDAO.ensureInitialAdminIsSuperAdmin();
        } catch (Exception e) {
            log.error("Could not ensure the initial admin account has the Super-Admin role", e);
        }
    }
}
