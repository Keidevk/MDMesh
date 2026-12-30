import { hashPassword, IMPERSONATED_MESSAGE, isTooManyAttempts, TOO_MANY_MESSAGE } from './auth';
import { apiClient, deleteWithBody } from './client';

export interface Permission {
  id: number;
  name: string;
}
export interface UserRole {
  id?: number;
  name: string;
  description?: string;
  superAdmin?: boolean;
  permissions: Permission[];
}
export interface AccessItem {
  id: number;
  name: string;
}
export interface ManagedUser {
  id?: number;
  login: string;
  name?: string;
  email?: string;
  userRole: UserRole;
  allDevicesAvailable: boolean;
  allConfigAvailable: boolean;
  groups: AccessItem[];
  configurations: AccessItem[];
  passwordReset?: boolean;
  editable?: boolean;
}
export interface ManagementCapabilities {
  users: boolean;
  roles: boolean;
}
export const getManagementCapabilities = (signal?: AbortSignal) =>
  apiClient.get<ManagementCapabilities>('/private/users/management', signal);
export const listUsers = (signal?: AbortSignal) => apiClient.get<ManagedUser[]>('/private/users/all', signal);
export const getUser = (id: number, signal?: AbortSignal) => apiClient.get<ManagedUser>(`/private/users/${id}`, signal);
export const listAssignableRoles = (signal?: AbortSignal) => apiClient.get<UserRole[]>('/private/users/roles', signal);
export const listEditableRoles = (signal?: AbortSignal) => apiClient.get<UserRole[]>('/private/roles/all', signal);
export const listPermissions = (signal?: AbortSignal) =>
  apiClient.get<Permission[]>('/private/roles/permissions', signal);
export const listGroups = (signal?: AbortSignal) => apiClient.get<AccessItem[]>('/private/groups/search', signal);
export const listAccessConfigurations = (signal?: AbortSignal) =>
  apiClient.get<AccessItem[]>('/private/configurations/list', signal);
/**
 * `currentPassword` is the caller's own: the server asks for it to create an account, and when another account's email
 * or password changes (recovery links go to that address). It goes with this request only.
 */
export async function saveUser(user: ManagedUser, password: string, currentPassword = ''): Promise<void> {
  // Explicit fields only: never round-trip account secrets or client-supplied role permissions.
  await apiClient.put('/private/users', {
    id: user.id,
    login: user.login.trim(),
    name: user.name?.trim(),
    email: user.email?.trim(),
    userRole: { id: user.userRole.id },
    allDevicesAvailable: user.allDevicesAvailable,
    allConfigAvailable: user.allConfigAvailable,
    groups: user.groups.map(({ id }) => ({ id })),
    configurations: user.configurations.map(({ id }) => ({ id })),
    ...(password ? { newPassword: hashPassword(password) } : {}),
    ...(currentPassword ? { oldPassword: hashPassword(currentPassword) } : {}),
  });
}
/** Deleting an account takes the caller's own current password; it goes with this request only. */
export const deleteUser = (id: number, currentPassword: string) =>
  deleteWithBody<void>(`/private/users/other/${id}`, { oldPassword: hashPassword(currentPassword) });
export const saveRole = (role: UserRole) =>
  apiClient.put<void>('/private/roles', {
    id: role.id,
    name: role.name.trim(),
    description: role.description?.trim(),
    permissions: role.permissions.map(({ id }) => ({ id })),
  });
export const deleteRole = (id: number) => apiClient.del<void>(`/private/roles/${id}`);

const messages: Record<string, string> = {
  'error.duplicate.login': 'Ese nombre de usuario ya está en uso.',
  'error.duplicate.email': 'Esa dirección de correo electrónico ya está en uso.',
  'error.duplicate.role': 'Ya existe un rol con ese nombre.',
  'error.role.protected': 'Los roles de administrador no se pueden cambiar ni eliminar.',
  'error.role.in.use': 'Este rol está asignado a usuarios. Asígnales otro rol antes de eliminarlo.',
  'error.role.permission': 'Los permisos seleccionados no son válidos. Recarga la página e inténtalo de nuevo.',
  'error.role.name': 'Ingresa un nombre de rol de hasta 50 caracteres.',
  'error.role.save': 'No se pudo guardar el rol. Recarga e inténtalo de nuevo.',
  'error.role.delete': 'No se pudo eliminar el rol. Puede que todavía esté asignado a usuarios.',
  'error.password.empty': 'Ingresa una contraseña para la nueva cuenta.',
  'error.password.wrong': 'Tu contraseña actual no es correcta.',
  'error.password.impersonated': IMPERSONATED_MESSAGE,
  'error.permission.denied':
    'No permitido. Solo puedes otorgar el acceso que tienes y cambiar cuentas dentro de tu propio acceso.',
  'error.user.login': 'Ingresa un usuario.',
  'error.user.not.found': 'Esta cuenta ya no existe. Recarga la página.',
  "Can't remove self": 'No puedes eliminar tu propia cuenta.',
};
export function managementError(error: unknown): string {
  if (isTooManyAttempts(error)) return TOO_MANY_MESSAGE;
  const message = error instanceof Error ? error.message : 'No se pudo completar la operación.';
  return messages[message] ?? message;
}
