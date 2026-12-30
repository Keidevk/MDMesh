/**
 * Curated Android runtime permissions that the Device Owner agent can attempt
 * to apply. An APK manifest is only a candidate list: the installed version
 * and Android release decide whether a specific device can actually apply it.
 */
export const MANAGED_APP_PERMISSION_LABELS: Record<string, string> = {
  'android.permission.ACCESS_COARSE_LOCATION': 'Ubicación aproximada',
  'android.permission.ACCESS_FINE_LOCATION': 'Ubicación precisa',
  'android.permission.CAMERA': 'Cámara',
  'android.permission.RECORD_AUDIO': 'Micrófono',
  'android.permission.READ_CONTACTS': 'Leer contactos',
  'android.permission.WRITE_CONTACTS': 'Editar contactos',
  'android.permission.READ_CALENDAR': 'Leer calendario',
  'android.permission.WRITE_CALENDAR': 'Editar calendario',
  'android.permission.READ_PHONE_STATE': 'Estado del teléfono',
  'android.permission.READ_PHONE_NUMBERS': 'Leer números de teléfono',
  'android.permission.CALL_PHONE': 'Realizar llamadas',
  'android.permission.READ_CALL_LOG': 'Leer registro de llamadas',
  'android.permission.WRITE_CALL_LOG': 'Editar registro de llamadas',
  'android.permission.ADD_VOICEMAIL': 'Agregar buzón de voz',
  'android.permission.ANSWER_PHONE_CALLS': 'Responder llamadas',
  'android.permission.READ_SMS': 'Leer SMS',
  'android.permission.RECEIVE_SMS': 'Recibir SMS',
  'android.permission.SEND_SMS': 'Enviar SMS',
  'android.permission.RECEIVE_WAP_PUSH': 'Recibir push WAP',
  'android.permission.RECEIVE_MMS': 'Recibir MMS',
  'android.permission.READ_EXTERNAL_STORAGE': 'Leer archivos y multimedia',
  'android.permission.WRITE_EXTERNAL_STORAGE': 'Editar archivos y multimedia',
  'android.permission.READ_MEDIA_IMAGES': 'Fotos e imágenes',
  'android.permission.READ_MEDIA_VIDEO': 'Videos',
  'android.permission.READ_MEDIA_AUDIO': 'Música y audio',
  'android.permission.READ_MEDIA_VISUAL_USER_SELECTED': 'Fotos y videos seleccionados',
  'android.permission.ACCESS_MEDIA_LOCATION': 'Ubicación de la foto',
  'android.permission.ACTIVITY_RECOGNITION': 'Actividad física',
  'android.permission.BODY_SENSORS': 'Sensores corporales',
  'android.permission.BODY_SENSORS_BACKGROUND': 'Sensores corporales en segundo plano',
  'android.permission.POST_NOTIFICATIONS': 'Notificaciones',
  'android.permission.BLUETOOTH_SCAN': 'Buscar dispositivos cercanos',
  'android.permission.BLUETOOTH_CONNECT': 'Conectar con dispositivos cercanos',
  'android.permission.BLUETOOTH_ADVERTISE': 'Anunciar dispositivos cercanos',
  'android.permission.NEARBY_WIFI_DEVICES': 'Dispositivos Wi-Fi cercanos',
};

const declared = (requestedPermissions: string | null | undefined): string[] =>
  typeof requestedPermissions === 'string'
    ? requestedPermissions.split(',').map((permission) => permission.trim()).filter((permission) => permission in MANAGED_APP_PERMISSION_LABELS)
    : [];

/**
 * Permission controls inferred from a locally stored APK, plus an existing
 * rule so an administrator can always remove a previously saved override.
 */
export function manageableAppPermissions(
  requestedPermissions: string | null | undefined,
  configuredPermissions: readonly string[],
): string[] {
  return [...new Set([...declared(requestedPermissions), ...configuredPermissions])];
}

export const managedAppPermissionLabel = (permission: string): string =>
  MANAGED_APP_PERMISSION_LABELS[permission] ?? permission;
