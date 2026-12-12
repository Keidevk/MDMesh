package com.mdmesh.tienda.guice;

import com.hmdm.guice.module.AbstractPersistenceModule;

import javax.servlet.ServletContext;

/**
 * Registers the plugin's MyBatis mapper and domain object packages.
 */
public class TiendaPersistenceModule extends AbstractPersistenceModule {

    public TiendaPersistenceModule(ServletContext context) {
        super(context);
    }

    @Override
    protected String getMapperPackageName() {
        return "com.mdmesh.tienda.persistence.mapper";
    }

    @Override
    protected String getDomainObjectsPackageName() {
        return "com.mdmesh.tienda.persistence.domain";
    }
}
