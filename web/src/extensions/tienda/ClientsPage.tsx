import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  ButtonAnchor,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  Field,
  IconAlert,
  IconDevices,
  IconPencil,
  IconPlus,
  IconTrash,
  IconButton,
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
  clientPhotoUrl,
  createClient,
  deleteClient,
  FREQUENCY_LABEL,
  getClientHistory,
  listClients,
  messageOf,
  registerPayment,
  saleDocumentUrl,
  updateClient,
  type Client,
  type ClientHistory,
  type Installment,
  type Sale,
} from './api';
import { ClientFields, EMPTY_CLIENT, draftToInput, type ClientDraft } from './clientForm';
import { sendPaymentKiosk } from './kiosk';
import { formatDate, formatMoney, formatNumber } from './money';
import { SaleDocumentModal } from './SaleDocumentModal';
import { StorePicker } from './StorePicker';
import { useStores } from './useStores';
import './tienda.css';

interface ClientForm {
  id: number | null;
  draft: ClientDraft;
  hasPhoto: boolean;
  hasDocumentPhoto: boolean;
  hasDocumentBackPhoto: boolean;
  hasRifPhoto: boolean;
}

function todayInput(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function inputToEpoch(value: string): number {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? Date.now() : date.getTime();
}

function installmentLabel(installment: Installment): string {
  return installment.number === 0 ? 'Inicial' : `Cuota ${installment.number}`;
}

const INSTALLMENT_STATUS: Record<Installment['status'], { label: string; tone: 'neutral' | 'alert' | 'warn' }> = {
  paid: { label: 'Pagada', tone: 'neutral' },
  partial: { label: 'Parcial', tone: 'warn' },
  pending: { label: 'Pendiente', tone: 'neutral' },
  overdue: { label: 'Vencida', tone: 'alert' },
};

export function ClientsPage() {
  const toast = useToast();
  const selection = useStores();
  const canEdit = usePermission({ permission: 'plugin_tienda_edit' });
  const canManage = usePermission({
    permission: 'plugin_tienda_manage',
    when: ({ user }) => user.superAdmin,
  });
  const canEditDevices = usePermission({ permission: 'edit_devices' });
  const storeId = selection.storeId;

  const [clients, setClients] = useState<Client[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState<ClientForm | null>(null);
  const [view, setView] = useState<Client | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Client | null>(null);
  const [saving, setSaving] = useState(false);
  const [historyClient, setHistoryClient] = useState<Client | null>(null);
  const [history, setHistory] = useState<ClientHistory | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [scheduleSale, setScheduleSale] = useState<Sale | null>(null);
  const [paymentSale, setPaymentSale] = useState<Sale | null>(null);
  const [paymentInstallment, setPaymentInstallment] = useState<Installment | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(todayInput());
  const [paymentReference, setPaymentReference] = useState('');
  const [paying, setPaying] = useState(false);
  const [documentSale, setDocumentSale] = useState<Sale | null>(null);
  const [lockingSaleId, setLockingSaleId] = useState<number | null>(null);
  const [clientQuery, setClientQuery] = useState('');
  const [debtFilter, setDebtFilter] = useState<'all' | 'owing' | 'clear'>('all');
  const [creditFilter, setCreditFilter] = useState<'all' | 'active' | 'none'>('all');

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (storeId == null) {
      setClients([]);
      return;
    }
    let alive = true;
    setError(null);
    setClients(null);
    listClients(storeId)
      .then((rows) => {
        if (alive) setClients(rows ?? []);
      })
      .catch((e) => {
        if (!alive) return;
        setClients([]);
        setError(messageOf(e));
      });
    return () => {
      alive = false;
    };
  }, [storeId, version]);

  const openCreate = () =>
    setForm({
      id: null,
      draft: { ...EMPTY_CLIENT },
      hasPhoto: false,
      hasDocumentPhoto: false,
      hasDocumentBackPhoto: false,
      hasRifPhoto: false,
    });

  const openEdit = (client: Client) =>
    setForm({
      id: client.id,
      draft: {
        fullName: client.fullName,
        documentNumber: client.documentNumber,
        address: client.address,
        email: client.email ?? '',
        photo: null,
        documentPhoto: null,
        documentBackPhoto: null,
        rifPhoto: null,
      },
      hasPhoto: client.hasPhoto,
      hasDocumentPhoto: client.hasDocumentPhoto,
      hasDocumentBackPhoto: client.hasDocumentBackPhoto,
      hasRifPhoto: client.hasRifPhoto ?? false,
    });

  const save = async () => {
    if (!form || storeId == null) return;
    const input = draftToInput(form.draft);
    if (!input.fullName.trim() || !input.documentNumber.trim() || !input.address.trim()) {
      toast.push('err', 'Faltan datos', 'Completa el nombre, el documento y la dirección del cliente.');
      return;
    }
    if (form.id === null && (!input.photo || !input.documentPhoto || !input.documentBackPhoto || !input.rifPhoto)) {
      toast.push(
        'err',
        'Faltan las fotos',
        'Sube la foto del cliente, la cédula por ambos lados y la copia del RIF.',
      );
      return;
    }
    setSaving(true);
    try {
      if (form.id === null) {
        await createClient(input, storeId);
        toast.push('ok', 'Cliente registrado', input.fullName.trim());
      } else {
        await updateClient({ ...input, id: form.id }, storeId);
        toast.push('ok', 'Cliente actualizado', input.fullName.trim());
      }
      setForm(null);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo guardar el cliente', messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirmDelete || storeId == null) return;
    setSaving(true);
    try {
      await deleteClient(confirmDelete.id, storeId);
      toast.push('ok', 'Cliente eliminado', confirmDelete.fullName);
      setConfirmDelete(null);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo eliminar el cliente', messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async (client: Client) => {
    if (storeId == null) return;
    setHistoryClient(client);
    setHistory(null);
    setHistoryError('');
    try {
      setHistory(await getClientHistory(client.id, storeId));
    } catch (e) {
      setHistoryError(messageOf(e));
    }
  };

  const openPayment = (sale: Sale, installment: Installment) => {
    setScheduleSale(null);
    setPaymentSale(sale);
    setPaymentInstallment(installment);
    setPaymentAmount(String(installment.balance));
    setPaymentDate(todayInput());
    setPaymentReference('');
  };

  const savePayment = async () => {
    if (!paymentSale || !paymentInstallment || storeId == null) return;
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
      const saleId = paymentSale.id;
      await registerPayment(
        saleId,
        {
          amount,
          installmentNumber: paymentInstallment.number,
          paidAt: inputToEpoch(paymentDate),
          reference: paymentReference.trim(),
        },
        storeId,
      );
      toast.push('ok', 'Pago registrado', `${installmentLabel(paymentInstallment)} · ${formatMoney(amount)}`);
      setPaymentSale(null);
      setPaymentInstallment(null);
      if (historyClient) {
        const fresh = await getClientHistory(historyClient.id, storeId);
        setHistory(fresh);
        const updated = fresh.sales.find((sale) => sale.id === saleId);
        if (updated) setScheduleSale(updated);
      }
    } catch (e) {
      toast.push('err', 'No se pudo registrar el pago', messageOf(e));
    } finally {
      setPaying(false);
    }
  };

  const lockSale = async (sale: Sale) => {
    if (!selection.selected) return;
    setLockingSaleId(sale.id);
    try {
      const device = await sendPaymentKiosk(sale.unitImei, selection.selected, sale.balance ?? 0);
      toast.push('ok', 'Dispositivo bloqueado', `Kiosko de pago activado en ${device}.`);
    } catch (e) {
      toast.push('err', 'No se pudo bloquear el dispositivo', messageOf(e));
    } finally {
      setLockingSaleId(null);
    }
  };

  const scheduleColumns: Column<Installment>[] = [
    { key: 'number', header: 'Cuota', cell: (installment) => installmentLabel(installment) },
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
        canEdit && installment.balance > 0 && scheduleSale ? (
          <Button size="sm" onClick={() => openPayment(scheduleSale, installment)}>
            Pagar
          </Button>
        ) : null,
    },
  ];

  const columns: Column<Client>[] = [
    {
      key: 'fullName',
      header: 'Cliente',
      cell: (client) => (
        <div className="x-tienda-model">
          <span className="x-tienda-model__name">{client.fullName}</span>
          <span className="x-tienda-model__brand" style={{ fontFamily: 'var(--font-mono)' }}>
            {client.documentNumber}
          </span>
        </div>
      ),
    },
    {
      key: 'address',
      header: 'Contacto',
      cell: (client) => (
        <div className="x-tienda-model">
          <span>{client.address}</span>
          {client.email ? <span className="x-tienda-model__brand">{client.email}</span> : null}
        </div>
      ),
    },
    {
      key: 'debt',
      header: 'Cuotas',
      cell: (client) => {
        const due = client.totalDue ?? 0;
        return due > 0 ? (
          <span className="x-tienda-neg">{formatMoney(due)} pendiente</span>
        ) : (
          <span className="x-tienda-pos">Al día</span>
        );
      },
    },
    {
      key: 'credit',
      header: 'Crédito',
      cell: (client) => (
        <span className={client.creditActive ? 'x-tienda-pill x-tienda-pill--on' : 'x-tienda-pill'}>
          {client.creditActive ? 'Crédito activo' : 'Sin crédito activo'}
        </span>
      ),
    },
    {
      key: 'photos',
      header: 'Fotos',
      cell: (client) => (
        <div className="x-tienda-actions">
          <Badge tone={client.hasPhoto ? 'neutral' : 'alert'}>{client.hasPhoto ? 'Cliente' : 'Sin cliente'}</Badge>
          <Badge tone={client.hasDocumentPhoto ? 'neutral' : 'alert'}>
            {client.hasDocumentPhoto ? 'Cédula frente' : 'Sin cédula'}
          </Badge>
          <Badge tone={client.hasDocumentBackPhoto ? 'neutral' : 'alert'}>
            {client.hasDocumentBackPhoto ? 'Cédula reverso' : 'Sin reverso'}
          </Badge>
          <Badge tone={client.hasRifPhoto ? 'neutral' : 'alert'}>
            {client.hasRifPhoto ? 'RIF' : 'Sin RIF'}
          </Badge>
        </div>
      ),
    },
    { key: 'createdAt', header: 'Registrado', cell: (client) => formatDate(client.createdAt) },
    {
      key: 'actions',
      header: 'Acciones',
      headerHidden: true,
      shrink: true,
      cell: (client) => (
        <div className="x-tienda-actions">
          <Button size="sm" onClick={() => void openHistory(client)}>
            Historial
          </Button>
          {client.hasPhoto || client.hasDocumentPhoto || client.hasDocumentBackPhoto || client.hasRifPhoto ? (
            <Button size="sm" onClick={() => setView(client)}>
              Ver fotos
            </Button>
          ) : null}
          {canEdit ? (
            <>
              <IconButton label={`Editar ${client.fullName}`} size="xs" onClick={() => openEdit(client)}>
                <IconPencil />
              </IconButton>
              <IconButton
                label={`Eliminar ${client.fullName}`}
                size="xs"
                onClick={() => setConfirmDelete(client)}
              >
                <IconTrash />
              </IconButton>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  const list = clients ?? [];
  const owingCount = list.filter((client) => (client.totalDue ?? 0) > 0).length;
  const activeCreditCount = list.filter((client) => client.creditActive).length;
  const needle = clientQuery.trim().toLowerCase();
  const visible = list.filter((client) => {
    const due = client.totalDue ?? 0;
    if (debtFilter === 'owing' && due <= 0) return false;
    if (debtFilter === 'clear' && due > 0) return false;
    if (creditFilter === 'active' && !client.creditActive) return false;
    if (creditFilter === 'none' && client.creditActive) return false;
    if (needle) {
      const text = `${client.fullName} ${client.documentNumber} ${client.address} ${client.email ?? ''}`.toLowerCase();
      if (!text.includes(needle)) return false;
    }
    return true;
  });
  const filtersActive = needle !== '' || debtFilter !== 'all' || creditFilter !== 'all';
  const noStores = selection.stores !== null && selection.stores.length === 0;

  return (
    <div className="x-tienda-page">
      <PageHeader
        title="Clientes"
        subtitle={
          selection.selected
            ? `Clientes registrados en ${selection.selected.name}.`
            : 'Clientes registrados en la tienda.'
        }
        actions={
          <div className="x-tienda-pageactions">
            <StorePicker selection={selection} />
            {canEdit && storeId != null ? (
              <Button variant="primary" icon={<IconPlus />} onClick={openCreate}>
                Agregar cliente
              </Button>
            ) : null}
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
            <span>No se pudieron cargar los clientes. {error}</span>
            <Button size="sm" onClick={reload}>
              Reintentar
            </Button>
          </div>
        </Callout>
      ) : null}

      {selection.stores === null || (storeId != null && clients === null) ? (
        <Card padding="list" clip>
          <SkeletonRows count={4} label="Cargando clientes" />
        </Card>
      ) : noStores ? (
        <Card padding="list" clip>
          <EmptyState
            icon={<IconDevices />}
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
            <div className="x-tienda-filters x-tienda-filters--two">
              <Field label="Buscar" className="x-tienda-filters__wide">
                <SearchInput
                  value={clientQuery}
                  onChange={setClientQuery}
                  placeholder="Nombre, cédula, correo o dirección"
                  aria-label="Buscar clientes"
                />
              </Field>
              <Field label="Estado de cuotas">
                <Select
                  value={debtFilter}
                  onChange={(e) => setDebtFilter(e.target.value as 'all' | 'owing' | 'clear')}
                >
                  <option value="all">Todos los clientes ({list.length})</option>
                  <option value="owing">Deben cuotas ({owingCount})</option>
                  <option value="clear">No deben ({list.length - owingCount})</option>
                </Select>
              </Field>
              <Field label="Crédito">
                <Select
                  value={creditFilter}
                  onChange={(e) => setCreditFilter(e.target.value as 'all' | 'active' | 'none')}
                >
                  <option value="all">Todos ({list.length})</option>
                  <option value="active">Crédito activo ({activeCreditCount})</option>
                  <option value="none">Sin crédito activo ({list.length - activeCreditCount})</option>
                </Select>
              </Field>
            </div>
          </Card>

          <Card padding="list" clip>
            <CardHeader
              title="Clientes"
              subtitle={
                filtersActive
                  ? `${visible.length} de ${list.length} ${list.length === 1 ? 'cliente' : 'clientes'}`
                  : `${list.length} ${list.length === 1 ? 'cliente' : 'clientes'}`
              }
              inset
              actions={
                filtersActive ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setClientQuery('');
                      setDebtFilter('all');
                      setCreditFilter('all');
                    }}
                  >
                    Limpiar filtros
                  </Button>
                ) : null
              }
            />
            <Table
              aria-label="Clientes de la tienda"
              columns={columns}
              rows={visible}
              rowKey={(client) => client.id}
              empty={
                <EmptyState
                  bare
                  icon={<IconDevices />}
                  title={filtersActive ? 'Sin clientes para estos filtros' : 'Sin clientes todavía'}
                >
                  {filtersActive
                    ? 'Cambia los filtros o límpialos para ver todos los clientes.'
                    : 'Los clientes se registran al vender un celular, o con “Agregar cliente”.'}
                </EmptyState>
              }
            />
          </Card>
        </>
      )}

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id == null ? 'Registrar cliente' : 'Editar cliente'}
        description="Documento, dirección de vivienda y fotos del cliente y del documento."
        dismissOnBackdrop={false}
        footer={
          <>
            <Button onClick={() => setForm(null)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void save()} disabled={saving}>
              {saving ? 'Guardando…' : 'Guardar'}
            </Button>
          </>
        }
      >
        {form && storeId != null ? (
          <ClientFields
            value={form.draft}
            onChange={(draft) => setForm((current) => (current ? { ...current, draft } : current))}
            existingPhotoUrl={
              form.id != null && form.hasPhoto ? clientPhotoUrl(form.id, 'client', storeId) : undefined
            }
            existingDocumentPhotoUrl={
              form.id != null && form.hasDocumentPhoto
                ? clientPhotoUrl(form.id, 'document', storeId)
                : undefined
            }
            existingDocumentBackPhotoUrl={
              form.id != null && form.hasDocumentBackPhoto
                ? clientPhotoUrl(form.id, 'document_back', storeId)
                : undefined
            }
            existingRifPhotoUrl={
              form.id != null && form.hasRifPhoto
                ? clientPhotoUrl(form.id, 'rif', storeId)
                : undefined
            }
            onError={(message) => toast.push('err', 'Imagen no válida', message)}
          />
        ) : null}
      </Modal>

      <Modal
        open={view !== null}
        onClose={() => setView(null)}
        title={view?.fullName ?? 'Fotos del cliente'}
        description={view?.documentNumber}
        size="lg"
        footer={<Button onClick={() => setView(null)}>Cerrar</Button>}
      >
        {view && storeId != null ? (
          <div className="x-tienda-photos">
            <figure className="x-tienda-photos__item">
              <figcaption>Foto del cliente</figcaption>
              {view.hasPhoto ? (
                <img src={clientPhotoUrl(view.id, 'client', storeId)} alt={`Foto de ${view.fullName}`} />
              ) : (
                <p className="x-tienda-photo__empty">Sin foto</p>
              )}
            </figure>
            <figure className="x-tienda-photos__item">
              <figcaption>Documento - frente</figcaption>
              {view.hasDocumentPhoto ? (
                <img
                  src={clientPhotoUrl(view.id, 'document', storeId)}
                  alt={`Frente del documento de ${view.fullName}`}
                />
              ) : (
                <p className="x-tienda-photo__empty">Sin foto</p>
              )}
            </figure>
            <figure className="x-tienda-photos__item">
              <figcaption>Documento - reverso</figcaption>
              {view.hasDocumentBackPhoto ? (
                <img
                  src={clientPhotoUrl(view.id, 'document_back', storeId)}
                  alt={`Reverso del documento de ${view.fullName}`}
                />
              ) : (
                <p className="x-tienda-photo__empty">Sin foto</p>
              )}
            </figure>
            <figure className="x-tienda-photos__item">
              <figcaption>Copia de RIF</figcaption>
              {view.hasRifPhoto ? (
                <img src={clientPhotoUrl(view.id, 'rif', storeId)} alt={`RIF de ${view.fullName}`} />
              ) : (
                <p className="x-tienda-photo__empty">Sin foto</p>
              )}
            </figure>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={historyClient !== null}
        onClose={() => setHistoryClient(null)}
        title={`Historial de ${historyClient?.fullName ?? 'cliente'}`}
        description={historyClient?.documentNumber}
        size="lg"
        className="x-tienda-history-modal"
        footer={<Button onClick={() => setHistoryClient(null)}>Cerrar</Button>}
      >
        {historyError ? (
          <Callout tone="alert" role="alert">
            {historyError}
          </Callout>
        ) : history === null ? (
          <SkeletonRows count={3} label="Cargando historial de compras" />
        ) : (
          <>
            <dl className="x-tienda-stats x-tienda-history-summary">
              <StatCell label="Total comprado" value={formatMoney(history.totalPurchased)} />
              <StatCell label="Total pagado" value={formatMoney(history.totalPaid)} />
              <StatCell label="Saldo pendiente" value={formatMoney(history.totalDue)} />
            </dl>
            {history.sales.length === 0 ? (
              <EmptyState bare title="Sin compras registradas">
                Este cliente todavía no tiene celulares vendidos en esta tienda.
              </EmptyState>
            ) : (
              <div className="x-tienda-history-list" aria-label="Compras del cliente">
                {history.sales.map((sale) => (
                  <article key={sale.id} className="x-tienda-sale-card">
                    <div className="x-tienda-sale-card__head">
                      <div className="x-tienda-model">
                        <span className="x-tienda-model__name">{sale.productName}</span>
                        <span className="x-tienda-model__brand">
                          {sale.unitImei ? `IMEI ${sale.unitImei}` : 'Sin IMEI registrado'}
                        </span>
                      </div>
                      <div className="x-tienda-sale-card__meta">
                        <Badge tone={sale.hasDocument ? 'neutral' : 'warn'}>
                          {sale.hasDocument ? 'Documento guardado' : 'Sin documento'}
                        </Badge>
                        <span className="x-tienda-sale-card__date">{formatDate(sale.soldAt)}</span>
                      </div>
                    </div>
                    <dl className="x-tienda-sale-card__figures">
                      <div>
                        <dt>Total</dt>
                        <dd>{formatMoney(sale.total)}</dd>
                      </div>
                      <div>
                        <dt>Pagado</dt>
                        <dd>{formatMoney(sale.paid ?? 0)}</dd>
                      </div>
                      <div>
                        <dt>Debe</dt>
                        <dd className={(sale.balance ?? 0) > 0 ? 'x-tienda-neg' : 'x-tienda-pos'}>
                          {formatMoney(sale.balance ?? 0)}
                        </dd>
                      </div>
                      <div>
                        <dt>Plan</dt>
                        <dd>
                          {sale.cash
                            ? 'Contado'
                            : `${formatNumber(sale.installments)} ${FREQUENCY_LABEL[sale.frequency].toLowerCase()}`}
                        </dd>
                      </div>
                    </dl>
                    <div className="x-tienda-sale-card__actions">
                      <Button size="sm" variant="primary" onClick={() => setScheduleSale(sale)}>
                        Ver cuotas
                      </Button>
                      {canEdit ? (
                        <Button size="sm" onClick={() => setDocumentSale(sale)}>
                          {sale.hasDocument ? 'Cambiar documento' : 'Subir documento'}
                        </Button>
                      ) : null}
                      {sale.hasDocument && storeId != null ? (
                        <ButtonAnchor
                          href={saleDocumentUrl(sale.id, storeId)}
                          target="_blank"
                          rel="noopener noreferrer"
                          size="sm"
                        >
                          Abrir PDF
                        </ButtonAnchor>
                      ) : null}
                      {canEditDevices && sale.unitImei && (sale.balance ?? 0) > 0 ? (
                        <Button
                          size="sm"
                          onClick={() => void lockSale(sale)}
                          disabled={lockingSaleId === sale.id}
                        >
                          {lockingSaleId === sale.id ? 'Bloqueando…' : 'Bloquear dispositivo'}
                        </Button>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </Modal>

      <Modal
        open={scheduleSale !== null}
        onClose={() => setScheduleSale(null)}
        title={`Cuotas de ${scheduleSale?.productName ?? ''}`}
        description={
          scheduleSale
            ? `${FREQUENCY_LABEL[scheduleSale.frequency]} · ${scheduleSale.installments} cuotas · venta ${formatDate(
                scheduleSale.soldAt,
              )}`
            : undefined
        }
        size="lg"
        footer={<Button onClick={() => setScheduleSale(null)}>Cerrar</Button>}
      >
        {scheduleSale ? (
          <>
            <dl className="x-tienda-stats">
              <StatCell label="Total" value={formatMoney(scheduleSale.total)} />
              <StatCell label="Inicial" value={formatMoney(scheduleSale.initialPayment)} />
              <StatCell
                label="Financiado"
                value={formatMoney(Math.max(0, scheduleSale.total - scheduleSale.initialPayment))}
              />
              <StatCell label="Pagado" value={formatMoney(scheduleSale.paid ?? 0)} />
              <StatCell label="Saldo" value={formatMoney(scheduleSale.balance ?? 0)} />
            </dl>
            <Table
              aria-label="Cronograma de cuotas"
              columns={scheduleColumns}
              rows={scheduleSale.schedule ?? []}
              rowKey={(installment) => installment.number}
              empty={
                <EmptyState bare title="Sin cuotas programadas">
                  Esta venta no tiene un plan de cuotas.
                </EmptyState>
              }
            />
          </>
        ) : null}
      </Modal>

      <Modal
        open={paymentSale !== null}
        onClose={() => setPaymentSale(null)}
        title={`Registrar pago · ${paymentInstallment ? installmentLabel(paymentInstallment) : ''}`}
        description={paymentSale ? `${paymentSale.productName} · ${formatDate(paymentSale.soldAt)}` : undefined}
        dismissOnBackdrop={false}
        footer={
          <>
            <Button onClick={() => setPaymentSale(null)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void savePayment()} disabled={paying}>
              {paying ? 'Registrando…' : 'Registrar pago'}
            </Button>
          </>
        }
      >
        {paymentSale && paymentInstallment ? (
          <div className="x-tienda-form">
            <Field
              label="Cuota que se paga"
              help="Marca la cuota que corresponde a este pago."
              className="x-tienda-clientform__wide"
            >
              <Select
                value={paymentInstallment.number}
                onChange={(e) => {
                  const next = (paymentSale.schedule ?? []).find(
                    (installment) => installment.number === Number(e.target.value),
                  );
                  if (next) {
                    setPaymentInstallment(next);
                    setPaymentAmount(String(next.balance));
                  }
                }}
              >
                {(paymentSale.schedule ?? [])
                  .filter((installment) => installment.balance > 0)
                  .map((installment) => (
                    <option key={installment.number} value={installment.number}>
                      {installmentLabel(installment)} · vence {formatDate(installment.dueAt)} · saldo{' '}
                      {formatMoney(installment.balance)}
                    </option>
                  ))}
              </Select>
            </Field>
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
              <Input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </Field>
            <Field label="Número de referencia" help="Comprobante, transferencia o recibo del pago.">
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

      <SaleDocumentModal
        open={documentSale !== null}
        saleId={documentSale?.id ?? null}
        saleLabel={documentSale ? `${documentSale.productName} · ${formatDate(documentSale.soldAt)}` : undefined}
        storeId={storeId}
        hasDocument={documentSale?.hasDocument}
        onClose={() => setDocumentSale(null)}
        onUploaded={() => {
          if (historyClient) void openHistory(historyClient);
        }}
      />

      <Modal
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title="Eliminar cliente"
        role="alertdialog"
        description={
          confirmDelete
            ? `Se eliminará "${confirmDelete.fullName}" de la tienda. Sus ventas se conservan.`
            : undefined
        }
        footer={
          <>
            <Button onClick={() => setConfirmDelete(null)}>Cancelar</Button>
            <Button variant="danger-primary" onClick={() => void remove()} disabled={saving}>
              {saving ? 'Eliminando…' : 'Eliminar'}
            </Button>
          </>
        }
      />
    </div>
  );
}
