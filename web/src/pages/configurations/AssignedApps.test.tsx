// The configuration editor's assigned apps with search, the On devices filter and sort: what they show, and that the
// edits made through them, the changed count, Discard and the save are the same as without them. Rendered through the
// real routes against a stubbed API.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { chooseOption, selectValue } from '../../test/select';
import { describe, expect, it, vi } from 'vitest';
import type { ConfigApp } from '../../api/configurations';
import { AppRoutes } from '../../App';
import { renderInConsole } from '../../test/console';
import { APP_CONTROLS_THRESHOLD } from './AssignedApps';


/** [id, name, pkg, action] — 6 Install, 2 Do not install, 2 Remove; stored in this (unsorted) order. */
const TEN: Array<[number, string, string, number]> = [
  [1, 'Chrome', 'com.android.chrome', 1],
  [2, 'Zebra DataWedge', 'com.symbol.datawedge', 1],
  [3, 'Field Ops', 'com.acme.fieldops', 1],
  [4, 'Microsoft Teams', 'com.microsoft.teams', 0],
  [5, 'Signage Player', 'com.acme.signage', 1],
  [6, 'Barcode Reader', 'org.scan.barcode', 2],
  [7, 'Maps', 'com.google.android.apps.maps', 1],
  [8, 'Camera', 'com.acme.camera', 0],
  [9, 'Notes', 'com.acme.notes', 1],
  [10, 'Wallet', 'com.acme.wallet', 2],
];

const assigned = (list = TEN): ConfigApp[] =>
  list.map(([id, name, pkg, action]) => ({ id, name, pkg, version: '1.0', action, showIcon: true, usedVersionId: 100 + id, remove: false }));

/** Configuration 7 with `apps` assigned, and one more app in the library (Agenda) to add. */
function open(apps = assigned(), configuration: Record<string, unknown> = {}) {
  const puts: Record<string, unknown>[] = [];
  const answer = (path: string, init?: RequestInit): unknown => {
    const p = new URL(path, 'http://console').pathname.replace('/rest', '');
    if (p === '/private/configurations' && init?.method === 'PUT') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      puts.push(body);
      return body;
    }
    if (p === '/private/configurations/7') return { id: 7, name: 'Warehouse', kioskMode: false, extensions: {}, ...configuration };
    if (p === '/private/configurations/applications/7') return apps.map((a) => ({ ...a, selected: true }));
    if (p.startsWith('/private/applications/search')) {
      return [{ id: 11, name: 'Agenda', pkg: 'com.acme.agenda', version: '2.0', type: 'app', latestVersion: 111 }];
    }
    if (p === '/private/agent/v1/configurations/syncSummary') {
      return [{ configurationId: 7, total: 0, inSync: 0, outOfSync: 0, unsupported: 0, neverSeen: 0 }];
    }
    return null;
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const out = answer(String(input), init);
      return new Response(JSON.stringify({ status: 'OK', message: null, data: out ?? null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  renderInConsole(<AppRoutes />, { path: '/configurations/7' });
  return { puts };
}

const table = () => document.querySelector<HTMLTableElement>('.v2-cfged-apps table')!;
/** The app names in the table, in order. */
const names = () => [...table().querySelectorAll('.v2-cfged-app__name')].map((n) => n.firstChild?.textContent);
const search = () => screen.getByRole<HTMLInputElement>('searchbox', { name: 'Buscar aplicaciones asignadas' });
const filter = () => screen.getByRole('radiogroup', { name: 'En dispositivos' });
const pick = (name: RegExp) => fireEvent.click(within(filter()).getByRole('radio', { name }));
const sortBy = (label: string) => chooseOption(screen.getByRole('combobox', { name: 'Ordenar' }), label);
const actionOf = (name: string) => screen.getByRole('combobox', { name: `Qué sucede con ${name}` });
const saveBar = () => screen.queryByRole('region', { name: 'Cambios sin guardar' });
const live = () => document.querySelector('.v2-cfged-appsbar [aria-live="polite"]')!;
const loaded = () => screen.findByRole('combobox', { name: 'Qué sucede con Chrome' });

async function save() {
  const button = within(saveBar()!).getByRole<HTMLButtonElement>('button', { name: 'Guardar y aplicar' });
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
}

describe('assigned apps: search, filter and sort', () => {
  it('keeps an app permission disclosure inside that app’s table row', async () => {
    const chrome = assigned(TEN.slice(0, 1));
    chrome[0].requestedPermissions = 'android.permission.CAMERA';
    open(chrome);
    await loaded();

    const row = screen.getByText('Chrome', { selector: '.v2-cfged-app__name' }).closest('tr')!;
    expect(table().tBodies[0].rows).toHaveLength(1);
    expect(row.querySelector('.v2-cfged-app__text .v2-cfged-permission-app')).toBeTruthy();
    expect(within(row).getByText('Permisos · 1 disponible')).toBeTruthy();

    fireEvent.click(within(row).getByText('Permisos · 1 disponible'));
    expect(within(row).getByText('Cámara')).toBeTruthy();
    expect(table().tBodies[0].rows).toHaveLength(1);
  });

  it('setting a permission back to what it was leaves no unsaved change', async () => {
    const chrome = assigned(TEN.slice(0, 1));
    chrome[0].requestedPermissions = 'android.permission.CAMERA,android.permission.RECORD_AUDIO';
    open(chrome, {
      managedAppPermissions: [
        { applicationId: 1, permission: 'android.permission.CAMERA', state: 'deny' },
        { applicationId: 1, permission: 'android.permission.RECORD_AUDIO', state: 'grant' },
      ],
    });
    await loaded();
    const row = screen.getByText('Chrome', { selector: '.v2-cfged-app__name' }).closest('tr')!;
    const camera = within(row).getByRole('combobox', { name: /Cámara/ });
    chooseOption(camera, { value: 'default' });
    expect(saveBar()?.textContent).toContain('1 cambio sin guardar');
    // Deny again: the rule is back, now after RECORD_AUDIO in the list.
    chooseOption(camera, { value: 'deny' });
    await waitFor(() => expect(saveBar()).toBeNull());
  });

  it('drops permission rules when an app is removed or no longer installed', async () => {
    const chrome = assigned(TEN.slice(0, 1));
    const rule = { applicationId: 1, permission: 'android.permission.CAMERA', state: 'deny' };
    const first = open(chrome, { managedAppPermissions: [rule] });
    await loaded();
    chooseOption(actionOf('Chrome'), { value: '0' });
    await save();
    await waitFor(() => expect(first.puts).toHaveLength(1));
    expect(first.puts[0].managedAppPermissions).toEqual([]);
    cleanup();

    const second = open(chrome, { managedAppPermissions: [rule] });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Chrome' }));
    await save();
    await waitFor(() => expect(second.puts).toHaveLength(1));
    expect(second.puts[0].managedAppPermissions).toEqual([]);
  });

  it('shows no controls for a list of the threshold or fewer, in stored order', async () => {
    open(assigned(TEN.slice(0, APP_CONTROLS_THRESHOLD)));
    await loaded();
    expect(screen.queryByRole('searchbox', { name: 'Buscar aplicaciones asignadas' })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'En dispositivos' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Ordenar' })).toBeNull();
    expect(names()).toEqual(TEN.slice(0, APP_CONTROLS_THRESHOLD).map((a) => a[1]));
  });

  it('shows them one app past it; the list sorts by name', async () => {
    open(assigned(TEN.slice(0, APP_CONTROLS_THRESHOLD + 1)));
    await loaded();
    expect(search()).toBeTruthy();
    expect(names()).toEqual(['Barcode Reader', 'Camera', 'Chrome', 'Field Ops', 'Maps', 'Microsoft Teams', 'Notes', 'Signage Player', 'Zebra DataWedge']);
  });

  it('searches name and package, trimmed and in any case, and says how many show', async () => {
    open();
    await loaded();
    expect(live().textContent).toBe('');
    fireEvent.change(search(), { target: { value: '  CHROME ' } });
    expect(names()).toEqual(['Chrome']);
    expect(live().textContent).toBe('Mostrando 1 de 10 aplicaciones');
    // Name or package, not text that runs across both.
    fireEvent.change(search(), { target: { value: 'chrome com' } });
    expect(names()).toEqual([]);
    fireEvent.change(search(), { target: { value: 'com.acme.' } });
    expect(names()).toEqual(['Camera', 'Field Ops', 'Notes', 'Signage Player', 'Wallet']);
    fireEvent.change(search(), { target: { value: '' } });
    expect(names()).toHaveLength(10);
    expect(live().textContent).toBe('');
  });

  it('filters by what happens on devices, each segment with its count', async () => {
    open();
    await loaded();
    const radios = within(filter()).getAllByRole('radio').map((r) => r.textContent);
    expect(radios).toEqual(['Todas 10', 'Instalar 6', 'No instalar 2', 'Eliminar 2']);
    pick(/^Eliminar/);
    expect(names()).toEqual(['Barcode Reader', 'Wallet']);
    expect(live().textContent).toBe('Mostrando 2 de 10 aplicaciones');
    pick(/^No instalar/);
    expect(names()).toEqual(['Camera', 'Microsoft Teams']);
    // Search and filter together.
    fireEvent.change(search(), { target: { value: 'teams' } });
    expect(names()).toEqual(['Microsoft Teams']);
  });

  it('sorts by name, package and what happens on devices', async () => {
    open();
    await loaded();
    sortBy('Paquete');
    expect(names()).toEqual([
      'Camera', 'Field Ops', 'Notes', 'Signage Player', 'Wallet', 'Chrome', 'Maps', 'Microsoft Teams', 'Zebra DataWedge', 'Barcode Reader',
    ]);
    sortBy('En dispositivos');
    expect(names()).toEqual([
      'Chrome', 'Field Ops', 'Maps', 'Notes', 'Signage Player', 'Zebra DataWedge', 'Camera', 'Microsoft Teams', 'Barcode Reader', 'Wallet',
    ]);
    sortBy('Nombre');
    expect(names()[0]).toBe('Barcode Reader');
  });

  it('keeps a row edited to a state the filter hides until the filter changes, and keeps the edit', async () => {
    open();
    await loaded();
    pick(/^Instalar/);
    expect(names()).toHaveLength(6);
    chooseOption(actionOf('Chrome'), { value: '2' });
    // Still there, with its new state; the counts follow the edit.
    expect(names()).toContain('Chrome');
    expect(selectValue(actionOf('Chrome'))).toBe('2');
    expect(within(filter()).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Todas 10', 'Instalar 5', 'No instalar 2', 'Eliminar 3']);
    expect(saveBar()?.textContent).toContain('1 cambio sin guardar');
    // A new view files it by its new state.
    pick(/^Eliminar/);
    expect(names()).toEqual(['Barcode Reader', 'Chrome', 'Wallet']);
    pick(/^Instalar/);
    expect(names()).not.toContain('Chrome');
    // The edit is still there under All.
    pick(/^Todas/);
    expect(selectValue(actionOf('Chrome'))).toBe('2');
    expect(saveBar()?.textContent).toContain('1 cambio sin guardar');
  });

  it('keeps a row in place when sorted by state and edited', async () => {
    open();
    await loaded();
    sortBy('En dispositivos');
    chooseOption(actionOf('Chrome'), { value: '2' });
    expect(names()[0]).toBe('Chrome');
    sortBy('Nombre');
    sortBy('En dispositivos');
    expect(names().slice(-3)).toEqual(['Barcode Reader', 'Chrome', 'Wallet']);
  });

  it('shows an app added under a filter that hides it, and files it by its state once the view changes', async () => {
    open();
    await loaded();
    pick(/^Eliminar/);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar aplicaciones' }));
    const dialog = await screen.findByRole('dialog', { name: 'Agregar aplicaciones' });
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: /Agenda/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Agregar 1' }));
    await waitFor(() => expect(names()).toEqual(['Agenda', 'Barcode Reader', 'Wallet']));
    pick(/^Instalar/);
    expect(names()).toContain('Agenda');
  });

  it('says when nothing matches, and Clear shows every app again', async () => {
    open();
    await loaded();
    pick(/^Eliminar/);
    fireEvent.change(search(), { target: { value: 'chrome' } });
    expect(screen.getByText('No hay aplicaciones que coincidan')).toBeTruthy();
    expect(live().textContent).toBe('Mostrando 0 de 10 aplicaciones');
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(names()).toHaveLength(10);
    expect(search().value).toBe('');
    expect(within(filter()).getByRole('radio', { name: /^Todas/ }).getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(search());
  });

  it('Discard under a filter restores every app, files them by their restored state and leaves no change', async () => {
    open();
    await loaded();
    pick(/^Instalar/);
    chooseOption(actionOf('Chrome'), { value: '0' });
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Maps' }));
    // A new view files Chrome under Do not install: Install no longer shows it.
    pick(/^Eliminar/);
    pick(/^Instalar/);
    expect(names()).not.toContain('Chrome');
    expect(saveBar()?.textContent).toContain('1 cambio sin guardar');
    fireEvent.click(within(saveBar()!).getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(saveBar()).toBeNull());
    expect(names()).toEqual(['Chrome', 'Field Ops', 'Maps', 'Notes', 'Signage Player', 'Zebra DataWedge']);
    expect(selectValue(actionOf('Chrome'))).toBe('1');
  });

  it('starts the view again when the list drops to the threshold and grows past it', async () => {
    open(assigned(TEN.slice(0, APP_CONTROLS_THRESHOLD + 1)));
    await loaded();
    pick(/^Eliminar/);
    fireEvent.change(search(), { target: { value: 'barcode' } });
    expect(names()).toEqual(['Barcode Reader']);
    // Down to the threshold: no controls, every app in stored order.
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Barcode Reader' }));
    expect(screen.queryByRole('radiogroup', { name: 'En dispositivos' })).toBeNull();
    expect(names()).toHaveLength(APP_CONTROLS_THRESHOLD);
    chooseOption(actionOf('Microsoft Teams'), { value: '2' });
    // Past it again: no search or filter left from before, and the filter sees the state changed meanwhile.
    fireEvent.click(screen.getByRole('button', { name: 'Agregar aplicaciones' }));
    const dialog = await screen.findByRole('dialog', { name: 'Agregar aplicaciones' });
    fireEvent.click(await within(dialog).findByRole('checkbox', { name: /Agenda/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Agregar 1' }));
    await waitFor(() => expect(screen.queryByRole('radiogroup', { name: 'En dispositivos' })).toBeTruthy());
    expect(search().value).toBe('');
    expect(within(filter()).getByRole('radio', { name: /^Todas/ }).getAttribute('aria-checked')).toBe('true');
    expect(names()).toHaveLength(APP_CONTROLS_THRESHOLD + 1);
    pick(/^Eliminar/);
    expect(names()).toEqual(['Microsoft Teams']);
  });

  it('a repeated value is no change of view: an edited row stays', async () => {
    open();
    await loaded();
    pick(/^Instalar/);
    chooseOption(actionOf('Chrome'), { value: '2' });
    // Sort is already Name; Segmented reports its focused option again on Home/End (here: Install).
    sortBy('Nombre');
    expect(names()).toContain('Chrome');
    pick(/^No instalar/);
    pick(/^Instalar/);
    expect(names()).not.toContain('Chrome');
  });

  it('saves every assigned app, with the edits, whatever the search and filter show', async () => {
    const plain = open();
    await loaded();
    chooseOption(actionOf('Wallet'), { value: '1' });
    await save();
    await waitFor(() => expect(plain.puts).toHaveLength(1));
    expect((plain.puts[0].applications as ConfigApp[]).length).toBe(10);
    cleanup();

    const filtered = open();
    await loaded();
    pick(/^Eliminar/);
    fireEvent.change(search(), { target: { value: 'wallet' } });
    chooseOption(actionOf('Wallet'), { value: '1' });
    expect(names()).toEqual(['Wallet']);
    await save();
    await waitFor(() => expect(filtered.puts).toHaveLength(1));
    expect(filtered.puts[0]).toEqual(plain.puts[0]);
  });
});
