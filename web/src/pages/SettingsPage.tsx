import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import type { AuthUser } from '../api/auth';
import { API_BASE } from '../api/client';
import { listConfigurations, type ConfigurationSummary } from '../api/configurations';
import type { UpdateStatus } from '../api/updates';
import { getManagementCapabilities, managementError, type ManagementCapabilities } from '../api/users';
import { useTheme, type ThemePreference } from '../ui/theme';
import { paths } from '../routes';
import {
  Button,
  Card,
  CardHeader,
  ErrorState,
  KeyValueList,
  PageHeader,
  SectionLayout,
  SectionNav,
  Segmented,
  Select,
  LinkButton,
} from '../ui';
import { ChangePasswordModal } from './settings/ChangePasswordModal';
import { UsersSection } from './settings/UsersSection';
import { useSupervisor } from '../data/useSupervisor';
import { updatesNavMeta } from '../data/updateStatus';
import { CORE_ACTION_ACCESS } from '../ext/core/access';
import { CORE_SETTINGS, CoreSettingsProvider } from '../ext/core/settings';
import { useSettingsSections, type SectionMeta } from '../ext/hosts/SettingsSections';
import { usePermission } from '../ext/permissions';
import { rolloutActive, useActiveRollout, useConnection, type Connection } from './settings/hooks';
import { RolloutSection } from './settings/RolloutSection';
import { UpdatesSection } from './settings/UpdatesSection';
import { useWhatsNew } from '../whatsnew/WhatsNew';
import './SettingsPage.css';

/** Section ids, also the anchors other pages link to (ext/core/settings.tsx). */
const S = CORE_SETTINGS;

/** Per-browser default enrollment configuration (read by Enroll). The server keeps no default. */
const DEFAULT_CONFIG_KEY = 'mdmesh-default-config';
/** Build-time console version (Docker images set it; source and dev builds don't). */
const CONSOLE_VERSION = (import.meta.env.VITE_APP_VERSION as string | undefined) || null;

const THEME_OPTIONS: ReadonlyArray<{ value: ThemePreference; label: string }> = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
  { value: 'system', label: 'Sistema' },
];

function roleLabel(u: AuthUser | null): string {
  if (!u) return '—';
  if (u.superAdmin || u.userRole?.superAdmin) return 'Superadministrador';
  if (u.userRole?.id === 2) return 'Administrador';
  if (u.userRole?.id === 3) return 'Usuario';
  // A custom role keeps its name when it is plain text; the seeded names are Russian (Headwind's seed).
  const name = u.userRole?.name?.trim();
  if (name && /^[\x20-\x7E]+$/.test(name)) return name;
  return u.userRole ? 'Rol personalizado' : '—';
}

function readDefaultConfig(): string {
  try {
    return localStorage.getItem(DEFAULT_CONFIG_KEY) ?? '';
  } catch {
    return '';
  }
}

/** The address admins use: the API base when it is absolute (split deployments), else this page's origin. */
function serverAddress(): string {
  if (/^https?:\/\//i.test(API_BASE)) {
    try {
      return new URL(API_BASE).origin;
    } catch {
      return API_BASE;
    }
  }
  return window.location.origin;
}

/** "0.3.3" when server and console agree; both when they differ (a console reload pending, or a dev build). */
function versionLine(s: UpdateStatus | null): string | null {
  const server = s?.current || null;
  if (server && CONSOLE_VERSION && CONSOLE_VERSION !== server) return `servidor ${server} · consola ${CONSOLE_VERSION}`;
  return server ?? (CONSOLE_VERSION ? `consola ${CONSOLE_VERSION}` : null);
}

function ConnectionValue({ conn, onRetry }: { conn: Connection; onRetry: () => void }) {
  if (conn.state === 'checking') {
    return (
      <span className="v2-settings-conn">
        <span className="v2-settings-conn__dot is-idle" aria-hidden="true" />
        Comprobando…
      </span>
    );
  }
  if (conn.state === 'down') {
    return (
      <span className="v2-settings-conn">
        <span className="v2-settings-conn__dot is-alert" aria-hidden="true" />
        Inaccesible
        <LinkButton onClick={onRetry}>Reintentar</LinkButton>
      </span>
    );
  }
  return (
    <span className="v2-settings-conn">
      <span className="v2-settings-conn__dot is-ok" aria-hidden="true" />
      Conectado · {conn.ms} ms
    </span>
  );
}

/** Settings. Replaces the classic pages/SettingsPage.tsx + components/RolloutPanel.tsx. */
export function SettingsPage() {
  const { user, signOut } = useAuth();
  const { preference, setPreference } = useTheme();
  const sup = useSupervisor(5 * 60 * 1000);
  const ro = useActiveRollout();
  const { conn, recheck } = useConnection();
  const [pwOpen, setPwOpen] = useState(false);
  const [pwSession, setPwSession] = useState(0);
  const [configs, setConfigs] = useState<ConfigurationSummary[] | null>(null);
  const [configsErr, setConfigsErr] = useState(false);
  const [configsRetry, setConfigsRetry] = useState(0);
  const [defaultConfig, setDefaultConfig] = useState<string>(readDefaultConfig);
  // Enrolling writes to devices (ext/core/access.ts).
  const canEnroll = usePermission(CORE_ACTION_ACCESS.editDevices);
  // Users & roles shows once the server says this account administers users (ext/core/access.ts manageUsers).
  const mayAdminister = usePermission(CORE_ACTION_ACCESS.manageUsers);
  const [management, setManagement] = useState<{
    user: AuthUser;
    capabilities: ManagementCapabilities | null;
    error: string;
  } | null>(null);
  const [managementRetry, setManagementRetry] = useState(0);
  useEffect(() => {
    if (!mayAdminister || !user) return;
    const controller = new AbortController();
    getManagementCapabilities(controller.signal).then(
      (capabilities) => {
        if (!controller.signal.aborted) setManagement({ user, capabilities, error: '' });
      },
      (error) => {
        if (!controller.signal.aborted) setManagement({ user, capabilities: null, error: managementError(error) });
      },
    );
    return () => controller.abort();
  }, [mayAdminister, user, managementRetry]);
  const administration = management?.user === user && mayAdminister ? management : null;
  const showUsers = administration?.capabilities?.users === true || !!administration?.error;

  useEffect(() => {
    let on = true;
    listConfigurations()
      .then((list) => {
        if (on) setConfigs([...list].sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(() => {
        if (!on) return;
        setConfigs([]);
        setConfigsErr(true);
      });
    return () => {
      on = false;
    };
  }, [configsRetry]);

  const retryConfigs = () => {
    setConfigs(null);
    setConfigsErr(false);
    setConfigsRetry((r) => r + 1);
  };

  const chooseDefault = (v: string) => {
    setDefaultConfig(v);
    try {
      if (v) localStorage.setItem(DEFAULT_CONFIG_KEY, v);
      else localStorage.removeItem(DEFAULT_CONFIG_KEY);
    } catch {
      /* storage unavailable: the choice lasts for this visit */
    }
  };

  const s = sup.status;
  const updMeta: SectionMeta = updatesNavMeta(s);
  // Core's sections and extensions' come from the registry (ext/core/settings.tsx); the page builds core's bodies.
  const { nav, sections } = useSettingsSections(
    {
      [S.updates]: updMeta,
      [S.agentRollout]: rolloutActive(ro.rollout) ? { meta: 'En ejecución', metaTone: 'warn' } : {},
    },
    showUsers ? [] : [S.users],
  );
  const sideNav = <SectionNav items={nav} aria-label="Secciones de configuración" />;

  // A stored default whose configuration is gone shows as "No default".
  const known = configs === null || configs.some((c) => String(c.id) === defaultConfig);
  const version = versionLine(s);
  // What's new again, beside the version, when this console has notes for it.
  const whatsNew = useWhatsNew();
  const versionValue = whatsNew?.target ? (
    <span className="v2-settings-ver">
      {version ? <span className="v2-num">{version}</span> : null}
      <LinkButton onClick={whatsNew.open}>Novedades</LinkButton>
    </span>
  ) : (
    version
  );

  // Core's section bodies, which the contributions in ext/core/settings.tsx pick out.
  const core = {
    account: (
      <Card id={S.account} aria-labelledby={`${S.account}-title`} padding="rows" className="v2-settings-card">
        <CardHeader
          title="Cuenta"
          titleId={`${S.account}-title`}
          spacing={8}
          actions={
            <>
              <Button
                size="sm"
                onClick={() => {
                  setPwSession((n) => n + 1);
                  setPwOpen(true);
                }}
                disabled={!user}
              >
                Cambiar contraseña
              </Button>
              <Button size="sm" onClick={() => void signOut()}>
                Cerrar sesión
              </Button>
            </>
          }
        />
        <KeyValueList
          variant="rows"
          items={[
            { key: 'name', label: 'Nombre', value: user?.name || user?.login || '—' },
            { key: 'login', label: 'Usuario', value: user?.login || '—' },
            { key: 'email', label: 'Correo electrónico', value: user?.email || '—' },
            { key: 'role', label: 'Rol', value: roleLabel(user) },
          ]}
        />
      </Card>
    ),
    users: administration?.capabilities?.users ? (
      <UsersSection capabilities={administration.capabilities} anchorId={S.users} headingId={`${S.users}-title`} />
    ) : administration?.error ? (
      <Card id={S.users} aria-labelledby={`${S.users}-title`} gap={12} className="v2-settings-card">
        <CardHeader title="Usuarios y roles" titleId={`${S.users}-title`} />
        <ErrorState
          thing="usuarios y roles"
          detail={administration.error}
          onRetry={() => setManagementRetry((r) => r + 1)}
        />
      </Card>
    ) : null,
    server: (
      <Card id={S.server} aria-labelledby={`${S.server}-title`} padding="rows" className="v2-settings-card">
        <CardHeader title="Servidor" titleId={`${S.server}-title`} spacing={8} />
        <KeyValueList
          variant="rows"
          items={[
            { key: 'conn', label: 'Conexión', value: <ConnectionValue conn={conn} onRetry={recheck} /> },
            { key: 'addr', label: 'Dirección', value: serverAddress(), mono: true },
            ...(versionValue
              ? [{ key: 'ver', label: 'Servidor y consola', value: <span className="v2-num">{versionValue}</span> }]
              : []),
            ...(s
              ? [
                  {
                    key: 'how',
                    label: 'Instalado con',
                    value:
                      s.applySupported === false
                        ? 'Instalación desde el código fuente o nativa, se actualiza desde la terminal'
                        : 'Docker, puede actualizarse solo',
                  },
                ]
              : []),
          ]}
        />
      </Card>
    ),
    updates: (
      <UpdatesSection id={S.updates} sup={sup} rolloutHref={`#${S.agentRollout}`} />
    ),
    agentRollout: (
      <RolloutSection id={S.agentRollout} ro={ro} status={s} statusLoaded={sup.loaded} />
    ),
    enrollment: (
      <Card id={S.enrollment} aria-labelledby={`${S.enrollment}-title`} padding="rows" className="v2-settings-card">
        <CardHeader
          title="Inscripción"
          titleId={`${S.enrollment}-title`}
          spacing={8}
          actions={canEnroll ? <Link to={paths.enroll}>Inscribir un dispositivo</Link> : undefined}
        />
        <div className="v2-settings-pref">
          <div className="v2-settings-pref__text">
            <span id="v2-settings-default-config" className="v2-settings-pref__label">
              Configuración predeterminada
            </span>
            <span id="v2-settings-default-config-help" className="v2-settings-pref__help">
              {configsErr ? (
                <>
                  No se pudieron cargar las configuraciones.{' '}
                  <LinkButton tone="inline" onClick={retryConfigs}>
                    Reintentar
                  </LinkButton>
                </>
              ) : configs && configs.length === 0 ? (
                'Aún no hay configuraciones. Cuando crees una, puede ser la predeterminada aquí.'
              ) : (
                'Se preselecciona al abrir Inscribir. Se guarda solo en este navegador.'
              )}
            </span>
          </div>
          <Select
            className="v2-settings-pref__select"
            aria-labelledby="v2-settings-default-config"
            aria-describedby="v2-settings-default-config-help"
            value={known ? defaultConfig : ''}
            onChange={(e) => chooseDefault(e.target.value)}
            disabled={configs === null || configsErr}
          >
            <option value="">Sin predeterminada</option>
            {(configs ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>
    ),
    appearance: (
      <Card id={S.appearance} aria-labelledby={`${S.appearance}-title`} padding="rows" className="v2-settings-card">
        <CardHeader title="Apariencia" titleId={`${S.appearance}-title`} spacing={8} />
        <div className="v2-settings-pref">
          <div className="v2-settings-pref__text">
            <span id="v2-settings-theme" className="v2-settings-pref__label">
              Tema
            </span>
            <span id="v2-settings-theme-help" className="v2-settings-pref__help">
              Sistema sigue la configuración clara u oscura de tu computadora.
            </span>
          </div>
          <Segmented
            className="v2-settings-pref__control"
            aria-labelledby="v2-settings-theme"
            aria-describedby="v2-settings-theme-help"
            options={THEME_OPTIONS}
            value={preference}
            onChange={(v) => setPreference(v)}
          />
        </div>
      </Card>
    ),
  };

  return (
    <>
      <PageHeader title="Configuración" subtitle="Tu cuenta, el servidor, las actualizaciones y las preferencias de la consola." />
      <CoreSettingsProvider parts={core}>
        <SectionLayout contentBasis={560} nav={sideNav} className="v2-settings-layout">
          {sections}
        </SectionLayout>
      </CoreSettingsProvider>

      <ChangePasswordModal key={pwSession} open={pwOpen} user={user} onClose={() => setPwOpen(false)} />
    </>
  );
}
