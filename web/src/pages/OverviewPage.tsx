import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { forceSync } from '../api/commands';
import type { ConfigSyncSummary } from '../api/configSync';
import { deviceDisplayId, type ConfigurationLookup, type DeviceView } from '../api/devices';
import type { ActiveRollout } from '../api/rollout';
import { isOnline, notConnected } from '../data/presence';
import { LOAD_DEVICES_FAILED } from '../data/useDevices';
import { CORE_ACTION_ACCESS } from '../ext/core/access';
import { CoreOverviewProvider } from '../ext/core/overview';
import { OverviewRows, OverviewStats, useHasExtensionStats } from '../ext/hosts/OverviewCards';
import { useCurrentUser, usePermission } from '../ext/permissions';
import { paths } from '../routes';
import {
  ActivityList,
  ActivityRow,
  AttentionList,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  CountMeta,
  DeviceIdentity,
  EmptyState,
  ErrorState,
  FleetSummary,
  NumberedSteps,
  Grid,
  GridCell,
  IconCheck,
  IconPlus,
  PageHeader,
  RelativeTime,
  Segmented,
  StackedBar,
  StatCell,
  StatGrid,
  StatusDot,
  SkeletonFacts,
  SkeletonRows,
  deriveDeviceKind,
  useToast,
  type AttentionItem,
  type BarSegment,
  type StatNote,
} from '../ui';
import { eventView } from './overview/eventView';
import { ServerCard } from './overview/ServerCard';
import type { SyncCheck } from '../data/fleetHealth';
import { wipedOnlyLine } from './configurations/sync';
import { bucketOf, reasonFor, topReason, type ConfigIssue } from './overview/attention';
import { useOverviewData, type ActivityItem, type OverviewData } from './overview/useOverviewData';
import './OverviewPage.css';

/** Rows in "Needs attention" and "Recent activity". */
const ATTENTION_ROWS = 6;
const ACTIVITY_ROWS = 8;
/** Settings sections the Overview links to (Settings side-nav anchors). */
const SETTINGS_ROLLOUT = `${paths.settings}#agent-rollout`;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const Num = ({ children }: { children: ReactNode }) => <span className="v2-num">{children}</span>;

interface Counts {
  online: number;
  attention: number;
  offline: number;
  /** Not in the fleet bar: a wiped device no longer reports (#137). */
  wiped: number;
}

/** Re-render on an interval so online/attention/offline decay while the page is open (classic: 30 s). */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Overview. Classic: pages/DashboardPage.tsx. */
export function OverviewPage() {
  const data = useOverviewData();
  const now = useNow(30_000);
  // Enrolling writes to devices (ext/core/access.ts).
  const canEnroll = usePermission(CORE_ACTION_ACCESS.editDevices);
  const { devices, issues, syncCheck } = data;

  const counts = useMemo<Counts>(() => {
    const c: Counts = { online: 0, attention: 0, offline: 0, wiped: 0 };
    for (const d of devices) c[bucketOf(d, issues, now)]++;
    return c;
  }, [devices, issues, now]);

  // Attention or offline (a wiped device is neither): configuration problems first, then the longest silent (classic
  // order).
  const needsAttention = useMemo(
    () =>
      devices
        .filter((d) => {
          const b = bucketOf(d, issues, now);
          return b === 'attention' || b === 'offline';
        })
        .sort((a, b) => Number(!!issues[b.id]) - Number(!!issues[a.id]) || (a.lastUpdate ?? 0) - (b.lastUpdate ?? 0)),
    [devices, issues, now],
  );

  const showSubtitle = !data.loading && data.loadedAt !== null;
  // The first load failed: nothing is known, so the cards say so instead of showing an empty fleet.
  const unknown = data.loadedAt === null && !!data.error;
  const firstLoad = data.loading && data.loadedAt === null;
  // Nothing enrolled yet: the first-run steps instead of a fleet of zeros.
  // Only for someone who sees the whole fleet (a scoped user's empty view says nothing about the fleet) and may enroll;
  // anyone else gets the cards' own "No devices yet".
  const user = useCurrentUser();
  const firstRun = !firstLoad && !unknown && data.total === 0 && canEnroll && !!user?.allDevices;
  const extensionStats = useHasExtensionStats();

  // Core's cards, which the contributions in ext/core/overview.tsx pick out; extensions' cards are placed among them.
  const core = {
    sync: <SyncStat summary={data.summary} failed={data.summaryFailed} />,
    rollout: data.rollout ? <RolloutStat rollout={data.rollout} /> : null,
    needsAttention: (
      <NeedsAttention
        loading={firstLoad}
        unknown={unknown}
        rows={needsAttention}
        issues={issues}
        now={now}
        syncCheck={syncCheck}
        hasDevices={devices.length > 0}
        allWiped={devices.length > 0 && counts.wiped === devices.length}
      />
    ),
    byConfiguration: (
      <ByConfiguration
        devices={devices}
        configurations={data.configurations}
        summary={data.summary}
        loading={firstLoad}
        unknown={unknown}
      />
    ),
    recentActivity: <RecentActivity activity={unknown ? null : data.activity} appNames={data.appNames} unknown={unknown} />,
    server: data.update ? <ServerCard status={data.update} /> : null,
  };

  return (
    <CoreOverviewProvider parts={core}>
      <PageHeader
        title="Resumen"
        subtitle={showSubtitle ? <Subtitle data={data} counts={counts} now={now} /> : null}
        actions={
          <>
            <UpdatedAt loadedAt={data.loadedAt} failed={!!data.error} />
            {canEnroll ? (
              <ButtonLink to={paths.enroll} variant="primary" size="lg" icon={<IconPlus />}>
                Inscribir dispositivo
              </ButtonLink>
            ) : null}
          </>
        }
      />

      {data.error ? (
        <ErrorState
          thing="la flota"
          detail={[data.error === LOAD_DEVICES_FAILED ? null : data.error, data.loadedAt !== null ? 'Mostrando los últimos datos cargados.' : null]
            .filter(Boolean)
            .join(' ') || undefined}
          onRetry={data.refresh}
        />
      ) : null}

      {/* First run: no device yet, so no dashboard of zeros, the three steps to the first one instead. */}
      {firstRun ? (
        <Card aria-labelledby="v2-ov-first" className="v2-ov-first">
          <CardHeader
            title="Inscribe tu primer dispositivo"
            titleId="v2-ov-first"
            subtitle="La flota, su estado y su actividad aparecerán aquí cuando un dispositivo informe."
          />
          <NumberedSteps
            steps={[
              <>
                Elige lo que recibirán los dispositivos nuevos en <Link to={paths.configurations}>Configuraciones</Link> (la predeterminada funciona para
                empezar).
              </>,
              <>Crea un código de inscripción en la página Inscribir.</>,
              <>Restablece el dispositivo de fábrica y escanea el código en su pantalla de bienvenida, o escribe el token en un dispositivo ya configurado.</>,
            ]}
          />
          <div>
            <ButtonLink to={paths.enroll} variant="primary" icon={<IconPlus />}>
              Inscribir dispositivo
            </ButtonLink>
          </div>
        </Card>
      ) : null}
      {/* First run hides the fleet and core's stats (all zeros), not an extension's: those may be about anything. */}
      {firstRun && extensionStats ? (
        <Card aria-label="Estado de la flota" className="v2-ov-stats">
          <StatGrid>
            <OverviewStats extensionsOnly />
          </StatGrid>
        </Card>
      ) : null}

      {/* The 12-column page grid: the fleet and its stats as one even row, then the cards in two columns (8 and 4,
          ext/hosts/OverviewCards), so card edges line up down the page. */}
      {firstRun ? null : (
        <Grid stretch>
          <GridCell span={8}>
            <FleetSummary
              headingId="v2-ov-fleet"
              loading={firstLoad}
              total={unknown ? null : data.total}
              caption={
                <>
                  {plural(data.total, 'dispositivo inscrito', 'dispositivos inscritos')}
                  {data.total > devices.length && devices.length > 0 ? (
                    <>
                      {' '}
                      · estado de los primeros <Num>{devices.length}</Num>
                    </>
                  ) : null}
                  {/* Beside the total, not in the bar and legend: a wiped device is enrolled but no longer reports. */}
                  {counts.wiped > 0 ? (
                    <>
                      {' · '}
                      <Link to={`${paths.devices}?status=wiped`}>
                        <Num>{counts.wiped}</Num> {counts.wiped === 1 ? 'borrado' : 'borrados'}
                      </Link>
                    </>
                  ) : null}
                </>
              }
              legend={[
                { key: 'online', label: 'En línea', count: counts.online, tone: 'ok', to: `${paths.devices}?status=online` },
                {
                  key: 'attention',
                  label: 'Requiere atención',
                  count: counts.attention,
                  tone: 'warn',
                  to: `${paths.devices}?status=attention`,
                },
                { key: 'offline', label: 'Sin conexión', count: counts.offline, tone: 'idle', to: `${paths.devices}?status=offline` },
              ]}
            />
          </GridCell>
          <GridCell span={4}>
            <Card aria-label="Estado de la flota" className="v2-ov-stats">
              <StatGrid>
                <OverviewStats />
              </StatGrid>
            </Card>
          </GridCell>
        </Grid>
      )}
      <OverviewRows />
    </CoreOverviewProvider>
  );
}

/* ---- header ------------------------------------------------------------------------------------------------------ */

/** "Most of the fleet is healthy. 14 devices need attention, mostly for an out-of-date agent." from real counts. */
function Subtitle({ data, counts, now }: { data: OverviewData; counts: Counts; now: number }) {
  const { devices, issues, syncCheck } = data;
  // Wiped devices are left out: they no longer report, so they are neither healthy nor offline.
  const shown = devices.length - counts.wiped;
  if (devices.length === 0) return <>Aún no hay dispositivos inscritos. Inscribe uno para verlo aquí.</>;
  if (shown === 0) return <>Se borraron todos los dispositivos inscritos.</>;

  if (counts.attention === 0 && counts.offline === 0) {
    if (syncCheck === 'complete') return <>Todos los dispositivos están en línea y sincronizados.</>;
    if (syncCheck === 'pending') return <>Todos los dispositivos están en línea. Verificando la sincronización de la configuración…</>;
    if (syncCheck === 'failed') return <>Todos los dispositivos están en línea. No se pudo verificar la sincronización de la configuración.</>;
    return <>Todos los dispositivos están en línea. La sincronización de la configuración solo se verificó parcialmente.</>;
  }

  const lead = counts.online * 2 >= shown ? 'La mayor parte de la flota está sana. ' : '';
  if (counts.attention === 0) {
    return (
      <>
        {lead}
        <Num>{counts.offline}</Num> {plural(counts.offline, 'dispositivo está', 'dispositivos están')} sin conexión.
      </>
    );
  }
  const n = counts.attention;
  const reason = topReason(devices, issues, now);
  const why = reason ? `, ${reason.share === 'all' ? 'todos' : 'en su mayoría'} por ${reason.phrase}` : '';
  return (
    <>
      {lead}
      {syncCheck === 'partial' ? 'Al menos ' : null}
      <Num>{n}</Num> {plural(n, 'dispositivo requiere', 'dispositivos requieren')} atención{why}
      {counts.offline > 0 ? (
        <>
          , y <Num>{counts.offline}</Num> {plural(counts.offline, 'está', 'están')} sin conexión
        </>
      ) : null}
      .
    </>
  );
}

/** "● Updated 20s ago": when the data last loaded (warn mark when the latest refresh failed). */
function UpdatedAt({ loadedAt, failed }: { loadedAt: number | null; failed: boolean }) {
  if (loadedAt === null) return null;
  return (
    <span className="v2-ov-updated">
      <StatusDot tone={failed ? 'warn' : 'ok'} size={7} />
      <RelativeTime value={loadedAt} seconds prefix="Actualizado " />
    </span>
  );
}

/* ---- stats beside the fleet bar ---------------------------------------------------------------------------------- */

function SyncStat({ summary, failed }: { summary: ConfigSyncSummary[] | null; failed: boolean }) {
  if (!summary) {
    return (
      <StatCell
        label="Configuración sincronizada"
        value="—"
        notes={[failed ? { text: 'No se pudo verificar', tone: 'alert' } : { text: 'Verificando…' }]}
      />
    );
  }
  const t = summary.reduce(
    (a, s) => ({
      total: a.total + s.total,
      inSync: a.inSync + s.inSync,
      outOfSync: a.outOfSync + s.outOfSync,
      unsupported: a.unsupported + s.unsupported,
      neverSeen: a.neverSeen + s.neverSeen,
    }),
    { total: 0, inSync: 0, outOfSync: 0, unsupported: 0, neverSeen: 0 },
  );
  const notes: StatNote[] = [];
  if (t.outOfSync > 0) notes.push({ text: `${t.outOfSync} fuera de sincronía`, tone: 'warn' });
  if (t.unsupported > 0) notes.push({ text: `${t.unsupported} agente demasiado antiguo`, tone: 'warn' });
  if (t.neverSeen > 0) notes.push({ text: `${t.neverSeen} sin reportar` });
  if (t.total === 0) notes.push({ text: 'Ningún dispositivo tiene configuración' });
  else if (notes.length === 0) notes.push({ text: 'Todo sincronizado', tone: 'ok' });
  return <StatCell label="Configuración sincronizada" value={t.inSync} of={`/${t.total}`} notes={notes.slice(0, 2)} />;
}

/** While an agent rollout runs: devices updated in its current stage (Settings → Agent rollout has the controls). */
function RolloutStat({ rollout }: { rollout: ActiveRollout }) {
  const fleet = rollout.stage === 'fleet' ? rollout.progress.fleet : null;
  const c = fleet ?? rollout.progress.canary;
  const notes: StatNote[] = [{ text: fleet ? 'Desplegando en la flota' : 'Primero dispositivos canario' }];
  if (c.pending > 0) notes.push({ text: `${c.pending} instalando`, tone: 'warn' });
  else if (c.outstanding > 0) notes.push({ text: `${c.outstanding} en cola` });
  else if (c.ineligible > 0) notes.push({ text: `${c.ineligible} demasiado antiguo para actualizar` });
  return (
    <StatCell
      label={
        <Link to={SETTINGS_ROLLOUT} className="v2-ov-statlink">
          Despliegue del agente {rollout.targetVersion}
        </Link>
      }
      value={c.updated}
      of={`/${Math.max(c.total - c.ineligible, 0)}`}
      notes={notes}
    />
  );
}

/* ---- Needs attention ---------------------------------------------------------------------------------------------- */

function NeedsAttention({
  loading,
  unknown,
  rows,
  issues,
  now,
  syncCheck,
  hasDevices,
  allWiped,
}: {
  loading: boolean;
  unknown?: boolean;
  rows: DeviceView[];
  issues: Record<number, ConfigIssue>;
  now: number;
  syncCheck: SyncCheck;
  hasDevices: boolean;
  /** Every enrolled device was wiped: none is online, so "All clear" would say the opposite. */
  allWiped: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  // Syncing and rolling out write to devices (ext/core/access.ts): a role without edit_devices opens the device.
  const canEdit = usePermission(CORE_ACTION_ACCESS.editDevices);

  async function syncNow(d: DeviceView) {
    setBusy((b) => ({ ...b, [d.number]: true }));
    try {
      const { connected } = await forceSync(d.number);
      if (connected === false) toast.push('warn', ...notConnected(deviceDisplayId(d), 'sync'));
      else toast.push('ok', 'Sincronización solicitada', `${deviceDisplayId(d)} se comunica ahora y recibe su configuración.`);
    } catch (e) {
      toast.push('err', 'La sincronización falló', e instanceof Error ? e.message : '');
    } finally {
      setBusy((b) => ({ ...b, [d.number]: false }));
    }
  }

  const shown = rows.slice(0, ATTENTION_ROWS);
  const items: AttentionItem[] = shown.map((d) => {
    const issue = isOnline(d.lastUpdate, now) ? issues[d.id] : undefined;
    const r = reasonFor(issue);
    const to = paths.device(d.number);
    const name = d.description || deviceDisplayId(d);
    let action: ReactNode;
    if (r.action === 'sync' && canEdit) {
      action = (
        <Button size="sm" disabled={!!busy[d.number]} aria-label={`Sincronizar ahora: ${name}`} onClick={() => void syncNow(d)}>
          {busy[d.number] ? 'Sincronizando…' : 'Sincronizar ahora'}
        </Button>
      );
    } else if (r.action === 'agent' && canEdit) {
      action = (
        <ButtonLink size="sm" to={SETTINGS_ROLLOUT} aria-label={`Actualizar agente: ${name}`}>
          Actualizar agente
        </ButtonLink>
      );
    }
    return {
      key: d.id,
      device: (
        <DeviceIdentity
          variant="attention"
          to={to}
          name={name}
          number={deviceDisplayId(d)}
          kind={deriveDeviceKind({ kioskMode: d.kioskMode, name: d.description })}
        />
      ),
      reason: r.text,
      tone: r.tone,
      when: <RelativeTime value={d.lastUpdate} />,
      action,
    };
  });

  let body: ReactNode;
  if (loading) body = <SkeletonRows count={5} label="Cargando dispositivos que requieren atención…" />;
  else if (unknown)
    body = (
      <EmptyState bare title="Desconocido">
        No se pudieron cargar los dispositivos, así que no se sabe cuáles requieren atención.
      </EmptyState>
    );
  else if (!hasDevices)
    body = (
      <EmptyState bare title="Aún no hay dispositivos">
        Los dispositivos sin conexión o cuya configuración no se aplicó aparecen aquí.
      </EmptyState>
    );
  else if (allWiped)
    body = (
      <EmptyState bare title="No hay dispositivos activos">
        Se borraron todos los dispositivos inscritos.
      </EmptyState>
    );
  else if (items.length === 0)
    body = (
      <EmptyState bare icon={<IconCheck />} title={syncCheck === 'complete' ? 'Todo en orden' : 'Todos en línea'}>
        {syncCheck === 'complete'
          ? 'Todos los dispositivos están en línea y sincronizados.'
          : syncCheck === 'pending'
            ? 'Todos los dispositivos están en línea. Verificando la sincronización de la configuración…'
            : syncCheck === 'failed'
              ? 'Todos los dispositivos están en línea. No se pudo verificar la sincronización de la configuración.'
              : 'Todos los dispositivos están en línea. La sincronización de la configuración solo se verificó parcialmente.'}
      </EmptyState>
    );
  else body = <AttentionList aria-label="Dispositivos que requieren atención" items={items} />;

  return (
    <Card padding="list" clip aria-labelledby="v2-ov-att" className="v2-ov-att">
      <CardHeader
        inset
        title="Requiere atención"
        titleId="v2-ov-att"
        actions={
          !loading && rows.length > 0 ? (
            <CountMeta shown={shown.length} total={rows.length} to={`${paths.devices}?status=attention`} />
          ) : null
        }
      />
      {body}
    </Card>
  );
}

/* ---- By configuration ---------------------------------------------------------------------------------------------- */

interface ConfigRow {
  key: string;
  name: string;
  to?: string;
  count: number;
  segments: BarSegment[];
  note: string;
  tone: 'ok' | 'warn' | 'muted';
}

function ByConfiguration({
  devices,
  configurations,
  summary,
  loading,
  unknown,
}: {
  devices: DeviceView[];
  configurations: Record<string, ConfigurationLookup>;
  summary: ConfigSyncSummary[] | null;
  loading: boolean;
  unknown?: boolean;
}) {
  const rows = useMemo<ConfigRow[]>(() => {
    // Devices per configuration from the device list (the classic card); sync detail from the summary when loaded.
    const byId = new Map<number, number>();
    let none = 0;
    for (const d of devices) {
      if (d.configurationId == null || !configurations[String(d.configurationId)]) none++;
      else byId.set(d.configurationId, (byId.get(d.configurationId) ?? 0) + 1);
    }
    const sums = new Map<number, ConfigSyncSummary>((summary ?? []).map((s) => [s.configurationId, s]));
    const ids = new Set<number>(byId.keys());
    for (const s of sums.values()) if (s.total > 0 && configurations[String(s.configurationId)]) ids.add(s.configurationId);
    const out: ConfigRow[] = [...ids].map((id) => {
      const s = sums.get(id);
      const name = configurations[String(id)]?.name ?? `Configuración ${id}`;
      const to = paths.configuration(id);
      if (!s || s.total === 0) {
        return {
          key: String(id),
          name,
          to,
          count: byId.get(id) ?? 0,
          segments: [],
          note: wipedOnlyLine(s) ?? (summary ? 'Sincronización sin reportar' : 'Estado de sincronización no disponible'),
          tone: 'muted',
        };
      }
      const parts = [s.inSync === s.total ? 'Todo sincronizado' : `${s.inSync} sincronizados`];
      if (s.outOfSync) parts.push(`${s.outOfSync} fuera de sincronía`);
      if (s.unsupported) parts.push(`${s.unsupported} agente demasiado antiguo`);
      if (s.neverSeen) parts.push(`${s.neverSeen} sin reportar`);
      if (s.deferred) parts.push(`${s.deferred} configuraciones diferidas`);
      return {
        key: String(id),
        name,
        to,
        count: s.total,
        segments: [
          { value: s.inSync, tone: 'ok' },
          { value: s.outOfSync + s.unsupported, tone: 'warn' },
          { value: s.neverSeen, tone: 'pending' },
        ],
        note: parts.join(' · '),
        tone: s.outOfSync || s.unsupported || s.deferred ? 'warn' : s.inSync === s.total ? 'ok' : 'muted',
      };
    });
    out.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    if (none > 0) {
      out.push({
        key: 'none',
        name: 'Sin configuración',
        count: none,
        segments: [{ value: none, tone: 'pending' }],
        note: `${none} ${plural(none, 'dispositivo no tiene', 'dispositivos no tienen')} nada asignado`,
        tone: 'muted',
      });
    }
    return out;
  }, [devices, configurations, summary]);

  return (
    <Card aria-labelledby="v2-ov-cfg">
      <CardHeader
        spacing={8}
        title="Por configuración"
        titleId="v2-ov-cfg"
        actions={<Link to={paths.configurations}>Gestionar</Link>}
      />
      {loading ? (
        <SkeletonFacts count={3} label="Cargando configuraciones…" />
      ) : unknown ? (
        <EmptyState bare title="Desconocido">
          No se pudieron cargar los dispositivos.
        </EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState bare title="Aún no hay dispositivos">
          Aquí se cuentan los dispositivos según la configuración que usan.
        </EmptyState>
      ) : (
        <ul className="v2-ov-cfgs">
          {rows.map((r) => (
            <li key={r.key} className="v2-ov-cfg">
              <div className="v2-ov-cfg__head">
                {r.to ? (
                  <Link to={r.to} className="v2-ov-cfg__name">
                    {r.name}
                  </Link>
                ) : (
                  <span className="v2-ov-cfg__name">{r.name}</span>
                )}
                <span className="v2-ov-cfg__count">{r.count}</span>
              </div>
              {r.segments.length > 0 ? <StackedBar segments={r.segments} /> : null}
              <span className={`v2-ov-cfg__note is-${r.tone}`}>{r.note}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---- Recent activity ---------------------------------------------------------------------------------------------- */

type ActivityFilter = 'all' | 'commands' | 'events';


const FILTERS: ReadonlyArray<{ value: ActivityFilter; label: string }> = [
  { value: 'all', label: 'Todo' },
  { value: 'commands', label: 'Comandos' },
  { value: 'events', label: 'Eventos del dispositivo' },
];

function RecentActivity({
  activity,
  appNames,
  unknown,
}: {
  activity: ActivityItem[] | null;
  appNames: Record<string, string>;
  unknown?: boolean;
}) {
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const rows = (activity ?? [])
    .filter((a) =>
      filter === 'all' ? true : filter === 'commands' ? a.ev.type === 'commandResult' : a.ev.type !== 'commandResult',
    )
    .slice(0, ACTIVITY_ROWS);

  let body: ReactNode;
  if (unknown)
    body = (
      <EmptyState bare title="Desconocido">
        No se pudieron cargar los dispositivos, así que no se conoce su actividad reciente.
      </EmptyState>
    );
  else if (activity === null) body = <SkeletonRows count={6} compact label="Cargando actividad…" />;
  else if (rows.length === 0)
    body = (
      <EmptyState bare title={filter === 'commands' ? 'Sin resultados de comandos' : 'Sin eventos recientes'}>
        {filter === 'commands'
          ? 'Los resultados de comandos ejecutados por los dispositivos vistos más recientemente aparecen aquí.'
          : 'Los eventos de los dispositivos vistos más recientemente aparecen aquí.'}
      </EmptyState>
    );
  else
    body = (
      <ActivityList aria-label="Actividad reciente">
        {rows.map((a) => {
          const v = eventView(a.ev, appNames, a.commands);
          return (
            <ActivityRow
              key={a.key}
              icon={v.icon}
              tone={v.tone}
              who={deviceDisplayId(a.device)}
              whoTo={paths.device(a.device.number)}
              what={v.what}
              detail={v.detail}
              when={<RelativeTime value={a.ev.ts} />}
            />
          );
        })}
      </ActivityList>
    );

  return (
    <Card padding="list" clip aria-labelledby="v2-ov-act">
      <CardHeader
        inset
        title="Actividad reciente"
        titleId="v2-ov-act"
        actions={<Segmented size="sm" aria-label="Filtrar actividad" options={FILTERS} value={filter} onChange={setFilter} />}
      />
      {body}
    </Card>
  );
}

