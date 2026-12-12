package com.mdmesh.tienda.guice;

import com.google.inject.servlet.ServletModule;
import com.hmdm.plugin.rest.PluginAccessFilter;
import com.hmdm.rest.filter.AuthFilter;
import com.hmdm.rest.filter.PrivateIPFilter;
import com.hmdm.security.jwt.JWTFilter;
import com.mdmesh.tienda.rest.TiendaResource;

import java.util.Arrays;
import java.util.List;

/**
 * Binds the plugin's REST resource. The /private/ routes go through JWT, the console session (AuthFilter), the plugin
 * access check (PluginAccessFilter) and the private-IP filter, in that order.
 */
public class TiendaRestModule extends ServletModule {

    private static final List<String> protectedResources = Arrays.asList(
            "/rest/plugins/tienda/private/*"
    );

    public TiendaRestModule() {
    }

    @Override
    protected void configureServlets() {
        this.filter(protectedResources).through(JWTFilter.class);
        this.filter(protectedResources).through(AuthFilter.class);
        this.filter(protectedResources).through(PluginAccessFilter.class);
        this.filter(protectedResources).through(PrivateIPFilter.class);
        this.bind(TiendaResource.class);
    }
}
