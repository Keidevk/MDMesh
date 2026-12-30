import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deviceDisplayId, searchDevices, type DeviceView } from '../../api/devices';
import {
  cancelRollout,
  createRollout,
  getRolloutTargetSummary,
  promoteRollout,
  type ActiveRollout,
  type RolloutCounts,
  type RolloutTargetSummary,
} from '../../api/rollout';
import type { UpdateStatus } from '../../api/updates';
import {
  Button,
  Callout,
  Card,
  CardHeader,
  Checkbox,
  ErrorState,
  IconAlert,
  Modal,
  RelativeTime,
  RolloutSteps,
  SearchInput,
  Skeleton,
  SkeletonRows,
  formatRelative,
  useStickyValue,
  type RolloutStep,
} from '../../ui';
import { CORE_ACTION_ACCESS } from '../../ext/core/access';
import { usePermission } from '../../ext/permissions';
import { rolloutActive, type RolloutState } from './hooks';

const AGENT_PACKAGE = (import.meta.env.VITE_AGENT_PACKAGE as string) || 'com.mdmesh.agent';
/** Devices fetched per search in the canary picker (classic: one page of 200). */
const PICKER_PAGE = 200;
/** How often "current on every device" is checked again, so a device enrolled meanwhile brings the offer back. */
export const SUMMARY_POLL_MS = 30000;

/** Server error keys (RolloutResource) in words. Anything else is shown as the server sent it. */
const ROLLOUT_ERRORS: Record<string, string> = {
  'error.rollout.active': 'Ya hay otro despliegue en curso. Actualiza para verlo.',
  'error.rollout.canary.empty': 'Ninguno de los dispositivos elegidos puede participar. Elige dispositivos que administres.',
  'error.rollout.sha256': 'Esta versión del agente no tiene una suma de comprobación SHA-256 completa, así que no se puede desplegar.',
  'error.rollout.invalid': 'Esta versión del agente está incompleta. Busca actualizaciones y vuelve a intentarlo.',
  'error.rollout.stage': 'El despliegue ya ha avanzado. La página ahora muestra en qué punto está.',
  'error.permission.denied': 'Administrar despliegues requiere permiso para editar dispositivos y acceso a todos los dispositivos.',
};
const rolloutError = (e: unknown) => {
  const m = (e as Error)?.message || 'Algo salió mal.';
  return ROLLOUT_ERRORS[m] ?? m;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const eligibleOf = (c: RolloutCounts) => Math.max(0, c.total - c.ineligible);
const cohortDone = (c: RolloutCounts) => eligibleOf(c) > 0 && c.pending === 0 && c.outstanding === 0;

/** "1 updated · 1 installing · 2 waiting to check in · 1 too old to update itself". */
function cohortNote(c: RolloutCounts): string {
  const parts = [`${c.updated} actualizados`];
  if (c.pending > 0) parts.push(`${c.pending} instalando`);
  if (c.outstanding > 0) parts.push(`${c.outstanding} esperando conexión`);
  if (c.ineligible > 0) parts.push(`${c.ineligible} demasiado ${c.ineligible === 1 ? 'antiguo' : 'antiguos'} para actualizarse ${c.ineligible === 1 ? 'por sí mismo' : 'por sí solos'}`);
  return parts.join(' · ');
}

function promoteHint(c: RolloutCounts): string {
  const n = eligibleOf(c);
  if (n === 0) return 'Ninguno de los dispositivos canario puede instalar el agente por su cuenta. Cancela y elige otros.';
  if (cohortDone(c)) return n === 1 ? 'El dispositivo canario se ha actualizado.' : `Los ${n} dispositivos canario se han actualizado.`;
  if (n === 1) return 'Disponible cuando el dispositivo canario se haya actualizado.';
  if (n === 2) return 'Disponible cuando ambos dispositivos canario se hayan actualizado.';
  return `Disponible cuando los ${n} dispositivos canario se hayan actualizado.`;
}

/** A canary-stage rollout whose canary is every device: there is nobody to promote to, so it can only be finished. */
const wholeFleetCanary = (r: ActiveRollout) => r.stage === 'canary' && r.progress.others === 0;

function steps(r: ActiveRollout, wholeFleet: boolean): RolloutStep[] {
  const c = r.progress.canary;
  const f = r.progress.fleet;
  const canaryOk = cohortDone(c) || r.stage === 'fleet';
  const out: RolloutStep[] = [
    {
      key: 'canary',
      step: 'Paso 1',
      name: 'Canario',
      state: canaryOk ? 'Listo' : eligibleOf(c) === 0 ? 'Bloqueado' : 'En progreso',
      stateTone: canaryOk ? 'ok' : 'warn',
      active: r.stage === 'canary',
      done: c.updated,
      busy: c.pending,
      total: eligibleOf(c),
      note: cohortNote(c),
    },
  ];
  if (r.stage === 'fleet' && f) {
    const fe = eligibleOf(f);
    const done = cohortDone(f) || (fe === 0 && f.total === 0);
    out.push({
      key: 'fleet',
      step: 'Paso 2',
      name: 'Todos los demás',
      state: done ? 'Listo' : 'En progreso',
      stateTone: done ? 'ok' : 'warn',
      active: true,
      done: f.updated,
      busy: f.pending,
      total: fe,
      note: f.total === 0 ? 'No hay otros dispositivos.' : cohortNote(f),
    });
  } else if (wholeFleet) {
    out.push({
      key: 'fleet',
      step: 'Paso 2',
      name: 'Todos los demás',
      state: 'No necesario',
      stateTone: 'muted',
      done: 0,
      total: 0,
      ofLabel: 'otros dispositivos',
      note: 'Todos los dispositivos están en el canario.',
    });
  } else {
    out.push({
      key: 'fleet',
      step: 'Paso 2',
      name: 'Todos los demás',
      state: 'En espera',
      stateTone: 'muted',
      done: 0,
      total: null,
      ofLabel: 'del resto de los dispositivos',
      note: 'Empieza cuando promueves el despliegue.',
    });
  }
  return out;
}

/* ---- canary picker ---------------------------------------------------------------------------------------- */

function CanaryPicker({
  open,
  version,
  busy,
  error,
  onCancel,
  onStart,
}: {
  open: boolean;
  version: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onStart: (numbers: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [devices, setDevices] = useState<DeviceView[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [selected, setSelected] = useState<Map<string, DeviceView>>(new Map());
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    if (!open) return;
    const id = ++seq.current;
    const t = setTimeout(
      () => {
        setLoading(true);
        setLoadErr(null);
        searchDevices({ value: query.trim(), pageSize: PICKER_PAGE })
          .then((r) => {
            if (id !== seq.current) return;
            setDevices(r.devices?.items ?? []);
            setTotal(r.devices?.totalItemsCount ?? 0);
          })
          .catch((e) => {
            if (id === seq.current) setLoadErr((e as Error).message || '');
          })
          .finally(() => {
            if (id === seq.current) setLoading(false);
          });
      },
      query ? 250 : 0,
    );
    return () => clearTimeout(t);
  }, [open, query, retry]);

  const toggle = (d: DeviceView) =>
    setSelected((s) => {
      const next = new Map(s);
      if (next.has(d.number)) next.delete(d.number);
      else next.set(d.number, d);
      return next;
    });

  const n = selected.size;
  return (
    <Modal
      open={open}
      onClose={() => !busy && onCancel()}
      dismissOnBackdrop={false}
      size="md"
      title="Elegir dispositivos canario"
      description={
        <>
          Ellos reciben el agente <span className="v2-num">{version}</span> primero. Cuando se hayan actualizado,
          lo promueves a todos los demás.
        </>
      }
      footer={
        <>
          <span className="v2-settings-picker__count" aria-live="polite">
            {n === 1 ? `${n} dispositivo seleccionado` : `${n} dispositivos seleccionados`}
          </span>
          <Button size="lg" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="primary" size="lg" onClick={() => onStart(Array.from(selected.keys()))} disabled={busy || n === 0}>
            {busy ? 'Iniciando…' : `Iniciar canario (${n})`}
          </Button>
        </>
      }
    >
      <div className="v2-settings-picker">
        <SearchInput
          value={query}
          onChange={setQuery}
          aria-label="Buscar dispositivos"
          placeholder="Buscar por número o descripción"
        />
        {error ? (
          <Callout tone="alert" role="alert" icon={<IconAlert />}>
            {error}
          </Callout>
        ) : null}
        {loadErr !== null ? (
          <ErrorState thing="dispositivos" detail={loadErr || undefined} onRetry={() => setRetry((r) => r + 1)} retrying={loading} />
        ) : null}
        <ul className="v2-settings-picker__list" aria-label="Dispositivos" aria-busy={loading || undefined}>
          {devices.map((d) => (
            <li key={d.id}>
              <Checkbox
                checked={selected.has(d.number)}
                onChange={() => toggle(d)}
                label={
                  <span className="v2-settings-picker__dev">
                    <span className="v2-mono">{deviceDisplayId(d)}</span>
                    {d.description ? <span className="v2-settings-picker__desc">{d.description}</span> : null}
                    {d.lastUpdate ? (
                      <RelativeTime value={d.lastUpdate} prefix="visto " className="v2-settings-picker__seen" />
                    ) : null}
                  </span>
                }
              />
            </li>
          ))}
        </ul>
        {!loading && loadErr === null && devices.length === 0 ? (
          <p className="v2-settings-muted">{query ? 'Ningún dispositivo coincide.' : 'Aún no hay dispositivos inscritos.'}</p>
        ) : null}
        {loading && devices.length === 0 ? <SkeletonRows count={4} compact label="Cargando dispositivos" /> : null}
        {total > devices.length ? (
          <p className="v2-settings-muted">
            Mostrando {devices.length} de {total} dispositivos. Busca para encontrar otros.
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

/* ---- section ---------------------------------------------------------------------------------------------- */

type Confirm = 'promote' | 'cancel' | null;

/** Settings → Agent rollout: canary devices first, then promote to everyone else; finish or cancel. */
export function RolloutSection({
  id,
  ro,
  status,
  statusLoaded,
}: {
  id: string;
  ro: RolloutState;
  status: UpdateStatus | null;
  statusLoaded: boolean;
}) {
  const { rollout, loaded, loadError } = ro;
  const active = rolloutActive(rollout) ? rollout : null;
  const apk = status?.apk ?? null;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  // A rollout that ends (here or elsewhere) takes its open confirmation with it, so it can't reopen on the next one.
  const hasActive = !!active;
  useEffect(() => {
    if (!hasActive) setConfirm(null);
  }, [hasActive]);
  const [picking, setPicking] = useState(false);
  // Each opening of the picker starts blank (a new key); closed, it stays mounted to animate out.
  const [pickSession, setPickSession] = useState(0);
  const [pickErr, setPickErr] = useState<string | null>(null);
  const [summary, setSummary] = useState<RolloutTargetSummary | null>(null);
  const summaryRequest = useRef(0);
  // Starting, promoting and stopping a rollout queue commands on the whole fleet (ext/core/access.ts): a role without
  // edit_devices, or a user limited to some device groups, sees the rollout without its buttons.
  const canEdit = usePermission(CORE_ACTION_ACCESS.rollout);
  // A canary of every device can only be finished. Whole-fleet reach comes with canEdit, so for an editor `others`
  // counts the whole fleet; a user limited to some groups may simply not see the other devices.
  const wholeFleet = canEdit && !!active && wholeFleetCanary(active);
  const items = useMemo(() => (active ? steps(active, wholeFleet) : []), [active, wholeFleet]);

  const refreshSummary = useCallback(() => {
    const request = ++summaryRequest.current;
    if (!apk?.available) {
      setSummary(null);
      return;
    }
    return getRolloutTargetSummary(apk.version)
      .then((next) => { if (request === summaryRequest.current) setSummary(next); })
      .catch(() => { if (request === summaryRequest.current) setSummary(null); });
  }, [apk?.available, apk?.version]);

  // A rollout can finish during Settings' normal polling. Its target summary must be refreshed
  // when that active rollout disappears, otherwise the old incomplete summary offers it again.
  useEffect(() => {
    void refreshSummary();
  }, [refreshSummary, active?.id]);

  // Nothing polls while no rollout runs, so check "current on every device" again now and then: a device enrolled
  // since, on an older agent, brings the start-rollout offer back without a reload.
  const current = !active && !!summary?.complete;
  useEffect(() => {
    if (!current) return;
    const t = setInterval(() => {
      if (document.visibilityState !== 'hidden') void refreshSummary();
    }, SUMMARY_POLL_MS);
    return () => clearInterval(t);
  }, [current, refreshSummary]);

  const start = async (numbers: string[]) => {
    if (!apk) return;
    setBusy(true);
    setPickErr(null);
    try {
      const created = await createRollout({
        targetVersion: apk.version,
        packageName: AGENT_PACKAGE,
        apkVersionCode: apk.versionCode,
        apkSha256: apk.sha256,
        canaryDeviceNumbers: numbers,
      });
      ro.set(created);
      setPicking(false);
      setErr(null);
      void ro.refresh();
    } catch (e) {
      setPickErr(rolloutError(e));
    } finally {
      setBusy(false);
    }
  };

  const promote = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    try {
      ro.set(await promoteRollout(active.id));
      void ro.refresh();
    } catch (e) {
      setErr(rolloutError(e));
      void ro.refresh();
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const stop = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    try {
      await cancelRollout(active.id);
      ro.set(null);
      void ro.refresh();
    } catch (e) {
      setErr(rolloutError(e));
      void ro.refresh(); // show what the server has now, as a failed promote does
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const titleId = `${id}-title`;
  const fleet = active?.stage === 'fleet';
  // Finish, not Cancel or Promote: the fleet stage, or a canary of every device.
  const finishing = fleet || wholeFleet;
  const remaining = active
    ? (() => {
        const c = fleet ? active.progress.fleet : active.progress.canary;
        return c ? c.pending + c.outstanding : 0;
      })()
    : 0;
  // What the promote and stop dialogs say, kept while they animate closed (the rollout may be gone by then).
  const shownConfirm = useStickyValue(
    confirm && active ? { kind: confirm, finishing, remaining, version: active.targetVersion } : null,
  );

  return (
    <Card id={id} aria-labelledby={titleId} gap={12} className="v2-settings-card">
      {active ? (
        <CardHeader
          title="Despliegue del agente"
          titleId={titleId}
          subtitle={
            <>
              Actualizando el agente a <span className="v2-num">{active.targetVersion}</span>
              {fleet
                ? ' en todos los dispositivos.'
                : ` en ${plural(eligibleOf(active.progress.canary), 'dispositivo canario', 'dispositivos canario')} primero, luego el resto de los dispositivos.`}{' '}
              Iniciado {formatRelative(active.createdAt, Date.now(), 'long').replace(/^Y/, 'y')}.
            </>
          }
          actions={
            !canEdit ? undefined : finishing ? (
              <Button size="sm" onClick={() => setConfirm('cancel')} disabled={busy}>
                Finalizar despliegue
              </Button>
            ) : (
              <Button size="sm" variant="danger" onClick={() => setConfirm('cancel')} disabled={busy}>
                Cancelar despliegue
              </Button>
            )
          }
        />
      ) : (
        <CardHeader title="Despliegue del agente" titleId={titleId} />
      )}

      {loadError ? (
        <Callout tone="warn" icon={<IconAlert />}>
          No se pudo actualizar el despliegue: {rolloutError({ message: loadError })}
        </Callout>
      ) : null}
      {err ? (
        <Callout tone="alert" role="alert" icon={<IconAlert />}>
          {err}
        </Callout>
      ) : null}

      {active ? (
        <>
          <RolloutSteps steps={items} />
          {finishing && !fleet ? (
            <p className="v2-settings-promote__hint">
              {remaining === 0
                ? 'Todos los dispositivos están en el canario, así que no hay a quién promover. Finaliza el despliegue para cerrarlo.'
                : 'Todos los dispositivos están en el canario. El despliegue se cierra cuando se actualicen; si alguno no puede, finalízalo.'}
            </p>
          ) : !fleet ? (
            <div className="v2-settings-promote">
              {canEdit ? (
                <Button
                  variant="primary"
                  disabled={busy || !cohortDone(active.progress.canary)}
                  onClick={() => setConfirm('promote')}
                >
                  Promover a todos los demás
                </Button>
              ) : null}
              <span className="v2-settings-promote__hint">{promoteHint(active.progress.canary)}</span>
            </div>
          ) : (
            <p className="v2-settings-promote__hint">
              {remaining === 0
                ? 'Todos los dispositivos que pueden actualizarse ya tienen el agente nuevo. Finaliza el despliegue para cerrarlo.'
                : 'Los dispositivos sin conexión reciben la actualización cuando vuelvan a conectarse. Finaliza el despliegue cuando termines.'}
            </p>
          )}
        </>
      ) : !loaded || (!statusLoaded && !loadError) ? (
        <div className="v2-settings-skel" role="status">
          <span className="v2-visually-hidden">Comprobando si hay un despliegue</span>
          <Skeleton width="60%" />
        </div>
      ) : apk?.available && summary?.complete ? (
        <p className="v2-settings-muted">
          El agente <span className="v2-num">{apk.version}</span> está al día en todos los dispositivos que pueden actualizarse solos.
        </p>
      ) : apk?.available ? (
        <div className="v2-settings-start">
          <div className="v2-settings-start__text">
            <span className="v2-settings-start__label">
              El agente <span className="v2-num">{apk.version}</span> está listo para desplegarse
            </span>
            <span className="v2-settings-start__help">
              Elige algunos dispositivos canario para actualizar primero. Cuando se hayan actualizado, promuévelo a todos los demás.
            </span>
          </div>
          {canEdit ? (
            <Button
              variant="primary"
              onClick={() => {
                setPickErr(null);
                setPickSession((n) => n + 1);
                setPicking(true);
              }}
            >
              Desplegar agente
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="v2-settings-muted">
          No hay ningún despliegue en curso. Cada versión verificada del servidor trae un agente nuevo; cuando el
          actualizador lo haya descargado, puedes desplegarlo en los dispositivos aquí.
        </p>
      )}

      {apk ? (
        <CanaryPicker
          key={pickSession}
          open={picking}
          version={apk.version}
          busy={busy}
          error={pickErr}
          onCancel={() => setPicking(false)}
          onStart={(nums) => void start(nums)}
        />
      ) : null}

      <Modal
        open={confirm === 'promote' && !!active}
        onClose={() => !busy && setConfirm(null)}
        size="sm"
        title="¿Promover a todos los demás?"
        footer={
          <>
            <Button size="lg" onClick={() => setConfirm(null)} disabled={busy}>
              Todavía no
            </Button>
            <Button variant="primary" size="lg" onClick={() => void promote()} disabled={busy}>
              {busy ? 'Promoviendo…' : 'Promover'}
            </Button>
          </>
        }
      >
        <p className="v2-settings-modal-text">
          El agente <span className="v2-num">{shownConfirm?.version}</span> se envía a todos los demás dispositivos que
          puedan instalarlo. Los dispositivos sin conexión lo reciben cuando vuelvan a conectarse.
        </p>
      </Modal>

      <Modal
        open={confirm === 'cancel' && !!active}
        onClose={() => !busy && setConfirm(null)}
        role="alertdialog"
        size="sm"
        title={shownConfirm?.finishing ? '¿Finalizar este despliegue?' : '¿Cancelar este despliegue?'}
        footer={
          <>
            <Button size="lg" onClick={() => setConfirm(null)} disabled={busy}>
              Mantenerlo en curso
            </Button>
            {/* Stopping is not undone, but nothing is lost: devices keep what they installed (danger, not solid). */}
            <Button
              variant={shownConfirm?.finishing ? 'primary' : 'danger'}
              size="lg"
              onClick={() => void stop()}
              disabled={busy}
            >
              {busy ? 'Deteniendo…' : shownConfirm?.finishing ? 'Finalizar despliegue' : 'Cancelar despliegue'}
            </Button>
          </>
        }
      >
        <p className="v2-settings-modal-text">
          {shownConfirm && shownConfirm.remaining > 0
            ? `${shownConfirm.remaining === 1 ? '1 dispositivo aún no se ha actualizado y ya no se le ofrecerá' : `${shownConfirm.remaining} dispositivos aún no se han actualizado y ya no se les ofrecerá`} el agente ${shownConfirm.version}. `
            : ''}
          Las instalaciones ya en curso terminan solas, y los dispositivos que se actualizaron conservan el agente nuevo.
        </p>
      </Modal>
    </Card>
  );
}
