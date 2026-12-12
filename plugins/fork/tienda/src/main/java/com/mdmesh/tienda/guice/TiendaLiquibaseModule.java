package com.mdmesh.tienda.guice;

import com.hmdm.guice.module.AbstractLiquibaseModule;

import javax.servlet.ServletContext;

/**
 * Runs the plugin's database change log (plugin row, permissions and the plugin's tables) at startup.
 */
public class TiendaLiquibaseModule extends AbstractLiquibaseModule {

    public TiendaLiquibaseModule(ServletContext context) {
        super(context);
    }

    @Override
    protected String getChangeLogResourcePath() {
        return "liquibase/tienda.changelog.xml";
    }
}
