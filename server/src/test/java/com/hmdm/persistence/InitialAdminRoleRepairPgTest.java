/*
 * MDMesh: fork of Headwind MDM. Apache-2.0.
 */
package com.hmdm.persistence;

import com.google.inject.AbstractModule;
import com.google.inject.Guice;
import com.google.inject.Injector;
import com.google.inject.name.Names;
import com.hmdm.guice.module.PersistenceModule;
import com.hmdm.task.InitialAdminRoleRepair;
import liquibase.Liquibase;
import liquibase.database.Database;
import liquibase.database.DatabaseFactory;
import liquibase.database.jvm.JdbcConnection;
import liquibase.resource.ClassLoaderResourceAccessor;
import org.junit.AfterClass;
import org.junit.Assume;
import org.junit.BeforeClass;
import org.junit.Test;

import javax.servlet.ServletContext;
import java.lang.reflect.Proxy;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;
import java.util.UUID;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

/**
 * The startup repair against real PostgreSQL: an existing private install whose admin row is still Admin (even when
 * it is not in the first customer) and whose Super-Admin role is missing gets role 1 back and admin promoted.
 * Runs when MDMESH_TEST_PG_URL is set, like UserAccountWritesPgTest.
 */
public class InitialAdminRoleRepairPgTest {

    private static final String URL = System.getenv("MDMESH_TEST_PG_URL");
    private static final String USER = System.getenv("MDMESH_TEST_PG_USER");
    private static final String PASSWORD = System.getenv("MDMESH_TEST_PG_PASSWORD");

    private static String schema;
    private static String url;
    private static Injector injector;

    @BeforeClass
    public static void setUpClass() throws Exception {
        boolean configured = URL != null && !URL.isEmpty();
        if (!configured && "true".equals(System.getenv("MDMESH_TEST_PG_REQUIRED"))) {
            fail("MDMESH_TEST_PG_REQUIRED is set but MDMESH_TEST_PG_URL is not: CI must run this test, not skip it");
        }
        Assume.assumeTrue("set MDMESH_TEST_PG_URL to run against PostgreSQL", configured);
        schema = "init_role_it_" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        try (Connection c = DriverManager.getConnection(URL, user(), password()); Statement s = c.createStatement()) {
            s.execute("CREATE SCHEMA " + schema);
        }
        url = URL + (URL.contains("?") ? "&" : "?") + "currentSchema=" + schema;
        try (Connection c = DriverManager.getConnection(url, user(), password())) {
            Database db = DatabaseFactory.getInstance().findCorrectDatabaseImplementation(new JdbcConnection(c));
            new Liquibase("liquibase/db.changelog.xml", new ClassLoaderResourceAccessor(), db).update("common,private");
        }
        Map<String, String> jdbc = new HashMap<>();
        jdbc.put("JDBC.driver", "org.postgresql.Driver");
        jdbc.put("JDBC.url", url);
        jdbc.put("JDBC.username", user());
        jdbc.put("JDBC.password", password());
        injector = Guice.createInjector(new PersistenceModule(servletContext(jdbc)), new AbstractModule() {
            @Override
            protected void configure() {
                Properties props = new Properties();
                props.setProperty("files.directory", "/nonexistent-mdmesh-test-files");
                props.setProperty("role.orgadmin.id", "2");
                props.setProperty("launcher.package", "com.hmdm.launcher");
                props.setProperty("device.fast.search.chars", "5");
                props.setProperty("aapt.command", "aapt");
                props.setProperty("apk.trusted.url", "");
                props.setProperty("base.url", "https://mdm.example.test");
                props.setProperty("hash.secret", "test-hash-secret");
                Names.bindProperties(binder(), props);
            }
        });
    }

    @AfterClass
    public static void tearDownClass() throws Exception {
        if (schema != null) {
            try (Connection c = DriverManager.getConnection(URL, user(), password()); Statement s = c.createStatement()) {
                s.execute("DROP SCHEMA " + schema + " CASCADE");
            }
        }
    }

    @Test
    public void repairsAnExistingInstallWhereAdminIsStillAdminAndRoleOneIsMissing() throws Exception {
        int otherCustomer = scalar("INSERT INTO customers (name, filesDir, prefix) VALUES ('other', 'other', 'oth') RETURNING id");
        sql("DELETE FROM userRolePermissions WHERE roleId = 1",
                "DELETE FROM userRoles WHERE id = 1",
                "UPDATE users SET userRoleId = 2, customerId = " + otherCustomer + " WHERE login = 'admin'");

        new InitialAdminRoleRepair(injector.getInstance(UnsecureDAO.class), "private").run();

        assertEquals("1|1|true|1", text("SELECT u.userRoleId || '|' || r.id || '|' || r.superadmin || '|' || "
                + "(SELECT count(*) FROM userRolePermissions urp WHERE urp.roleId = r.id AND urp.permissionId = 1) "
                + "FROM users u JOIN userRoles r ON r.id = u.userRoleId WHERE lower(u.login) = 'admin'"));
    }

    @Test
    public void sharedModeIsNotTouched() throws Exception {
        sql("UPDATE users SET userRoleId = 2 WHERE login = 'admin'");
        new InitialAdminRoleRepair(injector.getInstance(UnsecureDAO.class), "shared").run();
        assertEquals("2", text("SELECT userRoleId FROM users WHERE login = 'admin'"));
    }

    private static void sql(String... statements) throws Exception {
        try (Connection c = connect(); Statement s = c.createStatement()) {
            for (String statement : statements) {
                s.execute(statement);
            }
        }
    }

    private static int scalar(String query) throws Exception {
        return Integer.parseInt(text(query));
    }

    private static String text(String query) throws Exception {
        try (Connection c = connect(); Statement s = c.createStatement(); ResultSet r = s.executeQuery(query)) {
            r.next();
            return r.getString(1);
        }
    }

    private static Connection connect() throws Exception {
        return DriverManager.getConnection(url, user(), password());
    }

    private static ServletContext servletContext(Map<String, String> params) {
        return (ServletContext) Proxy.newProxyInstance(ServletContext.class.getClassLoader(),
                new Class<?>[]{ServletContext.class}, (proxy, method, args) -> {
                    switch (method.getName()) {
                        case "getInitParameterNames": return Collections.enumeration(params.keySet());
                        case "getInitParameter": return params.get((String) args[0]);
                        default: throw new UnsupportedOperationException(method.getName());
                    }
                });
    }

    private static String user() {
        return USER == null ? "postgres" : USER;
    }

    private static String password() {
        return PASSWORD == null ? "" : PASSWORD;
    }
}
