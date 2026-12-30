// Actions follow the role: a role without edit_devices sees core's pages without the buttons that write to devices (the
// server would refuse them), and keeps every read. Rendered through the real routes, against a stubbed API.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../../api/auth';
import { AppRoutes } from '../../App';
import { ROLES, renderInConsole, settled, stubApi } from '../../test/console';

const NOW = Date.now();
const DEVICE = { id: 7, number: 'WH-1', description: 'Front desk', configurationId: 3, lastUpdate: NOW };

/**
 * One device, out of sync (so the Overview offers Sync now), a running rollout, and two library apps, one linked
 * from another host without a checksum (so Apps shows its missing-checksum notice).
 */
function api(path: string, init?: RequestInit): unknown {
  const p = new URL(path, 'http://console').pathname.replace('/rest/private', '');
  const agent = `/agent/v1/devices/${DEVICE.number}`;
  switch (p) {
    case '/devices/search':
      return { devices: { items: [DEVICE], totalItemsCount: 1 }, configurations: { 3: { id: 3, name: 'Warehouse' } } };
    case `/devices/number/${DEVICE.number}`:
      return DEVICE;
    case '/configurations/search':
    case '/configurations/list':
      return [{ id: 3, name: 'Warehouse' }];
    case '/configurations/3':
      return { id: 3, name: 'Warehouse', kioskMode: false };
    case '/agent/v1/configurations/syncSummary':
      return [{ configurationId: 3, total: 1, inSync: 0, outOfSync: 1, unsupported: 0, neverSeen: 0, deferred: 0 }];
    case `${agent}/configStatus`:
      return { configurationId: 3, currentRevision: 'b', appliedRevision: 'a', inSync: false, supported: true, lastCommand: { id: 5, status: 'done' } };
    case `${agent}/state`:
      return { battery: 80, locked: false, kioskActive: false, updatedAt: NOW, agentVersion: '0.3.7' };
    case `${agent}/events`:
    case `${agent}/commands`:
    case `${agent}/locations`:
      return init?.method === 'POST' ? { id: 1 } : [];
    case '/agent/v1/rollout/active':
      return {
        id: 7, targetVersion: '0.3.8', packageName: 'com.mdmesh.agent', apkVersionCode: 38, stage: 'canary',
        createdAt: NOW - 60_000, updatedAt: NOW,
        progress: { stage: 'canary', targetVersion: '0.3.8', canary: { total: 1, updated: 1, pending: 0, outstanding: 0, ineligible: 0 }, fleet: null },
      };
    case '/applications/search':
      return [
        { id: 1, name: 'Scanner', pkg: 'com.acme.scanner', version: '1.0', type: 'app', url: 'https://cdn.example.com/scanner.apk', hasApkHash: true },
        { id: 2, name: 'Legacy', pkg: 'com.acme.legacy', version: '0.9', type: 'app', url: 'https://cdn.example.com/legacy.apk', hasApkHash: false },
      ];
    case '/fdroid/search':
      return [{ packageName: 'org.example.maps', name: 'Maps', versionCode: 5, versionName: '1.0', apkUrl: 'https://f-droid.org/repo/maps.apk', sha256: 'a'.repeat(64) }];
    default:
      return null;
  }
}

/** The supervisor's status (not under /rest, so not in an envelope): a verified release is ready. */
const UPDATE_STATUS = {
  current: '0.3.7', latest: '0.3.8', updateAvailable: true, verified: true, channel: 'stable', checkedAt: NOW, error: null,
  apply: null, auto: false, apk: null, release: { notes: null, url: null, publishedAt: null },
};

function open(path: string, user: AuthUser, routes = api, status: object = UPDATE_STATUS) {
  const fetch = stubApi(routes);
  const rest = fetch.getMockImplementation();
  fetch.mockImplementation(async (input, init) =>
    String(input).startsWith('/update/status') ? new Response(JSON.stringify(status)) : rest!(input, init),
  );
  renderInConsole(<AppRoutes />, { path, user });
}

const main = () => within(screen.getByRole('main'));

describe.each([
  { role: 'Observer', user: ROLES.observer, shown: false },
  { role: 'User', user: ROLES.user, shown: true },
  { role: 'Admin', user: ROLES.admin, shown: true },
])('$role (edit_devices: $shown)', ({ user, shown }) => {
  const expectShown = (found: unknown[]) => expect(found.length > 0).toBe(shown);

  it('the device page: quick actions, remote actions and the rename pencil, its reads kept', async () => {
    open('/devices/WH-1', user);
    const panel = within(await screen.findByRole('tabpanel'));
    await panel.findByRole('button', { name: 'Ver toda la actividad' });
    expectShown(screen.queryAllByRole('toolbar', { name: 'Acciones rápidas' }));
    expectShown(panel.queryAllByText('Acciones remotas'));
    expectShown(screen.queryAllByRole('button', { name: /Cambiar nombre del dispositivo/ }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(expect.arrayContaining(['Control', 'Telemetría', 'Ubicación']));
  });

  it('the Devices list: Sync, the row menu, selection and Enroll, the list kept', async () => {
    open('/devices', user);
    await main().findByRole('link', { name: /Front desk/ });
    expectShown(main().queryAllByRole('button', { name: 'Sincronizar ahora: WH-1' }));
    expectShown(main().queryAllByRole('button', { name: 'Más acciones para WH-1' }));
    expectShown(main().queryAllByRole('checkbox', { name: 'Seleccionar WH-1' }));
    expectShown(main().queryAllByRole('link', { name: 'Inscribir dispositivo' }));
  });

  it('the Overview: Enroll, and Sync now on a device out of sync (its name links to it either way)', async () => {
    open('/', user);
    // The row's action once the probe has found the device out of sync; the device's name is the row's link.
    const sync = () => main().queryAllByRole('button', { name: 'Sincronizar ahora: Front desk' });
    // Every role waits for the probe's answer (the row's reason), so a missing Sync now is the role's, not the probe's.
    const attention = within(await main().findByRole('table', { name: 'Dispositivos que requieren atención' }));
    await attention.findByText(/Configuración desincronizada|Error al aplicar la configuración/);
    expect(attention.getAllByRole('link', { name: /Front desk/ }).length > 0).toBe(true);
    expectShown(sync());
    expectShown(main().queryAllByRole('link', { name: 'Inscribir dispositivo' }));
  });

  it('Settings: the rollout’s buttons and the Enroll link, the rollout itself kept', async () => {
    open('/settings', user);
    await main().findByText(/Actualizando el agente a/);
    expectShown(main().queryAllByRole('button', { name: 'Cancelar despliegue' }));
    expectShown(main().queryAllByRole('button', { name: 'Promover a todos los demás' }));
    expectShown(main().queryAllByRole('link', { name: 'Inscribir un dispositivo' }));
  });

  it('Apps: Deploy, and the checksum and remove entries (edit_application_versions, edit_applications), the library kept', async () => {
    open('/apps', user);
    await main().findByText('com.acme.scanner');
    expectShown(main().queryAllByRole('button', { name: 'Desplegar Scanner' }));
    const headers = within(main().getByRole('table', { name: 'Biblioteca' })).getAllByRole('columnheader');
    expect(headers.map((h) => h.textContent)).toEqual(['Aplicación', 'Versión', 'Origen', 'Suma de verificación', 'Usada en', ...(shown ? ['Acciones'] : [])]);
    expect(main().getByText('Legacy no tiene suma de verificación SHA-256.')).toBeTruthy();
    expectShown(main().queryAllByRole('button', { name: 'Agregar suma de verificación' }));
    // Only a role that can add the checksum is told to.
    expectShown(main().queryAllByText(/Agrega la suma de verificación antes de desplegarlo/));
    const more = main().queryAllByRole('button', { name: 'Más para Scanner' });
    expectShown(more);
    if (more.length) {
      fireEvent.click(more[0]);
      const items = within(await screen.findByRole('menu')).getAllByRole('menuitem').map((m) => m.textContent);
      expect(items).toEqual(['Suma de verificación SHA-256', 'Quitar de la biblioteca']);
    }
  });
});

// v0.3.8: the supervisor authorizes checking, updating, rolling back and the automatic-updates switch by asking the
// server whether the session may manage the deployment (GET /users/current's deploymentAdmin: a super-admin, or the
// org admin of a single-customer install; supervisor/server.js authorizeApply). The settings permission alone is not
// enough. Its status is open to every user.
const MULTI_CUSTOMER_ADMIN: AuthUser = { ...ROLES.admin, deploymentAdmin: false };

describe.each([
  { role: 'Observer', user: ROLES.observer, shown: false },
  { role: 'User', user: ROLES.user, shown: false },
  { role: 'Admin of a multi-customer install', user: MULTI_CUSTOMER_ADMIN, shown: false },
  { role: 'Admin', user: ROLES.admin, shown: true },
  { role: 'Super-admin', user: ROLES.superAdmin, shown: true },
])('Settings → Updates as $role (deploymentAdmin: $shown)', ({ user, shown }) => {
  it('offers Check now, the update and the automatic-updates switch, the status kept', async () => {
    open('/settings', user);
    const card = within(await screen.findByRole('region', { name: 'Actualizaciones' }));
    await card.findByText(/está lista/);
    expect(card.getByText(/Comprobado/)).toBeTruthy();
    expect(card.queryAllByRole('button', { name: 'Comprobar ahora' }).length > 0).toBe(shown);
    expect(card.queryAllByRole('button', { name: /Actualizar servidor y consola/ }).length > 0).toBe(shown);
    // Everyone sees the switch; only the deployment admin can turn it (aria-disabled, with the reason, for the rest).
    expect(card.getByRole('switch', { name: 'Instalar actualizaciones automáticamente' }).getAttribute('aria-disabled')).toBe(
      shown ? null : 'true',
    );
  });

  it('keeps the help that speaks of the update to the roles it offers the update to', async () => {
    // Automatic updates skip this release, as its last update rolled back: the note says Update installs it by hand.
    open('/settings', user, api, { ...UPDATE_STATUS, auto: true, autoSkipped: UPDATE_STATUS.latest });
    const card = within(await screen.findByRole('region', { name: 'Actualizaciones' }));
    await card.findByText(/está lista/);
    expect(card.queryAllByText(/Tarda unos 2 minutos/).length > 0).toBe(shown);
    expect(card.getByText(/no volverán a instalar/).textContent).toMatch(/una versión más reciente se instala sola\.$/i);
    expect(card.queryAllByText(/la instala manualmente/).length > 0).toBe(shown);
  });

  it('says who can update where it shows no Update button', async () => {
    open('/settings', user);
    const card = within(await screen.findByRole('region', { name: 'Actualizaciones' }));
    await card.findByText(/está lista/);
    expect(card.queryAllByText('Solo un superadministrador, o el administrador de una instalación de un solo cliente, puede actualizar.').length > 0)
      .toBe(!shown);
  });

  it('the sidebar’s update card says how long it takes only to those who may update', async () => {
    open('/settings', user);
    const nav = within(screen.getByRole('navigation', { name: 'Principal' }));
    const card = await nav.findByRole('link', { name: /Actualización del servidor 0\.3\.8/ });
    expect(card.getAttribute('href')).toBe('/settings#updates');
    expect(card.textContent).toMatch(shown ? /Tarda unos 2 minutos en aplicarse\./ : /Un administrador puede aplicarla\./);
  });
});

describe('Settings → Updates follows a deploymentAdmin refresh', () => {
  // A second customer appears (or the user's role changes): the next GET /users/current says no, and the buttons go
  // without a new sign-in. A server before 0.3.8 sends no deploymentAdmin, which counts as no.
  it.each([
    ['the server says no', { deploymentAdmin: false }],
    ['the server sends no deploymentAdmin', { deploymentAdmin: undefined }],
  ])('%s', async (_, change) => {
    let current: AuthUser = ROLES.admin;
    open('/settings', ROLES.admin, (path, init) => (path.endsWith('/users/current') ? current : api(path, init)));
    const card = within(await screen.findByRole('region', { name: 'Actualizaciones' }));
    await card.findByRole('button', { name: /Actualizar servidor y consola/ });

    current = { ...ROLES.admin, ...change };
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(card.queryByRole('button', { name: /Actualizar servidor y consola/ })).toBeNull());
    expect(card.queryByRole('button', { name: 'Comprobar ahora' })).toBeNull();
    expect(card.getByRole('switch').getAttribute('aria-disabled')).toBe('true');
  });
});

const custom = (permissions: string[]): AuthUser => ({
  id: 40,
  login: 'custom',
  userRole: { id: 40, permissions: permissions.map((name) => ({ name })) },
});

// Pushing to devices queues app.install (AgentAdminResource, edit_devices); adding to a configuration is
// ApplicationResource POST /configurations (edit_applications), from a picker that ConfigurationResource GET /list
// fills, which checks no permission. Deploy offers the modes the role may use.
describe('Deploy offers only the modes the role may use', () => {
  it.each([
    ['edit_devices alone: push to devices', ['applications', 'edit_devices'], ['Enviar a dispositivos']],
    ['edit_applications alone: add to a configuration', ['applications', 'edit_applications'], ['Agregar a una configuración']],
    ['both', ['applications', 'edit_devices', 'edit_applications'], ['Enviar a dispositivos', 'Agregar a una configuración']],
  ])('%s', async (_, permissions, modes) => {
    open('/apps', custom(permissions));
    fireEvent.click(await main().findByRole('button', { name: 'Desplegar Scanner' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Desplegar Scanner' }));
    expect(dialog.getAllByRole('tab').map((t) => t.textContent)).toEqual(modes);
  });

  it('is not offered with neither', async () => {
    open('/apps', custom(['applications', 'configurations']));
    await main().findByText('com.acme.scanner');
    expect(main().queryByRole('button', { name: 'Desplegar Scanner' })).toBeNull();
  });

  // A role refresh (on tab focus) can take a mode away while the dialog is open.
  it.each([
    ['push to devices: Add to a configuration stays, its picker shown', ['applications', 'edit_applications'], ['Agregar a una configuración'], true],
    ['both: the dialog closes', ['applications'], [], false],
  ])('drops a mode a role refresh takes away, %s', async (_, after, modes, open_) => {
    let current = custom(['applications', 'edit_devices', 'edit_applications']);
    stubApi((path, init) => (path.endsWith('/users/current') ? current : api(path, init)));
    renderInConsole(<AppRoutes />, { path: '/apps', user: current });
    fireEvent.click(await main().findByRole('button', { name: 'Desplegar Scanner' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Desplegar Scanner' }));
    expect(dialog.getByRole('tab', { name: 'Enviar a dispositivos' }).getAttribute('aria-selected')).toBe('true');

    current = custom(after);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    if (!open_) {
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Desplegar Scanner' })).toBeNull());
      return;
    }
    await waitFor(() => expect(dialog.getAllByRole('tab').map((t) => t.textContent)).toEqual(modes));
    expect(dialog.getByRole('tab', { name: 'Agregar a una configuración' }).getAttribute('aria-selected')).toBe('true');
    expect(dialog.queryByRole('list', { name: 'Dispositivos' })).toBeNull();
    expect(dialog.getByRole('combobox')).toBeTruthy();
  });

  it('fills the configuration picker from GET /list, for a role without configurations', async () => {
    // /search refuses this role (configurations), so the server answers it with no list.
    open('/apps', custom(['applications', 'edit_applications']), (path, init) =>
      new URL(path, 'http://console').pathname.endsWith('/configurations/search') ? null : api(path, init),
    );
    fireEvent.click(await main().findByRole('button', { name: 'Desplegar Scanner' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Desplegar Scanner' }));
    // The picker's options show once it opens (ui/Input Select).
    fireEvent.click(await dialog.findByRole('combobox'));
    expect(await screen.findByRole('option', { name: 'Warehouse' })).toBeTruthy();
  });
});

// ConfigurationResource: creating (PUT with no id) needs add_config; copying (PUT /copy) and deleting (DELETE /{id})
// need copy_config; saving an existing one needs only configurations, which the page itself needs.
describe.each([
  { role: 'User', user: ROLES.user, add: false, copy: true },
  { role: 'Admin', user: ROLES.admin, add: true, copy: true },
  { role: 'configurations alone', user: custom(['configurations', 'applications']), add: false, copy: false },
])('Configurations as $role (add_config: $add, copy_config: $copy)', ({ user, add, copy }) => {
  const has = (found: unknown[], expected: boolean) => expect(found.length > 0).toBe(expected);

  it('the list: New configuration, and each row’s Duplicate and Delete', async () => {
    open('/configurations', user);
    await main().findByRole('link', { name: 'Warehouse' });
    // "New configuration" when there are templates to choose from (its chooser), else it creates directly.
    has(main().queryAllByRole('button', { name: /^Nueva configuración(…)?$/ }), add);
    // Edit and Duplicate are the card's buttons; its "…" holds only Delete, and is gone without copy_config.
    const card = within(main().getByRole('article', { name: 'Warehouse' }));
    has(card.queryAllByRole('button', { name: 'Duplicar' }), copy);
    has(card.queryAllByRole('button', { name: 'Más para Warehouse' }), copy);
    if (copy) {
      fireEvent.click(card.getByRole('button', { name: 'Más para Warehouse' }));
      const items = within(await screen.findByRole('menu')).getAllByRole('menuitem').map((m) => m.textContent);
      expect(items).toEqual(['Eliminar']);
    }
    await settled();
  });

  it('the editor: Duplicate and Delete', async () => {
    open('/configurations/3', user);
    await main().findByRole('heading', { name: 'Warehouse' });
    has(main().queryAllByRole('button', { name: 'Duplicar' }), copy);
    has(main().queryAllByRole('button', { name: 'Eliminar' }), copy);
  });

  // A new configuration, blank or from a template (?from=), saves with PUT and no id, which needs add_config.
  // Duplicate (PUT /copy) has no route: it opens the copy the server made.
  it.each(['/configurations/new', '/configurations/new?from=3'])('%s: the editor, or no access', async (path) => {
    open(path, user);
    if (add) {
      expect(await main().findByRole('button', { name: 'Crear configuración' })).toBeTruthy();
    } else {
      expect(await main().findByText('No tienes acceso a esta página')).toBeTruthy();
      expect(main().queryByRole('button', { name: 'Crear configuración' })).toBeNull();
    }
  });
});

// Adding to the library is ApplicationResource PUT /android (edit_applications); uploading is FilesResource
// POST /web-ui-files and /bundle, then /update to host it (edit_files).
describe.each([
  { role: 'User', user: ROLES.user, add: true, upload: true },
  { role: 'edit_applications without edit_files', user: custom(['applications', 'edit_applications']), add: true, upload: false },
  { role: 'edit_files and edit_devices, without edit_applications', user: custom(['applications', 'edit_files', 'edit_devices']), add: false, upload: true },
])('Apps sources as $role (edit_applications: $add, edit_files: $upload)', ({ user, add, upload }) => {
  const has = (found: unknown[], expected: boolean) => expect(found.length > 0).toBe(expected);

  it('F-Droid: Add to library', async () => {
    open('/apps?source=fdroid', user);
    await main().findByText('org.example.maps');
    has(main().queryAllByRole('button', { name: 'Agregar a la biblioteca: Maps' }), add);
  });

  it('Custom APK: the upload and Add to library', async () => {
    open('/apps?source=custom', user);
    await main().findByRole('heading', { name: 'Agrega tu propia aplicación' });
    has(main().queryAllByRole('button', { name: 'Elegir un archivo' }), upload);
    has(main().queryAllByRole('button', { name: 'Agregar a la biblioteca' }), add);
  });
});

// A source tab shows when the role can do something there that reaches the library or devices: Custom APK and
// F-Droid add to the library or deploy. An upload alone does neither, so edit_files alone gets no Custom APK tab.
// A link to a hidden one opens the Library.
describe.each([
  { role: 'Observer', user: ROLES.observer, tabs: ['Biblioteca'] },
  { role: 'edit_files alone', user: custom(['applications', 'edit_files']), tabs: ['Biblioteca'] },
  { role: 'edit_devices alone', user: custom(['applications', 'edit_devices']), tabs: ['Biblioteca', 'APK personalizado', 'F-Droid'] },
  { role: 'edit_applications alone', user: custom(['applications', 'edit_applications']), tabs: ['Biblioteca', 'APK personalizado', 'F-Droid'] },
])('Apps source tabs as $role', ({ user, tabs }) => {
  const tabBar = () => within(main().getByRole('navigation', { name: 'Origen de la aplicación' }));

  it.each(['/apps', '/apps?source=custom', '/apps?source=fdroid'])('%s', async (path) => {
    open(path, user);
    await main().findByRole('navigation', { name: 'Origen de la aplicación' });
    expect(tabBar().getAllByRole('link').map((t) => t.textContent?.replace(/\d+$/, ''))).toEqual(tabs);
    const source = new URLSearchParams(path.split('?')[1]).get('source');
    const label = source === 'custom' ? 'APK personalizado' : source === 'fdroid' ? 'F-Droid' : 'Biblioteca';
    const current = tabs.includes(label) ? label : 'Biblioteca';
    expect(tabBar().getByRole('link', { current: 'page' }).textContent).toMatch(new RegExp(`^${current}`));
    if (current === 'Biblioteca') await main().findByText('com.acme.scanner');
  });

  it('the empty library links only to the tabs shown', async () => {
    open('/apps', user, (path, init) => (new URL(path, 'http://console').pathname.endsWith('/applications/search') ? [] : api(path, init)));
    await main().findByText('Aún no hay aplicaciones en la biblioteca');
    expect(main().queryAllByRole('link', { name: 'Agregar tu propia aplicación' }).length > 0).toBe(tabs.includes('APK personalizado'));
    expect(main().queryAllByRole('link', { name: 'Explorar F-Droid' }).length > 0).toBe(tabs.includes('F-Droid'));
    if (!tabs.includes('APK personalizado')) expect(main().queryByText(/Sube un APK/)).toBeNull();
    if (!tabs.includes('F-Droid')) expect(main().queryByText(/de F-Droid/)).toBeNull();
    // Deploy goes with the F-Droid tab in these roles: the empty library speaks of deploying only to one that can.
    const empty = within(main().getByText('Aún no hay aplicaciones en la biblioteca').parentElement!);
    expect(empty.queryAllByText(/desplegar directamente en dispositivos/).length > 0).toBe(tabs.includes('F-Droid'));
  });
});

// RolloutResource refuses creating, promoting and cancelling a rollout to a user limited to some device groups
// (canReachWholeFleet), edit_devices or not.
it('Settings: a user limited to some device groups gets the rollout without its buttons', async () => {
  open('/settings', { ...ROLES.admin, allDevicesAvailable: false });
  await main().findByText(/Actualizando el agente a/);
  expect(main().queryByRole('button', { name: 'Cancelar despliegue' })).toBeNull();
  expect(main().queryByRole('button', { name: 'Promover a todos los demás' })).toBeNull();
  expect(main().getByRole('link', { name: 'Inscribir un dispositivo' })).toBeTruthy();
});

describe('renaming follows edit_device_desc alone', () => {
  it.each([
    ['edit_device_desc without edit_devices', ['edit_device_desc'], true, false],
    ['edit_devices without edit_device_desc', ['edit_devices'], false, true],
  ])('%s', async (_, permissions, rename, actions) => {
    open('/devices/WH-1', custom(permissions));
    await within(await screen.findByRole('tabpanel')).findByRole('button', { name: 'Ver toda la actividad' });
    expect(screen.queryAllByRole('button', { name: /Cambiar nombre del dispositivo/ }).length > 0).toBe(rename);
    expect(screen.queryAllByRole('toolbar', { name: 'Acciones rápidas' }).length > 0).toBe(actions);
  });
});

describe('the Overview with no device enrolled', () => {
  const empty = (path: string, init?: RequestInit): unknown =>
    new URL(path, 'http://console').pathname.endsWith('/devices/search')
      ? { devices: { items: [], totalItemsCount: 0 }, configurations: {} }
      : api(path, init);

  it.each([
    { role: 'Admin', user: ROLES.admin, firstRun: true },
    { role: 'User', user: ROLES.user, firstRun: true },
    { role: 'Observer', user: ROLES.observer, firstRun: false },
    { role: 'User scoped to some devices', user: { ...ROLES.user, allDevicesAvailable: false }, firstRun: false },
  ])('$role: the first-run steps only for a role that may enroll and sees the whole fleet', async ({ user, firstRun }) => {
    open('/', user, empty);
    await main().findAllByText('Aún no hay dispositivos');
    expect(main().queryAllByRole('heading', { name: 'Inscribe tu primer dispositivo' }).length > 0).toBe(firstRun);
  });
});
