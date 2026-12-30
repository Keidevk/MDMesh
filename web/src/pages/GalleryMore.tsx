// Second half of the dev gallery: the shared components added later.
import { useState, type ReactNode } from 'react';
import * as Icons from '../ui/icons';
import { QrPanel } from '../ui/QrPanel';
import {
  ActivityList,
  ActivityRow,
  AppTile,
  AttentionList,
  BatteryBar,
  BulkSelectionBar,
  Button,
  Card,
  CardHeader,
  Chip,
  ColourInput,
  CommandList,
  ConfigSync,
  CopyField,
  CountMeta,
  DeviceIdentity,
  Field,
  FieldRow,
  FileDropZone,
  FileReadPanel,
  FleetSummary,
  LinkTabs,
  Menu,
  NumberedSteps,
  PageErrorBoundary,
  Pagination,
  PasswordInput,
  PresenceStatus,
  RelativeTime,
  RolloutSteps,
  RuleList,
  ShowMore,
  StatCell,
  StatGrid,
  Stepper,
  TabPanel,
  Tabs,
  type CardPadding,
  type MenuEntry,
} from '../ui';

const now = Date.now();
const min = 60_000;

function Section({ id, title, note, children, padding }: { id: string; title: string; note?: ReactNode; children: ReactNode; padding?: CardPadding }) {
  return (
    <Card id={id} aria-labelledby={`${id}-h`} gap={16} padding={padding}>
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

function Boom(): ReactNode {
  throw new Error('Fallo de demostración: esta página falló al renderizarse.');
}

const MENU: MenuEntry[] = [
  { key: 'lock', label: 'Bloquear', icon: <Icons.IconLock size={15} />, onSelect: () => {} },
  { key: 'ring', label: 'Hacer sonar', icon: <Icons.IconRing size={15} />, onSelect: () => {} },
  { key: 'cfg', label: 'Cambiar configuración', icon: <Icons.IconSliders />, onSelect: () => {} },
  { key: 'off', label: 'Salir del kiosco', icon: <Icons.IconExitKiosk size={15} />, onSelect: () => {}, disabled: true },
  'separator',
  { key: 'del', label: 'Eliminar', icon: <Icons.IconTrash />, onSelect: () => {}, danger: true },
];

export function GalleryMore() {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(10);
  const [selected, setSelected] = useState(2);
  const [pressed, setPressed] = useState(false);
  const [qr, setQr] = useState<'qr' | 'token'>('qr');
  const [colour, setColour] = useState<string | null>('#15181D');
  const [colour2, setColour2] = useState<string | null>(null);
  const [pw, setPw] = useState('harbour-lantern-42');
  const [pw2, setPw2] = useState('harbour-lantern-4');
  const [crash, setCrash] = useState(false);
  const [file, setFile] = useState<string | null>(null);

  return (
    <>
      <Section
        id="menu"
        title="Menú"
        note={
          'Enter / Espacio / Flecha abajo abren; las flechas y el type-ahead mueven; Esc cierra y devuelve el foco. Cada acción aparece en ' +
          'un solo lugar por superficie: la principal y hasta dos secundarias seguras son botones, el resto va en “…”, ' +
          'las destructivas al final después de un separador. Un menú con un solo elemento seguro es un botón; uno destructivo único ' +
          '(el Eliminar de una tarjeta o fila) se queda en “…”. ' +
          'Un encabezado que resume un panel repite solo sus acciones más usadas; su “…” termina con “Todas las acciones →”. ' +
          'Elegir un elemento devuelve el foco al disparador (un diálogo que abre también lo devuelve ahí); un elemento que ' +
          'mueve el foco por sí mismo, como “Todas las acciones →” a su tarjeta, establece movesFocus.'
        }
      >
        <Row label="icon md / sm">
          <Menu label="Más acciones para KSK-0151" items={MENU} />
          <Menu label="Más para Cartelera de cafetería" iconSize="sm" items={MENU} />
        </Row>
        <Row label="botón">
          <Menu label="Más acciones" trigger="button" items={MENU} />
          <Menu label="Acciones" trigger="button" buttonText="Acciones" buttonSize="md" items={MENU} align="start" />
        </Row>
      </Section>

      <Card padding="list" clip aria-labelledby="gal-pager-h">
        <CardHeader inset title="BulkSelectionBar, Pagination" titleId="gal-pager-h" actions={<CountMeta shown={6} total={14} to="/devices" />} />
        <BulkSelectionBar count={selected} total={248} onSelectAll={() => setSelected(248)} onClear={() => setSelected(0)}>
          <Button icon={<Icons.IconPlay />}>Ejecutar acción</Button>
          <Button icon={<Icons.IconSliders />}>Cambiar configuración</Button>
          <Button variant="danger" icon={<Icons.IconTrash />}>
            Eliminar
          </Button>
        </BulkSelectionBar>
        <div style={{ padding: '16px' }} className="gal-sub">
          (filas de tabla)
        </div>
        <Pagination page={page} pageSize={size} total={248} onPageChange={setPage} pageSizeOptions={[10, 50, 100]} onPageSizeChange={setSize} noun="dispositivos" />
      </Card>
      <BulkSelectionBar variant="standalone" count={2} onClear={() => {}}>
        <Button icon={<Icons.IconPlay />}>Ejecutar acción</Button>
      </BulkSelectionBar>
      <Pagination variant="plain" page={1} pageSize={9} total={248} onPageChange={() => {}} suffix="· primero los que requieren atención" />
      <ShowMore onClick={() => {}} />

      <Section id="devcells" title="Celdas de dispositivo" note="DeviceIdentity, PresenceStatus, ConfigSync, BatteryBar.">
        <Row label="fila">
          <DeviceIdentity to="/devices/101" name="Orientación, nivel 2" number="KSK-0151" kind="kiosk" model="Galaxy Tab A8" />
          <DeviceIdentity name="Tableta de recepción" number="TAB-0220" kind="tablet" model="Lenovo Tab M10" dupCount={2} />
        </Row>
        <Row label="atención / tarjeta">
          <DeviceIdentity variant="attention" name="Escáner de almacén 4" number="TAB-0217" kind="scanner" />
          <div style={{ width: 300 }}>
            <DeviceIdentity variant="card" name="Registro en recepción, Edificio A con un nombre largo" number="KSK-0142" kind="kiosk" model="Galaxy Tab A8" />
          </div>
        </Row>
        <Row label="presencia">
          <PresenceStatus status="attention" reason="Batería baja, no está cargando" />
          <PresenceStatus status="online" reason="Kiosco en ejecución" />
          <PresenceStatus status="offline" reason="Visto por última vez en Wi-Fi “WH-North”" />
          <div style={{ width: 260 }}>
            <PresenceStatus layout="inline" status="attention" reason="Agente 0.2.9 desactualizado y más" />
          </div>
        </Row>
        <Row label="configuración">
          <ConfigSync name="Launcher administrado" to="/configurations/2" sync="applyFailed" />
          <ConfigSync name="Sin asignar" sync="noConfiguration" />
          <div style={{ width: 360 }}>
            <ConfigSync layout="row" name="Modo segundo plano (agente)" sync="inSync" />
          </div>
        </Row>
        <Row label="batería">
          <BatteryBar percent={9} />
          <BatteryBar percent={31} charging />
          <BatteryBar percent={100} />
          <BatteryBar percent={null} />
          <BatteryBar layout="card" percent={97} />
          <BatteryBar layout="card" percent={9} />
        </Row>
      </Section>

      <Section id="chips" title="Chip, LinkTabs, Tabs: tamaños">
        <Row label="chips">
          <Chip tone="alert" to="/devices?filter=failed">
            1 configuración fallida
          </Chip>
          <Chip to="/devices?filter=agent">9 agentes desactualizados</Chip>
          <Chip onClick={() => setPressed((p) => !p)} pressed={pressed}>
            4 con batería baja
          </Chip>
          <Chip tone="outline" onClick={() => {}}>
            Contorno
          </Chip>
        </Row>
        <Row label="pestaña LinkTabs">
          <LinkTabs
            aria-label="Origen de la aplicación"
            items={[
              { key: 'lib', to: '/_gallery', label: 'Biblioteca', icon: <Icons.IconLibrary />, count: 8, active: true },
              { key: 'apk', to: '/_gallery?source=custom', label: 'APK personalizado', icon: <Icons.IconUpload />, active: false },
              { key: 'fd', to: '/_gallery?source=fdroid', label: 'F-Droid', icon: <Icons.IconAndroid />, active: false },
              { key: 'play', to: '#', label: 'Play Store', disabled: true, badge: 'Más tarde' },
            ]}
          />
        </Row>
        <Row label="LinkTabs lg">
          <LinkTabs
            size="lg"
            aria-label="Vista"
            items={[
              { key: 't', to: '/_gallery', label: 'Tabla', icon: <Icons.IconTable />, active: true },
              { key: 'c', to: '/_gallery?view=cards', label: 'Tarjetas', icon: <Icons.IconCards />, active: false },
            ]}
          />
        </Row>
        <Row label="Tabs md">
          <Tabs
            size="md"
            aria-label="Método"
            idBase="gal-method"
            value={qr}
            onChange={setQr}
            items={[
              { key: 'qr', label: 'Código QR' },
              { key: 'token', label: 'Token' },
            ]}
          />
          {/* A tab names the panel it controls (aria-controls), so the demo renders one. */}
          <TabPanel idBase="gal-method" tabKey={qr}>
            {qr === 'qr' ? 'Escanea el código' : 'Escribe el token'}
          </TabPanel>
        </Row>
      </Section>

      <Card padding="list" clip aria-labelledby="gal-attn-h">
        <CardHeader inset title="AttentionList" titleId="gal-attn-h" actions={<CountMeta shown={3} total={14} to="/devices" />} />
        <AttentionList
          items={[
            {
              key: 1,
              device: <DeviceIdentity variant="attention" to="/devices/101" name="Orientación, nivel 2" number="KSK-0151" kind="kiosk" />,
              reason: 'No se pudo aplicar la configuración',
              tone: 'alert',
              when: <RelativeTime value={now - 3 * min} />,
              action: <Button size="sm">Reintentar aplicar</Button>,
            },
            {
              key: 2,
              device: <DeviceIdentity variant="attention" name="Mensajero, ruta 14" number="PHN-0032" kind="phone" />,
              reason: 'El agente 0.2.9 está desactualizado',
              tone: 'warn',
              when: <RelativeTime value={now - min} />,
              action: <Button size="sm">Actualizar agente</Button>,
            },
            {
              key: 3,
              device: <DeviceIdentity variant="attention" name="Cartelera de menú de cafetería" number="KSK-0150" kind="signage" />,
              reason: 'Sin conexión, nunca reportó la configuración',
              tone: 'idle',
              when: <RelativeTime value={now - 2 * 24 * 60 * min} />,
              action: <Button size="sm">Abrir dispositivo</Button>,
            },
          ]}
        />
      </Card>

      <Card padding="list" clip aria-labelledby="gal-act-h">
        <CardHeader inset title="ActivityList" titleId="gal-act-h" />
        <ActivityList aria-label="Actividad reciente">
          <ActivityRow icon={<Icons.IconAlert size={15} />} tone="alert" who="KSK-0151" whoTo="/devices/101" what="no pudo aplicar su configuración" detail="El almacenamiento USB requiere propietario del dispositivo" when={<RelativeTime value={now - 3 * min} />} />
          <ActivityRow icon={<Icons.IconCheck size={15} />} tone="ok" who="KSK-0151" what="se sincronizó" detail="Solicitado por el administrador" when={<RelativeTime value={now - 3 * min} />} />
          <ActivityRow icon={<Icons.IconBattery />} tone="warn" who="TAB-0217" what="reportó batería baja" detail="9%" when={<RelativeTime value={now - 4 * min} />} />
          <ActivityRow icon={<Icons.IconNetwork />} tone="idle" who="PHN-0031" what="cambió de red" detail="Wi-Fi a datos móviles" when={<RelativeTime value={now - 52 * min} />} />
        </ActivityList>
      </Card>

      <Card padding="list" clip aria-labelledby="gal-cmd-h">
        <CardHeader inset spacing={8} title="CommandList" titleId="gal-cmd-h" actions={<a href="#gal-cmd-h">Toda la actividad</a>} />
        <CommandList
          items={[
            { key: 1, label: 'Aplicar configuración', detail: 'Almacenamiento USB: permiso denegado', status: 'failed', when: <RelativeTime value={now - 3 * min} /> },
            { key: 2, label: 'Sincronizar ahora', detail: 'Enviado por el administrador', status: 'done', when: <RelativeTime value={now - 3 * min} /> },
            { key: 3, label: 'Bloquear', detail: 'No entregado en 24 h', status: 'expired', when: <RelativeTime style="long" value={now - 26 * 60 * min} /> },
          ]}
        />
      </Card>

      <FleetSummary
        total={248}
        legend={[
          { key: 'on', label: 'En línea', count: 211, tone: 'ok', to: '/devices?status=online' },
          { key: 'att', label: 'Requieren atención', count: 14, tone: 'warn', to: '/devices?status=attention' },
          { key: 'off', label: 'Sin conexión', count: 23, tone: 'idle', to: '/devices?status=offline' },
        ]}
        stats={
          <StatGrid>
            <StatCell label="Configuración sincronizada" value="226" of="/248" notes={[{ text: '1 fallida', tone: 'alert' }, { text: '12 aplicando', tone: 'warn' }]} />
            <StatCell label="Agente 0.3.3" value="239" of="/248" notes={[{ text: '9 en versiones anteriores', tone: 'warn' }, { text: '1 despliegue en curso' }]} />
            <StatCell label="Comandos de hoy" value="64" notes={[{ text: '3 fallidos', tone: 'alert' }, { text: '5 esperando al dispositivo' }]} />
          </StatGrid>
        }
      />

      <Section id="steps" title="Stepper, RolloutSteps, NumberedSteps, encabezado numerado" padding="roomy">
        <Stepper steps={['Archivo', 'Revisar datos', 'Agregar']} current={1} />
        <RolloutSteps
          steps={[
            { key: 1, step: 'Paso 1', name: 'Canario', state: 'En progreso', stateTone: 'warn', active: true, done: 1, busy: 1, total: 2, note: 'PHN-0027 actualizado · PHN-0032 instalando' },
            { key: 2, step: 'Paso 2', name: 'Todos los demás', state: 'En espera', done: 0, total: 7, note: 'Comienza cuando promuevas el despliegue.' },
          ]}
        />
        <Card padding="roomy" gap={16}>
          <CardHeader number={2} size={17} title="Inscribe el dispositivo" actions={<span className="gal-sub">(pestañas QR / Token)</span>} />
          <NumberedSteps
            steps={[
              'Restablece el dispositivo de fábrica, o empieza con uno nuevo salido de la caja.',
              'En la primera pantalla de bienvenida, toca el mismo punto seis veces.',
              'Escanea este código cuando se abra la cámara.',
            ]}
          />
        </Card>
      </Section>

      <Section id="files" title="FileDropZone, FileReadPanel" padding="roomy">
        <FileDropZone accept=".apk,.apks,.xapk,.apkm,.zip" hint=".apk, .apks, .xapk, .apkm o .zip" onFile={(f) => setFile(f.name)} />
        <FileReadPanel
          name={file ?? 'route-planner-5.2.0.apks'}
          detail="Leído correctamente · paquete dividido con 3 partes · 41.0 MB"
          action={<Button size="md">Elegir otro archivo</Button>}
        />
        <FileReadPanel tone="alert" name="notes.pdf" detail="No es una aplicación de Android. Elige un .apk o un paquete dividido." />
      </Section>

      <Section id="colour" title="ColourInput, PasswordInput, RuleList, CopyField, AppTile, RelativeTime" padding="rows">
        <FieldRow label="Color de fondo" help="Detrás de los iconos de las aplicaciones.">
          {({ labelId }) => <ColourInput aria-labelledby={labelId} value={colour} onChange={setColour} />}
        </FieldRow>
        <FieldRow label="Color del texto" help="Sin definir: el valor predeterminado del launcher.">
          {({ labelId }) => <ColourInput aria-labelledby={labelId} value={colour2} onChange={setColour2} />}
        </FieldRow>
        <div className="gal-grid" style={{ padding: '13px 0', borderTop: '1px solid var(--line-soft)' }}>
          <Field label="Nueva contraseña">
            <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" aria-describedby="gal-rules" />
          </Field>
          <Field label="Escríbela de nuevo">
            <PasswordInput value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" tone={pw2 && pw2 !== pw ? 'invalid' : 'default'} aria-describedby="gal-rules" />
          </Field>
          <RuleList
            id="gal-rules"
            rules={[
              { key: 'len', label: 'Al menos 8 caracteres', met: pw.length === 0 ? null : pw.length >= 8 },
              { key: 'match', label: 'Ambas contraseñas coinciden', met: pw2.length === 0 ? null : pw === pw2 },
              { key: 'n', label: 'Aún sin verificar', met: null },
            ]}
          />
          <Field label="Token de inscripción">
            <CopyField value="mdm_tok_7f3a9c21e4b84d0b9a6c" />
          </Field>
        </div>
        <Row label="AppTile">
          <AppTile name="Menu Board" size={32} />
          <AppTile name="Wayfinder" size={38} tone="ink" />
          <AppTile name="Organic Maps" size={38} />
          <AppTile name="Binary Eye" size={44} />
        </Row>
        <Row label="RelativeTime">
          <span className="gal-sub">
            <RelativeTime value={now - 20_000} seconds prefix="Actualizado " />
          </span>
          <RelativeTime value={now - 3 * min} />
          <RelativeTime value={now - 2 * 60 * min} style="long" prefix="Comprobado " />
          <RelativeTime value={now - 26 * 60 * min} style="long" />
          <RelativeTime value={null} />
        </Row>
      </Section>

      <Section id="qr" title="QrPanel" note="Importado directamente (mantiene qrcode fuera de otros chunks). Pantalla completa abre un modal del tamaño de la ventana.">
        <QrPanel value='{"android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME":"demo"}' label="Código QR de inscripción para Teléfonos de campo" onNewCode={() => {}} />
      </Section>

      <Section id="paddings" title="Rellenos de tarjeta" note="default 20/24 · rows 20/24/8 · roomy 20/24/24 · compact 18/24 · snug 16/24/18 · rail 20/20/16 · facts 4/20/16 · side 18/20.">
        <div className="gal-cards">
          {(['default', 'rows', 'roomy', 'compact', 'snug', 'rail', 'facts', 'side'] as CardPadding[]).map((p) => (
            <Card key={p} padding={p} style={{ background: 'var(--app)' }}>
              <div style={{ background: 'var(--surface)', border: '1px dashed var(--border-strong)', padding: 6 }} className="gal-sub">
                {p}
              </div>
            </Card>
          ))}
        </div>
      </Section>

      <Section id="boundary" title="PageErrorBoundary" note="Un fallo dentro de una página reemplaza solo la página; el armazón sigue funcionando.">
        <Row>
          <Button onClick={() => setCrash(true)}>Hacer fallar la demo</Button>
        </Row>
        <PageErrorBoundary key={String(crash)}>
          {crash ? <Boom /> : <span className="gal-sub">Sin errores.</span>}
        </PageErrorBoundary>
      </Section>
    </>
  );
}

