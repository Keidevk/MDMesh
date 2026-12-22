/*
 * MDMesh: fork of Headwind MDM. Apache-2.0.
 */
package com.hmdm.task;

import com.hmdm.persistence.UnsecureDAO;
import com.hmdm.persistence.mapper.UserMapper;
import com.hmdm.testsupport.Fakes;
import org.junit.Test;

import java.util.Arrays;
import java.util.List;
import java.util.stream.Collectors;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

/** Startup repair for existing private installs: role 1 exists and the seeded admin holds it; shared is untouched. */
public class InitialAdminRoleRepairTest {

    private final Fakes.FakeMapper<UserMapper> users = new Fakes.FakeMapper<>(UserMapper.class);
    private final UnsecureDAO dao = new UnsecureDAO(null, users.mapper, null, null, null, null, null, null, null,
            null, null, null, null, null, ".", 2, "com.hmdm.launcher");

    @Test
    public void privateInstallEnsuresRoleAndPromotesAdmin() {
        new InitialAdminRoleRepair(dao, "private").run();

        List<String> calls = users.calls.stream().map(c -> c.method).collect(Collectors.toList());
        assertEquals(Arrays.asList(
                "ensureSuperAdminPermission",
                "ensureSuperAdminRole",
                "ensureSuperAdminRolePermission",
                "promoteAdminLoginToSuperAdmin",
                "promoteOldestAccountToSuperAdminWhenNoAdminLogin"), calls);
    }

    @Test
    public void sharedInstallLeavesItsOrgAdminAndSeparateSuperAdminAlone() {
        new InitialAdminRoleRepair(dao, "shared").run();
        assertTrue(users.calls.toString(), users.calls.isEmpty());
    }

    @Test
    public void sqlCreatesRoleAndPermissionAndRepairsByLoginAndOldestFallback() {
        String permission = Fakes.sqlOf(UserMapper.class, "ensureSuperAdminPermission");
        assertTrue(permission, permission.contains("ON CONFLICT (id) DO UPDATE SET superadmin = TRUE"));
        String role = Fakes.sqlOf(UserMapper.class, "ensureSuperAdminRole");
        assertTrue(role, role.contains("VALUES (1, 'Super-Admin'"));
        assertTrue(role, role.contains("ON CONFLICT (id) DO UPDATE SET superadmin = TRUE"));
        String grant = Fakes.sqlOf(UserMapper.class, "ensureSuperAdminRolePermission");
        assertTrue(grant, grant.contains("SELECT 1, 1 WHERE NOT EXISTS"));
        String byLogin = Fakes.sqlOf(UserMapper.class, "promoteAdminLoginToSuperAdmin");
        assertTrue(byLogin, byLogin.contains("lower(login) = 'admin'"));
        assertTrue(byLogin, byLogin.contains("SET userRoleId = 1"));
        String fallback = Fakes.sqlOf(UserMapper.class, "promoteOldestAccountToSuperAdminWhenNoAdminLogin");
        assertTrue(fallback, fallback.contains("SELECT MIN(id) FROM users"));
        assertTrue(fallback, fallback.contains("NOT EXISTS"));
    }
}
