// The lines under a configuration, and the count the Delete dialog warns with. Wiped devices sit outside total, but the
// server's delete rule counts them.
import { describe, expect, it } from 'vitest';
import type { ConfigSyncSummary } from '../../api/configSync';
import { devicesBlockingDelete, syncLine, usedByLine, wipedOnly, wipedOnlyLine } from './sync';

const row = (extra: Partial<ConfigSyncSummary> = {}): ConfigSyncSummary => ({
  configurationId: 3,
  total: 0,
  inSync: 0,
  outOfSync: 0,
  unsupported: 0,
  neverSeen: 0,
  ...extra,
});

describe('a configuration with only wiped devices', () => {
  it('says so instead of "Ningún dispositivo lo usa todavía"', () => {
    expect(syncLine(row({ wiped: 1 }), false)).toEqual({ segments: [], text: 'Usado solo por 1 dispositivo borrado', tone: 'idle' });
    expect(syncLine(row({ wiped: 2 }), false).text).toBe('Usado solo por 2 dispositivos borrados');
  });

  it('says so even when the rest of the page could not be checked', () => {
    expect(syncLine(row({ wiped: 1 }), true).text).toBe('Usado solo por 1 dispositivo borrado');
  });

  it('has no "Used by" line, so the editor falls to the wiped one', () => {
    expect(usedByLine(row({ wiped: 1 }))).toBeNull();
    expect(wipedOnly(row({ wiped: 1 }))).toBe(1);
    expect(wipedOnlyLine(row({ wiped: 1 }))).toBe('Usado solo por 1 dispositivo borrado');
  });
});

describe('a configuration with live devices', () => {
  const s = row({ total: 2, inSync: 2, wiped: 1 });

  it('reads as its live devices, wiped ones aside', () => {
    expect(syncLine(s, false).text).toBe('Los 2 en sincronización');
    expect(usedByLine(s)).toEqual({ count: 2, rest: ', ambos en sincronización.' });
    expect(wipedOnly(s)).toBe(0);
    expect(wipedOnlyLine(s)).toBeNull();
  });
});

describe('an unused configuration, and an older server that sends no wiped count', () => {
  it('still reads as unused', () => {
    expect(syncLine(row(), false).text).toBe('Ningún dispositivo lo usa todavía');
    expect(syncLine(row({ wiped: 0 }), false).text).toBe('Ningún dispositivo lo usa todavía');
    expect(syncLine(undefined, false).text).toBe('Ningún dispositivo lo usa todavía');
    expect(syncLine(undefined, true).text).toBe('Estado de sincronización no disponible');
    expect(wipedOnlyLine(row())).toBeNull();
    expect(wipedOnlyLine(undefined)).toBeNull();
  });
});

describe('devicesBlockingDelete', () => {
  it('counts what the server counts: live and wiped', () => {
    expect(devicesBlockingDelete(row({ wiped: 1 }))).toBe(1);
    expect(devicesBlockingDelete(row({ total: 2, inSync: 2, wiped: 1 }))).toBe(3);
  });

  it('is the total on an older server, and unknown with no row', () => {
    expect(devicesBlockingDelete(row({ total: 2, inSync: 2 }))).toBe(2);
    expect(devicesBlockingDelete(row())).toBe(0);
    expect(devicesBlockingDelete(undefined)).toBeUndefined();
  });
});
