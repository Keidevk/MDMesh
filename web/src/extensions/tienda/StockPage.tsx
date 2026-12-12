import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  Field,
  IconAlert,
  IconCards,
  IconPencil,
  IconPlus,
  IconTrash,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  Checkbox,
  Segmented,
  Select,
  SkeletonRows,
  StatCell,
  Table,
  usePermission,
  useToast,
  type Column,
} from '@mdmesh/console';
import {
  createProduct,
  deleteProduct,
  FREQUENCY_LABEL,
  FREQUENCY_OPTIONS,
  listClients,
  listProducts,
  messageOf,
  registerSale,
  updateProduct,
  type Client,
  type Frequency,
  type Product,
  type SaleInput,
} from './api';
import { ClientFields, EMPTY_CLIENT, draftToInput, type ClientDraft } from './clientForm';
import { formatMoney, formatNumber } from './money';
import { StorePicker } from './StorePicker';
import { useStores } from './useStores';
import './tienda.css';

interface FormState {
  id: number | null;
  name: string;
  brand: string;
  imei: string;
  quantity: string;
  purchasePrice: string;
  salePrice: string;
  installments: string;
  frequency: Frequency;
}

interface SellState {
  product: Product;
  quantity: string;
  unitSalePrice: string;
  installments: string;
  frequency: Frequency;
  soldAt: string;
  initialPayment: string;
  initialPaid: boolean;
  initialReference: string;
  initialPaidAt: string;
  clientMode: 'existing' | 'new';
  clientId: string;
  draft: ClientDraft;
}

const EMPTY_FORM: FormState = {
  id: null,
  name: '',
  brand: '',
  imei: '',
  quantity: '1',
  purchasePrice: '',
  salePrice: '',
  installments: '1',
  frequency: 'monthly',
};

const CLIENT_MODES = [
  { value: 'existing' as const, label: 'Cliente existente' },
  { value: 'new' as const, label: 'Cliente nuevo' },
];

function toNumber(value: string, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function todayInput(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function inputToEpoch(value: string): number | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date.getTime();
}

export function StockPage() {
  const toast = useToast();
  const selection = useStores();
  const storeId = selection.storeId;
  const canEdit = usePermission({ permission: 'plugin_tienda_edit' });
  const canManage = usePermission({
    permission: 'plugin_tienda_manage',
    when: ({ user }) => user.superAdmin,
  });

  const [products, setProducts] = useState<Product[] | null>(null);
  const [clients, setClients] = useState<Client[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState<FormState | null>(null);
  const [sell, setSell] = useState<SellState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (storeId == null) {
      setProducts(null);
      setClients(null);
      return;
    }
    let alive = true;
    setError(null);
    setProducts(null);
    setClients(null);
    Promise.all([listProducts(storeId), listClients(storeId)])
      .then(([rows, buyers]) => {
        if (!alive) return;
        setProducts(rows ?? []);
        setClients(buyers ?? []);
      })
      .catch((e) => {
        if (!alive) return;
        setProducts([]);
        setClients([]);
        setError(messageOf(e));
      });
    return () => {
      alive = false;
    };
  }, [storeId, version]);

  const list = products ?? [];
  const buyers = clients ?? [];
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? list.filter((product) =>
        `${product.name} ${product.brand ?? ''} ${product.imei ?? ''}`.toLowerCase().includes(needle),
      )
    : list;
  const summary = list.reduce(
    (acc, product) => {
      acc.units += product.quantity;
      acc.cost += product.purchasePrice * product.quantity;
      acc.profit += product.profit * product.quantity;
      return acc;
    },
    { units: 0, cost: 0, profit: 0 },
  );

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => (current ? { ...current, [key]: value } : current));

  const openCreate = () => setForm({ ...EMPTY_FORM });

  const openEdit = (product: Product) =>
    setForm({
      id: product.id,
      name: product.name,
      brand: product.brand ?? '',
      imei: product.imei ?? '',
      quantity: String(product.quantity),
      purchasePrice: String(product.purchasePrice),
      salePrice: String(product.salePrice),
      installments: String(product.installments),
      frequency: product.frequency,
    });

  const openSell = (product: Product) =>
    setSell({
      product,
      quantity: '1',
      unitSalePrice: String(product.salePrice),
      installments: String(product.installments),
      frequency: product.frequency,
      soldAt: todayInput(),
      initialPayment: '0',
      initialPaid: false,
      initialReference: '',
      initialPaidAt: todayInput(),
      clientMode: buyers.length > 0 ? 'existing' : 'new',
      clientId: buyers.length > 0 ? String(buyers[0].id) : '',
      draft: { ...EMPTY_CLIENT },
    });

  const save = async () => {
    if (!form || storeId == null) return;
    const name = form.name.trim();
    if (!name) {
      toast.push('err', 'Falta el modelo', 'Escribe el nombre del celular antes de guardar.');
      return;
    }
    const payload = {
      name,
      brand: form.brand.trim(),
      imei: form.imei.trim(),
      quantity: Math.max(0, Math.trunc(toNumber(form.quantity))),
      purchasePrice: Math.max(0, toNumber(form.purchasePrice)),
      salePrice: Math.max(0, toNumber(form.salePrice)),
      installments: Math.max(1, Math.trunc(toNumber(form.installments, 1))),
      frequency: form.frequency,
    };
    setSaving(true);
    try {
      if (form.id === null) {
        await createProduct(payload, storeId);
        toast.push('ok', 'Celular agregado', name);
      } else {
        await updateProduct({ ...payload, id: form.id }, storeId);
        toast.push('ok', 'Celular actualizado', name);
      }
      setForm(null);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo guardar', messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const sellQuantity = sell ? Math.max(1, Math.trunc(toNumber(sell.quantity, 1))) : 1;
  const sellTotal = sell ? Math.max(0, toNumber(sell.unitSalePrice)) * sellQuantity : 0;
  const sellInstallments = sell ? Math.max(1, Math.trunc(toNumber(sell.installments, 1))) : 1;
  const sellInitial = sell
    ? Math.min(sellTotal, Math.max(0, toNumber(sell.initialPayment)))
    : 0;
  const sellFinanced = Math.max(0, sellTotal - sellInitial);
  const sellInstallmentAmount = sellFinanced / sellInstallments;
  const sellTwentyPercent = sellTotal * 0.2;

  const confirmSell = async () => {
    if (!sell || storeId == null) return;
    const quantity = Math.max(1, Math.trunc(toNumber(sell.quantity, 1)));
    if (quantity > sell.product.quantity) {
      toast.push('err', 'Stock insuficiente', `Solo hay ${sell.product.quantity} de este modelo.`);
      return;
    }
    const unitSalePrice = Math.max(0, toNumber(sell.unitSalePrice));
    const installments = Math.max(1, Math.trunc(toNumber(sell.installments, sell.product.installments)));
    const soldAt = inputToEpoch(sell.soldAt) ?? Date.now();
    const initialPayment = Math.min(
      Math.max(0, toNumber(sell.initialPayment)),
      Math.max(0, unitSalePrice * quantity),
    );
    const initialPaid = initialPayment > 0 && sell.initialPaid;
    if (initialPaid && !sell.initialReference.trim()) {
      toast.push('err', 'Falta la referencia', 'Escribe el número de referencia del pago inicial.');
      return;
    }
    const common = {
      productId: sell.product.id,
      quantity,
      unitSalePrice,
      installments,
      frequency: sell.frequency,
      soldAt,
      initialPayment,
      initialPaid,
      initialPaymentReference: initialPaid ? sell.initialReference.trim() : undefined,
      initialPaidAt: initialPaid ? inputToEpoch(sell.initialPaidAt) ?? soldAt : undefined,
    };

    let input: SaleInput;
    if (sell.clientMode === 'existing') {
      const clientId = Number(sell.clientId);
      if (!Number.isFinite(clientId) || clientId <= 0) {
        toast.push('err', 'Falta el cliente', 'Selecciona el cliente de la venta.');
        return;
      }
      input = { ...common, clientId };
    } else {
      const draft = sell.draft;
      if (!draft.fullName.trim() || !draft.documentNumber.trim() || !draft.address.trim()) {
        toast.push('err', 'Faltan datos del cliente', 'Completa el nombre, el documento y la dirección.');
        return;
      }
      if (!draft.photo || !draft.documentPhoto || !draft.documentBackPhoto) {
        toast.push(
          'err',
          'Faltan las fotos',
          'Sube la foto del cliente, el frente y el reverso del documento de identidad.',
        );
        return;
      }
      input = {
        ...common,
        client: draftToInput(draft),
      };
    }

    setSaving(true);
    try {
      const sale = await registerSale(input, storeId);
      toast.push(
        'ok',
        'Venta registrada',
        `${quantity} × ${sell.product.name} · ${formatMoney(sale.total)} · ${sale.installments} ${
          sale.installments === 1 ? 'cuota' : 'cuotas'
        } ${FREQUENCY_LABEL[sale.frequency].toLowerCase()}`,
      );
      setSell(null);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo registrar la venta', messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = async () => {
    if (!confirmDelete || storeId == null) return;
    setSaving(true);
    try {
      await deleteProduct(confirmDelete.id, storeId);
      toast.push('ok', 'Celular eliminado', confirmDelete.name);
      setConfirmDelete(null);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo eliminar', messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Product>[] = [
    {
      key: 'name',
      header: 'Modelo',
      cell: (product) => (
        <div className="x-tienda-model">
          <span className="x-tienda-model__name">{product.name}</span>
          {product.brand ? <span className="x-tienda-model__brand">{product.brand}</span> : null}
        </div>
      ),
    },
    { key: 'imei', header: 'IMEI', mono: true, cell: (product) => product.imei || '—' },
    {
      key: 'quantity',
      header: 'Stock',
      align: 'right',
      cell: (product) => <Badge tone={product.quantity > 0 ? 'neutral' : 'alert'}>{product.quantity}</Badge>,
    },
    { key: 'purchasePrice', header: 'Compra', align: 'right', mono: true, cell: (product) => formatMoney(product.purchasePrice) },
    { key: 'salePrice', header: 'Venta', align: 'right', mono: true, cell: (product) => formatMoney(product.salePrice) },
    {
      key: 'plan',
      header: 'Plan de cuotas',
      cell: (product) => (
        <span>
          {formatNumber(product.installments)} {product.installments === 1 ? 'cuota' : 'cuotas'} ·{' '}
          {FREQUENCY_LABEL[product.frequency]}
        </span>
      ),
    },
    {
      key: 'profit',
      header: 'Ganancia',
      align: 'right',
      mono: true,
      cell: (product) => (
        <span className={product.profit < 0 ? 'x-tienda-neg' : 'x-tienda-pos'}>{formatMoney(product.profit)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Acciones',
      headerHidden: true,
      shrink: true,
      cell: (product) =>
        canEdit ? (
          <div className="x-tienda-actions">
            <Button size="sm" onClick={() => openSell(product)} disabled={product.quantity <= 0}>
              Vender
            </Button>
            <IconButton label={`Editar ${product.name}`} size="xs" onClick={() => openEdit(product)}>
              <IconPencil />
            </IconButton>
            <IconButton label={`Eliminar ${product.name}`} size="xs" onClick={() => setConfirmDelete(product)}>
              <IconTrash />
            </IconButton>
          </div>
        ) : (
          '—'
        ),
    },
  ];

  const noStores = selection.stores !== null && selection.stores.length === 0;

  return (
    <div className="x-tienda-page">
      <PageHeader
        title="Celulares"
        subtitle={
          selection.selected
            ? `Inventario de ${selection.selected.name}: precios, cuotas y ganancia.`
            : 'Inventario, precios de compra y venta, y ganancia por equipo.'
        }
        actions={
          <div className="x-tienda-pageactions">
            <StorePicker selection={selection} />
            {canEdit && storeId != null ? (
              <Button variant="primary" icon={<IconPlus />} onClick={openCreate}>
                Agregar celular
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
            <span>No se pudo cargar el inventario. {error}</span>
            <Button size="sm" onClick={reload}>
              Reintentar
            </Button>
          </div>
        </Callout>
      ) : null}

      {selection.stores === null || (storeId != null && products === null) ? (
        <Card padding="list" clip>
          <SkeletonRows count={4} label="Cargando inventario" />
        </Card>
      ) : noStores ? (
        <Card padding="list" clip>
          <EmptyState
            icon={<IconCards />}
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
              <StatCell label="Unidades en stock" value={formatNumber(summary.units)} />
              <StatCell label="Valor del inventario" value={formatMoney(summary.cost)} />
              <StatCell label="Ganancia potencial" value={formatMoney(summary.profit)} />
            </dl>
          </Card>

          <Card padding="list" clip>
            <CardHeader
              title="Inventario"
              subtitle={
                needle
                  ? `${visible.length} de ${list.length} ${list.length === 1 ? 'modelo' : 'modelos'}`
                  : `${list.length} ${list.length === 1 ? 'modelo' : 'modelos'}`
              }
              inset
              actions={
                <SearchInput
                  value={query}
                  onChange={setQuery}
                  placeholder="Buscar por modelo, marca o IMEI"
                  aria-label="Buscar celulares"
                />
              }
            />
            <Table
              aria-label="Inventario de celulares"
              columns={columns}
              rows={visible}
              rowKey={(product) => product.id}
              empty={
                <EmptyState
                  bare
                  icon={<IconCards />}
                  title={needle ? 'Sin coincidencias' : 'Sin celulares en stock'}
                >
                  {needle
                    ? 'Prueba con otro modelo, marca o IMEI.'
                    : 'Agrega tu primer celular para empezar a vender.'}
                </EmptyState>
              }
            />
          </Card>
        </>
      )}

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id == null ? 'Agregar celular' : 'Editar celular'}
        description="Precio de compra, precio de venta, stock y plan de cuotas del equipo."
        size="lg"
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
        {form ? (
          <div className="x-tienda-form">
            <Field label="Modelo">
              <Input
                value={form.name}
                onChange={(e) => update('name', e.target.value)}
                autoFocus
                placeholder="Samsung Galaxy A15"
              />
            </Field>
            <Field label="Marca">
              <Input value={form.brand} onChange={(e) => update('brand', e.target.value)} placeholder="Samsung" />
            </Field>
            <Field label="IMEI">
              <Input value={form.imei} onChange={(e) => update('imei', e.target.value)} mono placeholder="Opcional" />
            </Field>
            <Field label="Cantidad en stock">
              <Input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                value={form.quantity}
                onChange={(e) => update('quantity', e.target.value)}
              />
            </Field>
            <Field label="Precio de compra">
              <Input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.purchasePrice}
                onChange={(e) => update('purchasePrice', e.target.value)}
              />
            </Field>
            <Field label="Precio de venta">
              <Input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.salePrice}
                onChange={(e) => update('salePrice', e.target.value)}
              />
            </Field>
            <Field label="Número de cuotas" help="Cuotas con las que se ofrece este celular.">
              <Input
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={form.installments}
                onChange={(e) => update('installments', e.target.value)}
              />
            </Field>
            <Field label="Frecuencia de las cuotas">
              <Select
                value={form.frequency}
                onChange={(e) => update('frequency', e.target.value as Frequency)}
              >
                {FREQUENCY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={sell !== null}
        onClose={() => setSell(null)}
        title="Registrar venta"
        description={
          sell
            ? `${sell.product.name} · ${sell.product.quantity} en stock · plan ${FREQUENCY_LABEL[sell.product.frequency]}`
            : undefined
        }
        size="lg"
        dismissOnBackdrop={false}
        footer={
          <>
            <Button onClick={() => setSell(null)}>Cancelar</Button>
            <Button variant="primary" onClick={() => void confirmSell()} disabled={saving}>
              {saving ? 'Registrando…' : 'Registrar venta'}
            </Button>
          </>
        }
      >
        {sell ? (
          <div className="x-tienda-sell">
            <div className="x-tienda-form">
              <Field label="Cantidad">
                <Input
                  type="number"
                  min="1"
                  max={sell.product.quantity}
                  step="1"
                  inputMode="numeric"
                  value={sell.quantity}
                  onChange={(e) => setSell((current) => (current ? { ...current, quantity: e.target.value } : current))}
                  autoFocus
                />
              </Field>
              <Field label="Precio de venta unitario" help={`Sugerido: ${formatMoney(sell.product.salePrice)}`}>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={sell.unitSalePrice}
                  onChange={(e) =>
                    setSell((current) => (current ? { ...current, unitSalePrice: e.target.value } : current))
                  }
                />
              </Field>
              <Field label="Fecha de venta">
                <Input
                  type="date"
                  value={sell.soldAt}
                  onChange={(e) =>
                    setSell((current) => (current ? { ...current, soldAt: e.target.value } : current))
                  }
                />
              </Field>
              <Field label="Cuotas" help="Cuántas cuotas pagará el cliente sobre el saldo financiado.">
                <Input
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={sell.installments}
                  onChange={(e) =>
                    setSell((current) => (current ? { ...current, installments: e.target.value } : current))
                  }
                />
              </Field>
              <Field label="Frecuencia de pago">
                <Select
                  value={sell.frequency}
                  onChange={(e) =>
                    setSell((current) =>
                      current ? { ...current, frequency: e.target.value as Frequency } : current,
                    )
                  }
                >
                  {FREQUENCY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Pago inicial" help={`20% sugerido: ${formatMoney(sellTwentyPercent)}`}>
                <Input
                  type="number"
                  min="0"
                  max={sellTotal}
                  step="0.01"
                  inputMode="decimal"
                  value={sell.initialPayment}
                  onChange={(e) =>
                    setSell((current) => (current ? { ...current, initialPayment: e.target.value } : current))
                  }
                />
              </Field>
              <Field label="Total">
                <Input value={formatMoney(sellTotal)} readOnly />
              </Field>
              <Field label="Saldo financiado">
                <Input value={formatMoney(sellFinanced)} readOnly />
              </Field>
              <Field label="Valor por cuota">
                <Input value={formatMoney(sellInstallmentAmount)} readOnly />
              </Field>
            </div>

            {sellInitial > 0 ? (
              <div className="x-tienda-form">
                <Checkbox
                  className="x-tienda-clientform__wide"
                  checked={sell.initialPaid}
                  onChange={(e) =>
                    setSell((current) => (current ? { ...current, initialPaid: e.target.checked } : current))
                  }
                  label="El pago inicial ya fue recibido"
                />
                {sell.initialPaid ? (
                  <>
                    <Field label="Referencia del pago inicial">
                      <Input
                        value={sell.initialReference}
                        onChange={(e) =>
                          setSell((current) =>
                            current ? { ...current, initialReference: e.target.value } : current,
                          )
                        }
                        placeholder="Número de referencia"
                        mono
                      />
                    </Field>
                    <Field label="Fecha del pago inicial">
                      <Input
                        type="date"
                        value={sell.initialPaidAt}
                        onChange={(e) =>
                          setSell((current) =>
                            current ? { ...current, initialPaidAt: e.target.value } : current,
                          )
                        }
                      />
                    </Field>
                  </>
                ) : null}
              </div>
            ) : null}

            <div className="x-tienda-buyer">
              <p className="x-tienda-sectionlabel">Cliente</p>
              {buyers.length > 0 ? (
                <Segmented
                  aria-label="Cliente de la venta"
                  options={CLIENT_MODES}
                  value={sell.clientMode}
                  onChange={(mode) =>
                    setSell((current) =>
                      current
                        ? {
                            ...current,
                            clientMode: mode,
                            clientId:
                              mode === 'existing' && !current.clientId && buyers.length > 0
                                ? String(buyers[0].id)
                                : current.clientId,
                          }
                        : current,
                    )
                  }
                />
              ) : null}

              {sell.clientMode === 'existing' && buyers.length > 0 ? (
                <Field label="Cliente registrado">
                  <Select
                    value={sell.clientId}
                    onChange={(e) =>
                      setSell((current) => (current ? { ...current, clientId: e.target.value } : current))
                    }
                  >
                    {buyers.map((client) => (
                      <option key={client.id} value={client.id}>
                        {client.fullName} · {client.documentNumber}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <ClientFields
                  value={sell.draft}
                  onChange={(draft) => setSell((current) => (current ? { ...current, draft } : current))}
                  onError={(message) => toast.push('err', 'Imagen no válida', message)}
                />
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title="Eliminar celular"
        role="alertdialog"
        description={
          confirmDelete
            ? `Se eliminará "${confirmDelete.name}" del inventario. Las ventas ya registradas se conservan.`
            : undefined
        }
        footer={
          <>
            <Button onClick={() => setConfirmDelete(null)}>Cancelar</Button>
            <Button variant="danger-primary" onClick={() => void confirmRemove()} disabled={saving}>
              {saving ? 'Eliminando…' : 'Eliminar'}
            </Button>
          </>
        }
      />
    </div>
  );
}
