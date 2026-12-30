import { describe, expect, it } from 'vitest';
import { ApiError } from './client';
import { BULK_DELETE_PARTIAL, bulkDeletePartial, bulkErrorText, deviceDisplayId } from './devices';

describe('deviceDisplayId', () => {
  it('shows the IMEI where the assigned device id goes, and falls back to the id without one', () => {
    expect(deviceDisplayId({ number: 'a948d20d-7230-44e3-b429-1dd1dbfd601f', imei: ' 356789012345678 ' })).toBe(
      '356789012345678',
    );
    expect(deviceDisplayId({ number: 'a948d20d-7230-44e3-b429-1dd1dbfd601f' })).toBe(
      'a948d20d-7230-44e3-b429-1dd1dbfd601f',
    );
    expect(deviceDisplayId({ number: 'a948d20d-7230-44e3-b429-1dd1dbfd601f', imei: '  ' })).toBe(
      'a948d20d-7230-44e3-b429-1dd1dbfd601f',
    );
  });
});

describe('bulkDeletePartial', () => {
  it('lists what a partial bulk delete deleted and left', () => {
    const e = new ApiError(BULK_DELETE_PARTIAL, 'ERROR', 200, { deleted: [1, 2, 3], notDeleted: [4] });
    expect(bulkDeletePartial(e)).toEqual({ deleted: [1, 2, 3], notDeleted: [4] });
  });

  it('is null for any other failure', () => {
    expect(bulkDeletePartial(new ApiError('error.permission.denied', 'ERROR', 200))).toBeNull();
    expect(bulkDeletePartial(new Error(BULK_DELETE_PARTIAL))).toBeNull();
    expect(bulkDeletePartial(undefined)).toBeNull();
  });

  it('copes with a missing list', () => {
    expect(bulkDeletePartial(new ApiError(BULK_DELETE_PARTIAL, 'ERROR', 200))).toEqual({ deleted: [], notDeleted: [] });
  });
});

describe('bulkErrorText', () => {
  it('words the server keys a bulk change can answer', () => {
    expect(bulkErrorText(new ApiError('error.permission.denied', 'ERROR', 200))).toBe(
      'No puedes cambiar uno o más de estos dispositivos, así que no se realizó ningún cambio.',
    );
  });

  it('names the configuration as a cause when the change is to a configuration', () => {
    expect(bulkErrorText(new ApiError('error.permission.denied', 'ERROR', 200), 'configuration')).toBe(
      'No puedes cambiar uno o más de estos dispositivos ni usar esta configuración, así que no se realizó ningún cambio.',
    );
    expect(bulkErrorText(new ApiError('error.device.configuration.required', 'ERROR', 200), 'configuration')).toBe(
      'Elige una configuración a la cual mover los dispositivos.',
    );
  });

  it('passes other messages through', () => {
    expect(bulkErrorText(new Error('Network down'))).toBe('Network down');
    expect(bulkErrorText(undefined)).toBe('');
  });
});
