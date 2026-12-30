import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  deleteApplication,
  getAppConfigLinks,
  getVersions,
  setVersionSha256,
  type Application,
  type ApplicationVersion,
} from '../api/applications';
import { useAuth } from '../auth/AuthContext';
import {
  AppTile,
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  ErrorState,
  Field,
  IconApps,
  IconButton,
  IconCheck,
  IconDownload,
  IconWarning,
  Input,
  LabelledSelect,
  Menu,
  Modal,
  Notice,
  SearchInput,
  Skeleton,
  SkeletonRows,
  Table,
  Tooltip,
  useMediaQuery,
  useToast,
  type SortDir,
} from '../ui';
import { useStickyValue } from '../ui/useStickyValue';
import { loneButtonItem } from '../ui/loneAction';
import { useRefocusAfterRemove } from '../ui/useRefocusAfterRemove';
import { SHA256_HEX, targetVersion } from '../data/apps';
import { CORE_ACTION_ACCESS } from '../ext/core/access';
import { withCoreAppsParts } from '../ext/core/lists';
import { ORDER } from '../ext/core/order';
import { useListColumns, useRowActionHelpers, useRowMenu, type PlacedColumn } from '../ext/hosts/lists';
import { usePermission } from '../ext/permissions';
import {
  SOURCE_LABEL,
  errorText,
  missingChecksum,
  sourceOf,
  type LibrarySource as SourceKind,
  type LibraryState,
  type Sources,
  type UsedIn,
} from './appsModel';

type SourceFilter = 'all' | SourceKind;

const NARROW = '(max-width: 900px)';

/** The empty library's help: only the ways in and the deploying the role has. */
function emptyLibraryText(sources: Sources, mayUpload: boolean, mayDeploy: boolean): string {
  const custom = mayUpload ? 'Sube un APK o enlaza uno' : 'Enlaza un APK';
  const ways = sources.fdroid ? `${custom}, o elige una aplicación de F-Droid. ` : sources.custom ? `${custom}. ` : '';
  return ways + (mayDeploy ? 'Las aplicaciones de la biblioteca se pueden agregar a una configuración o desplegar directamente en dispositivos.' : '');
}

/**
 * Library: every deployable app in the library as a table (cards ≤ 900px), with the missing-checksum
 * notice, and per row Deploy plus the "…" menu (SHA-256 checksum, Remove from library), revealed on hover or focus.
 */
export function AppsLibrary({
  tabs,
  library,
  sources,
  onDeploy,
  deployingId,
  usedIn,
}: {
  tabs: ReactNode;
  library: LibraryState;
  /** The source tabs shown: the empty library links to these only. */
  sources: Sources;
  /** "Used in" per app (useUsedIn, kept by the page across tab switches). */
  usedIn: UsedIn;
  /** Left out for a role that may not deploy at all (neither edit_devices nor edit_applications): no Deploy. */
  onDeploy?: (app: Application) => void;
  /** The app whose deploy subject is being resolved. */
  deployingId: number | null;
}) {
  const { apps, error, baseUrl, reload, setApps } = library;
  const toast = useToast();
  const { user } = useAuth();
  const narrow = useMediaQuery(NARROW);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<SourceFilter>('all');
  const [removing, setRemoving] = useState<number | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<Application | null>(null);
  const [shaFor, setShaFor] = useState<{ app: Application; version: ApplicationVersion } | null>(null);
  // Both dialogs stay mounted while they close, showing what they showed (exit motion).
  const removeShown = useStickyValue(confirmRemove);
  const shaShown = useStickyValue(shaFor);
  // Only extension columns sort (core's never did): null until one is picked.
  const [sort, setSort] = useState<{ key: string; dir: SortDir } | null>(null);
  const extensionColumns = useListColumns('apps');
  const listHelpers = useRowActionHelpers(reload);

  const shown = useMemo(() => {
    if (!apps) return [];
    const needle = q.trim().toLowerCase();
    const matching = apps.filter(
      (a) =>
        (filter === 'all' || sourceOf(a, baseUrl).kind === filter) &&
        (!needle || `${a.name} ${a.pkg}`.toLowerCase().includes(needle)),
    );
    const byExtension = sort && extensionColumns.compare(sort.key, sort.dir);
    return byExtension ? [...matching].sort(byExtension) : matching;
  }, [apps, q, filter, baseUrl, sort, extensionColumns]);

  const missing = useMemo(() => (apps ?? []).filter((a) => missingChecksum(a, baseUrl)), [apps, baseUrl]);

  // The row menu's entry and the missing-checksum notice open the same dialog, so both follow this one check.
  const maySetChecksum = usePermission(CORE_ACTION_ACCESS.setAppChecksum);
  const mayUpload = usePermission(CORE_ACTION_ACCESS.uploadFile);
  const canEditSha = (a: Application) => maySetChecksum && !!a.url && !sourceOf(a, baseUrl).hosted && !a.commonApplication;
  const canRemove = (a: Application) => !a.commonApplication || !!user?.superAdmin;

  // An APK Celluclock doesn't host installs only with a known SHA-256: set it on the version the app installs.
  async function editSha256(app: Application) {
    try {
      const version = targetVersion(app, await getVersions(app.id));
      if (!version?.url) {
        toast.push('err', 'No hay un APK único', 'Esta aplicación no tiene una versión de APK único a la que asignarle una suma de verificación SHA-256.');
        return;
      }
      setShaFor({ app, version });
    } catch (e) {
      toast.push('err', 'No se pudieron cargar las versiones de la aplicación', errorText(e));
    }
  }

  // After a removal, focus goes to the next app rather than falling to the page with the removed row's "…".
  const removeFocus = useRefocusAfterRemove();
  const cancelRemove = () => {
    removeFocus.forget();
    setConfirmRemove(null);
  };

  // #66: removing a library record never uninstalls the app; refuse while a configuration still uses it.
  async function askRemove(app: Application) {
    try {
      const links = await getAppConfigLinks(app.id);
      const active = links.filter((l) => l.id != null);
      if (active.length > 0) {
        const names = active.map((l) => l.configurationName || `Configuración ${l.configurationId}`);
        toast.push(
          'err',
          'La aplicación aún está en uso',
          `Quítala de ${names.join(', ')} antes de eliminar el registro de la Biblioteca. Esto no desinstala la aplicación de los dispositivos.`,
        );
        removeFocus.forget();
        return;
      }
      setConfirmRemove(app);
    } catch (e) {
      removeFocus.forget();
      toast.push('err', 'No se pudo quitar', errorText(e));
    }
  }

  async function remove(app: Application) {
    setConfirmRemove(null);
    setRemoving(app.id);
    try {
      await deleteApplication(app.id);
      setApps((cur) => cur.filter((a) => a.id !== app.id));
      toast.push('ok', 'Quitada de la Biblioteca', `${app.name} — los dispositivos conservan la aplicación instalada.`);
    } catch (e) {
      removeFocus.forget();
      const msg = errorText(e);
      toast.push('err', 'No se pudo quitar', /config\.reference\.exists/.test(msg) ? 'Una configuración aún usa esta aplicación.' : msg);
    } finally {
      setRemoving(null);
    }
  }

  // The "…" menu comes from the registry: core's entries (ext/core/lists.tsx) pick these out of the helpers.
  const helpers = withCoreAppsParts(listHelpers, {
    row: {
      checksum: (a) => (canEditSha(a) ? { key: 'sha', label: 'Suma de verificación SHA-256', onSelect: () => void editSha256(a) } : null),
      remove: (a) =>
        canRemove(a)
          ? {
              key: 'remove',
              label: removing === a.id ? 'Quitando…' : 'Quitar de la biblioteca',
              textValue: 'Quitar de la biblioteca',
              danger: true,
              disabled: removing != null,
              onSelect: () => {
                removeFocus.remember();
                void askRemove(a);
              },
            }
          : null,
    },
  });
  const rowMenu = useRowMenu('apps', helpers);
  // Without Deploy and any menu entry for the role, the table has no Actions column (as on Devices).
  const hasActions = !!onDeploy || rowMenu.available;

  const actions = (a: Application, size: 'xs' | 'sm' = 'xs') => {
    const items = rowMenu.items(a);
    const single = loneButtonItem(items);
    const busy = deployingId === a.id;
    return (
      <div className="v2-rowactions">
        {onDeploy ? (
          <Tooltip content={busy ? 'Abriendo…' : 'Desplegar'}>
            <IconButton
              label={`Desplegar ${a.name}`}
              size={size}
              onClick={() => onDeploy(a)}
              // Not disabled while it opens: focus must stay on the button so the dialog can return it there.
              aria-busy={busy || undefined}
            >
              <IconDownload size={14} />
            </IconButton>
          </Tooltip>
        ) : null}
        {single ? (
          <Button
            size="sm"
            variant="ghost"
            icon={single.icon}
            disabled={single.disabled}
            onClick={single.onSelect}
            // The visible words first ("Removing…" while busy), then the app (one such button per row; 2.5.3).
            aria-label={`${typeof single.label === 'string' ? single.label : (single.textValue ?? '')} ${a.name}`.trim()}
          >
            {single.label}
          </Button>
        ) : items.length > 0 ? (
          <Menu label={`Más para ${a.name}`} iconSize={size} items={items} />
        ) : null}
      </div>
    );
  };

  const appCell = (a: Application) => (
    <div className="v2-apps-lib__app">
      <AppTile name={a.name} size={32} />
      <span className="v2-apps-lib__name" title={a.name}>
        {a.name}
      </span>
      <span className="v2-apps-lib__pkg" title={a.pkg}>
        {a.pkg}
      </span>
    </div>
  );

  const sourceCell = (a: Application) => {
    const s = sourceOf(a, baseUrl);
    return (
      <div className="v2-apps-lib__src">
        <span>{SOURCE_LABEL[s.kind]}</span>
        {s.note ? (
          <span className="v2-apps-lib__srcnote" title={s.note}>
            {s.note}
          </span>
        ) : null}
      </div>
    );
  };

  const checksumCell = (a: Application) =>
    missingChecksum(a, baseUrl) ? (
      <Tooltip content="No está alojado por Celluclock y no tiene SHA-256: los dispositivos se niegan a instalarlo.">
        <span className="v2-apps-lib__badge">
          <Badge tone="warn" size="md">
            Falta
          </Badge>
        </span>
      </Tooltip>
    ) : (
      <Tooltip
        content={
          sourceOf(a, baseUrl).hosted
            ? 'Celluclock aloja este archivo y calcula su SHA-256; los dispositivos verifican la descarga con esa suma.'
            : 'Los dispositivos verifican la descarga con el SHA-256 almacenado.'
        }
      >
        <span className="v2-apps-lib__badge">
          <Badge tone="ok" size="md" icon={<IconCheck size={12} />}>
            Verificado
          </Badge>
        </span>
      </Tooltip>
    );

  const usedCell = (a: Application) => {
    const u = usedIn[a.id];
    if (u === undefined) return <Skeleton width="96px" />;
    if (u === 'error') return <span className="v2-apps-lib__muted">—</span>;
    if (u.length === 0) return <span className="v2-apps-lib__muted">Aún no se usa</span>;
    const head = u.slice(0, 2).join(', ');
    return (
      <span className="v2-apps-lib__used" title={u.join(', ')}>
        {head}
        {u.length > 2 ? <span className="v2-apps-lib__muted"> +{u.length - 2}</span> : null}
      </span>
    );
  };

  // Core's columns are the page's own; extension columns take their places among them (ORDER.appsColumn).
  const C = ORDER.appsColumn;
  const coreColumns: PlacedColumn<Application>[] = [
    { key: 'app', order: C.app, header: 'Aplicación', cell: appCell, className: 'v2-apps-lib__colapp' },
    { key: 'version', order: C.version, header: 'Versión', mono: true, cell: (a) => a.version || '—' },
    { key: 'source', order: C.source, header: 'Origen', cell: sourceCell },
    { key: 'checksum', order: C.checksum, header: 'Suma de verificación', cell: checksumCell },
    { key: 'used', order: C.usedIn, header: 'Usada en', cell: usedCell },
  ];
  const columns = extensionColumns.place(
    coreColumns,
    hasActions ? [{ key: 'actions', header: 'Acciones', headerHidden: true, shrink: true, cell: actions }] : [],
  );
  const onSort = (key: string) =>
    setSort((cur) => ({ key, dir: cur?.key === key && cur.dir === 'ascending' ? 'descending' : 'ascending' }));

  const first = missing[0];
  const filtering = q.trim() !== '' || filter !== 'all';
  // X7: search and the Source filter only once there is something to search.
  const hasApps = !!apps && apps.length > 0;

  let body: ReactNode;
  if (apps === null) {
    body = (
      <Card padding="none" clip aria-busy="true">
        <SkeletonRows count={6} label="Cargando aplicaciones…" />
      </Card>
    );
  } else if (apps.length === 0) {
    body = error ? null : (
      <Card>
        <EmptyState
          icon={<IconApps />}
          title="Aún no hay aplicaciones en la biblioteca"
          action={
            sources.custom || sources.fdroid ? (
              <>
                {sources.custom ? (
                  <ButtonLink to="?source=custom" variant="primary">
                    Agregar tu propia aplicación
                  </ButtonLink>
                ) : null}
                {sources.fdroid ? <ButtonLink to="?source=fdroid">Explorar F-Droid</ButtonLink> : null}
              </>
            ) : undefined
          }
        >
          {emptyLibraryText(sources, mayUpload, !!onDeploy) || null}
        </EmptyState>
      </Card>
    );
  } else if (narrow) {
    body =
      shown.length === 0 ? (
        <Card>
          <EmptyState icon={<IconApps />} title="Ninguna aplicación coincide con tu búsqueda" />
        </Card>
      ) : (
        <ul className="v2-apps-libcards" aria-label="Biblioteca">
          {shown.map((a) => (
            <li key={a.id} className="v2-apps-libcard">
              <div className="v2-apps-libcard__top">
                {appCell(a)}
                {hasActions ? actions(a, 'sm') : null}
              </div>
              <dl className="v2-apps-libcard__facts">
                <div>
                  <dt>Versión</dt>
                  <dd className="v2-num">{a.version || '—'}</dd>
                </div>
                <div>
                  <dt>Origen</dt>
                  <dd>{sourceCell(a)}</dd>
                </div>
                <div>
                  <dt>Suma de verificación</dt>
                  <dd>{checksumCell(a)}</dd>
                </div>
                <div>
                  <dt>Usada en</dt>
                  <dd>{usedCell(a)}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      );
  } else {
    body = (
      <Card padding="none" clip aria-label="Biblioteca">
        <Table
          aria-label="Biblioteca"
          columns={columns}
          rows={shown}
          rowKey={(a) => a.id}
          minWidth={900}
          empty={filtering ? 'Ninguna aplicación coincide con tu búsqueda.' : 'Aún no hay aplicaciones en la biblioteca.'}
          sort={{ key: sort?.key ?? '', dir: sort?.dir ?? 'ascending', onSort }}
          className="v2-apps-lib__table"
        />
      </Card>
    );
  }

  return (
    <>
      <div className="v2-apps-toolbar">
        {tabs}
        {hasApps ? (
          <>
            <span className="v2-apps-toolbar__spacer" />
            <SearchInput
              className="v2-apps-lib__search"
              aria-label="Buscar en la biblioteca"
              placeholder="Buscar nombre o paquete"
              value={q}
              onChange={setQ}
            />
            <LabelledSelect label="Origen" value={filter} onChange={(e) => setFilter(e.target.value as SourceFilter)}>
              <option value="all">Todos</option>
              <option value="uploaded">{SOURCE_LABEL.uploaded}</option>
              <option value="link">{SOURCE_LABEL.link}</option>
              <option value="bundle">{SOURCE_LABEL.bundle}</option>
              <option value="fdroid">{SOURCE_LABEL.fdroid}</option>
            </LabelledSelect>
          </>
        ) : null}
      </div>

      {error ? <ErrorState thing="la biblioteca de aplicaciones" onRetry={reload} /> : null}

      {first ? (
        <Notice
          tone="warn"
          aria-label="Falta la suma de verificación"
          icon={<IconWarning size={16} />}
          action={
            canEditSha(first) ? (
              <Button size="sm" onClick={() => void editSha256(first)}>
                Agregar suma de verificación
              </Button>
            ) : undefined
          }
        >
          <span>
            {missing.length === 1 ? (
              <>
                <strong>{first.name} no tiene suma de verificación SHA-256.</strong> Los dispositivos solo instalan un archivo enlazado que pueden verificar
                con esa suma.{maySetChecksum ? ' Agrega la suma de verificación antes de desplegarlo.' : ''}
              </>
            ) : (
              <>
                <strong>
                  {first.name} y {missing.length - 1} aplicación{missing.length === 2 ? '' : 'es'} más no tienen suma de verificación SHA-256.
                </strong>{' '}
                Los dispositivos solo instalan un archivo enlazado que pueden verificar con su suma de verificación.
                {maySetChecksum ? ' Agrega las sumas de verificación antes de desplegarlas.' : ''}
              </>
            )}
          </span>
        </Notice>
      ) : null}

      {body}

      {shaShown ? (
        <Sha256Dialog
          open={shaFor !== null}
          app={shaShown.app}
          version={shaShown.version}
          onClose={() => setShaFor(null)}
          onSaved={() => {
            const id = shaShown.app.id;
            setShaFor(null);
            setApps((cur) => cur.map((a) => (a.id === id ? { ...a, hasApkHash: true } : a)));
          }}
        />
      ) : null}

      <Modal
        open={confirmRemove !== null}
        onClose={cancelRemove}
        role="alertdialog"
        size="sm"
        title={removeShown ? `¿Quitar ${removeShown.name} de la biblioteca?` : ''}
        footer={
          <>
            <Button size="lg" onClick={cancelRemove}>
              Cancelar
            </Button>
            <Button size="lg" variant="danger-primary" onClick={() => confirmRemove && void remove(confirmRemove)}>
              Quitar de la biblioteca
            </Button>
          </>
        }
      >
        <p className="v2-apps-modaltext">
          Esto elimina su registro de la biblioteca y los archivos APK que Celluclock aloja para ella, a menos que otra entrada de la biblioteca los use.
          Los dispositivos conservan la aplicación instalada.
        </p>
      </Modal>
    </>
  );
}

/** Store the SHA-256 of the version an app installs (classic Sha256Modal). */
function Sha256Dialog({
  open,
  app,
  version,
  onClose,
  onSaved,
}: {
  /** False while it plays its exit (kept mounted with its last app). */
  open: boolean;
  app: Application;
  version: ApplicationVersion;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  // Each opening starts empty.
  useEffect(() => {
    if (open) setValue('');
  }, [open, version.id]);
  const trimmed = value.trim();
  const valid = SHA256_HEX.test(trimmed);

  async function save() {
    if (!valid) return;
    setBusy(true);
    try {
      await setVersionSha256(version.id, trimmed.toLowerCase());
      toast.push('ok', 'SHA-256 guardado', `${app.name} ya se puede instalar; los dispositivos verifican el APK con esa suma.`);
      onSaved();
    } catch (e) {
      toast.push('err', 'No se pudo guardar el SHA-256', errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      dismissOnBackdrop={false}
      title={`Suma de verificación SHA-256 de ${app.name}`}
      description="Los dispositivos verifican el archivo descargado con esta suma antes de instalarlo."
      footer={
        <>
          <Button size="lg" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button size="lg" variant="primary" type="submit" form="v2-apps-sha" disabled={busy || !valid}>
            {busy ? 'Guardando…' : 'Guardar'}
          </Button>
        </>
      }
    >
      <form
        id="v2-apps-sha"
        className="v2-apps-shaform"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <p className="v2-apps-shaform__url">{version.url}</p>
        <Field
          label="SHA-256 (64 caracteres hexadecimales)"
          error={trimmed !== '' && !valid ? 'Ingresa el SHA-256 como 64 caracteres hexadecimales (0-9, a-f).' : undefined}
          help={version.apkHash ? 'Ya hay una suma de verificación almacenada; esta la reemplaza.' : undefined}
        >
          <Input mono value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
      </form>
    </Modal>
  );
}
