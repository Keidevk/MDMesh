// Field schema for the configuration editor. The main editor shows what the Celluclock agent applies
// (plus the provisioning Wi-Fi the enrollment QR reads); every other field sits in one collapsed
// "Headwind launcher only" section. Field keys are the exact Configuration JSON properties (see
// com.hmdm.persistence.domain.Configuration). The editor round-trips the whole object on save, so a
// field that is hidden, or not listed here at all, keeps its stored value.
//
// type:
//   text/textarea/password/color/time → string input
//   int    → number
//   enum   → <select> from options
//   switch → plain boolean (Java primitive; false default)
//   tri    → nullable Boolean with three segments (see `segments`)
//   flag   → nullable Boolean where null means the same as false on the device: a checkbox, or two
//            segments when `flagLabels` is set. Turning it off restores a stored null, so opening and
//            saving never turns null into false (that would change the config revision).
//   app    → application version id selector (mainAppId / contentAppId)

export type FieldType =
  | 'text' | 'textarea' | 'password' | 'int' | 'enum'
  | 'switch' | 'tri' | 'flag' | 'time' | 'color' | 'app';

export type FieldGroup =
  | 'Identity' | 'Apps' | 'Kiosk' | 'Kiosk appearance' | 'Network' | 'Restrictions' | 'Security & Reset' | 'Enrollment'
  | 'Security' | 'Display' | 'Updates' | 'Advanced';

export interface FieldOption {
  value: string | number;
  label: string;
}

export interface TriSegment {
  value: boolean | null;
  label: string;
}

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  group: FieldGroup;
  /** One line, at most 80 characters. */
  help: string;
  /** The longer explanation, behind "Learn more". */
  more?: string;
  /** The agent version a setting needs, shown as a tag ("Agent 0.3.4+"); older agents ignore it. */
  agent?: string;
  /** Applied on devices by the Celluclock agent via config.apply. Unset = Headwind launcher field, not applied. */
  enforced?: boolean;
  /** Takes effect only while kiosk mode is on. */
  kioskOnly?: boolean;
  /** Not sent to devices, but read by the console's enrollment QR (provisioning Wi-Fi). */
  enrollQr?: boolean;
  /** Configuration metadata (name, description): always shown, never sent to devices, not "Enforced". */
  metadata?: boolean;
  options?: FieldOption[];
  /** tri: the segments in display order. Default: Not managed / On / Off. */
  segments?: TriSegment[];
  /** flag: [label for off/null, label for true]; renders two segments instead of a checkbox. */
  flagLabels?: [string, string];
  min?: number;
  max?: number;
}

/** Policy where true = allowed, false = blocked. */
const ALLOW_BLOCK: TriSegment[] = [
  { value: null, label: 'No administrado' }, { value: true, label: 'Permitir' }, { value: false, label: 'Bloquear' },
];
/** Policy stored as "disableX": true = blocked, false = allowed. */
const ALLOW_BLOCK_INVERTED: TriSegment[] = [
  { value: null, label: 'No administrado' }, { value: false, label: 'Permitir' }, { value: true, label: 'Bloquear' },
];
export const DEFAULT_SEGMENTS: TriSegment[] = [
  { value: null, label: 'No administrado' }, { value: true, label: 'Activado' }, { value: false, label: 'Desactivado' },
];

// Behaviour that depends on the agent version (agent 0.3.4 / protocol 1.4): `help` is one line, `more` the detail.
const WIFI_RADIO_MORE = 'Desactivado se omite (se muestra como diferido) mientras el Wi-Fi sea la única red, para que el dispositivo siga siendo accesible, y se vuelve a intentar en el siguiente cambio de configuración, reinicio o actualización del agente. Los teléfonos que desactivan los datos móviles mientras están en Wi-Fi no pueden aplicarlo. Si el dispositivo no puede comunicarse con el servidor durante unos 30 minutos después de desactivar el Wi-Fi (SIM retirada, servidor accesible solo en la red Wi-Fi), el agente vuelve a activar el Wi-Fi y lo mantiene activado hasta que se cambie la configuración; Desactivado entonces se muestra como diferido. Una caída del servidor más prolongada, o que un usuario desconecte el dispositivo (modo avión, retirar la SIM), produce el mismo efecto. Cualquier cambio en la configuración vuelve a aplicar Desactivado. No administrado quita el bloqueo y deja la radio como está.';
const CONNECTIVITY_MORE = 'Los agentes anteriores lo ignoran. Ahorro de batería mantiene la conexión activa solo mientras la pantalla está encendida o el dispositivo se está cargando, así que un comando enviado a un teléfono bloqueado con batería espera el siguiente latido (unos 10 minutos, más en Doze profundo) o a que se encienda la pantalla. Siempre activo mantiene la conexión abierta 24/7, así que comandos como Bloquear, Sonar o Borrar llegan a un teléfono bloqueado sin esperar el latido, a costa de la batería. El modo establecido aquí se vuelve a aplicar cuando cambia la configuración, el dispositivo se reinicia o el agente se actualiza, así que un modo establecido en la página de un dispositivo dura solo hasta entonces. Para mantener un dispositivo perdido en Siempre activo, establece su configuración en Siempre activo (o mueve el dispositivo a una que lo tenga). Para volver los dispositivos atrás, elige Ahorro de batería; — (no administrado) deja cada dispositivo como está.';
const LOCATION_MORE = 'No rastrear no recopila ubicación con el agente 0.3.4 o posterior, y el servidor descarta cualquier ubicación que un agente anterior siga reportando. Última conocida (pasiva) informa la ubicación que el dispositivo ya tiene en cada conexión; GPS (fijación nueva) pide una fijación nueva cada vez (más preciso, más batería).';
const LOCATION_SERVICES_MORE = 'Requiere un dispositivo con Propietario del dispositivo en Android 11 o posterior; los agentes anteriores lo reportan como no compatible. Mientras está administrado, el usuario no puede cambiar la configuración. No administrado restaura el control de configuración del usuario pero deja los Servicios de ubicación en su estado actual. Esto es independiente del Reporte de ubicación, que controla lo que recopila Celluclock.';
const FRP_HELP = 'Requiere Propietario del dispositivo y Android 11 (API 30) o posterior. Activado hace que un dispositivo borrado exija una cuenta de Google autorizada durante la configuración; los ID de cuenta de Google de abajo pueden desbloquearlo. Desactivado desactiva la Protección contra restablecimiento de fábrica. Esto no impide un borrado: decide si el dispositivo restablecido exige una cuenta después. No administrado deja el dispositivo como está (una política anterior solo se borra cuando la configuración deja de administrar el campo).';
const FRP_ACCOUNTS_HELP = 'ID de cuenta de Google autorizado para desbloquear un dispositivo borrado: el correo de la cuenta (p. ej. admin@acme.com).';
const FRP_ACCOUNTS_MORE = 'Introduce el ID de cuenta de Google, que es la dirección de correo de la cuenta de Google (la que se agregó en Configuración → Contraseñas y cuentas → Google en el dispositivo, o la que se escribió al configurar el dispositivo). Varias cuentas: una por línea o separadas por comas. Vacío mantiene el valor predeterminado de la plataforma: la última cuenta del dispositivo antes del restablecimiento.';

export const GROUP_ORDER: FieldGroup[] = [
  'Identity', 'Apps', 'Kiosk', 'Kiosk appearance', 'Network', 'Restrictions', 'Security & Reset', 'Enrollment',
  'Security', 'Display', 'Updates', 'Advanced',
];

/** Display names for the field groups used in the editor. */
export const FIELD_GROUP_LABELS: Record<FieldGroup, string> = {
  Identity: 'Identidad',
  Apps: 'Aplicaciones',
  Kiosk: 'Kiosco',
  'Kiosk appearance': 'Apariencia del kiosco',
  Network: 'Red',
  Restrictions: 'Restricciones',
  'Security & Reset': 'Seguridad y restablecimiento',
  Enrollment: 'Inscripción',
  Security: 'Seguridad',
  Display: 'Pantalla',
  Updates: 'Actualizaciones',
  Advanced: 'Avanzado',
};

/** One-line notes under a section heading of the main editor. */
export const GROUP_NOTES: Partial<Record<FieldGroup, string>> = {
  Kiosk: 'Todo lo que está debajo del modo kiosco se aplica solo mientras el modo kiosco está activado.',
  'Kiosk appearance': 'El aspecto del lanzador de kiosco de Celluclock, mientras el modo kiosco está activado.',
  Network: 'No administrado deja una configuración como está, excepto la radio de Wi-Fi y los Servicios de ubicación: No administrado quita su bloqueo.',
  Restrictions:
    'No administrado deja una configuración como está, excepto Cámara (agente 0.5.0+: restaura el acceso después de un bloqueo de Celluclock) y Modo seguro (consulta su configuración).',
  'Security & Reset': 'La Protección contra restablecimiento de fábrica (EFRP) requiere dispositivos con Propietario del dispositivo en Android 11+ y agente 0.3.5 o posterior. No impide un borrado.',
  Enrollment: 'No se envía a los dispositivos: la página Inscribir puede incluir este Wi-Fi en el código QR de inscripción.',
};

export const CONFIG_FIELDS: FieldDef[] = [
  // ── Identity ──────────────────────────────────────────────────────────────
  { key: 'name', label: 'Nombre', type: 'text', group: 'Identity', metadata: true, help: 'Nombre único para esta plantilla de configuración.' },
  { key: 'description', label: 'Descripción', type: 'textarea', group: 'Identity', metadata: true, help: 'Notas opcionales sobre para qué sirve esta plantilla.' },

  // ── Apps ──────────────────────────────────────────────────────────────────
  { key: 'mainAppId', label: 'Aplicación principal', type: 'app', group: 'Apps', enforced: true, kioskOnly: true, help: 'La aplicación que abre el kiosco, fijada en pantalla completa cuando es la única aplicación del kiosco.' },
  { key: 'contentAppId', label: 'Aplicación de contenido', type: 'app', group: 'Apps', help: 'Aplicación que el lanzador Headwind mostraba en lugar de su cuadrícula de iconos.' },
  { key: 'autostartForeground', label: 'Mantener aplicaciones en primer plano', type: 'tri', group: 'Apps', help: 'El lanzador Headwind mantenía en primer plano las aplicaciones de inicio automático.' },

  // ── Kiosk ─────────────────────────────────────────────────────────────────
  { key: 'kioskMode', label: 'Modo kiosco', type: 'switch', group: 'Kiosk', enforced: true, help: 'Bloquea el dispositivo en la aplicación principal, o en las aplicaciones mostradas en el kiosco.' },
  { key: 'kioskExit', label: 'Salida del kiosco', type: 'flag', group: 'Kiosk', enforced: true, kioskOnly: true, flagLabels: ['Gesto oculto', 'Botón visible'], help: 'Cómo llegar al aviso del PIN de salida: un botón visible o 7 toques en la esquina superior derecha.' },
  { key: 'password', label: 'PIN de salida del kiosco', type: 'password', group: 'Kiosk', enforced: true, kioskOnly: true, help: 'De 6 a 12 dígitos, se solicita cuando alguien sale del kiosco en el dispositivo.', more: 'Déjalo vacío y el dispositivo no tendrá salida (finaliza el kiosco desde la consola; los agentes anteriores a 0.3.6 permiten que cualquiera salga). Con el agente 0.5.0, 5 PIN incorrectos bloquean la salida durante 1 minuto, cada 3 adicionales por más tiempo hasta 1 hora, y luego cada PIN incorrecto por otra hora; Borrar bloqueo de PIN en la página del dispositivo termina un bloqueo, igual que un PIN nuevo. Los administradores reciben un correo si el servidor puede enviar correo (SMTP).' },
  { key: 'kioskHome', label: 'Botón Inicio', type: 'flag', group: 'Kiosk', enforced: true, kioskOnly: true, help: 'Permitir el botón Inicio en el kiosco.' },
  { key: 'kioskRecents', label: 'Botón Recientes', type: 'flag', group: 'Kiosk', enforced: true, kioskOnly: true, help: 'Permitir el botón de aplicaciones recientes en el kiosco. Requiere el botón Inicio activado.' },
  { key: 'kioskNotifications', label: 'Notificaciones', type: 'flag', group: 'Kiosk', enforced: true, kioskOnly: true, help: 'Permitir el panel de notificaciones en el kiosco. Requiere el botón Inicio activado.' },
  { key: 'kioskSystemInfo', label: 'Información del sistema', type: 'flag', group: 'Kiosk', enforced: true, kioskOnly: true, help: 'Mostrar la barra de estado (hora, batería, señal) en el kiosco.' },
  { key: 'kioskKeyguard', label: 'Pantalla de bloqueo', type: 'flag', group: 'Kiosk', enforced: true, kioskOnly: true, help: 'Permitir la pantalla de bloqueo en el kiosco.' },
  { key: 'kioskLockButtons', label: 'Bloquear botones de hardware', type: 'flag', group: 'Kiosk', enforced: true, kioskOnly: true, help: 'Bloquear el menú de encendido en el kiosco. Los botones de volumen tienen su propia configuración.' },
  { key: 'kioskLockVolume', label: 'Bloquear botones de volumen (kiosco)', type: 'flag', group: 'Kiosk', enforced: true, kioskOnly: true, help: 'Bloquea los cambios de volumen en el kiosco. Android silencia el dispositivo mientras está bloqueado.', more: 'El timbre está silencioso mientras el volumen está bloqueado; el bloqueo se levanta cuando termina el kiosco.', agent: '0.3.4' },
  { key: 'runDefaultLauncher', label: 'Permitir lanzador de fábrica', type: 'tri', group: 'Kiosk', help: 'El lanzador Headwind no se hacía pasar por Inicio. Celluclock toma Inicio solo en el kiosco.' },
  { key: 'kioskScreenOn', label: 'Mantener pantalla encendida', type: 'tri', group: 'Kiosk', help: 'El lanzador Headwind mantenía la pantalla despierta en el kiosco.' },
  { key: 'showWifi', label: 'Mostrar Wi-Fi en error', type: 'tri', group: 'Kiosk', help: 'El lanzador Headwind mostraba los ajustes de Wi-Fi cuando no podía comunicarse con el servidor.' },

  // ── Kiosk appearance ──────────────────────────────────────────────────────
  { key: 'backgroundColor', label: 'Color de fondo', type: 'color', group: 'Kiosk appearance', enforced: true, kioskOnly: true, help: 'Fondo del lanzador de kiosco. Siempre sólido: se ignora la transparencia.' },
  { key: 'textColor', label: 'Color del texto', type: 'color', group: 'Kiosk appearance', enforced: true, kioskOnly: true, help: 'Texto del lanzador de kiosco. Necesita un contraste de 4.5:1 con el color de fondo.', more: 'Con menos, el dispositivo usa un color legible en su lugar.' },
  { key: 'iconSize', label: 'Tamaño de icono', type: 'enum', group: 'Kiosk appearance', enforced: true, kioskOnly: true, help: 'Tamaño de los iconos de aplicaciones en el lanzador de kiosco.', options: [
    { value: 'SMALL', label: 'Pequeño' }, { value: 'MEDIUM', label: 'Mediano' }, { value: 'LARGE', label: 'Grande' },
  ] },

  // ── Network ───────────────────────────────────────────────────────────────
  { key: 'wifi', label: 'Configuración de Wi-Fi', type: 'tri', group: 'Network', enforced: true, segments: ALLOW_BLOCK, help: 'Bloquear bloquea la configuración de Wi-Fi para que los usuarios no puedan cambiar de red.', more: 'No desactiva el Wi-Fi: eso es la radio de Wi-Fi. Permitir quita el bloqueo.' },
  { key: 'wifiRadio', label: 'Radio de Wi-Fi', type: 'tri', group: 'Network', enforced: true, segments: DEFAULT_SEGMENTS, help: 'Activa o desactiva el Wi-Fi. En Android 13 o posterior, Desactivado también impide que los usuarios lo activen.', more: WIFI_RADIO_MORE, agent: '0.3.4' },
  { key: 'locationServices', label: 'Servicios de ubicación', type: 'tri', group: 'Network', enforced: true, segments: DEFAULT_SEGMENTS, help: 'Activa o desactiva los Servicios de ubicación de Android, y bloquea la configuración.', more: LOCATION_SERVICES_MORE, agent: '0.5.0' },
  { key: 'bluetooth', label: 'Bluetooth', type: 'tri', group: 'Network', enforced: true, segments: ALLOW_BLOCK, help: 'Bloquear desactiva el Bluetooth e impide que los usuarios lo activen.', more: 'Permitir quita el bloqueo (no activa el Bluetooth).' },
  { key: 'requestUpdates', label: 'Reporte de ubicación', type: 'enum', group: 'Network', enforced: true, help: 'Qué ubicación informa el dispositivo en cada conexión.', more: LOCATION_MORE, options: [
    { value: 'DONOTTRACK', label: 'No rastrear' }, { value: 'WIFI', label: 'Última conocida (pasiva)' }, { value: 'GPS', label: 'GPS (fijación nueva)' },
  ] },
  { key: 'connectivityMode', label: 'Conectividad', type: 'enum', group: 'Network', enforced: true, help: 'Qué tan rápido llegan los comandos a un teléfono bloqueado con batería.', more: CONNECTIVITY_MORE, agent: '0.4.0', options: [
    { value: 'adaptive', label: 'Ahorro de batería' }, { value: 'alwaysOn', label: 'Siempre activo' },
  ] },
  { key: 'mobileData', label: 'Datos móviles', type: 'tri', group: 'Network', help: 'El lanzador Headwind activaba o desactivaba los datos móviles (necesitaba permisos de aplicación del sistema).' },
  { key: 'gps', label: 'GPS / ubicación', type: 'tri', group: 'Network', help: 'El lanzador Headwind activaba o desactivaba la configuración de ubicación.' },
  { key: 'mobileEnrollment', label: 'Inscribir con datos móviles', type: 'switch', group: 'Network', help: 'Solo lo lee el QR del servidor de Headwind. El QR de inscripción de Celluclock lo ignora.' },

  // ── Restrictions ──────────────────────────────────────────────────────────
  { key: 'disableSafeBoot', label: 'Modo seguro', type: 'tri', group: 'Restrictions', enforced: true, segments: ALLOW_BLOCK_INVERTED, help: 'Bloquear impide reiniciar en Modo seguro, lo que omitiría el kiosco.', more: 'No administrado lo bloquea en una configuración con kiosco activado, y en cualquier dispositivo en kiosco (agente 0.3.7 o posterior); de lo contrario se permite, y el agente 0.3.7 quita un bloqueo que nada pide. Los agentes anteriores mantienen un bloqueo hasta que se establezca en Permitir. Permitir lo habilita, incluso en kiosco.' },
  { key: 'disableFactoryReset', label: 'Restablecimiento de fábrica', type: 'tri', group: 'Restrictions', enforced: true, segments: ALLOW_BLOCK_INVERTED, help: 'Bloquear impide un restablecimiento de fábrica desde Configuración. Un restablecimiento de fábrica enviado desde la consola quita el bloqueo primero.', more: 'Los agentes anteriores a 0.5.1 borran sin quitarlo, y algunos dispositivos luego se quedan en recuperación. Antes de borrar uno de esos, establece esto en Permitir y sincroniza.' },
  { key: 'disableScreenshots', label: 'Capturas de pantalla', type: 'tri', group: 'Restrictions', enforced: true, segments: ALLOW_BLOCK_INVERTED, help: 'Bloquear impide capturas de pantalla y grabación de pantalla.' },
  { key: 'usbStorage', label: 'Almacenamiento USB', type: 'tri', group: 'Restrictions', enforced: true, segments: ALLOW_BLOCK, help: 'Bloquear detiene la transferencia de archivos USB y el montaje de almacenamiento externo.' },
  { key: 'camera', label: 'Cámara', type: 'tri', group: 'Restrictions', enforced: true, segments: ALLOW_BLOCK, help: 'Bloquear detiene el uso de la cámara por parte de todas las aplicaciones.', more: 'No oculta aplicaciones de cámara, instala una ni elimina fotos. En el agente 0.5.0 o posterior, No administrado restaura el acceso después de que Celluclock lo bloqueara. En agentes anteriores, elige Permitir para quitar un bloqueo.' },
  { key: 'factoryResetProtection', label: 'Protección contra restablecimiento de fábrica (FRP)', type: 'tri', group: 'Security & Reset', enforced: true, segments: DEFAULT_SEGMENTS, help: FRP_HELP },
  { key: 'factoryResetProtectionAccounts', label: 'ID de cuentas de Google para desbloqueo de FRP', type: 'textarea', group: 'Security & Reset', enforced: true, help: FRP_ACCOUNTS_HELP, more: FRP_ACCOUNTS_MORE },
  { key: 'blockStatusBar', label: 'Bloquear barra de estado', type: 'switch', group: 'Restrictions', help: 'El lanzador Headwind cubría la barra de estado.' },
  { key: 'lockVolume', label: 'Bloquear volumen (heredado)', type: 'tri', group: 'Restrictions', help: 'El lanzador Headwind bloqueaba los cambios de volumen.' },
  { key: 'allowedClasses', label: 'Clases de aplicaciones permitidas', type: 'text', group: 'Restrictions', help: 'Lista de permitidos de pantallas de configuración del lanzador Headwind.' },
  { key: 'restrictions', label: 'Restricciones de Android', type: 'textarea', group: 'Restrictions', help: 'Restricciones de usuario de Android separadas por comas que aplicaba el lanzador Headwind.' },

  // ── Enrollment (provisioning Wi-Fi for the console's QR) ───────────────────
  { key: 'wifiSSID', label: 'Nombre de Wi-Fi de configuración (SSID)', type: 'text', group: 'Enrollment', enrollQr: true, help: 'Red Wi-Fi a la que se une un dispositivo nuevo durante la configuración.' },
  { key: 'wifiPassword', label: 'Contraseña de Wi-Fi de configuración', type: 'password', group: 'Enrollment', enrollQr: true, help: 'Se incluye en el código QR de inscripción en texto sin formato.' },
  { key: 'wifiSecurityType', label: 'Seguridad de Wi-Fi de configuración', type: 'enum', group: 'Enrollment', enrollQr: true, help: 'Tipo de seguridad de la red Wi-Fi de configuración.', options: [
    { value: 'NONE', label: 'Abierta' }, { value: 'WPA', label: 'WPA/WPA2' }, { value: 'WEP', label: 'WEP' }, { value: 'EAP', label: 'Empresarial (EAP)' },
  ] },

  // ── Security ──────────────────────────────────────────────────────────────
  { key: 'appPermissions', label: 'Permisos de aplicaciones', type: 'enum', group: 'Security', help: 'Cómo manejaba el lanzador Headwind los permisos en tiempo de ejecución para aplicaciones administradas.', options: [
    { value: 'GRANTALL', label: 'Conceder todo automáticamente' }, { value: 'ASKLOCATION', label: 'Solo pedir ubicación' },
    { value: 'DENYLOCATION', label: 'Denegar ubicación' }, { value: 'ASKALL', label: 'Pedir todo' },
  ] },
  { key: 'passwordMode', label: 'Calidad de contraseña', type: 'text', group: 'Security', help: 'Regla de contraseña del lanzador Headwind: present, easy, moderate o strong.' },
  { key: 'encryptDevice', label: 'Requerir cifrado', type: 'switch', group: 'Security', help: 'El lanzador Headwind pedía cifrado. Android 10 y posteriores siempre cifran.' },
  { key: 'permissive', label: 'Modo permisivo', type: 'tri', group: 'Security', help: 'Modo del lanzador Headwind que no bloqueaba nada.' },
  { key: 'lockSafeSettings', label: 'Bloquear configuración segura', type: 'tri', group: 'Security', help: 'Configuración antigua del lanzador Headwind. Para bloquear el Modo seguro, usa Restricciones → Modo seguro.' },
  { key: 'disableLocation', label: 'Bloquear permiso de ubicación', type: 'tri', group: 'Security', help: 'Nunca leer, ni siquiera por el lanzador Headwind.' },

  // ── Display ───────────────────────────────────────────────────────────────
  { key: 'autoBrightness', label: 'Brillo automático', type: 'tri', group: 'Display', help: 'Modo de brillo del lanzador Headwind.' },
  { key: 'brightness', label: 'Brillo', type: 'int', group: 'Display', min: 0, max: 255, help: 'Brillo manual 0–255 (cuando el brillo automático está desactivado).' },
  { key: 'manageTimeout', label: 'Administrar tiempo de apagado de pantalla', type: 'tri', group: 'Display', help: 'El lanzador Headwind establecía el tiempo de apagado de la pantalla.' },
  { key: 'timeout', label: 'Tiempo de apagado de pantalla (s)', type: 'int', group: 'Display', min: 0, help: 'Segundos antes de que la pantalla se apague (cuando se administra).' },
  { key: 'manageVolume', label: 'Administrar volumen', type: 'tri', group: 'Display', help: 'El lanzador Headwind establecía el volumen del sistema.' },
  { key: 'volume', label: 'Volumen (%)', type: 'int', group: 'Display', min: 0, max: 100, help: 'Volumen del sistema 0–100 % (cuando se administra).' },
  { key: 'orientation', label: 'Orientación de pantalla', type: 'enum', group: 'Display', help: 'El lanzador Headwind bloqueaba su propia orientación de pantalla.', options: [
    { value: 0, label: 'Sin bloqueo (automática)' }, { value: 1, label: 'Vertical' }, { value: 2, label: 'Horizontal' },
  ] },
  { key: 'useDefaultDesignSettings', label: 'Diseño predeterminado del lanzador', type: 'switch', group: 'Display', help: 'El lanzador Headwind ignoraba sus colores personalizados. Celluclock usa Apariencia del kiosco.' },
  { key: 'backgroundImageUrl', label: 'URL de imagen de fondo', type: 'text', group: 'Display', help: 'Fondo de pantalla del lanzador Headwind. Otra URL aquí reemplaza la imagen del kiosco.', more: 'Con una imagen de fondo de kiosco, esto muestra su dirección.' },
  { key: 'desktopHeader', label: 'Encabezado del lanzador', type: 'enum', group: 'Display', help: 'Línea de encabezado encima del lanzador Headwind.', options: [
    { value: 'NO_HEADER', label: 'Ninguno' }, { value: 'DEVICE_ID', label: 'ID de dispositivo' }, { value: 'DESCRIPTION', label: 'Descripción' },
    { value: 'CUSTOM1', label: 'Personalizado 1' }, { value: 'CUSTOM2', label: 'Personalizado 2' }, { value: 'CUSTOM3', label: 'Personalizado 3' }, { value: 'TEMPLATE', label: 'Plantilla' },
  ] },
  { key: 'desktopHeaderTemplate', label: 'Plantilla de encabezado', type: 'text', group: 'Display', help: 'Texto de encabezado personalizado (cuando encabezado = Plantilla).' },
  { key: 'displayStatus', label: 'Mostrar barra de estado', type: 'switch', group: 'Display', help: 'Franja de estado del lanzador Headwind (batería, hora).' },

  // ── Updates ───────────────────────────────────────────────────────────────
  { key: 'systemUpdateType', label: 'Actualizaciones del sistema', type: 'enum', group: 'Updates', help: 'Cuándo permitía el lanzador Headwind instalar actualizaciones del sistema operativo Android.', options: [
    { value: 0, label: 'Predeterminado' }, { value: 1, label: 'Inmediatamente' }, { value: 2, label: 'Programado' }, { value: 3, label: 'Pospuesto' },
  ] },
  { key: 'systemUpdateFrom', label: 'Actualización del sistema desde', type: 'time', group: 'Updates', help: 'Inicio de la ventana de actualización del sistema (HH:MM, cuando es Programado).' },
  { key: 'systemUpdateTo', label: 'Actualización del sistema hasta', type: 'time', group: 'Updates', help: 'Fin de la ventana de actualización del sistema (HH:MM, cuando es Programado).' },
  { key: 'scheduleAppUpdate', label: 'Programar actualizaciones de aplicaciones', type: 'switch', group: 'Updates', help: 'El lanzador Headwind instalaba actualizaciones de aplicaciones solo dentro de una ventana horaria.' },
  { key: 'appUpdateFrom', label: 'Actualización de aplicaciones desde', type: 'time', group: 'Updates', help: 'Inicio de la ventana de actualización de aplicaciones (HH:MM).' },
  { key: 'appUpdateTo', label: 'Actualización de aplicaciones hasta', type: 'time', group: 'Updates', help: 'Fin de la ventana de actualización de aplicaciones (HH:MM).' },
  { key: 'downloadUpdates', label: 'Descargar actualizaciones por', type: 'enum', group: 'Updates', help: 'Qué conexión podía usar el lanzador Headwind para descargar.', options: [
    { value: 'UNLIMITED', label: 'Cualquier conexión' }, { value: 'LIMITED', label: 'Datos limitados permitidos' }, { value: 'WIFI', label: 'Solo Wi-Fi' },
  ] },

  // ── Advanced ──────────────────────────────────────────────────────────────
  { key: 'timeZone', label: 'Zona horaria', type: 'text', group: 'Advanced', help: "Zona horaria de Olson (p. ej. America/New_York) o 'auto', establecida por el lanzador Headwind." },
  { key: 'newServerUrl', label: 'Migrar a URL del servidor', type: 'text', group: 'Advanced', help: 'El lanzador Headwind se trasladaba a este servidor.' },
  { key: 'eventReceivingComponent', label: 'Receptor de eventos', type: 'text', group: 'Advanced', help: 'package/class que recibía las difusiones del lanzador Headwind.' },
  { key: 'qrParameters', label: 'Parámetros QR adicionales', type: 'textarea', group: 'Advanced', help: 'Campos adicionales para el QR del servidor de Headwind. El QR de inscripción de Celluclock los ignora.' },
  { key: 'adminExtras', label: 'Extras de administrador del QR', type: 'textarea', group: 'Advanced', help: 'Entradas adicionales de administrador para el QR del servidor de Headwind. El QR de Celluclock las ignora.' },
];

/** Always-visible editor fields: metadata, enforced, and the enrollment-QR Wi-Fi. */
export const PRIMARY_FIELDS = CONFIG_FIELDS.filter((f) => f.enforced || f.metadata || f.enrollQr);
/** Fields only the Headwind launcher read: stored and round-tripped, shown in the collapsed section. */
export const LEGACY_FIELDS = CONFIG_FIELDS.filter((f) => !f.enforced && !f.metadata && !f.enrollQr);
/** Changing any of these re-enters/exits kiosk on every device of the configuration. */
export const KIOSK_AFFECTING_KEYS: ReadonlySet<string> = new Set([
  'kioskMode', 'mainAppId', 'kioskExit', 'kioskHome', 'kioskRecents', 'kioskNotifications', 'kioskSystemInfo',
  'kioskKeyguard', 'kioskLockButtons', 'kioskLockVolume', 'password', 'backgroundColor', 'backgroundImageFileId', 'textColor', 'iconSize', 'applications',
]);

/**
 * The value a `flag` field gets when it is switched off: a stored null stays null (the agent treats null and
 * false alike, but the config revision does not), anything else becomes false. Pure.
 */
export function flagOffValue(stored: unknown): boolean | null {
  return stored == null ? null : false;
}
