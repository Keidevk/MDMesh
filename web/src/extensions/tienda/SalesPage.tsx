import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  ButtonAnchor,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  Field,
  IconAlert,
  IconHistory,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  SkeletonRows,
  StatCell,
  Table,
  usePermission,
  useToast,
  type Column,
} from '@mdmesh/console';
import {
  FREQUENCY_LABEL,
  FREQUENCY_OPTIONS,
  getClientHistory,
  getSaleDetails,
  listClients,
  listProducts,
  messageOf,
  referencePhotoUrl,
  registerPayment,
  saleDocumentUrl,
  searchSales,
  type Client,
  type Frequency,
  type Installment,
  type Product,
  type Sale,
} from './api';
import { releaseSoldDevice, sendPaymentKiosk } from './kiosk';
import { formatDate, formatMoney, formatNumber } from './money';
import { SaleDocumentModal } from './SaleDocumentModal';
import { StorePicker } from './StorePicker';
import { useStores } from './useStores';
import './tienda.css';

const INSTALLMENT_STATUS: Record<Installment['status'], { label: string; tone: 'neutral' | 'alert' | 'warn' }> = {
  paid: { label: 'Pagada', tone: 'neutral' },
  partial: { label: 'Parcial', tone: 'warn' },
  pending: { label: 'Pendiente', tone: 'neutral' },
  overdue: { label: 'Vencida', tone: 'alert' },
};

function todayInput(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function inputToEpoch(value: string): number {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
}

function planLabel(sale: Sale): string {
  if (sale.cash) return 'Contado';
  return `${formatNumber(sale.installments)} cuotas · ${FREQUENCY_LABEL[sale.frequency]}`;
}

export function SalesPage() {
  const toast = useToast();
  const selection = useStores();
  const storeId = selection.storeId;
  const canEdit = usePermission({ permission: 'plugin_tienda_edit' });
  const canEditDevices = usePermission({ permission: 'edit_devices' });
  const canManage = usePermission({
    permission: 'plugin_tienda_manage',
    when: ({ user }) => user.superAdmin,
  });

  const [sales, setSales] = useState<Sale[] | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [clientId, setClientId] = useState('');
  const [productId, setProductId] = useState('');
  const [frequency, setFrequency] = useState<'' | Frequency>('');
  const [saleMode, setSaleMode] = useState<'all' | 'cash' | 'installments'>('all');
  const [withBalance, setWithBalance] = useState(false);

  const [detail, setDetail] = useState<Sale | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [documentSale, setDocumentSale] = useState<Sale | null>(null);
  const [busySaleId, setBusySaleId] = useState<number | null>(null);
  const [paymentInstallment, setPaymentInstallment] = useState<Installment | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayInput());
  const [paymentReference, setPaymentReference] = useState('');
  const [paying, setPaying] = useState(false);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (storeId == null) {
      setClients([]);
      setProducts([]);
      return;
    }
    let alive = true;
    Promise.all([listClients(storeId), listProducts(storeId)])
      .then(([clientRows, productRows]) => {
        if (!alive) return;
        setClients(clientRows ?? []);
        setProducts(productRows ?? []);
      })
      .catch(() => {
        if (alive) {
          setClients([]);
          setProducts([]);
        }
      });
    return () => {
      alive = false;
    };
  }, [storeId]);

  useEffect(() => {
    if (storeId == null) {
      setSales(null);
      return;
    }
    let alive = true;
    setError(null);
    setSales(null);
    searchSales(
      {
        q: query,
        from,
        to,
        clientId: clientId ? Number(clientId) : null,
        productId: productId ? Number(productId) : null,
        frequency,
        cash: saleMode === 'all' ? null : saleMode === 'cash',
        withBalance,
      },
      storeId,
    )
      .then((rows) => {
        if (alive) setSales(rows ?? []);
      })
      .catch((e) => {
        if (!alive) return;
        setSales([]);
        setError(messageOf(e));
      });
    return () => {
      alive = false;
    };
  }, [storeId, version, query, from, to, clientId, productId, frequency, saleMode, withBalance]);

  const openDetails = async (sale: Sale) => {
    if (storeId == null) return;
    setDetail(sale);
    setDetailError('');
    setDetailLoading(true);
    try {
      setDetail(await getSaleDetails(sale.id, storeId));
    } catch (e) {
      setDetailError(messageOf(e));
    } finally {
      setDetailLoading(false);
    }
  };

  const clientDebt = async (sale: Sale): Promise<number> => {
    if (storeId == null) return sale.balance ?? 0;
    if (sale.clientId == null) return sale.balance ?? 0;
    try {
      const history = await getClientHistory(sale.clientId, storeId);
      return history.totalDue;
    } catch {
      return sale.balance ?? 0;
    }
  };

  const blockDevice = async (sale: Sale) => {
    if (!selection.selected) return;
    setBusySaleId(sale.id);
    try {
      const due = await clientDebt(sale);
      const device = await sendPaymentKiosk(sale.unitImei, selection.selected, due);
      toast.push(
        'ok',
        'Dispositivo bloqueado',
        `Kiosko de pago activado en ${device} por ${formatMoney(due)}.`,
      );
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo bloquear el dispositivo', messageOf(e));
    } finally {
      setBusySaleId(null);
    }
  };

  const unlockDevice = async (sale: Sale) => {
    setBusySaleId(sale.id);
    try {
      const device = await releaseSoldDevice(sale.unitImei);
      toast.push('ok', 'Dispositivo desbloqueado', `Se cerró el kiosko en ${device}.`);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo desbloquear el dispositivo', messageOf(e));
    } finally {
      setBusySaleId(null);
    }
  };

  const openPayment = (installment: Installment) => {
    setPaymentInstallment(installment);
    setPaymentAmount(String(installment.balance));
    setPaymentDate(todayInput());
    setPaymentReference('');
  };

  const savePayment = async () => {
    if (!detail || !paymentInstallment || storeId == null) return;
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.push('err', 'Pago no válido', 'Escribe un valor mayor que cero.');
      return;
    }
    if (amount > paymentInstallment.balance) {
      toast.push('err', 'Pago no válido', `El saldo de esa cuota es ${formatMoney(paymentInstallment.balance)}.`);
      return;
    }
    if (!paymentReference.trim()) {
      toast.push('err', 'Falta la referencia', 'Escribe el número de referencia del pago.');
      return;
    }
    setPaying(true);
    try {
      await registerPayment(
        detail.id,
        {
          amount,
          installmentNumber: paymentInstallment.number,
          paidAt: inputToEpoch(paymentDate),
          reference: paymentReference.trim(),
        },
        storeId,
      );
      toast.push('ok', 'Pago registrado', `${paymentInstallmentLabel(paymentInstallment)} · ${formatMoney(amount)}`);
      setPaymentInstallment(null);
      reload();
      await openDetails(detail);
    } catch (e) {
      toast.push('err', 'No se pudo registrar el pago', messageOf(e));
    } finally {
      setPaying(false);
    }
  };

  const columns: Column<Sale>[] = [
    { key: 'soldAt', header: 'Fecha', cell: (sale) => formatDate(sale.soldAt) },
    {
      key: 'productName',
      header: 'Celular',
      cell: (sale) => (
        <div className="x-tienda-model">
          <span className="x-tienda-model__name">{sale.productName}</span>
          {sale.unitImei ? <span className="x-tienda-model__brand">{sale.unitImei}</span> : null}
        </div>
      ),
    },
    {
      key: 'clientName',
      header: 'Cliente',
      cell: (sale) => (
        <div className="x-tienda-model">
          <span>{sale.clientName || '—'}</span>
          {sale.documentNumber ? <span className="x-tienda-model__brand">{sale.documentNumber}</span> : null}
        </div>
      ),
    },
    { key: 'plan', header: 'Plan', cell: (sale) => planLabel(sale) },
    { key: 'total', header: 'Total', align: 'right', mono: true, cell: (sale) => formatMoney(sale.total) },
    {
      key: 'initialPayment',
      header: 'Inicial',
      align: 'right',
      mono: true,
      cell: (sale) => formatMoney(sale.initialPayment),
    },
    { key: 'paid', header: 'Pagado', align: 'right', mono: true, cell: (sale) => formatMoney(sale.paid ?? 0) },
    {
      key: 'balance',
      header: 'Saldo',
      align: 'right',
      mono: true,
      cell: (sale) => (
        <span className={(sale.balance ?? 0) > 0 ? 'x-tienda-neg' : 'x-tienda-pos'}>
          {formatMoney(sale.balance ?? 0)}
        </span>
      ),
    },
    {
      key: 'document',
      header: 'Documento',
      cell: (sale) =>
        sale.hasDocument && storeId != null ? (
          <ButtonAnchor href={saleDocumentUrl(sale.id, storeId)} target="_blank" rel="noopener noreferrer" size="sm">
            Ver PDF
          </ButtonAnchor>
        ) : (
          <Badge tone="warn">Sin documento</Badge>
        ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      headerHidden: true,
      shrink: true,
      cell: (sale) => (
        <div className="x-tienda-actions">
          <Button size="sm" onClick={() => void openDetails(sale)}>
            Detalles
          </Button>
          {canEdit ? (
            <Button size="sm" onClick={() => setDocumentSale(sale)}>
              {sale.hasDocument ? 'Documento' : 'Subir documento'}
            </Button>
          ) : null}
          {canEditDevices && sale.unitImei && (sale.balance ?? 0) > 0 ? (
            <Button
              size="sm"
              onClick={() => void blockDevice(sale)}
              disabled={busySaleId === sale.id}
            >
              {busySaleId === sale.id ? 'Bloqueando…' : 'Bloquear dispositivo'}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  const detailScheduleColumns: Column<Installment>[] = [
    {
      key: 'number',
      header: 'Cuota',
      cell: (installment) =>
        installment.number === 0 ? (detail?.cash ? 'Contado' : 'Inicial') : `Cuota ${installment.number}`,
    },
    { key: 'dueAt', header: 'Vence', cell: (installment) => formatDate(installment.dueAt) },
    { key: 'amount', header: 'Valor', align: 'right', mono: true, cell: (installment) => formatMoney(installment.amount) },
    { key: 'paid', header: 'Pagado', align: 'right', mono: true, cell: (installment) => formatMoney(installment.paid) },
    { key: 'balance', header: 'Saldo', align: 'right', mono: true, cell: (installment) => formatMoney(installment.balance) },
    {
      key: 'status',
      header: 'Estado',
      cell: (installment) => {
        const status = INSTALLMENT_STATUS[installment.status];
        return <Badge tone={status.tone}>{status.label}</Badge>;
      },
    },
    {
      key: 'actions',
      header: 'Acciones',
      headerHidden: true,
      shrink: true,
      cell: (installment) =>
        canEdit && installment.balance > 0 && detail ? (
          <Button size="sm" onClick={() => openPayment(installment)}>
            Pagar
          </Button>
        ) : null,
    },
  ];

  const list = sales ?? [];
  const totals = list.reduce(
    (acc, sale) => {
      acc.total += sale.total;
      acc.paid += sale.paid ?? 0;
      acc.balance += sale.balance ?? 0;
      return acc;
    },
    { total: 0, paid: 0, balance: 0 },
  );
  const noStores = selection.stores !== null && selection.stores.length === 0;

  return (
    <div className="x-tienda-page">
      <PageHeader
        title="Ventas"
        subtitle={
          selection.selected
            ? `Ventas filtradas de ${selection.selected.name}.`
            : 'Consulta y filtra las ventas de la tienda.'
        }
        actions={
          <div className="x-tienda-pageactions">
            <StorePicker selection={selection} />
          </div>
        }
      />

      {selection.error ? (
        <Callout tone="alert" role="alert" icon={<IconAlert />}>
          <div className="x-tienda-error">
            <span>No se pudieron cargar las tiendas. {selection.error}</span>
            <Button size="sm" onClick={selection.reload}>
              Reintentar
            </Button>
          </div>
        </Callout>
      ) : null}

      {error ? (
        <Callout tone="alert" role="alert" icon={<IconAlert />}>
          <div className="x-tienda-error">
            <span>No se pudieron cargar las ventas. {error}</span>
            <Button size="sm" onClick={reload}>
              Reintentar
            </Button>
          </div>
        </Callout>
      ) : null}

      {selection.stores === null ? (
        <Card padding="list" clip>
          <SkeletonRows count={4} label="Cargando ventas" />
        </Card>
      ) : noStores ? (
        <Card padding="list" clip>
          <EmptyState
            icon={<IconHistory />}
            title={canManage ? 'No hay tiendas todavía' : 'No tienes tiendas asignadas'}
          >
            {canManage ? (
              <ButtonLink to="/tienda/tiendas">Crear una tienda</ButtonLink>
            ) : (
              'Pide al super administrador que te asigne una tienda.'
            )}
          </EmptyState>
        </Card>
      ) : (
        <>
          <Card>
            <dl className="x-tienda-stats">
              <StatCell label="Ventas encontradas" value={formatNumber(list.length)} />
              <StatCell label="Total vendido" value={formatMoney(totals.total)} />
              <StatCell label="Total pagado" value={formatMoney(totals.paid)} />
              <StatCell label="Saldo pendiente" value={formatMoney(totals.balance)} />
            </dl>
          </Card>

          <Card>
            <div className="x-tienda-filters">
              <Field label="Buscar" className="x-tienda-filters__wide">
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  placeholder="Cliente, cédula, celular o IMEI"
                  aria-label="Buscar ventas"
                />
              </Field>
              <Field label="Desde">
                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field label="Hasta">
                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </Field>
              <Field label="Cliente">
                <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Todos los clientes</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {client.fullName} · {client.documentNumber}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Celular">
                <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
                  <option value="">Todos los celulares</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                      {product.storage ? ` · ${product.storage}` : ''}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Frecuencia">
                <Select value={frequency} onChange={(e) => setFrequency(e.target.value as '' | Frequency)}>
                  <option value="">Todas</option>
                  {FREQUENCY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Forma de pago">
                <Select
                  value={saleMode}
                  onChange={(e) => setSaleMode(e.target.value as 'all' | 'cash' | 'installments')}
                >
                  <option value="all">Todas</option>
                  <option value="installments">En cuotas</option>
                  <option value="cash">Al contado</option>
                </Select>
              </Field>
              <div className="x-tienda-filters__wide">
                <Checkbox
                  checked={withBalance}
                  onChange={(e) => setWithBalance(e.target.checked)}
                  label="Solo ventas con saldo pendiente"
                />
              </div>
            </div>
          </Card>

          <Card padding="list" clip>
            <CardHeader
              title="Ventas"
              subtitle={`${list.length} ${list.length === 1 ? 'venta' : 'ventas'}`}
              inset
              actions={
                <Button size="sm" onClick={() => {
                  setQuery('');
                  setFrom('');
                  setTo('');
                  setClientId('');
                  setProductId('');
                  setFrequency('');
                  setSaleMode('all');
                  setWithBalance(false);
                }}>
                  Limpiar filtros
                </Button>
              }
            />
            {sales === null ? (
              <SkeletonRows count={4} label="Cargando ventas" />
            ) : (
              <Table
                aria-label="Ventas de la tienda"
                columns={columns}
                rows={list}
                rowKey={(sale) => sale.id}
                empty={
                  <EmptyState bare icon={<IconHistory />} title="Sin ventas para estos filtros">
                    Registra una venta desde el inventario o cambia los filtros.
                  </EmptyState>
                }
              />
            )}
          </Card>
        </>
      )}

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={`Detalle de venta${detail ? ` · ${detail.productName}` : ''}`}
        description={detail ? `${formatDate(detail.soldAt)} · ${planLabel(detail)}` : undefined}
        size="lg"
        footer={
          <div className="x-tienda-actions">
            {detail && canEditDevices && detail.unitImei ? (
              <>
                <Button
                  onClick={() => void blockDevice(detail)}
                  disabled={busySaleId === detail.id}
                >
                  {busySaleId === detail.id ? 'Bloqueando…' : 'Bloquear dispositivo'}
                </Button>
                <Button onClick={() => void unlockDevice(detail)} disabled={busySaleId === detail.id}>
                  Desbloquear
                </Button>
              </>
            ) : null}
            {detail && canEdit ? (
              <Button onClick={() => setDocumentSale(detail)}>
                {detail.hasDocument ? 'Cambiar documento' : 'Subir documento'}
              </Button>
            ) : null}
            <Button onClick={() => setDetail(null)}>Cerrar</Button>
          </div>
        }
      >
        {detailError ? (
          <Callout tone="alert" role="alert">
            {detailError}
          </Callout>
        ) : detailLoading ? (
          <SkeletonRows count={3} label="Cargando detalle de la venta" />
        ) : detail ? (
          <div className="x-tienda-sell">
            <dl className="x-tienda-stats">
              <StatCell label="Total" value={formatMoney(detail.total)} />
              <StatCell label="Inicial" value={formatMoney(detail.initialPayment)} />
              <StatCell label="Pagado" value={formatMoney(detail.paid ?? 0)} />
              <StatCell label="Saldo" value={formatMoney(detail.balance ?? 0)} />
            </dl>
            <div className="x-tienda-form">
              <Field label="Cliente">
                <Input
                  value={detail.clientName ? `${detail.clientName} · ${detail.documentNumber ?? ''}` : '—'}
                  readOnly
                />
              </Field>
              <Field label="IMEI">
                <Input value={detail.unitImei || '—'} readOnly />
              </Field>
            </div>

            <div className="x-tienda-buyer">
              <p className="x-tienda-sectionlabel">Referencias personales</p>
              <Table
                aria-label="Referencias personales"
                columns={[
                  { key: 'position', header: '#', cell: (ref) => formatNumber(ref.position) },
                  { key: 'fullName', header: 'Nombre', cell: (ref) => ref.fullName },
                  { key: 'phone', header: 'Teléfono', cell: (ref) => ref.phone, mono: true },
                  { key: 'documentNumber', header: 'Cédula', cell: (ref) => ref.documentNumber, mono: true },
                  { key: 'relationship', header: 'Parentesco', cell: (ref) => ref.relationship },
                  {
                    key: 'photo',
                    header: 'Cédula',
                    cell: (ref) =>
                      ref.hasPhoto && storeId != null ? (
                        <ButtonAnchor
                          href={referencePhotoUrl(detail.id, ref.position, storeId)}
                          target="_blank"
                          rel="noopener noreferrer"
                          size="sm"
                        >
                          Ver copia
                        </ButtonAnchor>
                      ) : (
                        '—'
                      ),
                  },
                ]}
                rows={detail.references ?? []}
                rowKey={(ref) => ref.position}
                empty={<EmptyState bare title="Sin referencias" />}
              />
            </div>

            <div className="x-tienda-buyer">
              <p className="x-tienda-sectionlabel">Cronograma de pagos</p>
              <Table
                aria-label="Cronograma de pagos"
                columns={detailScheduleColumns}
                rows={detail.schedule ?? []}
                rowKey={(installment) => installment.number}
                empty={<EmptyState bare title="Sin pagos programados" />}
              />
            </div>
          </div>
        ) : null}
      </Modal>

      <SaleDocumentModal
        open={documentSale !== null}
        saleId={documentSale?.id ?? null}
        saleLabel={documentSale ? `${documentSale.productName} · ${formatDate(documentSale.soldAt)}` : undefined}
        storeId={storeId}
        hasDocument={documentSale?.hasDocument}
        onClose={() => setDocumentSale(null)}
        onUploaded={() => {
          reload();
          if (detail) void openDetails(detail);
        }}
      />

      <Modal
        open={paymentInstallment !== null}
        onClose={() => setPaymentInstallment(null)}
        title={`Registrar pago · ${paymentInstallment ? paymentInstallmentLabel(paymentInstallment) : ''}`}
        description={detail ? `${detail.productName} · ${formatDate(detail.soldAt)}` : undefined}
        dismissOnBackdrop={false}
        footer={
          <>
            <Button onClick={() => setPaymentInstallment(null)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void savePayment()} disabled={paying}>
              {paying ? 'Registrando…' : 'Registrar pago'}
            </Button>
          </>
        }
      >
        {paymentInstallment ? (
          <div className="x-tienda-form">
            <Field label="Valor del pago" help={`Saldo de esta cuota: ${formatMoney(paymentInstallment.balance)}`}>
              <Input
                type="number"
                min="0"
                max={paymentInstallment.balance}
                step="0.01"
                inputMode="decimal"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                autoFocus
              />
            </Field>
            <Field label="Fecha en que se pagó">
              <Input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} />
            </Field>
            <Field label="Número de referencia" help="Comprobante, transferencia o recibo del pago." className="x-tienda-clientform__wide">
              <Input
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                placeholder="Referencia del pago"
                mono
              />
            </Field>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function paymentInstallmentLabel(installment: Installment): string {
  return installment.number === 0 ? 'Inicial' : `Cuota ${installment.number}`;
}
