import { describe, expect, it } from 'vitest';
import type { UpdateStatus } from '../api/updates';
import {
  joinVersions,
  missedSecurity,
  missedSecurityLink,
  missedSecurityShort,
  missedSecurityText,
  updatesNavMeta,
} from './updateStatus';

const status = (over: Partial<UpdateStatus> = {}): UpdateStatus => ({
  current: '0.1.12',
  latest: '0.1.15',
  updateAvailable: true,
  verified: true,
  channel: 'stable',
  checkedAt: 0,
  error: null,
  apply: null,
  auto: false,
  apk: null,
  release: { notes: null, url: 'https://github.com/MDMesh-app/MDMesh/releases/tag/v0.1.15', publishedAt: null },
  missedSecurity: ['0.1.13'],
  ...over,
});

describe('missedSecurity', () => {
  it('reads the supervisor’s list while an update is on offer', () => {
    expect(missedSecurity(status())).toEqual(['0.1.13']);
    expect(missedSecurity(status({ missedSecurity: ['0.1.13', '0.1.14'] }))).toEqual(['0.1.13', '0.1.14']);
  });
  it('is empty with nothing on offer, from an older supervisor, or for anything but versions', () => {
    expect(missedSecurity(status({ updateAvailable: false }))).toEqual([]);
    expect(missedSecurity(status({ latest: null }))).toEqual([]);
    expect(missedSecurity(status({ missedSecurity: undefined }))).toEqual([]);
    expect(missedSecurity(status({ missedSecurity: [] }))).toEqual([]);
    expect(missedSecurity(status({ missedSecurity: 'x' as unknown as string[] }))).toEqual([]);
    expect(missedSecurity(status({ missedSecurity: ['<b>', 1, '0.1.13'] as unknown as string[] }))).toEqual(['0.1.13']);
    expect(missedSecurity(null)).toEqual([]);
  });
});

describe('copy', () => {
  it('joins one, two and three versions', () => {
    expect(joinVersions(['0.1.13'])).toBe('0.1.13');
    expect(joinVersions(['0.1.13', '0.1.14'])).toBe('0.1.13 y 0.1.14');
    expect(joinVersions(['0.1.12', '0.1.13', '0.1.14'])).toBe('0.1.12, 0.1.13 y 0.1.14');
  });
  it('words the sidebar and Overview line', () => {
    expect(missedSecurityShort(['0.1.13'])).toBe('Incluye correcciones de seguridad de 0.1.13 que le faltan a este servidor.');
    expect(missedSecurityShort(['0.1.13', '0.1.14'])).toBe(
      'Incluye correcciones de seguridad de 0.1.13 y 0.1.14 que le faltan a este servidor.',
    );
    expect(missedSecurityShort(['0.1.12', '0.1.13', '0.1.14'])).toBe(
      'Incluye correcciones de seguridad de 0.1.12, 0.1.13 y 0.1.14 que le faltan a este servidor.',
    );
  });
  it('words the Updates notice', () => {
    expect(missedSecurityText(['0.1.13'], '0.1.12', '0.1.15')).toBe(
      '0.1.13 corrigió problemas de seguridad que este servidor aún no tiene. Ejecuta 0.1.12 y actualizar a 0.1.15 incluye esas correcciones.',
    );
    expect(missedSecurityText(['0.1.13', '0.1.14'], '0.1.12', '0.1.15')).toBe(
      '0.1.13 y 0.1.14 corrigieron problemas de seguridad que este servidor aún no tiene. Ejecuta 0.1.12 y actualizar a 0.1.15 incluye esas correcciones.',
    );
  });
});

describe('missedSecurityLink', () => {
  const url = 'https://github.com/MDMesh-app/MDMesh/releases/tag/v0.1.15';
  it('links one missed release to its own page', () => {
    expect(missedSecurityLink(['0.1.13'], url)).toEqual({
      href: 'https://github.com/MDMesh-app/MDMesh/releases/tag/v0.1.13',
      label: 'Qué corrigió 0.1.13',
    });
  });
  it('links several to the releases list', () => {
    expect(missedSecurityLink(['0.1.13', '0.1.14'], url)).toEqual({
      href: 'https://github.com/MDMesh-app/MDMesh/releases',
      label: 'Notas de la versión',
    });
  });
  it('follows a fork’s repository', () => {
    expect(missedSecurityLink(['0.1.13'], 'https://github.com/acme/mdm/releases/tag/v0.1.15')?.href).toBe(
      'https://github.com/acme/mdm/releases/tag/v0.1.13',
    );
  });
  it('has no link without an https release page', () => {
    expect(missedSecurityLink(['0.1.13'], 'http://github.com/MDMesh-app/MDMesh/releases/tag/v0.1.15')).toBeNull();
    expect(missedSecurityLink(['0.1.13'], 'javascript:alert(1)')).toBeNull();
    expect(missedSecurityLink(['0.1.13'], 'https://github.com/MDMesh-app/MDMesh/pull/1')).toBeNull();
    // Only github.com, the host the supervisor's release feed (api.github.com) links to.
    expect(missedSecurityLink(['0.1.13'], 'https://evil.example/MDMesh-app/MDMesh/releases/tag/v0.1.15')).toBeNull();
    expect(missedSecurityLink(['0.1.13'], 'https://github.com.evil.example/a/b/releases/tag/v0.1.15')).toBeNull();
    expect(missedSecurityLink(['0.1.13'], 'https://u:p@github.com/a/b/releases/tag/v0.1.15')).toBeNull();
    expect(missedSecurityLink(['0.1.13'], 'https://github.com:8443/a/b/releases/tag/v0.1.15')).toBeNull();
    expect(missedSecurityLink(['0.1.13'], null)).toBeNull();
    expect(missedSecurityLink([], url)).toBeNull();
  });
});

describe('updatesNavMeta (Settings section list)', () => {
  const apply = (phase: string) => ({ phase, fromVersion: '0.1.12', toVersion: '0.1.15', trigger: 'manual' as const, startedAt: 0, finishedAt: null, error: null });
  it('says "Security fixes" in amber when the update skips security releases', () => {
    expect(updatesNavMeta(status())).toEqual({ meta: 'Correcciones de seguridad', metaTone: 'warn' });
  });
  it('says "1 ready" otherwise, and nothing with nothing on offer', () => {
    expect(updatesNavMeta(status({ missedSecurity: [] }))).toEqual({ meta: '1 disponible', metaTone: 'ok' });
    expect(updatesNavMeta(status({ updateAvailable: false }))).toEqual({});
    expect(updatesNavMeta(null)).toEqual({});
  });
  it('puts a running or failed update first', () => {
    expect(updatesNavMeta(status({ apply: apply('pull') }))).toEqual({ meta: 'Actualizando', metaTone: 'warn' });
    expect(updatesNavMeta(status({ apply: apply('rolled_back') }))).toEqual({ meta: 'Fallido', metaTone: 'alert' });
    expect(updatesNavMeta(status({ apply: apply('done') }))).toEqual({ meta: 'Correcciones de seguridad', metaTone: 'warn' });
  });
});
