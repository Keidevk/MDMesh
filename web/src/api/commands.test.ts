import { describe, expect, it } from 'vitest';
import { ApiError } from './client';
import { commandErrorText, isBulkForbidden } from './commands';

describe('isBulkForbidden', () => {
  it('refuses what the server refuses in bulk, in any case', () => {
    for (const type of ['device.wipe', 'device.unenroll', 'device.passcodeReset', 'app.uninstall', ' App.Uninstall ', 'app.setHidden']) {
      expect(isBulkForbidden(type)).toBe(true);
    }
  });

  it('lets the bulk actions through', () => {
    for (const type of ['device.lock', 'device.reboot', 'kiosk.enter', 'kiosk.exit', 'app.install', 'apps.scan']) {
      expect(isBulkForbidden(type)).toBe(false);
    }
  });
});

describe('commandErrorText', () => {
  it('says why a wiped device takes no command', () => {
    expect(commandErrorText(new ApiError('error.agent.command.wiped', 'ERROR', 200))).toBe(
      'El dispositivo fue borrado, así que no acepta más comandos.',
    );
  });

  it('says why an unenrolled device takes no command', () => {
    expect(commandErrorText(new ApiError('error.agent.command.unenrolled', 'ERROR', 200))).toBe(
      'El dispositivo está desvinculado, así que no acepta más comandos.',
    );
  });

  it('says what each refusal means in plain words', () => {
    const text = (key: string) => commandErrorText(new ApiError(key, 'ERROR', 200));
    expect(text('error.agent.command.noConfiguration')).toBe(
      'El dispositivo no tiene configuración, así que no hay un kiosco configurado al cual volver.',
    );
    expect(text('error.agent.command.serverOwned')).toBe(
      'El servidor envía la configuración por sí mismo. Usa «Reintentar aplicar» en la página del dispositivo.',
    );
    expect(text('error.agent.command.bulkForbidden')).toBe(
      'Borrar, desvincular, restablecer el código de acceso y desinstalar aplicaciones solo se envían desde la página del dispositivo.',
    );
    expect(text('error.agent.device.unknown')).toBe('El servidor no tiene ningún dispositivo con este número. Puede que se haya eliminado.');
  });

  it('passes other messages through', () => {
    expect(commandErrorText(new Error('Network error'))).toBe('Network error');
    expect(commandErrorText('nope')).toBe('');
  });
});
