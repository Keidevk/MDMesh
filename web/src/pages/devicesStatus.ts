// Devices-list wording for the shared fleet health rules (web/src/data/fleetHealth.ts, useFleetSync.ts): the sync
// line's status kind and label, and the attention strip's filter chips. No per-device battery / network / agent
// version here: those are not in the list API.
import type { IssueKind, SyncVerdict } from '../data/fleetHealth';
import type { StatusKind } from '../ui';

/** Attention-strip filter chips: "1 configuration failed", "2 out of sync"… */
export const ISSUE_CHIP: Record<IssueKind, { tone: 'alert' | 'warn'; text: (n: number) => string }> = {
  failed: { tone: 'alert', text: (n) => `${n} ${n === 1 ? 'configuración fallida' : 'configuraciones fallidas'}` },
  outOfSync: { tone: 'warn', text: (n) => `${n} sin sincronizar` },
  agentTooOld: { tone: 'warn', text: (n) => `${n} ${n === 1 ? 'agente desactualizado' : 'agentes desactualizados'}` },
  deferred: { tone: 'warn', text: (n) => `${n} ${n === 1 ? 'ajuste diferido' : 'ajustes diferidos'}` },
  reset: { tone: 'warn', text: (n) => `${n} ${n === 1 ? 'desactualizado' : 'desactualizados'} en el dispositivo` },
};

/** StatusKind for the sync line, by tone (the label is passed separately, so product wording is kept). */
export function syncKind(s: SyncVerdict): StatusKind {
  switch (s.tone) {
    case 'ok':
      return 'inSync';
    case 'warn':
      return 'applying';
    case 'alert':
      return 'applyFailed';
    default:
      return 'notReported';
  }
}

/** Sync-line wording: the board's "Not reported" for summarizeStatus's "Not reported yet". */
export function syncLabel(s: SyncVerdict): string {
  const noConfiguration = s.label === 'No configuration' || s.label === 'Sin configuración';
  if (s.tone === 'idle' && !noConfiguration) return 'Sin reportar';
  return s.label;
}
