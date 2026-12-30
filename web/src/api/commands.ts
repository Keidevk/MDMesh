import { apiClient } from './client';

// Queue a command for a device (agent v1 contract):
//   POST /rest/private/agent/v1/devices/{deviceId}/commands
//   body: { type, requiresCapability?, payload? }   payload is a JSON STRING.
// Returns the queued command (we read its id defensively for the toast).

export interface QueueCommandRequest {
  type: string;
  requiresCapability?: string;
  /** A JSON-encoded string, not an object. */
  payload?: string;
}

export interface QueuedCommand {
  id?: number | string;
  type?: string;
  status?: string;
  [key: string]: unknown;
}

/** A user-facing command the console can dispatch. */
export interface CommandTemplate {
  key: string;
  label: string;
  description: string;
  /** Visual tone: a destructive/disruptive action is flagged. */
  danger?: boolean;
  request: QueueCommandRequest;
}

/** Why a command type isn't sent to several devices at once (isBulkForbidden). */
export const BULK_FORBIDDEN_TEXT =
  'Borrar, desvincular, restablecer el código de acceso y desinstalar aplicaciones solo se envían desde la página del dispositivo.';

const commandMessages: Record<string, string> = {
  'error.agent.command.wiped': 'El dispositivo fue borrado, así que no acepta más comandos.',
  'error.agent.command.unenrolled': 'El dispositivo está desvinculado, así que no acepta más comandos.',
  'error.agent.command.noConfiguration': 'El dispositivo no tiene configuración, así que no hay un kiosco configurado al cual volver.',
  'error.agent.command.serverOwned': 'El servidor envía la configuración por sí mismo. Usa «Reintentar aplicar» en la página del dispositivo.',
  'error.agent.command.bulkForbidden': BULK_FORBIDDEN_TEXT,
  'error.agent.device.unknown': 'El servidor no tiene ningún dispositivo con este número. Puede que se haya eliminado.',
};
/** What a refused command (or Install configuration apps, or Retry apply) says, by the server's error key. */
export function commandErrorText(e: unknown): string {
  const message = e instanceof Error ? e.message : '';
  return commandMessages[message] ?? message;
}

export async function queueCommand(
  deviceId: number | string,
  req: QueueCommandRequest,
  signal?: AbortSignal,
): Promise<QueuedCommand> {
  return apiClient.post<QueuedCommand>(
    `/private/agent/v1/devices/${deviceId}/commands`,
    req,
    signal,
  );
}

export interface BulkCommandResult {
  queued: number;
  skipped: number[];
}

/**
 * What the bulk endpoint refuses (AdminCommandPolicy.BULK_FORBIDDEN_TYPES), lowercase: wipe, passcode reset, and an
 * app's uninstall or hide (app.setHidden is reserved: no agent handles it yet).
 */
const BULK_FORBIDDEN_TYPES: readonly string[] = [
  'device.wipe',
  'device.unenroll',
  'device.passcodereset',
  'app.uninstall',
  'app.sethidden',
];

/** Whether the bulk endpoint refuses this command type, compared as the server compares it (trimmed, any case). */
export const isBulkForbidden = (type: string): boolean => BULK_FORBIDDEN_TYPES.includes(type.trim().toLowerCase());

/**
 * Queue one opaque command for many devices at once (agent-v1 bulk contract):
 *   POST /rest/private/agent/v1/bulk/commands   body: { deviceIds, command }
 * `deviceIds` are numeric device ids (as held by the DevicesPage selection); the server resolves each
 * to its device number. Destructive types are rejected server-side. Fire-and-forget.
 */
export async function bulkQueueCommand(
  deviceIds: number[],
  req: QueueCommandRequest,
  signal?: AbortSignal,
): Promise<BulkCommandResult> {
  return apiClient.post<BulkCommandResult>(
    '/private/agent/v1/bulk/commands',
    { deviceIds, command: req },
    signal,
  );
}

// --- Remote Actions catalog + device state/history/sync ----------------------------

export interface ActionParam {
  key: string;
  label: string;
  kind: 'text' | 'password' | 'number';
  required?: boolean;
  placeholder?: string;
}

export interface CommandTemplateExt extends CommandTemplate {
  /** Inputs gathered before sending; values folded into the payload by `build`. */
  params?: ActionParam[];
  /** Confirmation strength required before queueing. */
  confirm?: 'simple' | 'type-to-confirm';
  /** The word typed for type-to-confirm; defaults to WIPE (the factory reset template). */
  confirmWord?: string;
  /** The title of the dialog that asks first ("Reboot device?"); defaults to `label`, which is the verb. */
  title?: string;
  /** Bucket for grouping in the UI. */
  group?: 'safe' | 'disruptive' | 'destructive';
  /** Builds the request from gathered params (overrides static `request` when present). */
  build?: (values: Record<string, string>) => QueueCommandRequest;
}

export const ACTION_TEMPLATES: CommandTemplateExt[] = [
  {
    key: 'lockscreen-message', label: 'Establecer mensaje de pantalla de bloqueo', title: 'Mensaje de pantalla de bloqueo', group: 'safe',
    description: 'Muestra tu mensaje en la pantalla de bloqueo. Déjalo vacío para borrarlo.',
    params: [{ key: 'message', label: 'Mensaje', kind: 'text', placeholder: 'Propiedad del área de TI de ACME' }],
    request: { type: 'device.lockscreenMessage', requiresCapability: 'device.lockscreenMessage' },
    build: (v) => ({
      type: 'device.lockscreenMessage', requiresCapability: 'device.lockscreenMessage',
      payload: JSON.stringify({ message: v.message ?? '' }),
    }),
  },
  {
    key: 'alert', label: 'Enviar alerta', group: 'safe',
    description: 'Muestra un mensaje de alta prioridad en el dispositivo.',
    params: [
      { key: 'title', label: 'Título', kind: 'text', placeholder: 'Mensaje de TI' },
      { key: 'body', label: 'Mensaje', kind: 'text', required: true },
    ],
    request: { type: 'device.alert', requiresCapability: 'device.alert' },
    build: (v) => ({
      type: 'device.alert', requiresCapability: 'device.alert',
      payload: JSON.stringify({ title: v.title || undefined, body: v.body ?? '' }),
    }),
  },
  {
    key: 'ring', label: 'Hacer sonar', group: 'safe',
    description: 'Reproduce un tono de localización fuerte durante 30 segundos.',
    request: {
      type: 'device.ring', requiresCapability: 'device.ring',
      payload: JSON.stringify({ durationMs: 30000 }),
    },
  },
  {
    key: 'ring-stop', label: 'Detener sonido', group: 'safe',
    description: 'Silencia un tono de localización que está sonando.',
    request: { type: 'device.ringStop', requiresCapability: 'device.ringStop' },
  },
  {
    key: 'lock', label: 'Bloquear', title: '¿Bloquear dispositivo?', group: 'disruptive', danger: true,
    description: 'Bloquea la pantalla ahora.',
    request: { type: 'device.lock', requiresCapability: 'device.lock' },
  },
  {
    key: 'reboot', label: 'Reiniciar', title: '¿Reiniciar dispositivo?', group: 'disruptive', danger: true,
    description: 'El dispositivo se reinicia y queda no disponible durante aproximadamente un minuto.', confirm: 'simple',
    request: { type: 'device.reboot', requiresCapability: 'device.reboot' },
  },
  {
    key: 'passcode-reset', label: 'Restablecer código de acceso', title: '¿Restablecer código de acceso?', group: 'destructive', danger: true,
    description: 'El código de acceso actual deja de funcionar. Deja el nuevo en blanco para quitarlo.', confirm: 'simple',
    params: [{ key: 'newPassword', label: 'Nuevo código de acceso (en blanco para quitarlo)', kind: 'password' }],
    request: { type: 'device.passcodeReset', requiresCapability: 'device.passcodeReset' },
    build: (v) => ({
      type: 'device.passcodeReset', requiresCapability: 'device.passcodeReset',
      payload: JSON.stringify({ newPassword: v.newPassword ?? '' }),
    }),
  },
  {
    key: 'unenroll',
    label: 'Desvincular dispositivo',
    title: '¿Desvincular dispositivo?',
    group: 'destructive',
    danger: true,
    description:
      'Quita la administración de MDMesh sin borrar el dispositivo: finaliza el kiosco, elimina su configuración y libera el Propietario del dispositivo. Las aplicaciones y los datos permanecen. Para administrarlo de nuevo, el dispositivo debe restablecerse de fábrica e inscribirse con un nuevo código QR.',
    confirm: 'type-to-confirm',
    confirmWord: 'DESVINCULAR',
    request: { type: 'device.unenroll', requiresCapability: 'device.unenroll' },
  },
  {
    key: 'wipe', label: 'Restablecer de fábrica', title: '¿Restablecer de fábrica?', group: 'destructive', danger: true,
    description: 'Borra todos los datos. Esto no se puede deshacer.', confirm: 'type-to-confirm',
    request: { type: 'device.wipe', requiresCapability: 'device.wipe' },
  },
  {
    key: 'power-adaptive', label: 'Conectividad: Ahorro de batería', group: 'safe',
    description: 'Mantiene la conexión en vivo solo cuando la pantalla está encendida o cargando; usa el latido de bajo consumo cuando está inactivo. Opción predeterminada favorable para la batería.',
    request: {
      type: 'device.powerMode', requiresCapability: 'device.powerMode',
      payload: JSON.stringify({ mode: 'adaptive' }),
    },
  },
  {
    key: 'power-always', label: 'Conectividad: Siempre activa', group: 'safe',
    description: 'Mantiene la conexión en vivo 24/7 para una conectividad instantánea constante (mayor uso de batería).',
    request: {
      type: 'device.powerMode', requiresCapability: 'device.powerMode',
      payload: JSON.stringify({ mode: 'alwaysOn' }),
    },
  },
  {
    key: 'location-passive', label: 'Ubicación: Ahorro de batería', group: 'safe',
    description: 'Reporta la última ubicación conocida del dispositivo en cada reporte: casi cero batería, sin GPS activo.',
    request: {
      type: 'device.locationMode', requiresCapability: 'device.locationMode',
      payload: JSON.stringify({ mode: 'passive' }),
    },
  },
  {
    key: 'location-active', label: 'Ubicación: Precisa', group: 'safe',
    description: 'Obtiene una lectura GPS nueva en cada reporte para un seguimiento más preciso (mayor uso de batería).',
    request: {
      type: 'device.locationMode', requiresCapability: 'device.locationMode',
      payload: JSON.stringify({ mode: 'active' }),
    },
  },
  {
    // The custom (one-time) kiosk, handled specially: opens the app-picker dialog (library or a scan of the device,
    // builds the KioskApplyPayload, queues kiosk.enter ungated). Listed here only for the button + grouping. The
    // kiosk a configuration defines is "Return to configured kiosk" (data/kiosk.ts configuredKiosk).
    key: 'kiosk-enter', label: 'Kiosco personalizado', group: 'disruptive', danger: true,
    description: 'Bloquea el dispositivo en las aplicaciones que elijas ahora, como un kiosco único que su configuración no define.',
    request: { type: 'kiosk.enter' },
  },
  {
    key: 'kiosk-exit', label: 'Salir del kiosco', group: 'disruptive',
    description: 'Finaliza el modo kiosco y restaura la pantalla de inicio normal.',
    request: { type: 'kiosk.exit' },
  },
  {
    // Gated on the agent's capability: an agent before 0.5.0 has no handler, so the server holds it from such a device.
    key: 'kiosk-clear-lockout', label: 'Desbloquear bloqueo de PIN', group: 'safe',
    description: 'Permite al personal intentar el PIN de salida de nuevo ahora, con todos los intentos disponibles. El dispositivo permanece en kiosco.',
    request: { type: 'kiosk.clearPinLockout', requiresCapability: 'device.kioskClearPinLockout' },
  },
];

/** The agent release that takes Clear PIN lockout (`kiosk.clearPinLockout`, protocol 1.11). */
export const CLEAR_PIN_LOCKOUT_AGENT = '0.5.0';

export interface DeviceState {
  battery: number; charging: boolean; locked: boolean; kioskActive: boolean;
  androidRelease: string; lastBootAt: number; updatedAt: number;
  agentVersion?: string | null;
  powerMode?: string | null;
  appliedConfigRevision?: string | null;
  /** Server-owned kiosk-command sequence and the generation of the latest on-device kiosk return. */
  kioskGeneration?: number | null;
  kioskReturnGeneration?: number | null;
}

export interface CommandHistoryItem {
  id: number | string; type: string; status: string;
  detail?: string | null; createdAt?: number; deliveredAt?: number; completedAt?: number;
  /** Server-derived package name for app.install / app.uninstall; absent otherwise. Payloads are never returned. */
  subject?: string | null;
}

export async function getDeviceState(deviceId: number | string): Promise<DeviceState | null> {
  return apiClient.get<DeviceState | null>(`/private/agent/v1/devices/${deviceId}/state`);
}

export async function listCommandHistory(
  deviceId: number | string, since = 0, signal?: AbortSignal,
): Promise<CommandHistoryItem[]> {
  return apiClient.get<CommandHistoryItem[]>(
    `/private/agent/v1/devices/${deviceId}/commands?since=${since}`,
    signal,
  );
}

/**
 * Wake the device to check in now. `connected` is false when it has no live connection, so the wake goes nowhere
 * and it picks its commands up at its next check-in; undefined when the server does not say (an older one).
 */
export async function forceSync(deviceId: number | string): Promise<{ connected?: boolean }> {
  const res = await apiClient.post<{ connected?: unknown } | null>(`/private/agent/v1/devices/${deviceId}/sync`, {});
  return typeof res?.connected === 'boolean' ? { connected: res.connected } : {};
}

/** What Retry apply did (AgentAdminResource.retryConfig). */
export type RetryConfigResult = 'queued' | 'alreadyQueued' | 'inSync' | 'unsupported' | 'noConfiguration';

/**
 * Retry apply: the server queues the device's configuration now, without the hour it otherwise waits after a failed
 * attempt, and wakes the device. `connected` false: no live connection, so it applies at its next check-in.
 */
export async function retryConfigApply(
  deviceId: number | string,
): Promise<{ result?: RetryConfigResult; connected?: boolean }> {
  const res = await apiClient.post<{ result?: unknown; connected?: unknown } | null>(
    `/private/agent/v1/devices/${deviceId}/retryConfig`,
    {},
  );
  const known: RetryConfigResult[] = ['queued', 'alreadyQueued', 'inSync', 'unsupported', 'noConfiguration'];
  return {
    result: known.includes(res?.result as RetryConfigResult) ? (res?.result as RetryConfigResult) : undefined,
    connected: typeof res?.connected === 'boolean' ? res.connected : undefined,
  };
}

/** Queue app.install for the device's configuration apps marked action=install. */
export async function syncConfigApps(deviceId: number | string): Promise<{ queued: number }> {
  return apiClient.post<{ queued: number }>(`/private/agent/v1/devices/${deviceId}/syncApps`, {});
}

// --- App deploy (app store) -------------------------------------------------

export interface AppInstallSpec {
  url: string;
  packageName: string;
  versionCode?: number;
  /** The APK's SHA-256 (required for a URL not hosted by Celluclock; the server hashes its own files). The agent refuses an install without one. */
  sha256?: string;
  runAfterInstall?: boolean;
  /** Split-APK bundle: when present the agent installs all parts in one session
   *  and `url`/`sha256` are ignored. */
  parts?: { url: string; sha256?: string }[];
}

/** Build the agent-v1 `app.install` command request for a spec (single APK or split bundle). */
export function buildInstallCommand(spec: AppInstallSpec): QueueCommandRequest {
  // A split bundle installs from `parts`; a single APK from `url`/`sha256`.
  const payload = spec.parts?.length
    ? {
        packageName: spec.packageName,
        versionCode: spec.versionCode,
        runAfterInstall: spec.runAfterInstall ?? false,
        parts: spec.parts,
      }
    : {
        url: spec.url,
        packageName: spec.packageName,
        versionCode: spec.versionCode,
        sha256: spec.sha256,
        runAfterInstall: spec.runAfterInstall ?? false,
      };
  return {
    type: 'app.install',
    // The gate token is the prefixed appManagement key (app.<key>); the agent advertises
    // app.silentInstall. (Bare 'silentInstall' never matched — see proto/endpoints.md.)
    requiresCapability: 'app.silentInstall',
    payload: JSON.stringify(payload),
  };
}

/** Queue an `app.install` for a device (the proven OTA path). */
export async function installApp(
  deviceId: number | string,
  spec: AppInstallSpec,
): Promise<QueuedCommand> {
  return queueCommand(deviceId, buildInstallCommand(spec));
}
