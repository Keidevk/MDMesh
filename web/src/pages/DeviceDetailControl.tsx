import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  ACTION_TEMPLATES,
  CLEAR_PIN_LOCKOUT_AGENT,
  type CommandHistoryItem,
  type CommandTemplateExt,
} from '../api/commands';
import { DEVICE_RESET_LABEL, DEVICE_RESET_REVISION, SOME_DEFERRED_LABEL, staleCause, summarizeStatus, type ConfigStatus } from '../api/configSync';
import type { DeviceEvent } from '../api/events';
import { DO_NOT_TRACK_HINT } from '../api/locationTracking';
import { paths } from '../routes';
import {
  Button,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  Field,
  IconAlert,
  IconCheckSmall,
  IconCrossSmall,
  IconDashSmall,
  IconDownload,
  IconEnterKiosk,
  IconExitKiosk,
  IconFactoryReset,
  IconHistory,
  IconKey,
  IconLock,
  IconPower,
  IconRing,
  IconScreenMessage,
  IconStopRing,
  IconSync,
  IconWarning,
  Input,
  Modal,
  Segmented,
  SkeletonRows,
  StatusPill,
  Table,
  Tooltip,
  cx,
  LinkButton,
  type Column,
} from '../ui';
import { capitalise, commandStatus, configNeedsPanel, fmtWhen, isoTime, shortRevision } from './deviceDetailFormat';
import type { DeviceView } from '../api/devices';
import { deviceDisplayId } from '../api/devices';
import { classifyOutcome, outcomeSummary, unsupportedOutcomeReason, type Outcome } from '../data/configOutcomes';
import { commandDetail, commandName, commandTime } from '../data/deviceActivity';
import { parseOutcomes } from '../api/configSync';
import { fmtDateTime } from '../ui/format';
import { versionAtLeast } from '../data/kiosk';

export const TEMPLATE: Record<string, CommandTemplateExt> = Object.fromEntries(ACTION_TEMPLATES.map((t) => [t.key, t]));

/* ===============================================================================================================
   Configuration status panel ("Configuration didn't fully apply")
   =============================================================================================================== */

type PanelTone = 'alert' | 'warn' | 'idle' | 'ok';

const OUTCOME_TONE: Record<Outcome['kind'], 'ok' | 'alert' | 'idle' | 'warn'> = {
  applied: 'ok',
  failed: 'alert',
  unsupported: 'idle',
  deferred: 'warn',
};

function OutcomeIcon({ kind }: { kind: Outcome['kind'] }) {
  if (kind === 'applied') return <IconCheckSmall size={12} />;
  if (kind === 'failed') return <IconCrossSmall size={12} />;
  return <IconDashSmall size={12} />;
}

function OutcomeGrid({ list }: { list: Outcome[] }) {
  return (
    <ul className="v2-device-cfg__outcomes">
      {list.map((o) => (
        <li key={o.key} className={`is-${OUTCOME_TONE[o.kind]}`}>
          <span className="v2-device-cfg__oicon" aria-hidden="true">
            <OutcomeIcon kind={o.kind} />
          </span>
          <span className="v2-device-cfg__okey" title={o.key}>
            {o.label}
            {o.reason && o.kind !== 'failed' ? <span className="v2-device-cfg__oreason">{o.reason}</span> : null}
          </span>
          {o.kind === 'failed' && o.reason ? (
            // A failed key shows why in the value column ("Needs device owner").
            <span className="v2-device-cfg__oval">
              <span className="v2-visually-hidden">Fallido: </span>
              {capitalise(o.reason)}
            </span>
          ) : (
            <span className="v2-device-cfg__oval">{o.text}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function ConfigPanel({
  status,
  configName,
  isDeviceOwner,
  androidSdkInt,
  busy,
  onRetry,
  now,
  events,
}: {
  status: ConfigStatus | null;
  configName: string | undefined;
  /** Telemetry security.isDeviceOwner (undefined when not reported). */
  isDeviceOwner: boolean | undefined;
  /** Telemetry hardware.sdkInt; used only to explain version-gated policy outcomes. */
  androidSdkInt: number | undefined;
  busy: boolean;
  /** Sends the configuration again ("Retry apply"); left out for a role that may not, which then sees no button. */
  onRetry?: () => void;
  now: number;
  /** The device's recent events: one may say why its configuration is out of date ([staleCause]). */
  events?: ReadonlyArray<DeviceEvent>;
}) {
  const titleId = useId();
  const verdict = summarizeStatus(status);
  const parsed = parseOutcomes(status?.lastCommand?.detail);
  const outcomes = useMemo(() => Object.entries(parsed?.outcomes ?? {}).map(([k, v]) => {
    const outcome = classifyOutcome(k, String(v));
    return outcome.kind === 'unsupported'
      ? { ...outcome, reason: unsupportedOutcomeReason(outcome.key, { androidSdkInt, isDeviceOwner }) }
      : outcome;
  }), [parsed, androidSdkInt, isDeviceOwner]);
  const cfgId = status?.configurationId ?? null;
  const name = configName ?? 'Su configuración';
  const strongName = <strong>{name}</strong>;

  if (!status || cfgId == null) {
    return (
      <PanelShell
        tone="idle"
        icon={<IconDashSmall size={14} />}
        titleId={titleId}
        title="Sin configuración"
        text="Este dispositivo no tiene configuración, así que no se le aplica ninguna restricción."
      />
    );
  }

  const failed = outcomes.filter((o) => o.kind === 'failed').length;
  const unsupported = outcomes.filter((o) => o.kind === 'unsupported').length;
  const full = configNeedsPanel(status, outcomes);

  // W6: the revisions are detail, not the headline: folded under "Revision", 7-character short forms.
  const appliedWhen =
    status.appliedAt && isoTime(status.appliedAt) ? (
      <time dateTime={isoTime(status.appliedAt)} title={fmtDateTime(status.appliedAt)}>
        {fmtWhen(status.appliedAt, now)}
      </time>
    ) : null;
  const rev = (r: string | null | undefined) => (
    <span className="v2-mono" title={r ?? undefined}>
      {shortRevision(r)}
    </span>
  );
  const sameRevision = !!status.appliedRevision && status.appliedRevision === status.currentRevision;
  const revisionLine = (
    <details className="v2-device-cfg__rev">
      <summary>Revisión</summary>
      <p>
        {sameRevision ? (
          <>
            Revisión {rev(status.currentRevision)}
            {appliedWhen ? <> · aplicada {appliedWhen}</> : null}
          </>
        ) : (
          <>
            Revisión esperada {rev(status.currentRevision)} ·{' '}
            {status.appliedRevision ? (
              <>
                el dispositivo reporta {rev(status.appliedRevision)}
                {appliedWhen ? <> ({appliedWhen})</> : null}
              </>
            ) : (
              'el dispositivo aún no reporta ninguna'
            )}
          </>
        )}
      </p>
    </details>
  );
  const edit = (
    <ButtonLink to={paths.configuration(cfgId)}>
      Editar {configName ?? 'configuración'}
    </ButtonLink>
  );

  if (!full) {
    // Clean "In sync": one compact panel, the per-key list folded away.
    return (
      <PanelShell
        tone="ok"
        icon={<IconCheckSmall size={14} />}
        titleId={titleId}
        title="Configuración sincronizada"
        text={<>{strongName} está aplicada en este dispositivo.</>}
      >
        {outcomes.length ? (
          <details className="v2-device-cfg__more">
            <summary>
              Mostrar {outcomes.length} {outcomes.length === 1 ? 'ajuste' : 'ajustes'}
            </summary>
            <OutcomeGrid list={outcomes} />
          </details>
        ) : null}
        <div className="v2-device-cfg__actions">
          {edit}
          {revisionLine}
        </div>
      </PanelShell>
    );
  }

  let tone: PanelTone = 'warn';
  let title = 'Configuración desincronizada';
  let text: ReactNode = (
    <>
      El dispositivo ejecuta una revisión anterior de {strongName}. Aplicará la actual en su próximo reporte.
    </>
  );
  const cmdStatus = status.lastCommand?.status;
  const applying = !status.inSync && (cmdStatus === 'pending' || cmdStatus === 'delivered');
  const notReported = !status.inSync && !status.appliedRevision;
  if (!status.supported) {
    title = 'Agente desactualizado para configuraciones';
    text = (
      <>
        Actualiza el agente (<Link to={`${paths.settings}#updates`}>Configuración → Actualizaciones</Link>) para habilitar
        la aplicación de configuraciones.
      </>
    );
  } else if (verdict.tone === 'alert' || failed > 0) {
    tone = 'alert';
    title = outcomes.length && outcomes.some((o) => o.kind === 'applied') ? 'La configuración no se aplicó por completo' : 'La configuración no se aplicó';
    text = outcomes.length ? (
      <>
        {strongName}: {outcomeSummary(outcomes)}
      </>
    ) : (
      <>
        No se pudo aplicar {strongName}{status.lastCommand?.detail ? `: ${status.lastCommand.detail}` : '.'}
      </>
    );
  } else if (applying) {
    tone = 'idle';
    title = 'Aplicando configuración';
    text = <>{strongName} está en camino al dispositivo.</>;
  } else if (notReported) {
    tone = 'idle';
    title = 'Configuración aún sin reportar';
    text = <>El dispositivo aún no ha reportado qué revisión de {strongName} ejecuta.</>;
  } else if (verdict.label === DEVICE_RESET_LABEL) {
    title = 'Configuración desactualizada en el dispositivo';
    const cause = staleCause(events, status);
    text = cause ? (
      <>
        {cause} El dispositivo volvió a solicitar {strongName}; el servidor la reenvía.
      </>
    ) : (
      <>
        El dispositivo volvió a solicitar {strongName}; el servidor la reenvía. Si el dispositivo reactivó el Wi-Fi para
        seguir accesible después de que la radio de Wi-Fi se apagara, el Wi-Fi permanece encendido hasta que {strongName}{' '}
        cambie.
      </>
    );
  } else if (verdict.label === SOME_DEFERRED_LABEL) {
    title = 'Algunos ajustes se difirieron';
    text = (
      <>
        {strongName}: {outcomeSummary(outcomes)} Los ajustes diferidos se reintentan en el próximo cambio de
        configuración, reinicio o actualización del agente.
      </>
    );
  } else if (status.inSync && unsupported > 0) {
    tone = 'idle';
    title = 'Algunos ajustes no son compatibles';
    text = (
      <>
        {strongName}: {outcomeSummary(outcomes)}
      </>
    );
  }

  const retryable =
    status.supported &&
    !status.inSync &&
    (verdict.tone === 'alert' ||
      (!!status.appliedRevision &&
        status.appliedRevision !== DEVICE_RESET_REVISION &&
        cmdStatus !== 'pending' &&
        cmdStatus !== 'delivered'));
  const icon = tone === 'idle' ? <IconDashSmall size={14} /> : <IconWarning size={17} />;

  return (
    <PanelShell
      tone={tone}
      icon={icon}
      titleId={titleId}
      title={title}
      text={
        <>
          {text}
          {unsupported > 0 && isDeviceOwner === false ? (
            <> El agente de este dispositivo no es el propietario del dispositivo y la mayoría de estos ajustes requieren el modo de propietario del dispositivo.</>
          ) : null}
        </>
      }
    >
      {outcomes.length ? <OutcomeGrid list={outcomes} /> : null}
      <div className="v2-device-cfg__actions">
        {retryable && onRetry ? (
          <Button variant="primary" icon={<IconSync />} disabled={busy} onClick={onRetry}>
            Reintentar aplicación
          </Button>
        ) : null}
        {edit}
        {revisionLine}
      </div>
    </PanelShell>
  );
}

function PanelShell({
  tone,
  icon,
  title,
  titleId,
  text,
  children,
}: {
  tone: PanelTone;
  icon: ReactNode;
  title: ReactNode;
  titleId: string;
  text: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card
      aria-labelledby={titleId}
      tone={tone === 'alert' ? 'alert' : tone === 'warn' ? 'warn' : 'default'}
      className={cx('v2-device-cfg', `is-${tone}`)}
    >
      <span className="v2-device-cfg__tile" aria-hidden="true">
        {icon}
      </span>
      <div className="v2-device-cfg__body">
        <div className="v2-device-cfg__intro">
          <h2 id={titleId} className="v2-device-cfg__title">
            {title}
          </h2>
          <p className="v2-device-cfg__text">{text}</p>
        </div>
        {children}
      </div>
    </Card>
  );
}

/* ===============================================================================================================
   Remote actions (Message / Kiosk & apps / Device / Power use / Destructive)
   =============================================================================================================== */

/** The Remote actions card's id: the header menu's "All actions" scrolls to it and focuses it. */
export const REMOTE_ACTIONS_ID = 'v2-device-remote-actions';

type ActionRunner = (t: CommandTemplateExt) => void;

interface Tile {
  key: string;
  label: string;
  icon: ReactNode;
  /** A template key, or a local action. */
  run: () => void;
  /** What it does, in a tooltip. */
  tip?: string;
  /** Default subtle; the row's main action is primary. */
  variant?: 'primary' | 'subtle';
  /** Unavailable for a reason the row's hint gives. */
  disabled?: boolean;
}

function ActionHead({ id, title, sub }: { id: string; title: string; sub: string }) {
  return (
    <div className="v2-device-actions__head">
      <span id={id} className="v2-device-actions__title">
        {title}
      </span>
      <span className="v2-device-actions__sub">{sub}</span>
    </div>
  );
}

function ActionRow({
  title,
  sub,
  tiles,
  busy,
  hint,
}: {
  title: string;
  sub: string;
  tiles: Tile[];
  busy: boolean;
  /** A note under the buttons (why one is unavailable); disabled buttons point at it. */
  hint?: ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className="v2-device-actions__row" role="group" aria-labelledby={id}>
      <ActionHead id={id} title={title} sub={sub} />
      <div className="v2-device-actions__tiles">
        {tiles.map((t) => (
          <Tooltip key={t.key} content={t.tip}>
            <Button
              variant={t.variant ?? 'subtle'}
              icon={t.icon}
              disabled={busy || t.disabled}
              aria-describedby={t.disabled && hint ? hintId : undefined}
              onClick={t.run}
            >
              {t.label}
            </Button>
          </Tooltip>
        ))}
        {hint ? (
          <p id={hintId} className="v2-device-actions__hint">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The configured-kiosk action in Remote actions: absent (the hint says why), or offered, possibly unavailable. */
export interface KioskReturnOffer {
  /** Show "Return to configured kiosk". */
  offered: boolean;
  /** Offered but unavailable: the hint says why. */
  disabled?: boolean;
  /** Under the kiosk buttons: why there is no configured kiosk, or why it can't be used now. */
  hint?: ReactNode;
  onReturn: () => void;
}

export function RemoteActions({
  busy,
  onAction,
  onEnterKiosk,
  kioskReturn,
  onInstallConfigApps,
  powerMode,
  powerPending,
  configPowerMode,
  locationMode,
  locationPending,
  locationUnknown,
  doNotTrack,
  agentVersion,
}: {
  busy: boolean;
  onAction: ActionRunner;
  /** Opens the custom (one-time) kiosk dialog. */
  onEnterKiosk: () => void;
  kioskReturn: KioskReturnOffer;
  onInstallConfigApps: () => void;
  /** Selected connection mode ('alwaysOn' | 'adaptive'), from state or the request just sent. */
  powerMode: string | undefined;
  powerPending: boolean;
  /** The connection mode the configuration sets ('alwaysOn' | 'adaptive'), or undefined when it doesn't manage it. */
  configPowerMode: string | undefined;
  /** Selected location mode ('active' | 'passive'), when known. */
  locationMode: string | undefined;
  locationPending: boolean;
  /** The current location mode can't be told (a device-level change was sent before; the agent doesn't report it). */
  locationUnknown: boolean;
  doNotTrack: boolean | null;
  /** The device's agent version, when reported: Clear PIN lockout needs CLEAR_PIN_LOCKOUT_AGENT. */
  agentVersion?: string | null;
}) {
  const titleId = useId();
  // Unknown (not reported yet) stays available: the server holds the command from an agent that can't run it.
  const lockoutTooOld = versionAtLeast(agentVersion, CLEAR_PIN_LOCKOUT_AGENT) === false;
  const kioskHint =
    kioskReturn.hint || lockoutTooOld ? (
      <>
        {kioskReturn.hint}
        {kioskReturn.hint && lockoutTooOld ? ' ' : null}
        {lockoutTooOld ? `Borrar el bloqueo de PIN requiere el agente ${CLEAR_PIN_LOCKOUT_AGENT} o posterior en el dispositivo.` : null}
      </>
    ) : undefined;
  const tile = (key: string, label: string, icon: ReactNode): Tile => ({
    key,
    label,
    icon,
    tip: TEMPLATE[key].description,
    run: () => onAction(TEMPLATE[key]),
  });
  const send = (key: string) => onAction(TEMPLATE[key]);

  return (
    <Card id={REMOTE_ACTIONS_ID} tabIndex={-1} aria-labelledby={titleId} className="v2-device-actions">
      <CardHeader title="Acciones remotas" titleId={titleId} className="v2-device-actions__h" />
      <ActionRow
        title="Mensaje"
        sub="Llama la atención de alguien"
        busy={busy}
        tiles={[
          tile('alert', 'Enviar alerta', <IconAlert />),
          tile('lockscreen-message', 'Mensaje en pantalla de bloqueo', <IconScreenMessage />),
          tile('ring', 'Hacer sonar', <IconRing />),
          tile('ring-stop', 'Dejar de sonar', <IconStopRing />),
        ]}
      />
      <ActionRow
        title="Kiosco y aplicaciones"
        sub="Lo que se ejecuta en pantalla"
        busy={busy}
        hint={kioskHint}
        tiles={[
          ...(kioskReturn.offered
            ? [
                {
                  key: 'kiosk-return',
                  label: 'Volver al kiosco configurado',
                  icon: <IconEnterKiosk />,
                  tip: 'Vuelve a poner el dispositivo en el kiosco que define su configuración.',
                  variant: 'primary' as const,
                  disabled: kioskReturn.disabled,
                  run: kioskReturn.onReturn,
                },
              ]
            : []),
          { key: 'kiosk-enter', label: 'Kiosco personalizado', icon: <IconEnterKiosk />, tip: TEMPLATE['kiosk-enter'].description, run: onEnterKiosk },
          tile('kiosk-exit', 'Salir del kiosco', <IconExitKiosk />),
          { ...tile('kiosk-clear-lockout', 'Borrar bloqueo de PIN', <IconKey />), disabled: lockoutTooOld },
          {
            key: 'config-apps',
            label: 'Instalar aplicaciones de la configuración',
            icon: <IconDownload size={16} />,
            tip: 'Reenvía cada aplicación que la configuración marca como Instalar. Las aplicaciones añadidas se instalan en el próximo reporte.',
            run: onInstallConfigApps,
          },
        ]}
      />
      <ActionRow
        title="Dispositivo"
        sub="Interrumpe al usuario"
        busy={busy}
        tiles={[tile('lock', 'Bloquear', <IconLock size={16} />), tile('reboot', 'Reiniciar', <IconPower />)]}
      />
      <div className="v2-device-actions__row" role="group" aria-labelledby={`${titleId}-pw`}>
        <ActionHead id={`${titleId}-pw`} title="Uso de energía" sub="Con qué frecuencia reporta" />
        {/* Two label / control pairs on one grid: both Segmented controls start at the same x (I14). */}
        <div className="v2-device-actions__power">
          <span className="v2-device-actions__seglabel" id={`${titleId}-conn`}>
            Conexión
          </span>
          <span className="v2-device-actions__segctl">
            <Segmented<string>
              aria-labelledby={`${titleId}-conn`}
              aria-describedby={configPowerMode ? `${titleId}-connhint` : undefined}
              value={powerMode}
              disabled={busy}
              onChange={(v) => send(v === 'alwaysOn' ? 'power-always' : 'power-adaptive')}
              options={[
                { value: 'alwaysOn', label: 'Siempre activo' },
                { value: 'adaptive', label: 'Ahorro de batería' },
              ]}
            />
            {powerPending ? <span className="v2-device-actions__pending">En espera del dispositivo</span> : null}
          </span>
          {configPowerMode ? (
            <p id={`${titleId}-connhint`} className="v2-device-actions__hint v2-device-actions__seghint">
              La configuración de este dispositivo establece Conectividad: {configPowerMode === 'alwaysOn' ? 'Siempre activo' : 'Ahorro de batería'}. Un
              cambio aquí dura hasta que cambie la configuración, se reinicie el dispositivo o se actualice el agente; para
              conservar un modo, establécelo en la configuración.
            </p>
          ) : null}
          <span className="v2-device-actions__seglabel" id={`${titleId}-loc`}>
            Ubicación
          </span>
          <span className="v2-device-actions__segctl">
            <Segmented<string>
              aria-labelledby={`${titleId}-loc`}
              aria-describedby={doNotTrack || locationUnknown ? `${titleId}-lochint` : undefined}
              value={doNotTrack ? undefined : locationMode}
              disabled={busy || doNotTrack === true}
              onChange={(v) => send(v === 'active' ? 'location-active' : 'location-passive')}
              options={[
                { value: 'active', label: 'Precisa' },
                { value: 'passive', label: 'Ahorro de batería' },
              ]}
            />
            {locationPending && !doNotTrack ? <span className="v2-device-actions__pending">Enviado</span> : null}
          </span>
          {doNotTrack ? (
            <p id={`${titleId}-lochint`} className="v2-device-actions__hint v2-device-actions__seghint">
              {DO_NOT_TRACK_HINT}
            </p>
          ) : locationUnknown ? (
            <p id={`${titleId}-lochint`} className="v2-device-actions__hint v2-device-actions__seghint">
              El dispositivo no reporta su modo de ubicación; el último cambio se envió desde esta consola.
            </p>
          ) : null}
        </div>
      </div>
      {/* C4: a plain row under a hairline, red-text buttons; each opens a confirmation. */}
      <div className="v2-device-actions__row is-danger" role="group" aria-labelledby={`${titleId}-dz`}>
        <ActionHead id={`${titleId}-dz`} title="Destructivo" sub="Pide confirmación" />
        <div className="v2-device-actions__tiles">
          <Tooltip content={TEMPLATE['passcode-reset'].description}>
            <Button variant="danger" icon={<IconKey />} disabled={busy} onClick={() => send('passcode-reset')}>
              Restablecer código de acceso
            </Button>
          </Tooltip>
          <Tooltip content={TEMPLATE.unenroll.description}>
            <Button variant="danger" icon={<IconExitKiosk />} disabled={busy} onClick={() => send('unenroll')}>
              Desinscribir dispositivo
            </Button>
          </Tooltip>
          <Tooltip content={TEMPLATE.wipe.description}>
            <Button variant="danger" icon={<IconFactoryReset />} disabled={busy} onClick={() => send('wipe')}>
              Restablecer de fábrica
            </Button>
          </Tooltip>
        </div>
      </div>
    </Card>
  );
}

/* ===============================================================================================================
   Action dialog (parameters and confirmations)
   =============================================================================================================== */

/** "WH-SCAN-07 · Warehouse scanner": which device a dialog acts on. */
export function DialogTarget({ device }: { device: Pick<DeviceView, 'number' | 'description' | 'imei'> }) {
  return (
    <p className="v2-device-target">
      Dispositivo <strong>{deviceDisplayId(device)}</strong>
      {device.description ? ` · ${device.description}` : null}
    </p>
  );
}

/**
 * Asks for a command's inputs or confirmation. The confirm button says the verb ("Reboot", "Factory reset"), never
 * "Confirm": solid red for what can't be undone (the destructive group), the normal primary otherwise. Keep it
 * mounted with `open` (and its template from useStickyValue) so it animates closed.
 */
export function ActionDialog({
  open = true,
  template,
  device,
  busy,
  onCancel,
  onSend,
}: {
  open?: boolean;
  template: CommandTemplateExt;
  /** Named in the dialog, so a confirmation always says which device it goes to. */
  device: Pick<DeviceView, 'number' | 'description'>;
  busy: boolean;
  onCancel: () => void;
  onSend: (values: Record<string, string>) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [confirmText, setConfirmText] = useState('');
  const formId = useId();
  const t = template;
  const typeToConfirm = t.confirm === 'type-to-confirm';
  const confirmWord = t.confirmWord ?? 'BORRAR';
  const canSend = typeToConfirm
    ? confirmText === confirmWord
    : !t.params?.some((p) => p.required && !values[p.key]);
  const hasInputs = (t.params?.length ?? 0) > 0 || typeToConfirm;
  const irreversible = t.group === 'destructive';
  const submit = () => {
    if (open && !busy && canSend) onSend(values);
  };

  return (
    <Modal
      open={open}
      size="sm"
      role={t.danger ? 'alertdialog' : 'dialog'}
      title={t.title ?? t.label}
      description={t.description}
      onClose={onCancel}
      dismissOnBackdrop={!hasInputs}
      footer={
        <>
          <Button size="lg" disabled={busy} onClick={onCancel}>
            Cancelar
          </Button>
          <Button
            size="lg"
            variant={irreversible ? 'danger-primary' : 'primary'}
            disabled={busy || !canSend}
            onClick={hasInputs ? undefined : submit}
            form={hasInputs ? formId : undefined}
            type={hasInputs ? 'submit' : 'button'}
          >
            {t.danger ? t.label : 'Enviar'}
          </Button>
        </>
      }
    >
      <DialogTarget device={device} />
      {hasInputs ? (
        <form
          id={formId}
          className="v2-device-actionform"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {t.params?.map((p) => (
            <Field key={p.key} label={p.label}>
              <Input
                type={p.kind === 'password' ? 'password' : p.kind === 'number' ? 'number' : 'text'}
                autoComplete={p.kind === 'password' ? 'new-password' : 'off'}
                placeholder={p.placeholder}
                required={p.required}
                value={values[p.key] ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [p.key]: e.target.value }))}
              />
            </Field>
          ))}
          {typeToConfirm ? (
            <Field
              label={
                <>
                  Escribe <strong>{confirmWord}</strong> para confirmar
                </>
              }
            >
              <Input value={confirmText} autoComplete="off" spellCheck={false} onChange={(e) => setConfirmText(e.target.value)} />
            </Field>
          ) : null}
        </form>
      ) : t.danger ? (
        <Callout tone="warn" icon={<IconWarning size={16} />}>
          Esto interrumpe a quien esté usando el dispositivo.
        </Callout>
      ) : null}
    </Modal>
  );
}

/* ===============================================================================================================
   Commands: the full history on the Activity tab
   =============================================================================================================== */

const DETAIL_LIMIT = 160;

/** Long details clamped at 160 characters with show more / show less (classic CommandDetail). */
function CommandDetail({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  if (text.length <= DETAIL_LIMIT) return <>{text}</>;
  return (
    <>
      {open ? text : `${text.slice(0, DETAIL_LIMIT)}…`}{' '}
      <LinkButton tone="quiet" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? 'mostrar menos' : 'mostrar más'}
      </LinkButton>
    </>
  );
}

export function CommandsCard({
  title,
  items,
  now,
  loaded,
}: {
  title: string;
  items: CommandHistoryItem[];
  now: number;
  loaded: boolean;
}) {
  const titleId = useId();
    const columns: Column<CommandHistoryItem>[] = [
    {
      key: 'command',
      header: 'Comando',
      className: 'v2-device-cmds__cmd',
      cell: (c) => {
        const detail = commandDetail(c);
        return (
          <>
            <span className="v2-device-cmds__name" title={c.type}>
              {commandName(c.type)}
            </span>
            {detail ? (
              <>
                {' '}
                <span className="v2-device-cmds__detail">
                  <CommandDetail text={detail} />
                </span>
              </>
            ) : null}
          </>
        );
      },
    },
    {
      key: 'status',
      header: 'Estado',
      shrink: true,
      cell: (c) => {
        const st = commandStatus(c.status);
        return <StatusPill status={st.kind} label={st.label} dot={false} />;
      },
    },
    {
      key: 'when',
      header: 'Cuándo',
      shrink: true,
      align: 'right',
      className: 'v2-device-cmds__when',
      cell: (c) => {
        const when = commandTime(c);
        return when && isoTime(when) ? (
          <time dateTime={isoTime(when)} title={fmtDateTime(when)}>
            {fmtWhen(when, now)}
          </time>
        ) : (
          '—'
        );
      },
    },
  ];
  return (
    <Card padding="list" clip aria-labelledby={titleId} className="v2-device-cmds">
      <CardHeader
        inset
        title={title}
        titleId={titleId}
        actions={
          items.length ? (
            <span className="v2-device-meta">
              {items.length} {items.length === 1 ? 'comando' : 'comandos'}
            </span>
          ) : null
        }
      />
      {!loaded && !items.length ? (
        <SkeletonRows compact count={4} label={`Cargando ${title.toLowerCase()}`} />
      ) : items.length ? (
        <Table<CommandHistoryItem> aria-label={title} rowPad={10} rows={items} rowKey={(c) => String(c.id)} columns={columns} />
      ) : (
        <div className="v2-device-cmds__empty">
          <EmptyState bare icon={<IconHistory />} title="Aún no hay comandos">
            Las acciones que envíes a este dispositivo aparecen aquí con su resultado.
          </EmptyState>
        </div>
      )}
    </Card>
  );
}
