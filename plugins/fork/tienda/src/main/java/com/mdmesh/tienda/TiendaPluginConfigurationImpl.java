package com.mdmesh.tienda;

import com.google.inject.Module;
import com.hmdm.plugin.PluginConfiguration;
import com.mdmesh.tienda.guice.TiendaLiquibaseModule;
import com.mdmesh.tienda.guice.TiendaPersistenceModule;
import com.mdmesh.tienda.guice.TiendaRestModule;

import javax.servlet.ServletContext;
import java.util.ArrayList;
import java.util.List;

/**
 * Plugin configuration for the Tienda (phone store) plugin: stock, prices, sales and statistics.
 */
public class TiendaPluginConfigurationImpl implements PluginConfiguration {

    public static final String PLUGIN_ID = "tienda";

    public TiendaPluginConfigurationImpl() {
    }

    @Override
    public String getPluginId() {
        return PLUGIN_ID;
    }

    @Override
    public String getRootPackage() {
        return "com.mdmesh.tienda";
    }

    @Override
    public List<Module> getPluginModules(ServletContext context) {
        List<Module> modules = new ArrayList<>();

        modules.add(new TiendaLiquibaseModule(context));
        modules.add(new TiendaPersistenceModule(context));
        modules.add(new TiendaRestModule());

        return modules;
    }
}
