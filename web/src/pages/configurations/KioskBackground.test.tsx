// The kiosk background image in the console: the editor's viewer (what is set) and the device page's line, and that
// they are free of axe violations.
import { fireEvent, render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KioskBackgroundImageInfo } from '../../api/configurations';
import { DeviceKioskBackground, KioskBackgroundField, hostedPath } from './KioskBackground';

const INFO: KioskBackgroundImageInfo = {
  fileId: 42,
  url: 'https://mdm.example/files/acme/kiosk-0123456789ab-beach.jpg',
  name: 'beach.jpg',
  format: 'JPEG',
  width: 3840,
  height: 2160,
  orientation: 1,
  size: 2_400_000,
  sha256: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  uploadTime: Date.UTC(2026, 10, 11, 9, 30),
  hasMetadata: true,
};


async function violations(): Promise<string[]> {
  const res = await axe.run(document.body, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: { 'color-contrast': { enabled: false } },
  });
  return res.violations.map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
}


afterEach(() => {
  vi.unstubAllGlobals();
});

describe('hostedPath', () => {
  it('loads a hosted file from the console’s own origin', () => {
    expect(hostedPath('https://mdm.example/files/acme/a%20b.jpg')).toBe('/files/acme/a%20b.jpg');
    expect(hostedPath('/files/x.png')).toBe('/files/x.png');
  });
});

describe('KioskBackgroundField (viewer)', () => {
  const field = (props: Partial<Parameters<typeof KioskBackgroundField>[0]> = {}) => {
    const onFile = vi.fn();
    const onRemove = vi.fn();
    render(
      <div className="v2">
        <span id="lbl">Imagen de fondo</span>
        <KioskBackgroundField
          fileId={42}
          info={INFO}
          error={null}
          readOnly={false}
          uploading={false}
          onFile={onFile}
          onRemove={onRemove}
          labelId="lbl"
          {...props}
        />
      </div>,
    );
    return { onFile, onRemove };
  };

  it('shows the current image: thumbnail, name, size, upload date and short hash', async () => {
    field();
    const img = screen.getByRole<HTMLImageElement>('img', { name: /Fondo actual del kiosco: beach\.jpg, 3840 × 2160 píxeles/ });
    expect(img.getAttribute('src')).toBe('/files/acme/kiosk-0123456789ab-beach.jpg');
    expect(screen.getByText('beach.jpg')).toBeTruthy();
    expect(screen.getByText('3840 × 2160 px · 2 MB · JPEG')).toBeTruthy();
    expect(screen.getByText('0123456789ab').getAttribute('title')).toBe(INFO.sha256);
    expect(screen.getByText(/2026/)).toBeTruthy();
    expect(screen.getByText(/datos de ubicación y cámara se eliminan al guardar/)).toBeTruthy();
    expect(await violations()).toEqual([]);
  });

  it('replaces and removes', () => {
    const { onFile, onRemove } = field();
    const group = screen.getByRole('group', { name: 'Imagen de fondo' });
    fireEvent.click(within(group).getByRole('button', { name: 'Eliminar' }));
    expect(onRemove).toHaveBeenCalledOnce();
    expect(within(group).getByRole('button', { name: 'Reemplazar imagen' })).toBeTruthy();
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(input.accept).toBe('image/png,image/jpeg,image/webp');
    const picked = new File(['x'], 'beach.jpg', { type: 'image/jpeg' });
    fireEvent.change(input, { target: { files: [picked] } });
    expect(onFile).toHaveBeenCalledWith(picked);
  });

  it('says why an image can’t be read', () => {
    field({ info: null, error: 'La imagen de fondo no es un archivo subido de esta cuenta.' });
    expect(screen.getByRole('alert').textContent).toMatch(/no es un archivo subido/);
  });

  it('without an image offers to choose one, and shows a legacy wallpaper URL as such', async () => {
    field({ fileId: null, info: null });
    expect(screen.getByText(/Sin imagen: el kiosco muestra su color de fondo/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Elegir imagen' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Eliminar' })).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it('shows a legacy wallpaper URL as such', () => {
    field({ fileId: null, info: null, legacyUrl: 'https://cdn.example/old.jpg' });
    expect(screen.getByText('https://cdn.example/old.jpg')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Eliminar' })).toBeTruthy();
  });

  it('shows a thumbnail again once the image is replaced, after one failed to load', () => {
    const view = (info: KioskBackgroundImageInfo) => (
      <KioskBackgroundField fileId={info.fileId} info={info} error={null} readOnly={false} uploading={false}
        onFile={() => undefined} onRemove={() => undefined} />
    );
    const { rerender } = render(view(INFO));
    fireEvent.error(screen.getByRole('img', { name: /Fondo actual del kiosco/ }));
    expect(screen.getByText('Vista previa no disponible')).toBeTruthy();
    const next = { ...INFO, fileId: 43, url: 'https://mdm.example/files/acme/kiosk-fedcba987654-dunes.jpg', name: 'dunes.jpg' };
    rerender(view(next));
    expect(screen.queryByText('Vista previa no disponible')).toBeNull();
    expect(screen.getByRole('img', { name: /Fondo actual del kiosco: dunes\.jpg/ }).getAttribute('src'))
      .toBe('/files/acme/kiosk-fedcba987654-dunes.jpg');
    // The one that failed still shows as failed when it comes back.
    rerender(view(INFO));
    expect(screen.getByText('Vista previa no disponible')).toBeTruthy();
  });

  it('shows the main account’s image a configuration copied from its template uses, without an alert', async () => {
    field({ info: { ...INFO, hasMetadata: false, fromAnotherAccount: true } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('img', { name: /Fondo actual del kiosco: beach\.jpg/ })).toBeTruthy();
    expect(screen.getByText(/cuenta principal/)).toBeTruthy();
    expect(screen.queryByText(/se eliminan al guardar/)).toBeNull();
    expect(await violations()).toEqual([]);
  });

  it('is read-only on a locked configuration', () => {
    field({ readOnly: true });
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Reemplazar imagen' }).disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Eliminar' }).disabled).toBe(true);
  });
});

describe('DeviceKioskBackground', () => {
  it('names the image the device’s configuration sets, and says what isn’t reported', async () => {
    render(
      <MemoryRouter>
        <main className="v2">
          <DeviceKioskBackground image={{ url: INFO.url, sha256: INFO.sha256 }} configurationId={7} configName="Lobby" />
        </main>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Fondo del kiosco' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Lobby' }).getAttribute('href')).toBe('/configurations/7');
    expect(screen.getByText('0123456789ab')).toBeTruthy();
    expect(screen.getByText(/Todavía no se informa/)).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Imagen de fondo del kiosco' }).getAttribute('src')).toBe('/files/acme/kiosk-0123456789ab-beach.jpg');
    expect(await violations()).toEqual([]);
  });

  it('shows the thumbnail of a new image after the previous one failed to load', () => {
    const card = (url: string) => (
      <MemoryRouter>
        <DeviceKioskBackground image={{ url, sha256: INFO.sha256 }} configurationId={7} configName="Lobby" />
      </MemoryRouter>
    );
    const { rerender } = render(card(INFO.url));
    fireEvent.error(screen.getByRole('img', { name: 'Imagen de fondo del kiosco' }));
    expect(screen.queryByRole('img', { name: 'Imagen de fondo del kiosco' })).toBeNull();
    rerender(card('https://mdm.example/files/acme/kiosk-fedcba987654-dunes.jpg'));
    expect(screen.getByRole('img', { name: 'Imagen de fondo del kiosco' }).getAttribute('src'))
      .toBe('/files/acme/kiosk-fedcba987654-dunes.jpg');
  });
});
