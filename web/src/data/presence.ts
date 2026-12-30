// Device presence: online when its last check-in is recent.

/** Online if the last check-in is within this window (ms). */
export const ONLINE_WINDOW_MS = 10 * 60 * 1000;

export function isOnline(lastUpdate?: number, now: number = Date.now()): boolean {
  if (!lastUpdate) return false;
  return now - lastUpdate <= ONLINE_WINDOW_MS;
}

/**
 * The warn toast after a wake (forceSync) that found no live connection, in the same words on every page: the sync,
 * or the command just queued, waits for the device's next check-in. A device can look online and still have none.
 */
export function notConnected(number: string, after: 'sync' | 'command'): [title: string, body: string] {
  return [
    `${number} no está conectado en este momento`,
    after === 'sync' ? 'Se sincronizará en su próximo reporte.' : 'Recibirá el comando en su próximo reporte.',
  ];
}
