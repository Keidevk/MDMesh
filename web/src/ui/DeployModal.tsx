import { useEffect, useId, useMemo, useState } from 'react';
import { deviceDisplayId, searchDevices, type DeviceView } from '../api/devices';
import { listConfigurationNames, type ConfigurationSummary } from '../api/configurations';
import { getAppConfigLinks, updateAppConfigLinks, type AppConfigLink } from '../api/applications';
import { installApp } from '../api/commands';
import type { DeployModes, DeploySubject } from '../data/apps';
import { useToast } from './toast';
import { Button } from './Button';
import { Field } from './Field';
import { Checkbox, SearchInput, Select } from './Input';
import { Modal } from './Modal';
import { RelativeTime } from './RelativeTime';
import { SkeletonRows } from './Skeleton';
import { StatusDot, type StatusTone } from './Status';
import { TabPanel, Tabs } from './Tabs';
import './DeployModal.css';

type Mode = 'device' | 'config';

/** Device check-in recency (the server's statusCode colour) as a shape-coded mark + word. */
const PRESENCE: Record<string, { tone: StatusTone; label: string }> = {
  green: { tone: 'ok', label: 'En línea' },
  yellow: { tone: 'idle', label: 'Inactivo' },
  red: { tone: 'idle', label: 'Sin conexión' },
};
const UNKNOWN = { tone: 'idle' as StatusTone, label: 'Desconocido' };

/**
 * Deploy dialog (classic components/DeployModal): push the app to any number of devices now, or add it to a
 * configuration (library apps only), offering the modes the role may use. Keep it mounted while it closes (`open`
 * false, the last subject kept) so it plays its exit; mount a fresh one (a new `key`) for each opening.
 */
export function DeployModal({
  open = true,
  subject,
  modes,
  onClose,
  onAssigned,
}: {
  /** Default true: rendered means open. Pass false to close it with its exit motion. */
  open?: boolean;
  subject: DeploySubject;
  modes: DeployModes;
  onClose: () => void;
  /** After the app was added to a configuration (its "Used in" changed). */
  onAssigned?: (applicationId: number) => void;
}) {
  const toast = useToast();
  const idBase = useId();
  const canAssign = subject.applicationId != null;
  const [chosenMode, setMode] = useState<Mode>(modes.devices ? 'device' : 'config');
  // A role refresh can take a mode away while the dialog is open: the other one shows (the page closes the dialog
  // when the role has none left).
  const mode: Mode = chosenMode === 'device' ? (modes.devices ? 'device' : 'config') : modes.configuration ? 'config' : 'device';
  const [devices, setDevices] = useState<DeviceView[] | null>(null);
  const [devicesError, setDevicesError] = useState(false);
  const [configs, setConfigs] = useState<Pick<ConfigurationSummary, 'id' | 'name'>[]>([]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [config, setConfig] = useState('');
  const [runAfter, setRunAfter] = useState(false);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    searchDevices({ pageSize: 1000 })
      .then((r) => !cancelled && setDevices(r.devices?.items ?? []))
      .catch(() => {
        if (cancelled) return;
        setDevices([]);
        setDevicesError(true);
      });
    listConfigurationNames()
      .then((l) => !cancelled && setConfigs(l ?? []))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const list = devices ?? [];
    if (!q) return list;
    return list.filter((d) => `${deviceDisplayId(d)} ${d.description ?? ''}`.toLowerCase().includes(q));
  }, [devices, filter]);

  const allShownPicked = shown.length > 0 && shown.every((d) => picked.has(d.number));

  function toggle(num: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(num)) next.delete(num);
      else next.add(num);
      return next;
    });
  }

  function toggleShown() {
    setPicked((prev) => {
      const next = new Set(prev);
      for (const d of shown) {
        if (allShownPicked) next.delete(d.number);
        else next.add(d.number);
      }
      return next;
    });
  }

  async function pushNow() {
    if (picked.size === 0) return;
    setBusy(true);
    let ok = 0;
    let fail = 0;
    for (const num of picked) {
      try {
        await installApp(num, {
          url: subject.url,
          packageName: subject.packageName,
          versionCode: subject.versionCode,
          sha256: subject.sha256,
          runAfterInstall: runAfter,
          parts: subject.parts,
        });
        ok++;
      } catch {
        fail++;
      }
    }
    setBusy(false);
    toast.push(
      fail ? 'err' : 'ok',
      `Desplegar ${subject.label}`,
      `${ok} ${ok === 1 ? 'dispositivo' : 'dispositivos'} en cola${fail ? `, ${fail} ${fail === 1 ? 'falló' : 'fallaron'}` : ''}.`,
    );
    onClose();
  }

  async function assignConfig() {
    if (!config || subject.applicationId == null) return;
    setBusy(true);
    try {
      const cid = Number(config);
      const links = await getAppConfigLinks(subject.applicationId);
      let found = false;
      const updated: AppConfigLink[] = links.map((l) => {
        if (l.configurationId !== cid) return l;
        found = true;
        return { ...l, action: 1, remove: false, notify: true };
      });
      if (!found) {
        updated.push({
          configurationId: cid,
          applicationId: subject.applicationId,
          action: 1,
          showIcon: true, // configurationApplications.showIcon is NOT NULL
          remove: false,
          notify: true,
        });
      }
      await updateAppConfigLinks({ applicationId: subject.applicationId, configurations: updated });
      const name = configs.find((c) => c.id === cid)?.name ?? 'la configuración';
      toast.push('ok', `Se agregó ${subject.label}`, `Asignada a ${name}.`);
      onAssigned?.(subject.applicationId);
      onClose();
    } catch (e) {
      toast.push('err', 'Error al asignar', e instanceof Error ? e.message : '');
    } finally {
      setBusy(false);
    }
  }

  const canSubmit = mode === 'device' ? picked.size > 0 : !!config;
  const submitLabel = busy
    ? 'Desplegando…'
    : mode === 'device'
      ? picked.size > 0
        ? `Desplegar en ${picked.size} ${picked.size === 1 ? 'dispositivo' : 'dispositivos'}`
        : 'Desplegar'
      : 'Agregar a configuración';

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      dismissOnBackdrop={!busy}
      title={`Desplegar ${subject.label}`}
      description={
        <>
          <span className="v2-mono">{subject.packageName}</span>
          {subject.versionCode != null ? ` · código de versión ${subject.versionCode}` : ''}
          {subject.parts?.length ? ` · ${subject.parts.length} partes` : ''}
        </>
      }
      footer={
        <>
          <Button size="lg" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button
            size="lg"
            variant="primary"
            disabled={busy || !canSubmit}
            onClick={() => void (mode === 'device' ? pushNow() : assignConfig())}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="v2-deploy">
        <Tabs
          size="md"
          idBase={idBase}
          aria-label="Cómo desplegar"
          value={mode}
          onChange={setMode}
          items={[
            ...(modes.devices ? [{ key: 'device' as const, label: 'Enviar a dispositivos' }] : []),
            ...(modes.configuration ? [{ key: 'config' as const, label: 'Agregar a una configuración', disabled: !canAssign }] : []),
          ]}
        />
        {modes.configuration && !canAssign ? (
          <p className="v2-deploy__note">Solo las aplicaciones de la biblioteca se pueden agregar a una configuración.</p>
        ) : null}

        {mode === 'device' ? (
          <TabPanel idBase={idBase} tabKey="device" className="v2-deploy__panel">
            <div className="v2-deploy__tools">
              <SearchInput
                className="v2-deploy__search"
                aria-label="Filtrar dispositivos"
                placeholder="Filtrar dispositivos"
                value={filter}
                onChange={setFilter}
              />
              {shown.length > 0 ? (
                <Checkbox
                  label={allShownPicked ? 'Limpiar visibles' : `Seleccionar los ${shown.length} visibles`}
                  checked={allShownPicked}
                  indeterminate={!allShownPicked && shown.some((d) => picked.has(d.number))}
                  onChange={toggleShown}
                />
              ) : null}
            </div>
            {devices === null ? (
              <div className="v2-deploy__list" aria-busy="true">
                <SkeletonRows compact count={4} label="Cargando dispositivos…" />
              </div>
            ) : (
              <ul className="v2-deploy__list" aria-label="Dispositivos">
                {shown.length === 0 ? (
                  <li className="v2-deploy__empty">
                    {devicesError ? 'No se pudieron cargar los dispositivos.' : devices.length === 0 ? 'Aún no hay dispositivos.' : 'Ningún dispositivo coincide.'}
                  </li>
                ) : (
                  shown.map((d) => {
                    const p = (d.statusCode && PRESENCE[d.statusCode]) || UNKNOWN;
                    return (
                      <li key={d.id}>
                        <label className="v2-deploy__row">
                          <Checkbox checked={picked.has(d.number)} onChange={() => toggle(d.number)} />
                          <StatusDot tone={p.tone} />
                          <span className="v2-visually-hidden">{p.label}, </span>
                          <span className="v2-deploy__num">{deviceDisplayId(d) || '—'}</span>
                          <span className="v2-deploy__desc">{d.description}</span>
                          <RelativeTime className="v2-deploy__seen" value={d.lastUpdate} />
                        </label>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
            <div className="v2-deploy__foot">
              <Checkbox label="Abrir la aplicación después de instalar" checked={runAfter} onChange={(e) => setRunAfter(e.target.checked)} />
              <span className="v2-deploy__count" aria-live="polite">
                {picked.size} seleccionados
              </span>
            </div>
          </TabPanel>
        ) : (
          <TabPanel idBase={idBase} tabKey="config" className="v2-deploy__panel">
            <Field label="Configuración" help="Todos los dispositivos de esta configuración instalarán la aplicación en su próxima sincronización.">
              <Select value={config} onChange={(e) => setConfig(e.target.value)}>
                <option value="">Selecciona una configuración</option>
                {configs.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
          </TabPanel>
        )}
      </div>
    </Modal>
  );
}
