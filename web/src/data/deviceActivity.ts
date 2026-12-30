// Device activity wording shared by the Overview feed and the device page: command names, the detail line of a
// command, and device event labels. Pure, no React.
import type { CommandHistoryItem } from '../api/commands';
import { classifyOutcome, outcomeSummary } from './configOutcomes';

const COMMAND_NAMES: Record<string, string> = {
  'config.apply': 'Aplicar configuración',
  'config.sync': 'Sincronizar configuración',
  'device.lock': 'Bloquear',
  'device.reboot': 'Reiniciar',
  'device.wipe': 'Restablecer de fábrica',
  'device.unenroll': 'Desvincular',
  'device.passcodeReset': 'Restablecer código de acceso',
  'device.alert': 'Enviar alerta',
  'device.lockscreenMessage': 'Mensaje de pantalla de bloqueo',
  'device.ring': 'Hacer sonar',
  'device.ringStop': 'Detener sonido',
  'device.powerMode': 'Modo de conexión',
  'device.locationMode': 'Modo de ubicación',
  'kiosk.enter': 'Entrar al kiosco',
  'kiosk.exit': 'Salir del kiosco',
  'kiosk.clearPinLockout': 'Desbloquear bloqueo de PIN',
  'app.install': 'Instalar aplicación',
  'app.uninstall': 'Desinstalar aplicación',
  'apps.scan': 'Escanear aplicaciones',
  'apps.icons': 'Obtener íconos de aplicaciones',
  'policy.apply': 'Aplicar política',
  'remote.startSession': 'Iniciar sesión remota',
  'remote.stopSession': 'Detener sesión remota',
};

export function commandName(type: string): string {
  return COMMAND_NAMES[type] ?? type;
}

/** The time a command row shows: when it finished, else when it was delivered, else queued. */
export function commandTime(c: CommandHistoryItem): number | undefined {
  return c.completedAt || c.deliveredAt || c.createdAt || undefined;
}

/**
 * The detail line for a command: JSON results are summarised (config.apply outcomes, app scans, icon batches);
 * everything else is the agent's text. App commands lead with their package.
 */
export function commandDetail(c: CommandHistoryItem): string | undefined {
  const parts: string[] = [];
  if (c.subject) parts.push(c.subject);
  const d = c.detail?.trim();
  if (d) {
    let summary: string | undefined;
    if (d.startsWith('{')) {
      try {
        const j = JSON.parse(d) as Record<string, unknown>;
        if (j.outcomes && typeof j.outcomes === 'object') {
          const list = Object.entries(j.outcomes as Record<string, string>).map(([k, v]) => classifyOutcome(k, String(v)));
          const bad = list.filter((o) => o.kind === 'failed');
          summary = bad.length
            ? bad.map((o) => (o.reason ? `${o.label}: ${o.reason}` : `${o.label} falló`)).join('; ')
            : outcomeSummary(list).replace(/\.$/, '');
        } else if (Array.isArray(j.apps)) {
          const n = j.apps.length;
          summary = `${n} ${n === 1 ? 'aplicación encontrada' : 'aplicaciones encontradas'}`;
        } else if (Array.isArray(j.icons)) {
          const n = j.icons.length;
          summary = `${n} ${n === 1 ? 'ícono' : 'íconos'}`;
        }
      } catch {
        /* not JSON after all: show the text */
      }
    }
    parts.push(summary ?? d);
  }
  return parts.length ? parts.join(' · ') : undefined;
}

/** Device event type → label (the device page's event list, the v0.3 console's EventTimeline wording). */
export const EVENT_LABELS: Record<string, string> = {
  boot: 'Iniciado',
  appInstalled: 'Aplicación instalada',
  appUninstalled: 'Aplicación desinstalada',
  commandResult: 'Comando',
  connectivityChange: 'Cambio de red',
  lowBattery: 'Batería baja',
  enrolled: 'Inscrito',
  kioskPinLockout: 'PIN de salida bloqueado',
  kioskCrashLoop: 'La aplicación de kiosco se cierra repetidamente',
  kioskExit: 'Salió del modo kiosco',
  kioskReturn: 'Volvió al modo kiosco',
  wipeNotStarted: 'El restablecimiento de fábrica no se inició',
  storageRecovered: 'Almacenamiento recuperado',
  configReapplyFailed: 'Error al volver a aplicar la configuración',
  eventsDropped: 'Eventos descartados',
};

/** The same events as a verb phrase after the device name ("KIOSK-FRONT booted"), the v0.3 console's Dashboard wording. */
export const EVENT_VERBS: Record<string, string> = {
  boot: 'se inició',
  appInstalled: 'instaló una aplicación',
  appUninstalled: 'eliminó una aplicación',
  commandResult: 'ejecutó un comando',
  connectivityChange: 'cambió de red',
  lowBattery: 'reportó batería baja',
  enrolled: 'se inscribió',
  kioskPinLockout: 'bloqueó el PIN de salida',
  kioskCrashLoop: 'reportó que la aplicación de kiosco se cierra repetidamente',
  kioskExit: 'salió del modo kiosco',
  kioskReturn: 'volvió al modo kiosco',
  wipeNotStarted: 'no inició su restablecimiento de fábrica',
  storageRecovered: 'recuperó el almacenamiento dañado',
  configReapplyFailed: 'no pudo volver a aplicar su configuración',
  eventsDropped: 'descartó eventos que no pudo enviar',
};

/** A commandResult event's detail is "<commandId>:<status>" (agent CheckInCoordinator); null for anything else. */
export function parseCommandResult(detail: string | null | undefined): { id: string; status: string } | null {
  const m = detail?.match(/^(\d+):([\w.-]+)$/);
  return m ? { id: m[1], status: m[2] } : null;
}

/** A command's reported step, as words after its name ("Lock: done"). */
const STEP_WORDS: Record<string, string> = {
  done: 'listo',
  failed: 'falló',
  expired: 'expirado',
  unsupported: 'no compatible',
  accepted: 'en ejecución',
  delivered: 'entregado',
  pending: 'pendiente',
};

/** The agent's fixed sentences for the on-device kiosk exit and return (KioskLauncherActivity, StatusViewModel). */
const KIOSK_DETAILS: Record<string, string> = {
  'exited on-device': 'Con el PIN de salida, en el dispositivo',
  'returned on-device': 'Desde el dispositivo',
};

/**
 * An event's detail line, in words. A command result names its command and step ("Lock: done", "Install app:
 * failed · com.x · checksum mismatch") from the device's command history, when `commands` has it; an app event
 * shows the library's name for the package (`appNames`); the on-device kiosk exit and return say so plainly.
 * Anything else is the agent's detail as sent (network type, battery level and the like, when it sends them).
 */
export function eventDetail(
  ev: { type: string; detail?: string | null },
  { commands, appNames }: { commands?: readonly CommandHistoryItem[]; appNames?: Record<string, string> } = {},
): string | undefined {
  const raw = ev.detail?.trim() || undefined;
  switch (ev.type) {
    case 'commandResult': {
      const r = parseCommandResult(raw);
      if (!r) return raw;
      const status = r.status.toLowerCase();
      const step = STEP_WORDS[status] ?? status;
      const c = commands?.find((x) => String(x.id) === r.id);
      if (!c) return `Comando #${r.id}: ${step}`;
      // The history holds the command's last result: its detail belongs to this event only when this is that step.
      const more = c.status === status ? commandDetail(c) : c.subject || undefined;
      return `${commandName(c.type)}: ${step}${more ? ` · ${more}` : ''}`;
    }
    case 'appInstalled':
    case 'appUninstalled':
      return raw && (appNames?.[raw] ?? raw);
    case 'kioskExit':
    case 'kioskReturn':
      return raw && (KIOSK_DETAILS[raw] ?? raw);
    default:
      return raw;
  }
}
