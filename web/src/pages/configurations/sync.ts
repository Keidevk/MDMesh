import type { ConfigSyncSummary } from '../../api/configSync';
import type { BarSegment } from '../../ui';

export type SyncTone = 'ok' | 'warn' | 'idle';

export interface SyncLine {
  segments: BarSegment[];
  text: string;
  tone: SyncTone;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** How many wiped devices a configuration has when they are all it has, else 0. */
export function wipedOnly(s: ConfigSyncSummary | undefined): number {
  return s && s.total === 0 ? (s.wiped ?? 0) : 0;
}

/** "Used only by 2 wiped devices", or null when that isn't the case. */
export function wipedOnlyLine(s: ConfigSyncSummary | undefined): string | null {
  const n = wipedOnly(s);
  return n > 0 ? `Usado solo por ${plural(n, 'dispositivo borrado', 'dispositivos borrados')}` : null;
}

/** Every device the server counts when it refuses a delete, wiped ones too (undefined = unknown). */
export function devicesBlockingDelete(s: ConfigSyncSummary | undefined): number | undefined {
  return s ? s.total + (s.wiped ?? 0) : undefined;
}

/**
 * The sync bar and line under a configuration card. The summary's four counts are disjoint
 * (in sync + out of sync + agent too old + never reported = total), wiped devices aside. Out of sync reads "applying", as on the classic
 * SyncBar; a "failed" split needs data the server doesn't send.
 */
export function syncLine(s: ConfigSyncSummary | undefined, unavailable: boolean): SyncLine {
  if (!s || s.total === 0) {
    return {
      segments: [],
      text: wipedOnlyLine(s) ?? (unavailable && !s ? 'Estado de sincronización no disponible' : 'Ningún dispositivo lo usa todavía'),
      tone: 'idle',
    };
  }
  const segments: BarSegment[] = [
    { value: s.inSync, tone: 'ok' },
    { value: s.outOfSync + s.unsupported, tone: 'warn' },
    { value: s.neverSeen, tone: 'idle' },
  ];
  if (s.inSync === s.total) {
    return { segments, text: s.total === 1 ? 'En sincronización' : `Los ${s.total} en sincronización`, tone: 'ok' };
  }
  const parts = [
    `${s.inSync} de ${s.total} en sincronización`,
    s.outOfSync > 0 ? `${s.outOfSync} aplicando` : null,
    s.unsupported > 0 ? (s.unsupported === 1 ? '1 agente demasiado antiguo' : `${s.unsupported} agentes demasiado antiguos`) : null,
    s.neverSeen > 0 ? `${s.neverSeen} sin reportar todavía` : null,
  ].filter(Boolean);
  const tone: SyncTone = s.outOfSync + s.unsupported > 0 ? 'warn' : 'idle';
  return { segments, text: parts.join(' · '), tone };
}

/** "Used by 2 devices, both in sync." (editor subtitle). */
export function usedByLine(s: ConfigSyncSummary | undefined): { count: number; rest: string } | null {
  if (!s || s.total === 0) return null;
  const n = s.total;
  let rest: string;
  if (s.inSync === n) rest = n === 1 ? ', en sincronización.' : n === 2 ? ', ambos en sincronización.' : ', todos en sincronización.';
  else if (s.inSync === 0) rest = ', ninguno en sincronización todavía.';
  else rest = `, ${s.inSync} en sincronización.`;
  return { count: n, rest };
}

export { plural };
