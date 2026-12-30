import { useState, type CSSProperties, type Key, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useTheme, type ThemePreference } from '../ui/theme';
import * as Icons from '../ui/icons';
import {
  ALLOW_BLOCK_SEGMENTS,
  Badge,
  Breadcrumb,
  BulkSelectionBar,
  Button,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  ChangedChip,
  Checkbox,
  DEVICE_KIND_LABEL,
  DeviceGlyph,
  DeviceTile,
  EmptyState,
  Eyebrow,
  Field,
  FieldRow,
  IconButton,
  Input,
  KeyValueGroup,
  KeyValueList,
  LabelledSelect,
  MetaGrid,
  Menu,
  Modal,
  Notice,
  PageHeader,
  ProgressBar,
  SearchInput,
  SectionLayout,
  SectionNav,
  Segmented,
  Select,
  StackedBar,
  StatusDot,
  StatusPill,
  StatusText,
  StickySaveBar,
  TabPanel,
  Table,
  Tabs,
  Textarea,
  Toggle,
  TriState,
  TwoState,
  batteryTone,
  deriveDeviceKind,
  useToast,
  type ButtonSize,
  type ButtonVariant,
  type BadgeSize,
  type BadgeTone,
  type Column,
  type DeviceKind,
  type DeviceKindInput,
  type SortDir,
  type StatusKind,
} from '../ui';
import { GalleryMore } from './GalleryMore';
import './GalleryPage.css';

/* ------------------------------------------------------------------------------------------------------------- */

function Section({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <Card id={id} aria-labelledby={`${id}-h`} gap={16}>
      <CardHeader title={title} titleId={`${id}-h`} subtitle={note} />
      {children}
    </Card>
  );
}

function Row({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="gal-row">
      {label ? <span className="gal-label">{label}</span> : null}
      <div className="gal-items">{children}</div>
    </div>
  );
}

const SWATCHES = [
  'app', 'surface', 'surface-2', 'surface-sunken', 'row-selected', 'seg-selected',
  'border', 'border-strong', 'line-soft', 'input-border',
  'ink', 'text', 'text-2', 'secondary', 'muted', 'faint',
  'online', 'ok-ink', 'ok-soft', 'ok-line', 'ok-wash',
  'warn', 'warn-ink', 'warn-soft', 'warn-line',
  'alert', 'alert-ink', 'alert-soft', 'alert-line',
  'offline', 'idle-ink', 'idle-soft', 'bar-idle', 'disabled-bg',
];

const TYPE: Array<[string, string, CSSProperties]> = [
  ['display 40 Mono 500', '248', { fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-display)', fontWeight: 500, letterSpacing: 'var(--ls-display)', lineHeight: 1 }],
  ['h1 28/600', 'Resumen', { fontSize: 'var(--fs-h1)', fontWeight: 600, letterSpacing: 'var(--ls-h1)', lineHeight: 'var(--lh-h1)' }],
  ['stat 24 Mono 500', '226/248', { fontFamily: 'var(--font-mono)', fontSize: 'var(--fs-stat)', fontWeight: 500, lineHeight: 1.1 }],
  ['title 17/600', 'Elige lo que recibe el dispositivo', { fontSize: 'var(--fs-title)', fontWeight: 600 }],
  ['h2 16/600', 'Requiere atención', { fontSize: 'var(--fs-h2)', fontWeight: 600 }],
  ['lead 15 text-2', 'La mayor parte de la flota está sana.', { fontSize: 'var(--fs-lead)', color: 'var(--text-2)' }],
  ['body 14', 'Teléfonos de mensajeros y sedes. Reporte de ubicación activado.', {}],
  ['control 13.5', 'La configuración de kiosco cambia en 2 dispositivos.', { fontSize: 'var(--fs-control)' }],
  ['sm 13 secondary', 'Solo es necesario si el dispositivo no puede conectarse al servidor.', { fontSize: 'var(--fs-sm)', color: 'var(--secondary)' }],
  ['meta 12.5', '117 sincronizados · 9 con agente desactualizado', { fontSize: 'var(--fs-meta)', color: 'var(--warn-ink)' }],
  ['small 12 mono', 'com.northfork.menuboard', { fontSize: 'var(--fs-small)', fontFamily: 'var(--font-mono)', color: 'var(--secondary)' }],
];

const VARIANTS: ButtonVariant[] = ['primary', 'secondary', 'danger', 'subtle', 'ghost'];
const SIZES: ButtonSize[] = ['xs', 'sm', 'md', 'lg', 'xl', 'hero'];
const BADGE_TONES: BadgeTone[] = ['outline', 'neutral', 'count', 'ok', 'warn', 'alert', 'idle', 'ink', 'quiet'];
const BADGE_SIZES: BadgeSize[] = ['xs', 'sm', 'md', 'lg'];
const STATUSES = [
  'online', 'attention', 'offline', 'wiped', 'inSync', 'applying', 'applyFailed', 'agentTooOld', 'notReported',
  'noConfiguration', 'applied', 'failed', 'notSupported', 'done', 'pending', 'expired',
] as const satisfies ReadonlyArray<StatusKind>;
const KINDS: DeviceKind[] = ['kiosk', 'signage', 'tablet', 'phone', 'scanner'];

interface DemoDevice {
  id: number;
  number: string;
  name: string;
  kind: DeviceKind;
  model: string;
  status: 'online' | 'attention' | 'offline';
  reason: string;
  config: string;
  sync: StatusKind;
  android: string;
  battery: number | null;
  seen: string;
}

const DEVICES: DemoDevice[] = [
  { id: 1, number: 'KSK-0151', name: 'Orientación, nivel 2', kind: 'kiosk', model: 'Galaxy Tab A8', status: 'attention', reason: 'Falló la aplicación de la configuración', config: 'Launcher administrado', sync: 'applyFailed', android: '13', battery: 100, seen: 'hace 3 min' },
  { id: 2, number: 'TAB-0217', name: 'Escáner de almacén 4', kind: 'scanner', model: 'Zebra TC52', status: 'attention', reason: 'Batería baja, no está cargando', config: 'Modo segundo plano (agente)', sync: 'inSync', android: '11', battery: 9, seen: 'hace 4 min' },
  { id: 3, number: 'PHN-0031', name: 'Mensajero, ruta 12', kind: 'phone', model: 'Pixel 7a', status: 'online', reason: 'Con datos móviles', config: 'Teléfonos de campo', sync: 'applying', android: '14', battery: 63, seen: 'hace 1 min' },
  { id: 4, number: 'TAB-0220', name: 'Tableta de recepción', kind: 'tablet', model: 'Lenovo Tab M10', status: 'online', reason: 'Con Wi-Fi', config: 'Sin asignar', sync: 'noConfiguration', android: '13', battery: 31, seen: 'hace 6 min' },
  { id: 5, number: 'KSK-0150', name: 'Cartelera de menú de cafetería', kind: 'signage', model: 'Xiaomi Redmi Pad', status: 'offline', reason: 'Nunca reportó su configuración', config: 'MIUI (Xiaomi Redmi)', sync: 'notReported', android: '12', battery: null, seen: 'hace 2 días' },
];

const DERIVE_EXAMPLES: Array<[string, DeviceKindInput]> = [
  ['configuración de kiosco', { kioskMode: true, model: 'SM-X200', screenWidthPx: 1920, screenHeightPx: 1200, densityDpi: 240 }],
  ['kiosco en un TV box', { kioskActive: true, manufacturer: 'Xiaomi', model: 'MiBOX4' }],
  ['terminal Zebra', { manufacturer: 'Zebra Technologies', model: 'TC52' }],
  ['sw 800dp', { model: 'Lenovo TB-X606F', screenWidthPx: 1200, screenHeightPx: 1920, densityDpi: 240 }],
  ['sw 411dp', { model: 'Pixel 7a', screenWidthPx: 1080, screenHeightPx: 2400, densityDpi: 420 }],
  ['sin telemetría, nombre', { name: 'Tableta de recepción' }],
  ['anulación de administrador', { override: 'signage', model: 'Pixel 7a' }],
];

/* ------------------------------------------------------------------------------------------------------------- */

/** Dev-only component gallery (/_gallery). `?open=modal` opens the modal for screenshots. */
export default function GalleryPage() {
  const { preference, setPreference } = useTheme();
  const toast = useToast();
  const [params] = useSearchParams();

  const [seg, setSeg] = useState<string>('all');
  const [view, setView] = useState<'table' | 'cards'>('table');
  const [act, setAct] = useState<'all' | 'commands' | 'events'>('all');
  const [iconSize, setIconSize] = useState<'s' | 'm' | 'l' | undefined>(undefined);
  const [tri, setTri] = useState<boolean | null>(null);
  const [tri2, setTri2] = useState<boolean | null>(false);
  const [flag, setFlag] = useState<boolean | null>(true);
  const [exit, setExit] = useState<boolean | null>(null);
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);
  const [tab, setTab] = useState<'control' | 'telemetry' | 'activity' | 'location'>('control');
  const [q, setQ] = useState('');
  const [checked, setChecked] = useState(true);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set([1, 2]));
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: 'seen', dir: 'descending' });
  const [modal, setModal] = useState(params.get('open') === 'modal');
  const [count, setCount] = useState(3);

  const columns: Column<DemoDevice>[] = [
    {
      key: 'device',
      header: 'Dispositivo',
      cell: (d) => (
        <span className="gal-devcell">
          <DeviceTile kind={d.kind} tile={40} />
          <span className="gal-devcell__text">
            <span className="gal-devcell__name">{d.name}</span>
            <span className="gal-devcell__sub">
              <span className="v2-mono">{d.number}</span> · <strong>{DEVICE_KIND_LABEL[d.kind]}</strong> · {d.model}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      cell: (d) => (
        <span className="gal-stack">
          <StatusPill status={d.status} />
          <span className="gal-sub">{d.reason}</span>
        </span>
      ),
    },
    {
      key: 'config',
      header: 'Configuración',
      cell: (d) => (
        <span className="gal-stack gal-stack--2">
          <span>{d.config}</span>
          <StatusText status={d.sync} />
        </span>
      ),
    },
    { key: 'android', header: 'Android', mono: true, cell: (d) => d.android },
    {
      key: 'battery',
      header: 'Batería',
      cell: (d) => (
        <span className="gal-battery">
          <ProgressBar size="mini" value={d.battery ?? 0} tone={batteryTone(d.battery ?? 100)} />
          <span className="v2-num" style={{ fontSize: 12.5, color: (d.battery ?? 100) < 15 ? 'var(--alert-ink)' : 'var(--text-2)' }}>
            {d.battery === null ? '—' : `${d.battery}%`}
          </span>
        </span>
      ),
    },
    { key: 'seen', header: 'Visto por última vez', sortable: true, cell: (d) => <span style={{ color: 'var(--text-2)' }}>{d.seen}</span> },
    {
      key: 'actions',
      header: 'Acciones',
      headerHidden: true,
      shrink: true,
      cell: (d) => (
        <span className="gal-actions">
          <IconButton label={`Sincronizar ${d.number} ahora`}>
            <Icons.IconSync />
          </IconButton>
          <Menu
            label={`Más acciones para ${d.number}`}
            items={[
              { key: 'lock', label: 'Bloquear', onSelect: () => {} },
              { key: 'ring', label: 'Hacer sonar', onSelect: () => {} },
              'separator',
              { key: 'del', label: 'Eliminar', danger: true, onSelect: () => {} },
            ]}
          />
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Galería de componentes"
        subtitle="Cada componente en cada estado. Solo compilaciones de desarrollo."
        actions={
          <Segmented<ThemePreference>
            aria-label="Tema"
            value={preference}
            onChange={setPreference}
            options={[
              { value: 'light', label: 'Claro' },
              { value: 'dark', label: 'Oscuro' },
              { value: 'system', label: 'Igual que el sistema' },
            ]}
          />
        }
      />

      <Section id="tokens" title="Color y tipografía" note="Tokens de web/src/tokens.css; los valores oscuros se derivan de los claros.">
        <div className="gal-swatches">
          {SWATCHES.map((s) => (
            <div key={s} className="gal-swatch">
              <span className="gal-swatch__chip" style={{ background: `var(--${s})` }} />
              <span className="gal-swatch__name">--{s}</span>
            </div>
          ))}
        </div>
        <div className="gal-type">
          {TYPE.map(([label, sample, style]) => (
            <div key={label} className="gal-row">
              <span className="gal-label">{label}</span>
              <span style={style}>{sample}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section id="buttons" title="Button" note="Variantes × tamaños (xs sm md lg xl hero), con y sin iconos, deshabilitado.">
        {VARIANTS.map((v) => (
          <Row key={v} label={v}>
            {SIZES.map((s) => (
              <Button key={s} variant={v} size={s}>
                {s}
              </Button>
            ))}
            <Button variant={v} icon={v === 'primary' ? <Icons.IconPlus /> : <Icons.IconSliders />}>
              Con icono
            </Button>
            <Button variant={v} disabled>
              Deshabilitado
            </Button>
          </Row>
        ))}
        <Row label="enlaces / strong">
          <ButtonLink to="/enroll" variant="primary" size="hero" icon={<Icons.IconPlus />}>
            Inscribir dispositivo
          </ButtonLink>
          <Button strong size="md">
            Desplegar el agente 0.3.3 en 9
          </Button>
          <Button variant="danger" size="lg" icon={<Icons.IconTrash size={14} />}>
            Eliminar
          </Button>
          <Button variant="subtle" size="lg" icon={<Icons.IconRing />}>
            Hacer sonar
          </Button>
        </Row>
        <div style={{ maxWidth: 336 }}>
          <Button variant="primary" size="auth">
            Iniciar sesión
          </Button>
        </div>
      </Section>

      <Section id="iconbuttons" title="IconButton" note="sm 30 r8 · md 32 r9 · lg 34 r9; borde fuerte; deshabilitado.">
        <Row>
          <IconButton size="sm" label="Quitar">
            <Icons.IconClose />
          </IconButton>
          <IconButton size="md" label="Sincronizar ahora">
            <Icons.IconSync />
          </IconButton>
          <IconButton size="lg" label="Cambiar a modo oscuro">
            <Icons.IconMoon />
          </IconButton>
          <IconButton size="lg" label="Cerrar sesión">
            <Icons.IconSignOut />
          </IconButton>
          <IconButton size="md" tone="strong" label="Mostrar contraseña">
            <Icons.IconEye />
          </IconButton>
          <IconButton size="md" label="Más" disabled>
            <Icons.IconMore />
          </IconButton>
        </Row>
      </Section>

      <Section id="segmented" title="Segmented, TriState, TwoState" note="Radiogroup con tabindex móvil; las flechas seleccionan.">
        <Row label="sm">
          <Segmented
            size="sm"
            aria-label="Filtrar actividad"
            value={act}
            onChange={setAct}
            options={[
              { value: 'all', label: 'Todo' },
              { value: 'commands', label: 'Comandos' },
              { value: 'events', label: 'Eventos de dispositivos' },
            ]}
          />
        </Row>
        <Row label="lg + counts">
          <Segmented
            size="lg"
            aria-label="Estado"
            value={seg}
            onChange={setSeg}
            options={[
              { value: 'all', label: 'Todos', count: 248 },
              { value: 'online', label: 'En línea', count: 211 },
              { value: 'attention', label: 'Atención', count: 14 },
              { value: 'offline', label: 'Sin conexión', count: 23 },
            ]}
          />
          <Segmented
            size="lg"
            aria-label="Vista"
            value={view}
            onChange={setView}
            options={[
              { value: 'table', label: 'Tabla', icon: <Icons.IconTable /> },
              { value: 'cards', label: 'Tarjetas', icon: <Icons.IconCards /> },
            ]}
          />
        </Row>
        <Row label="md, sin selección">
          <Segmented
            aria-label="Tamaño del icono"
            value={iconSize}
            onChange={setIconSize}
            options={[
              { value: 's', label: 'Pequeño' },
              { value: 'm', label: 'Mediano' },
              { value: 'l', label: 'Grande' },
            ]}
          />
          <Segmented
            aria-label="Ejemplo deshabilitado"
            disabled
            value="a"
            onChange={() => {}}
            options={[
              { value: 'a', label: 'Siempre encendido' },
              { value: 'b', label: 'Ahorro de batería' },
            ]}
          />
        </Row>
        <Row label="TriState">
          <TriState aria-label="Configuración de Wi-Fi" value={tri} onChange={setTri} />
          <TriState aria-label="Capturas de pantalla" value={tri2} onChange={setTri2} segments={ALLOW_BLOCK_SEGMENTS} />
          <TriState
            aria-label="Radio de Wi-Fi"
            value={null}
            onChange={() => {}}
            segments={[
              { value: null, label: 'No administrado' },
              { value: true, label: 'Activado' },
              { value: false, label: 'Desactivado' },
            ]}
          />
        </Row>
        <Row label="TwoState">
          <TwoState aria-label="Botón de inicio" value={flag} onChange={setFlag} />
          <TwoState aria-label="Salida de kiosco" value={exit} onChange={setExit} labels={['Botón visible', 'Gesto oculto']} falseFirst />
          <TwoState aria-label="Información del sistema" value={true} onChange={() => {}} labels={['Mostrar', 'Ocultar']} />
        </Row>
      </Section>

      <Section id="toggle" title="Toggle" note="role=switch; el riel desactivado lleva un anillo de 1px (contraste).">
        <Row>
          <Toggle aria-label="Modo kiosco" checked={on} onChange={setOn} />
          <Toggle aria-label="Instalar actualizaciones automáticamente" checked={off} onChange={setOff} />
          <Toggle aria-label="Conectarse a Wi-Fi" checked={on} onChange={setOn} showState={false} />
          <Toggle aria-label="Conectarse a Wi-Fi desactivado" checked={off} onChange={setOff} showState={false} />
          <Toggle aria-label="Deshabilitado" checked={false} onChange={() => {}} disabled />
          <Toggle aria-label="Deshabilitado activado" checked onChange={() => {}} disabled />
        </Row>
      </Section>

      <Section id="tabs" title="Tabs" note="role=tablist; las flechas mueven y activan.">
        <Tabs
          aria-label="Secciones del dispositivo"
          idBase="gal-tabs"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'control', label: 'Control', icon: <Icons.IconControl /> },
            { key: 'telemetry', label: 'Telemetría', icon: <Icons.IconPulse /> },
            { key: 'activity', label: 'Actividad', icon: <Icons.IconHistory />, count: 12 },
            { key: 'location', label: 'Ubicación', icon: <Icons.IconPin /> },
          ]}
        />
        <TabPanel idBase="gal-tabs" tabKey={tab}>
          <span className="gal-sub">Panel de “{tab}”.</span>
        </TabPanel>
      </Section>

      <Section id="inputs" title="Inputs" note="Los campos de texto se apoyan en --input-border 3:1; los de solo lectura, en el relleno de la página.">
        <div className="gal-grid">
          <Field label="Nombre">
            <Input defaultValue="Cartelera de cafetería" />
          </Field>
          <Field label="Nombre visible" help="Lo que ven los administradores en Celluclock.">
            <Input defaultValue="Planificador de rutas" />
          </Field>
          <Field label="Nombre del paquete" help="Leído del archivo.">
            <Input readOnly mono defaultValue="com.northfork.routes" />
          </Field>
          <Field label="Suma de verificación SHA-256" help="✓ Calculada a partir del archivo subido." helpTone="ok">
            <Input readOnly mono defaultValue="9f2c7a41e0b3…4d18c6e2" />
          </Field>
          <Field label="Escríbela de nuevo" error="Las contraseñas no coinciden.">
            <Input type="password" size="lg" defaultValue="harbour-lantern-4" />
          </Field>
          <Field label="PIN de salida">
            <Input type="password" size="sm" mono tone="warn" defaultValue="12345678" />
          </Field>
          <Field label="Descripción">
            <Textarea defaultValue="Carteleras fijadas a Menu Board. Barra de estado y botones ocultos." />
          </Field>
          <Field label="Nombre de la red" size="sm">
            <Input defaultValue="Lobby-Staff" />
          </Field>
          <Field label="Deshabilitado">
            <Input disabled defaultValue="No editable" />
          </Field>
        </div>
        <Row label="Select xs sm md lg">
          <Select size="xs" aria-label="xs" defaultValue="Instalar">
            <option>Instalar</option>
            <option>Quitar</option>
            <option>No instalar</option>
          </Select>
          <Select size="sm" aria-label="sm">
            <option>Menu Board 1.8.2</option>
          </Select>
          <Select size="md" aria-label="md">
            <option>Teléfonos de campo</option>
          </Select>
          <Select size="lg" aria-label="lg">
            <option>Teléfonos de campo (predeterminada)</option>
          </Select>
        </Row>
        <Row label="Barra de herramientas">
          <SearchInput className="gal-search" aria-label="Buscar dispositivos" placeholder="Buscar nombre, número, serie, modelo" value={q} onChange={setQ} />
          <LabelledSelect label="Tipo">
            <option>Todos</option>
            <option>Kiosco</option>
          </LabelledSelect>
          <LabelledSelect label="Configuración">
            <option>Todas</option>
          </LabelledSelect>
        </Row>
        <Row label="Checkbox">
          <Checkbox aria-label="Sin marcar" />
          <Checkbox aria-label="Marcado" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <Checkbox aria-label="Indeterminado" indeterminate />
          <Checkbox aria-label="Tamaño de tarjeta" size={17} defaultChecked />
          <Checkbox label="Mostrado" defaultChecked />
          <Checkbox label="No instalado" disabled />
        </Row>
      </Section>

      <Section id="rows" title="FieldRow" note="Filas de ajustes del editor y de Configuración, con chip de cambio, antetítulo y una advertencia debajo.">
        <div>
          <FieldRow label="Modo kiosco" help="Cuando está desactivado, se ignoran los ajustes de abajo y el dispositivo usa su launcher normal.">
            {({ labelId }) => <Toggle aria-labelledby={labelId} checked={on} onChange={setOn} />}
          </FieldRow>
          <div className="gal-eyebrowrow">
            <Eyebrow help="Solo se aplica en modo kiosco">Botones y pantallas del sistema</Eyebrow>
          </div>
          <FieldRow label="Botón de inicio" help="El botón o gesto de inicio de Android." adornment={<ChangedChip />}>
            {({ labelId }) => <TwoState aria-labelledby={labelId} value={flag} onChange={setFlag} />}
          </FieldRow>
          <FieldRow label="Configuración de Wi-Fi" help="Bloquear impide que los usuarios cambien de red en la configuración de Wi-Fi.">
            {({ labelId }) => <TriState aria-labelledby={labelId} value={tri} onChange={setTri} />}
          </FieldRow>
          <FieldRow
            label="PIN de salida"
            help="El personal lo ingresa en el dispositivo para salir del modo kiosco."
            below={
              <Callout tone="warn" icon={<Icons.IconWarning size={16} />}>
                Este sigue siendo el PIN predeterminado conocido. Cualquiera que lo sepa puede salir del modo kiosco.
              </Callout>
            }
          >
            <Input type="password" size="sm" mono tone="warn" defaultValue="12345678" aria-label="PIN de salida" />
          </FieldRow>
          <FieldRow label="Tamaño del icono" help="Qué tan grandes aparecen los iconos de las aplicaciones." disabled>
            {({ labelId }) => (
              <Segmented
                aria-labelledby={labelId}
                value={iconSize}
                onChange={setIconSize}
                options={[
                  { value: 's', label: 'Pequeño' },
                  { value: 'm', label: 'Mediano' },
                  { value: 'l', label: 'Grande' },
                ]}
              />
            )}
          </FieldRow>
        </div>
      </Section>

      <Section id="badges" title="Badge" note="Tonos × tamaños.">
        {BADGE_SIZES.map((s) => (
          <Row key={s} label={s}>
            {BADGE_TONES.map((t) => (
              <Badge key={t} tone={t} size={s}>
                {t}
              </Badge>
            ))}
          </Row>
        ))}
        <Row label="en uso">
          <Badge tone="neutral" icon={<Icons.IconLockSmall />}>
            Integrado
          </Badge>
          <Badge tone="outline" size="md">
            Kiosco
          </Badge>
          <Badge tone="ok" size="md" icon={<Icons.IconCheck size={12} strokeWidth={2} />}>
            Firma verificada
          </Badge>
          <Badge tone="warn" size="md">
            Falta
          </Badge>
          <Badge tone="warn" size="xs">
            2× ID de hardware
          </Badge>
          <Badge tone="quiet" size="xs">
            Más tarde
          </Badge>
          <Badge tone="neutral" size="md" mono square>
            .apks
          </Badge>
          <Badge tone="ok" size="lg">
            ✓ Archivo
          </Badge>
          <Badge tone="ink" size="lg">
            2 Revisar datos
          </Badge>
          <Badge tone="alert" size="lg">
            1 configuración fallida
          </Badge>
        </Row>
      </Section>

      <Section id="status" title="StatusPill, StatusText, StatusDot" note="Codificado por forma: círculo correcto, rombo atención, cuadrado fallido, anillo hueco sin conexión.">
        <Row label="píldora">
          {STATUSES.map((s) => (
            <StatusPill key={s} status={s} />
          ))}
        </Row>
        <Row label="píldora, sin punto">
          <StatusPill status="failed" dot={false} />
          <StatusPill status="done" dot={false} />
          <StatusPill status="expired" dot={false} />
        </Row>
        <Row label="sincronización">
          {(['inSync', 'applying', 'applyFailed', 'agentTooOld', 'notReported', 'noConfiguration'] as const).map((s) => (
            <StatusText key={s} status={s} />
          ))}
        </Row>
        <Row label="motivo">
          <StatusText variant="reason" tone="alert">No se pudo aplicar la configuración</StatusText>
          <StatusText variant="reason" tone="warn">Batería 9%, no está cargando</StatusText>
          <StatusText variant="reason" tone="idle">Sin conexión, nunca reportó la configuración</StatusText>
        </Row>
        <Row label="meta">
          <StatusText variant="meta" status="attention" />
          <StatusText variant="meta" status="online" />
        </Row>
        <Row label="puntos">
          {(['ok', 'warn', 'alert', 'idle'] as const).map((t) =>
            ([6, 7, 8] as const).map((s) => <StatusDot key={`${t}${s}`} tone={t} size={s} />),
          )}
        </Row>
      </Section>

      <Section id="cards" title="Card, Notice, Callout">
        <div className="gal-cards">
          <Card>
            <CardHeader title="Servidor" actions={<a href="#cards">Administrar</a>} />
            <p className="gal-sub" style={{ marginTop: 12 }}>Tarjeta predeterminada: 20×24, r16, plana.</p>
          </Card>
          <Card tone="alert">
            <CardHeader title="La configuración no se aplicó por completo" subtitle="Tono de alerta" />
          </Card>
          <Card tone="dashed">
            <CardHeader title="Solo para el launcher de Headwind" subtitle="Tono discontinuo" actions={<Button size="lg">Mostrar configuración</Button>} />
          </Card>
          <Card tone="selected">
            <CardHeader title="Tarjeta seleccionada" subtitle="Contorno de tinta de 1.5px" />
          </Card>
        </div>
        <Notice
          aria-label="Requiere atención"
          icon={<Icons.IconWarning />}
          action={
            <Button strong size="md">
              Desplegar el agente 0.3.3 en 9
            </Button>
          }
        >
          <strong>14 requieren atención</strong>
          <span className="gal-items">
            <Badge tone="alert" size="lg">1 configuración fallida</Badge>
            <Badge tone="warn" size="lg">9 agentes desactualizados</Badge>
          </span>
        </Notice>
        <Notice tone="alert" icon={<Icons.IconAlert />} aria-label="Aviso de alerta">
          <span>
            <strong>Menu Board no tiene suma de verificación SHA-256.</strong> Agrega la suma de verificación antes de desplegarlo de nuevo.
          </span>
        </Notice>
        <div className="gal-grid">
          <Callout tone="info" role="status" icon={<Icons.IconClock size={16} />}>
            Tu sesión expiró. Inicia sesión de nuevo para continuar donde lo dejaste.
          </Callout>
          <Callout tone="warn" icon={<Icons.IconWarning size={16} />}>
            La contraseña de Wi-Fi está escrita en el código QR.
          </Callout>
          <Callout tone="alert" icon={<Icons.IconAlert size={16} />}>
            El servidor rechazó el cambio.
          </Callout>
          <Callout tone="ok" icon={<Icons.IconCheck size={16} />}>
            Leído correctamente · paquete dividido con 3 partes · 41.0 MB
          </Callout>
        </div>
      </Section>

      <Card padding="list" clip aria-labelledby="gal-table-h">
        <CardHeader inset title="Tabla" titleId="gal-table-h" subtitle="Selección, encabezado ordenable, mosaicos de glifos, píldoras, barras de batería." />
        <BulkSelectionBar count={selected.size} total={DEVICES.length} onSelectAll={() => setSelected(new Set(DEVICES.map((d) => d.id)))} onClear={() => setSelected(new Set())}>
          <Button icon={<Icons.IconPlay />}>Ejecutar acción</Button>
          <Button variant="danger" icon={<Icons.IconTrash />}>
            Eliminar
          </Button>
        </BulkSelectionBar>
        <Table
          aria-label="Dispositivos"
          columns={columns}
          rows={DEVICES}
          rowKey={(d) => d.id}
          minWidth={960}
          selection={{
            selected,
            rowLabel: (d) => `Seleccionar ${d.number}`,
            onToggle: (k) =>
              setSelected((s) => {
                const n = new Set(s);
                if (n.has(k)) n.delete(k);
                else n.add(k);
                return n;
              }),
            onToggleAll: (all) => setSelected(all ? new Set(DEVICES.map((d) => d.id)) : new Set()),
          }}
          sort={{
            ...sort,
            onSort: (key) => setSort((s) => ({ key, dir: s.key === key && s.dir === 'descending' ? 'ascending' : 'descending' })),
          }}
        />
      </Card>

      <Card padding="list" clip aria-label="Tabla vacía">
        <Table aria-label="Vacía" columns={columns.slice(0, 3)} rows={[]} rowKey={(d) => d.id} empty="Ningún dispositivo coincide con estos filtros." />
      </Card>

      <Section id="secnav" title="SectionNav" note="Scroll-spy por defecto; aquí controlado. Anclas # reales, aria-current=location.">
        <div className="gal-secnav">
          <SectionLayout
            nav={
              <SectionNav
                aria-label="Secciones"
                activeId="kiosk"
                items={[
                  { id: 'g-identity', label: 'Identidad' },
                  { id: 'g-apps', label: 'Aplicaciones', meta: '3' },
                  { id: 'kiosk', label: 'Kiosco', meta: '2 cambios' },
                  { id: 'g-updates', label: 'Actualizaciones', meta: '1 lista', metaTone: 'ok' },
                  { id: 'g-rollout', label: 'Despliegue del agente', meta: 'En curso', metaTone: 'warn' },
                ]}
              />
            }
          >
            <Card>
              <CardHeader title="Kiosco" subtitle="Bloquea la pantalla en las aplicaciones marcadas como “Mostrar en kiosco”." />
            </Card>
          </SectionLayout>
        </div>
      </Section>

      <Section id="savebar" title="StickySaveBar" note="Fijo a 16px del borde inferior de la columna de contenido.">
        <div className="gal-savebar">
          <StickySaveBar
            count={count}
            message="La configuración de kiosco cambia en 2 dispositivos. Su launcher se reinicia en la próxima sincronización."
            onDiscard={() => setCount(0)}
            onSave={() => setCount(0)}
          />
          {count === 0 ? (
            <Button size="sm" onClick={() => setCount(3)}>
              Mostrar la barra de nuevo
            </Button>
          ) : null}
        </div>
      </Section>

      <Section id="kv" title="KeyValueList, MetaGrid">
        <div className="gal-cards">
          <Card padding="rail">
            <KeyValueGroup
              title="Estado"
              items={[
                { label: 'Batería', value: '100% · cargando' },
                { label: 'Kiosco', value: 'En ejecución · Wayfinder 2.4.1' },
              ]}
            />
            <KeyValueGroup
              title="Red"
              last
              items={[
                { label: 'IP local', value: '10.20.4.51', mono: true },
                { label: 'IP pública', value: '203.0.113.24', mono: true },
              ]}
            >
              <a href="#kv" style={{ paddingTop: 12, fontSize: 13, fontWeight: 600 }}>
                Abrir ubicación en Maps ↗
              </a>
            </KeyValueGroup>
          </Card>
          <Card>
            <CardHeader title="Cuenta" />
            <KeyValueList
              variant="rows"
              items={[
                { label: 'Nombre', value: 'Administrador de flota' },
                { label: 'Usuario', value: 'admin', mono: true },
                { label: 'Rol', value: 'Superadministrador' },
              ]}
            />
          </Card>
          <Card gap={14}>
            <KeyValueList
              variant="facts"
              items={[
                { label: 'Otorga', value: <strong style={{ fontWeight: 500 }}>Teléfonos de campo</strong> },
                { label: 'Uso', value: 'Un dispositivo y luego deja de funcionar' },
                { label: 'Vence', value: '14 oct 2026, 16:20 (en 24 horas)' },
              ]}
            />
            <MetaGrid
              boxed
              columns="minmax(0, 1.6fr) repeat(2, minmax(0, 1fr))"
              cells={[
                { label: 'Aplicación principal', value: 'Menu Board 1.8.2' },
                { label: 'Aplicaciones', value: '1', mono: true },
                { label: 'Dispositivos', value: '2', mono: true },
              ]}
            />
          </Card>
          <Card padding="none" clip>
            <div style={{ padding: 16 }} className="gal-sub">
              Franja inferior de tarjeta de dispositivo
            </div>
            <MetaGrid
              cells={[
                { label: 'Android', value: '13', mono: true },
                {
                  label: 'Batería',
                  value: (
                    <span className="gal-battery">
                      <span className="v2-num">97%</span>
                      <ProgressBar size="micro" value={97} tone="neutral" />
                    </span>
                  ),
                },
                { label: 'Visto por última vez', value: 'hace 2 min' },
              ]}
            />
          </Card>
        </div>
      </Section>

      <Section id="bars" title="StackedBar, ProgressBar">
        <StackedBar
          variant="fleet"
          label="211 en línea, 14 requieren atención, 23 sin conexión"
          segments={[
            { value: 211, tone: 'ok' },
            { value: 14, tone: 'warn' },
            { value: 23, tone: 'idle' },
          ]}
        />
        <StackedBar
          segments={[
            { value: 39, tone: 'ok' },
            { value: 1, tone: 'warn' },
            { value: 1, tone: 'alert' },
          ]}
          label="39 sincronizados, 1 aplicando, 1 fallido"
        />
        <StackedBar track segments={[{ value: 1, tone: 'ok' }, { value: 0, tone: 'warn' }, { value: 2, tone: 'pending' }]} label="1 sincronizado, 2 sin reportar" />
        <ProgressBar value={96.4} label="Agente 0.3.3 en 239 de 248" />
        <ProgressBar value={3.2} tone="warn" label="Agente 0.2.9 en 8 de 248" />
        <Row label="batería">
          {[9, 22, 63, 100].map((b) => (
            <span key={b} className="gal-battery">
              <ProgressBar size="mini" value={b} tone={batteryTone(b)} />
              <span className="v2-num" style={{ fontSize: 12.5 }}>
                {b}%
              </span>
            </span>
          ))}
        </Row>
      </Section>

      <Section id="empty" title="EmptyState">
        <EmptyState
          icon={<Icons.IconDevices />}
          title="Aún no hay dispositivos"
          action={
            <ButtonLink to="/enroll" variant="primary" size="lg" icon={<Icons.IconPlus />}>
              Inscribir dispositivo
            </ButtonLink>
          }
        >
          Inscribe un dispositivo con un código QR o un token. Aparece aquí después de su primer registro.
        </EmptyState>
      </Section>

      <Section id="overlays" title="Modal, Toast" note="Escape cierra el modal; el foco queda atrapado y luego se restaura.">
        <Row>
          <Button onClick={() => setModal(true)}>Abrir modal</Button>
          <Button onClick={() => toast.push('ok', 'Comando enviado', 'KSK-0151 se sincronizará en su próximo registro.')}>Toast: correcto</Button>
          <Button onClick={() => toast.push('err', 'No se pudo guardar', 'El servidor rechazó el cambio.')}>Toast: error</Button>
        </Row>
        <Modal
          open={modal}
          onClose={() => setModal(false)}
          title="Cambiar configuración"
          description="2 dispositivos cambiarán en su próxima sincronización."
          footer={
            <>
              <Button size="xl" onClick={() => setModal(false)}>
                Cancelar
              </Button>
              <Button size="xl" variant="primary" onClick={() => setModal(false)}>
                Cambiar configuración
              </Button>
            </>
          }
        >
          <Field label="Configuración">
            <Select>
              <option>Teléfonos de campo</option>
              <option>Launcher administrado</option>
            </Select>
          </Field>
          <Callout tone="warn" icon={<Icons.IconWarning size={16} />}>
            La configuración de kiosco cambia en estos dispositivos. Su launcher se reinicia.
          </Callout>
        </Modal>
      </Section>

      <Section id="glyphs" title="DeviceGlyph" note="Cinco tipos, mosaicos 38/40/44/60 y la derivación de tipo.">
        <Row label="22px">
          {KINDS.map((k) => (
            <span key={k} className="gal-glyph">
              <DeviceGlyph kind={k} title={DEVICE_KIND_LABEL[k]} />
              <span className="gal-sub">{k}</span>
            </span>
          ))}
        </Row>
        <Row label="mosaicos">
          {([38, 40, 44, 60] as const).map((t) => (
            <DeviceTile key={t} kind={KINDS[t % 5]} tile={t} />
          ))}
        </Row>
        <ul className="gal-derive">
          {DERIVE_EXAMPLES.map(([label, input]) => {
            const k = deriveDeviceKind(input);
            return (
              <li key={label}>
                <DeviceGlyph kind={k} size={18} />
                <span>{label}</span>
                <span className="gal-sub">→ {k}</span>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section id="header" title="Breadcrumb">
        <Breadcrumb items={[{ label: 'Dispositivos', to: '/devices' }, { label: 'KSK-0151', mono: true }]} />
        <Breadcrumb items={[{ label: 'Configuraciones', to: '/configurations' }, { label: 'Cartelera de cafetería' }]} />
      </Section>

      <GalleryMore />

      <Section id="icons" title="Iconos" note="web/src/ui/icons.tsx (trayectos de los tableros).">
        <div className="gal-icons">
          {Object.entries(Icons)
            .filter(([name]) => name.startsWith('Icon'))
            .map(([name, Icon]) => {
              const C = Icon as (p: { size?: number }) => ReactNode;
              return (
                <span key={name} className="gal-icon">
                  <C />
                  <span>{name.replace(/^Icon/, '')}</span>
                </span>
              );
            })}
        </div>
      </Section>
    </>
  );
}
