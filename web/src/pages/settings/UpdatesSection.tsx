import { useId, useMemo, useState } from 'react';
import { applyUpdate, checkForUpdates, setAutoUpdate, type UpdateStatus } from '../../api/updates';
import { useMayManageDeployment } from '../../auth/useMayManageDeployment';
import {
  Badge,
  Button,
  ButtonAnchor,
  Callout,
  Card,
  CardHeader,
  CopyField,
  IconAlert,
  IconCheck,
  IconInfo,
  IconShield,
  Modal,
  Notice,
  RelativeTime,
  Skeleton,
  Stepper,
  Toggle,
  Tooltip,
  cx,
  formatRelative,
  LinkButton,
} from '../../ui';
import { applyRunning, type SupervisorState } from '../../data/useSupervisor';
import { entrySize, parseReleaseEntries, type ReleaseEntry } from '../../data/releaseNotes';
import type { Block, NotesSection } from '../../whatsnew/changelog';
import { InlineText, NotesList } from '../../whatsnew/NotesView';
import {
  applyPhaseLabel,
  lastCheckError,
  missedSecurity,
  missedSecurityLink,
  missedSecurityText,
  safeReleaseUrl,
} from '../../data/updateStatus';

/** Apply phases in order (supervisor APPLY_PHASES before `done`). */
const PHASES = ['authorizing', 'backup', 'pull', 'recreate', 'healthcheck'] as const;
const PHASE_STEP: Record<(typeof PHASES)[number], string> = {
  authorizing: 'Autorizar',
  backup: 'Respaldar',
  pull: 'Descargar',
  recreate: 'Reiniciar',
  healthcheck: 'Comprobación de estado',
};
/** Why the automatic-updates switch is read-only for everyone but the admin who runs the install. */
const AUTO_LOCKED_REASON = 'Solo un superadministrador, o el administrador de una instalación de un solo cliente, puede cambiar esto.';
/** Source installs (APPLY_SUPPORTED=0) update from the shell: the documented commands (README, classic Settings). */
const MANUAL_STEPS = [
  { label: 'Docker, instalado desde el código fuente', cmd: './setup.sh --update' },
  { label: 'Instalación nativa', cmd: 'sudo ./setup.sh --update --native' },
] as const;

const DONE_NOTICE_MS = 24 * 60 * 60 * 1000;

function releasedOn(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "3 minutes ago", "yesterday", or a date, for use mid-sentence. */
function ago(ms: number): string {
  const r = formatRelative(ms, Date.now(), 'long');
  return r === 'Ayer' ? 'ayer' : r;
}

function channelLabel(ch: string | null | undefined): string | null {
  if (!ch) return null;
  return `Canal ${ch.charAt(0).toUpperCase()}${ch.slice(1)}`;
}

/** Up to this many items per group, and no Under the hood, while the notes are folded. */
const FOLDED_ITEMS = 3;
/** Notes longer than this (items and paragraphs, all entries) start folded. */
const FOLD_OVER = 6;

/** "22 Oct 2026" from a heading's date or an ISO time. */
function noteDate(d: string | null): string | null {
  if (!d) return null;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00` : d);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null;
}

const noNavigation = () => {};
function NotesBlocks({ blocks, folded }: { blocks: Block[]; folded: boolean }) {
  return (
    <>
      {blocks.map((b, i) =>
        b.kind === 'list' ? (
          <NotesList
            key={i}
            items={folded ? b.items.slice(0, FOLDED_ITEMS) : b.items}
            onNavigate={noNavigation}
            className="v2-relnotes__list"
            links="feed"
          />
        ) : (
          <p key={i} className="v2-relnotes__p">
            <InlineText text={b.text} onNavigate={noNavigation} links="feed" />
          </p>
        ),
      )}
    </>
  );
}

const groupSize = (g: NotesSection) => g.blocks.reduce((n, b) => n + (b.kind === 'list' ? b.items.length : 1), 0);

/** One release: version and date, its one-line summary, then its items grouped under New, Fixes, Security and so on. */
function ReleaseNotesEntry({ entry, folded }: { entry: ReleaseEntry; folded: boolean }) {
  const headId = useId();
  const date = noteDate(entry.date);
  const groups = folded ? entry.groups.filter((g) => g.kind !== 'underTheHood') : entry.groups;
  return (
    <article className="v2-relnotes__entry" aria-labelledby={headId}>
      <header className="v2-relnotes__head">
        <h3 id={headId} className="v2-relnotes__version">
          {entry.version ? (
            <>
              Versión <span className="v2-num">{entry.version}</span>
            </>
          ) : (
            'Notas de la versión'
          )}
        </h3>
        {date ? <span className="v2-relnotes__date">{date}</span> : null}
        {entry.security ? (
          <Badge tone="alert" size="sm">
            Correcciones de seguridad
          </Badge>
        ) : null}
      </header>
      {entry.headline ? (
        <p className="v2-relnotes__headline">
          <InlineText text={entry.headline} onNavigate={noNavigation} links="feed" />
        </p>
      ) : null}
      {!folded && entry.intro.length ? <NotesBlocks blocks={entry.intro} folded={false} /> : null}
      {groups.map((g, i) => (
        <div key={i} className="v2-relnotes__group">
          <h4 className="v2-eyebrow v2-relnotes__label">
            {g.title}
            <span className="v2-relnotes__count v2-num">{groupSize(g)}</span>
          </h4>
          <NotesBlocks blocks={g.blocks} folded={folded} />
        </div>
      ))}
    </article>
  );
}

/**
 * The ready release's notes as a short changelog: an entry per release, newest first. Long notes start folded (the
 * newest entry, a few items per group, no Under the hood) behind "Show all notes".
 */
function ReleaseNotes({ status }: { status: UpdateStatus }) {
  const entries = useMemo(
    () => parseReleaseEntries(status.release?.notes, status.latest, status.release?.publishedAt),
    [status.release?.notes, status.latest, status.release?.publishedAt],
  );
  const total = entries.reduce((n, e) => n + entrySize(e), 0);
  const long = total > FOLD_OVER || entries.length > 1;
  const [open, setOpen] = useState(false);
  const id = useId();
  if (entries.length === 0) return null;
  const folded = long && !open;
  return (
    <div className="v2-relnotes-wrap">
      <div id={id} className="v2-relnotes">
        {(folded ? entries.slice(0, 1) : entries).map((e, i) => (
          <ReleaseNotesEntry key={i} entry={e} folded={folded} />
        ))}
      </div>
      {long ? (
        <LinkButton aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
          {open ? 'Mostrar menos' : `Mostrar todas las notas (${total})`}
        </LinkButton>
      ) : null}
    </div>
  );
}

/** Settings → Updates: check, the ready release, apply with live progress, automatic updates. */
export function UpdatesSection({
  id,
  sup,
  rolloutHref,
}: {
  id: string;
  sup: SupervisorState;
  /** In-page link to the agent rollout section. */
  rolloutHref: string;
}) {
  const { status: s, loaded, reachable } = sup;
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [starting, setStarting] = useState(false);
  const [applyErr, setApplyErr] = useState<string | null>(null);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoErr, setAutoErr] = useState<string | null>(null);
  // The supervisor refuses checking, updating, rolling back and the switch to anyone but the admin who runs the install
  // (v0.3.8: a super-admin, or the org admin of a single-customer install; the server's deploymentAdmin). Anyone else
  // sees the status only.
  const canManage = useMayManageDeployment();

  const checkNow = async () => {
    setChecking(true);
    setCheckMsg(null);
    const x = await checkForUpdates();
    setChecking(false);
    if (x) sup.setStatus(x);
    else setCheckMsg('No se pudieron buscar actualizaciones. Inténtalo de nuevo en un minuto.');
  };

  const applyNow = async () => {
    setStarting(true);
    setApplyErr(null);
    const r = await applyUpdate();
    setStarting(false);
    setConfirming(false);
    if (!r.ok) setApplyErr(r.error || 'La actualización no se inició.');
    void sup.refresh(); // shows the progress at once and polls every 3 s while it runs
  };

  const toggleAuto = async (next: boolean) => {
    setAutoSaving(true);
    setAutoErr(null);
    const r = await setAutoUpdate(next);
    setAutoSaving(false);
    if (!r.ok) {
      setAutoErr(r.error ? `No se pudo guardar: ${r.error}` : 'No se pudo guardar.');
      return;
    }
    sup.patch({ auto: next });
  };

  const apply = s?.apply ?? null;
  const running = applyRunning(s);
  const failed = !!apply && (apply.phase === 'failed' || apply.phase === 'rolled_back');
  const justDone =
    !!apply && apply.phase === 'done' && !!apply.finishedAt && Date.now() - apply.finishedAt < DONE_NOTICE_MS;
  const canApply = s?.applySupported !== false;
  const lastError = lastCheckError(s);
  const releaseUrl = safeReleaseUrl(s?.release?.url);
  const missed = missedSecurity(s);
  const missedLink = missedSecurityLink(missed, s?.release?.url);

  const header = (
    <CardHeader
      title="Actualizaciones"
      titleId={`${id}-title`}
      actions={
        !loaded ? null : s ? (
          <>
            <span className="v2-settings-meta">
              {s.checkedAt ? <RelativeTime value={s.checkedAt} style="long" prefix="Comprobado " /> : 'Aún no comprobado'}
            </span>
            {canManage ? (
              <Button size="sm" onClick={() => void checkNow()} disabled={checking || running}>
                {checking ? 'Comprobando…' : 'Comprobar ahora'}
              </Button>
            ) : null}
          </>
        ) : (
          <Button size="sm" onClick={() => void sup.refresh()}>
            Reintentar
          </Button>
        )
      }
    />
  );

  return (
    <Card id={id} aria-labelledby={`${id}-title`} gap={12} className="v2-settings-card">
      {header}

      {!loaded ? (
        <div className="v2-settings-skel" role="status">
          <span className="v2-visually-hidden">Buscando actualizaciones</span>
          <Skeleton height="title" width="45%" />
          <Skeleton width="80%" />
        </div>
      ) : null}

      {loaded && !s ? (
        <Callout tone="info" icon={<IconInfo />}>
          No se puede llegar al actualizador, así que esta consola no puede buscar ni instalar actualizaciones. Se ejecuta
          junto al servidor (el servicio <span className="v2-mono">supervisor</span>) y sirve{' '}
          <span className="v2-mono">/update</span>.
        </Callout>
      ) : null}

      {s && !reachable ? (
        <p className="v2-settings-muted" role="status">
          No se puede llegar al actualizador ahora mismo. Se muestra el último estado que informó.
        </p>
      ) : null}

      {checkMsg ? (
        <Callout tone="alert" role="alert" icon={<IconAlert />}>
          {checkMsg}
        </Callout>
      ) : null}
      {s && lastError && !checkMsg ? (
        <Callout tone="warn" icon={<IconAlert />}>
          La última comprobación falló: {lastError}
        </Callout>
      ) : null}
      {applyErr ? (
        <Callout tone="alert" role="alert" icon={<IconAlert />}>
          La actualización no se inició: {applyErr}
        </Callout>
      ) : null}

      {/* Apply in progress: live phase, polled every 3 s. */}
      {s && running && apply ? (
        <div className="v2-settings-upd v2-settings-upd--busy">
          <div className="v2-settings-upd__titleline">
            <span className="v2-settings-upd__title">
              Actualizando a Celluclock <span className="v2-num">{apply.toVersion}</span>
            </span>
            {apply.trigger === 'auto' ? <Badge tone="neutral" size="md">Iniciada automáticamente</Badge> : null}
          </div>
          {apply.phase === 'rollback' ? null : (
            <Stepper
              aria-label="Progreso de la actualización"
              steps={PHASES.map((p) => PHASE_STEP[p])}
              current={Math.max(0, PHASES.indexOf(apply.phase as (typeof PHASES)[number]))}
            />
          )}
          <p className={cx('v2-settings-upd__line', apply.phase === 'rollback' && 'is-warn')} role="status" aria-live="polite">
            {applyPhaseLabel(apply.phase)}
            {apply.startedAt ? ` Iniciada ${ago(apply.startedAt)}.` : null}
          </p>
          {apply.error ? <p className="v2-settings-upd__line is-warn">{apply.error}</p> : null}
          <p className="v2-settings-upd__help">
            La consola puede dejar de responder por un minuto mientras se reinicia el servidor. Esta página sigue
            comprobando y se pone al día por su cuenta.
          </p>
        </div>
      ) : null}

      {/* The last apply failed or rolled back. */}
      {s && failed && apply ? (
        <div className="v2-settings-upd v2-settings-upd--alert" role="alert">
          <span className="v2-settings-upd__title">
            La actualización a <span className="v2-num">{apply.toVersion}</span>
            {apply.phase === 'rolled_back' ? ' se revirtió' : ' falló'}
          </span>
          <p className="v2-settings-upd__help">
            {apply.phase === 'rolled_back' ? (
              <>
                No superó sus comprobaciones, así que el servidor volvió a{' '}
                <span className="v2-num">{apply.fromVersion}</span> y a su copia de seguridad de la base de datos.
              </>
            ) : (
              <>Se detuvo y no pudo revertirse por su cuenta. La recuperación puede volver a la copia de seguridad o reintentar.</>
            )}
            {apply.finishedAt ? <> Terminada {ago(apply.finishedAt)}.</> : null}
          </p>
          {apply.error ? <p className="v2-settings-upd__error v2-mono">{apply.error}</p> : null}
          <div className="v2-settings-upd__actions">
            <ButtonAnchor href="/recovery" size="lg">
              Abrir recuperación
            </ButtonAnchor>
          </div>
        </div>
      ) : null}

      {s && justDone && apply && !running ? (
        <Callout tone="ok" role="status" icon={<IconCheck />}>
          <span className="v2-settings-callout-row">
            <span>
              Actualizado a Celluclock <span className="v2-num">{apply.toVersion}</span>{' '}
              {ago(apply.finishedAt as number)}. Recarga para usar la nueva consola.
            </span>
            <Button size="sm" onClick={() => window.location.reload()}>
              Recargar
            </Button>
          </span>
        </Callout>
      ) : null}

      {/* The offered release skips over security releases this server never got (the supervisor's missedSecurity, from
          the verified manifest). Amber, not red: nothing failed, and the update below includes the fixes. */}
      {s && s.latest && missed.length > 0 && !running ? (
        <Notice
          tone="warn"
          icon={<IconShield size={16} />}
          title="Correcciones de seguridad faltantes"
          className="v2-settings-secnotice"
          action={
            missedLink ? (
              <a className="v2-settings-link" href={missedLink.href} target="_blank" rel="noreferrer">
                {missedLink.label} ↗
              </a>
            ) : undefined
          }
        >
          <p>{missedSecurityText(missed, s.current, s.latest)}</p>
        </Notice>
      ) : null}

      {/* A release is ready. */}
      {s && s.updateAvailable && s.latest && !running ? (
        <div className="v2-settings-upd v2-settings-upd--ready">
          <div className="v2-settings-upd__titleline">
            <span className="v2-settings-upd__title">
              Celluclock <span className="v2-num">{s.latest}</span> está lista
            </span>
            {s.verified ? (
              <Badge tone="ok" size="md" icon={<IconCheck size={12} />}>
                Firma verificada
              </Badge>
            ) : (
              <Badge tone="warn" size="md" icon={<IconAlert size={12} />}>
                Firma no verificada
              </Badge>
            )}
            {channelLabel(s.channel) || releasedOn(s.release?.publishedAt) ? (
              <span className="v2-settings-meta">
                {[channelLabel(s.channel), releasedOn(s.release?.publishedAt) && `publicada el ${releasedOn(s.release?.publishedAt)}`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            ) : null}
          </div>

          <ReleaseNotes status={s} />

          {canApply ? (
            // Without the Update button, its help ("Takes about 2 minutes…") goes too, and a line says who can update;
            // the unverified warning stays.
            <div className="v2-settings-upd__actions">
              {canManage ? (
                <Button
                  variant="primary"
                  size="lg"
                  disabled={!s.verified || starting}
                  onClick={() => setConfirming(true)}
                >
                  Actualizar servidor y consola
                </Button>
              ) : null}
              {releaseUrl ? (
                <a className="v2-settings-link" href={releaseUrl} target="_blank" rel="noreferrer">
                  Notas completas de la versión ↗
                </a>
              ) : null}
              {!canManage ? (
                <span className="v2-settings-upd__help v2-settings-upd__sentence">
                  Solo un superadministrador, o el administrador de una instalación de un solo cliente, puede actualizar.
                </span>
              ) : null}
              {canManage || !s.verified ? (
                <span className={cx('v2-settings-upd__help', 'v2-settings-upd__sentence', !s.verified && 'is-alert')}>
                  {s.verified
                    ? 'Tarda unos 2 minutos. La base de datos se respalda primero y los dispositivos siguen funcionando mientras se reinicia la consola.'
                    : 'No se pudo verificar la firma de la versión, así que no se puede instalar.'}
                </span>
              ) : null}
            </div>
          ) : (
            <div className="v2-settings-manual">
              <p className="v2-settings-upd__help">
                Este servidor no puede actualizarse solo: se instaló desde el código fuente o con el instalador nativo.
                Actualízalo desde la terminal del servidor, en la carpeta de Celluclock:
              </p>
              {MANUAL_STEPS.map((m) => (
                <div key={m.label} className="v2-settings-manual__row">
                  <span className="v2-settings-manual__label">{m.label}</span>
                  <CopyField value={m.cmd} aria-label={`comando de actualización de ${m.label}`} />
                </div>
              ))}
              {releaseUrl ? (
                <a className="v2-settings-link" href={releaseUrl} target="_blank" rel="noreferrer">
                  Notas completas de la versión ↗
                </a>
              ) : null}
            </div>
          )}
          {s.apk?.available ? (
            <p className="v2-settings-upd__help">
              La versión incluye el agente <span className="v2-num">{s.apk.version}</span>.{' '}
              <a href={rolloutHref}>Despliégalo en los dispositivos</a> después de actualizar el servidor.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Nothing to install. */}
      {s && !s.updateAvailable && !running ? (
        <div className="v2-settings-uptodate">
          <span className="v2-settings-uptodate__icon" aria-hidden="true">
            <IconCheck size={12} />
          </span>
          <span>
            Celluclock <span className="v2-num">{s.current}</span> es la versión más reciente
            {channelLabel(s.channel) ? ` en el ${channelLabel(s.channel)?.toLowerCase()}` : ''}.
          </span>
        </div>
      ) : null}
      {s && !s.updateAvailable && s.latest && !s.verified && s.latest !== s.current ? (
        <Callout tone="warn" icon={<IconAlert />}>
          Se encontró Celluclock <span className="v2-num">{s.latest}</span>, pero no se pudo verificar su firma, así que
          no se ofrecerá ni se instalará.
        </Callout>
      ) : null}

      {/* Automatic updates: only where the updater can apply (APPLY_SUPPORTED); stored in its auto.json. */}
      {s && canApply ? (
        <div className="v2-settings-auto">
          <div className="v2-settings-auto__text">
            <span id={`${id}-auto`} className="v2-settings-auto__label">
              Instalar actualizaciones automáticamente
            </span>
            <span id={`${id}-auto-help`} className="v2-settings-auto__help">
              Las versiones verificadas se instalan dentro de unas horas tras su publicación. Las versiones no verificadas nunca se instalan solas.
            </span>
            {canManage ? null : (
              <span id={`${id}-auto-locked`} className="v2-visually-hidden">
                {AUTO_LOCKED_REASON}
              </span>
            )}
          </div>
          {canManage ? (
            <Toggle
              aria-labelledby={`${id}-auto`}
              aria-describedby={`${id}-auto-help`}
              checked={!!s.auto}
              disabled={autoSaving}
              onChange={(v) => void toggleAuto(v)}
            />
          ) : (
            // Read-only, not `disabled`: it stays focusable so keyboard users get the reason too (aria-disabled).
            <Tooltip content={AUTO_LOCKED_REASON}>
              <Toggle
                className="is-locked"
                aria-labelledby={`${id}-auto`}
                aria-describedby={`${id}-auto-help ${id}-auto-locked`}
                aria-disabled="true"
                checked={!!s.auto}
                onClick={(e) => e.preventDefault()}
                onChange={() => {}}
              />
            </Tooltip>
          )}
          {s.auto && s.autoSkipped && s.autoSkipped === s.latest ? (
            <p className="v2-settings-auto__note">
              Las actualizaciones automáticas no volverán a instalar <span className="v2-num">{s.autoSkipped}</span>, porque su
              última actualización falló o se revirtió.{' '}
              {canManage ? 'Actualizar la instala manualmente; una versión más reciente se instala sola.' : 'Una versión más reciente se instala sola.'}
            </p>
          ) : null}
          {autoErr ? (
            <p className="v2-settings-auto__note is-alert" role="alert">
              {autoErr}
            </p>
          ) : null}
        </div>
      ) : null}

      <Modal
        open={confirming}
        onClose={() => !starting && setConfirming(false)}
        role="alertdialog"
        size="sm"
        dismissOnBackdrop={!starting}
        title={`¿Actualizar a Celluclock ${s?.latest ?? ''}?`}
        footer={
          <>
            <Button size="lg" onClick={() => setConfirming(false)} disabled={starting}>
              Cancelar
            </Button>
            <Button variant="primary" size="lg" onClick={() => void applyNow()} disabled={starting}>
              {starting ? 'Iniciando…' : 'Actualizar ahora'}
            </Button>
          </>
        }
      >
        <p className="v2-settings-modal-text">
          El servidor y la consola se reinician, lo que tarda unos 2 minutos. La base de datos se respalda primero y la
          actualización se revierte sola si falla. Los dispositivos siguen funcionando y se reconectan cuando el servidor vuelve.
        </p>
      </Modal>
    </Card>
  );
}
