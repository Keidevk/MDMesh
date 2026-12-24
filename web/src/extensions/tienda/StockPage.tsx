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
  IconCards,
  IconPencil,
  IconPlus,
  IconTrash,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SearchInput,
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
  deleteUnit,
  FREQUENCY_LABEL,
  FREQUENCY_OPTIONS,
  listClients,
  listProducts,
  messageOf,
  PLAN_DESCRIPTION,
  PLAN_INSTALLMENTS,
  registerSale,
  unitPhotoUrl,
  updateProduct,
  type Client,
  type Frequency,
  type Product,
  type ProductUnit,
  type Sale,
  type SaleInput,
  type SaleReferenceInput,
} from './api';
import {
  ClientFields,
  EMPTY_CLIENT,
  draftToInput,
  PhotoInput,
  type ClientDraft,
} from './clientForm';
import { formatMoney, formatNumber } from './money';
import { PhoneSlotsLink } from './phoneCapture';
import { SaleDocumentModal } from './SaleDocumentModal';
import { StorePicker } from './StorePicker';
import { useStores } from './useStores';
import './tienda.css';

interface UnitDraft {
  key: string;
  imei: string;
  imeiPhoto: string | null;
}

interface FormState {
  id: number | null;
  name: string;
  brand: string;
  storage: string;
  imei: string;
  quantity: string;
  purchasePrice: string;
  salePrice: string;
  initialPayment: string;
  forSale: boolean;
  frequency: Frequency;
  units: UnitDraft[];
  existingUnits: ProductUnit[];
}

interface ReferenceDraft {
  fullName: string;
  phone: string;
  documentNumber: string;
  relationship: string;
  photo: string | null;
}

interface SellState {
  product: Product;
  unitId: string;
  quantity: string;
  unitSalePrice: string;
  frequency: Frequency;
  soldAt: string;
  saleMode: 'installments' | 'cash';
  initialPayment: string;
  initialPaid: boolean;
  initialReference: string;
  initialPaidAt: string;
  clientMode: 'existing' | 'new';
  clientId: string;
  draft: ClientDraft;
  references: ReferenceDraft[];
}

let unitSeq = 0;
const newUnitDraft = (): UnitDraft => ({ key: `unit-${++unitSeq}`, imei: '', imeiPhoto: null });
const emptyReference = (): ReferenceDraft => ({
  fullName: '',
  phone: '',
  documentNumber: '',
  relationship: '',
  photo: null,
});
const emptyReferences = (): ReferenceDraft[] => [emptyReference(), emptyReference(), emptyReference()];

const EMPTY_FORM: FormState = {
  id: null,
  name: '',
  brand: '',
  storage: '',
  imei: '',
  quantity: '0',
  purchasePrice: '',
  salePrice: '',
  initialPayment: '0',
  forSale: true,
  frequency: 'monthly',
  units: [],
  existingUnits: [],
};

const CLIENT_MODES = [
  { value: 'existing' as const, label: 'Cliente existente' },
  { value: 'new' as const, label: 'Cliente nuevo' },
];

const SALE_MODES = [
  { value: 'installments' as const, label: 'En cuotas' },
  { value: 'cash' as const, label: 'Al contado' },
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
  const canChangeInitial = usePermission({ permission: 'plugin_tienda_initial' });
  const canDeleteUnit = usePermission({ permission: 'plugin_tienda_delete_unit' });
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
  const [confirmDeleteUnit, setConfirmDeleteUnit] = useState<ProductUnit | null>(null);
  const [deletingUnit, setDeletingUnit] = useState(false);
  const [documentSale, setDocumentSale] = useState<Sale | null>(null);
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
    ? list.filter((product) => {
        const unitsText = (product.units ?? []).map((unit) => unit.imei).join(' ');
        return `${product.name} ${product.brand ?? ''} ${product.storage ?? ''} ${product.imei ?? ''} ${unitsText}`
          .toLowerCase()
          .includes(needle);
      })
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

  const updateUnit = (key: string, patch: Partial<UnitDraft>) =>
    setForm((current) =>
      current
        ? {
            ...current,
            units: current.units.map((unit) => (unit.key === key ? { ...unit, ...patch } : unit)),
          }
        : current,
    );

  const addUnit = () =>
    setForm((current) => (current ? { ...current, units: [...current.units, newUnitDraft()] } : current));

  const removeUnit = (key: string) =>
    setForm((current) =>
      current ? { ...current, units: current.units.filter((unit) => unit.key !== key) } : current,
    );

  const openCreate = () =>
    setForm({
      ...EMPTY_FORM,
      units: [newUnitDraft()],
      existingUnits: [],
    });

  const openEdit = (product: Product) =>
    setForm({
      id: product.id,
      name: product.name,
      brand: product.brand ?? '',
      storage: product.storage ?? '',
      imei: product.imei ?? '',
      quantity: String(product.quantity),
      purchasePrice: String(product.purchasePrice),
      salePrice: String(product.salePrice),
      initialPayment: String(product.initialPayment ?? 0),
      forSale: product.forSale !== false,
      frequency: product.frequency,
      units: [],
      existingUnits: product.units ?? [],
    });

  const openSell = (product: Product) => {
    const availableUnits = (product.units ?? []).filter((unit) => unit.status === 'available');
    setSell({
      product,
      unitId: availableUnits[0] ? String(availableUnits[0].id) : '',
      quantity: '1',
      unitSalePrice: String(product.salePrice),
      frequency: product.frequency,
      soldAt: todayInput(),
      saleMode: 'installments',
      initialPayment: String(product.initialPayment ?? 0),
      initialPaid: false,
      initialReference: '',
      initialPaidAt: todayInput(),
      clientMode: buyers.length > 0 ? 'existing' : 'new',
      clientId: buyers.length > 0 ? String(buyers[0].id) : '',
      draft: { ...EMPTY_CLIENT },
      references: emptyReferences(),
    });
  };

  const save = async () => {
    if (!form || storeId == null) return;
    const name = form.name.trim();
    if (!name) {
      toast.push('err', 'Falta el modelo', 'Escribe el nombre del celular antes de guardar.');
      return;
    }
    const draftUnits = form.units.filter((unit) => unit.imei.trim() !== '' || unit.imeiPhoto !== null);
    if (form.id === null && draftUnits.length === 0) {
      toast.push('err', 'Falta el IMEI', 'Agrega al menos un celular con su IMEI y la foto del IMEI.');
      return;
    }
    for (const unit of draftUnits) {
      if (!unit.imei.trim()) {
        toast.push('err', 'Falta el IMEI', 'Escribe el IMEI de cada celular que estás agregando.');
        return;
      }
      if (!unit.imeiPhoto) {
        toast.push(
          'err',
          'Falta la foto del IMEI',
          `Toma o sube la foto del IMEI ${unit.imei.trim()} para identificarlo.`,
        );
        return;
      }
    }
    const quantity = form.id === null ? draftUnits.length : Math.max(0, Math.trunc(toNumber(form.quantity)));
    const payload = {
      name,
      brand: form.brand.trim(),
      storage: form.storage.trim(),
      imei: draftUnits[0]?.imei.trim() || form.imei.trim(),
      quantity,
      purchasePrice: Math.max(0, toNumber(form.purchasePrice)),
      salePrice: Math.max(0, toNumber(form.salePrice)),
      initialPayment: Math.max(0, toNumber(form.initialPayment)),
      forSale: form.forSale,
      installments: PLAN_INSTALLMENTS[form.frequency],
      frequency: form.frequency,
      units: draftUnits.map((unit) => ({
        imei: unit.imei.trim(),
        imeiPhoto: unit.imeiPhoto,
      })),
    };
    setSaving(true);
    try {
      if (form.id === null) {
        await createProduct(payload, storeId);
        toast.push('ok', 'Celular agregado', `${name} · ${draftUnits.length} ${draftUnits.length === 1 ? 'unidad' : 'unidades'}`);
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

  const sellUnits = sell ? (sell.product.units ?? []).filter((unit) => unit.status === 'available') : [];
  const sellUnitManaged = sell ? (sell.product.units ?? []).length > 0 : false;
  const sellCash = sell?.saleMode === 'cash';
  const sellQuantity = sell
    ? sellUnitManaged
      ? 1
      : Math.max(1, Math.trunc(toNumber(sell.quantity, 1)))
    : 1;
  const sellTotal = sell ? Math.max(0, toNumber(sell.unitSalePrice)) * sellQuantity : 0;
  const sellInstallments = sell && !sellCash ? PLAN_INSTALLMENTS[sell.frequency] : 0;
  const sellInitial = sell
    ? sellCash
      ? sellTotal
      : Math.min(sellTotal, Math.max(0, toNumber(sell.initialPayment)))
    : 0;
  const sellFinanced = sellCash ? 0 : Math.max(0, sellTotal - sellInitial);
  const sellInstallmentAmount = sellInstallments > 0 ? sellFinanced / sellInstallments : 0;
  const sellTwentyPercent = sellTotal * 0.2;

  const setReference = (index: number, patch: Partial<ReferenceDraft>) =>
    setSell((current) =>
      current
        ? {
            ...current,
            references: current.references.map((reference, i) =>
              i === index ? { ...reference, ...patch } : reference,
            ),
          }
        : current,
    );

  const confirmSell = async () => {
    if (!sell || storeId == null) return;
    const quantity = sellQuantity;
    let unitId: number | null = null;
    if (sellUnitManaged) {
      const selected = sellUnits.find((unit) => String(unit.id) === sell.unitId);
      if (!selected) {
        toast.push('err', 'Falta el IMEI', 'Selecciona el celular (IMEI) que se está vendiendo.');
        return;
      }
      unitId = selected.id;
    } else if (quantity > sell.product.quantity) {
      toast.push('err', 'Stock insuficiente', `Solo hay ${sell.product.quantity} de este modelo.`);
      return;
    }
    const unitSalePrice = Math.max(0, toNumber(sell.unitSalePrice));
    const total = unitSalePrice * quantity;
    const soldAt = inputToEpoch(sell.soldAt) ?? Date.now();
    const references: SaleReferenceInput[] = [];
    for (let index = 0; index < 3; index++) {
      const reference = sell.references[index];
      if (
        !reference.fullName.trim() ||
        !reference.phone.trim() ||
        !reference.documentNumber.trim() ||
        !reference.relationship.trim()
      ) {
        toast.push(
          'err',
          `Falta la referencia ${index + 1}`,
          'Completa nombre, teléfono, cédula y parentesco de las 3 referencias personales.',
        );
        return;
      }
      if (!reference.photo) {
        toast.push(
          'err',
          'Falta la copia de cédula',
          `Toma o sube la copia de cédula de la referencia ${index + 1}.`,
        );
        return;
      }
      references.push({
        fullName: reference.fullName.trim(),
        phone: reference.phone.trim(),
        documentNumber: reference.documentNumber.trim(),
        relationship: reference.relationship.trim(),
        photo: reference.photo,
      });
    }
    const initialPayment = sellCash
      ? total
      : Math.min(Math.max(0, toNumber(sell.initialPayment)), Math.max(0, total));
    const initialPaid = sellCash || (initialPayment > 0 && sell.initialPaid);
    const initialReference = sellCash ? sell.initialReference.trim() || 'Contado' : sell.initialReference.trim();
    if (!sellCash && initialPaid && !initialReference) {
      toast.push('err', 'Falta la referencia', 'Escribe el número de referencia del pago inicial.');
      return;
    }
    const common = {
      productId: sell.product.id,
      unitId,
      quantity,
      unitSalePrice,
      installments: sellCash ? 0 : PLAN_INSTALLMENTS[sell.frequency],
      frequency: sell.frequency,
      soldAt,
      cash: sellCash,
      initialPayment,
      initialPaid,
      initialPaymentReference: initialPaid ? initialReference : undefined,
      initialPaidAt: initialPaid ? inputToEpoch(sell.initialPaidAt) ?? soldAt : undefined,
      references,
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
      if (!draft.photo || !draft.documentPhoto || !draft.documentBackPhoto || !draft.rifPhoto) {
        toast.push(
          'err',
          'Faltan las fotos',
          'Sube la foto del cliente, la cédula por ambos lados y la copia del RIF.',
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
        `${quantity} × ${sell.product.name} · ${formatMoney(sale.total)} · ${
          sale.cash ? 'contado' : `${sale.installments} cuotas ${FREQUENCY_LABEL[sale.frequency].toLowerCase()}`
        }`,
      );
      setSell(null);
      reload();
      setDocumentSale(sale);
    } catch (e) {
      toast.push('err', 'No se pudo registrar la venta', messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const deleteExistingUnit = async () => {
    if (!confirmDeleteUnit || storeId == null) return;
    setDeletingUnit(true);
    try {
      await deleteUnit(confirmDeleteUnit.id, storeId);
      toast.push('ok', 'Unidad eliminada', confirmDeleteUnit.imei || `Unidad #${confirmDeleteUnit.id}`);
      setForm((current) =>
        current
          ? { ...current, existingUnits: current.existingUnits.filter((unit) => unit.id !== confirmDeleteUnit.id) }
          : current,
      );
      setConfirmDeleteUnit(null);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo eliminar la unidad', messageOf(e));
    } finally {
      setDeletingUnit(false);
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
          <span className="x-tienda-model__brand">
            {[product.brand, product.storage].filter(Boolean).join(' · ')}
          </span>
          {product.forSale === false ? <Badge tone="warn">No disponible para venta</Badge> : null}
        </div>
      ),
    },
    {
      key: 'imei',
      header: 'IMEI',
      mono: true,
      cell: (product) => {
        const units = product.units ?? [];
        const available = units.filter((unit) => unit.status === 'available');
        return (
          <div className="x-tienda-model">
            <span>{product.imei || available[0]?.imei || '—'}</span>
            {units.length > 1 ? (
              <span className="x-tienda-model__brand">{available.length} disponibles · {units.length} en total</span>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'quantity',
      header: 'Stock',
      align: 'right',
      cell: (product) => <Badge tone={product.quantity > 0 ? 'neutral' : 'alert'}>{product.quantity}</Badge>,
    },
    { key: 'purchasePrice', header: 'Compra', align: 'right', mono: true, cell: (product) => formatMoney(product.purchasePrice) },
    { key: 'salePrice', header: 'Venta', align: 'right', mono: true, cell: (product) => formatMoney(product.salePrice) },
    {
      key: 'initialPayment',
      header: 'Inicial',
      align: 'right',
      mono: true,
      cell: (product) => formatMoney(product.initialPayment ?? 0),
    },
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
            <Button
              size="sm"
              onClick={() => openSell(product)}
              disabled={product.quantity <= 0 || product.forSale === false}
            >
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
            ? `Inventario de ${selection.selected.name}: precios, cuotas, IMEI y ganancia.`
            : 'Inventario, precios de compra y venta, IMEI individuales y ganancia por equipo.'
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
                  placeholder="Buscar por modelo, marca, almacenamiento o IMEI"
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
                    ? 'Prueba con otro modelo, marca, almacenamiento o IMEI.'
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
        description="Datos del equipo, IMEI individual con su foto, pago inicial y plan de cuotas."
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
          <div className="x-tienda-sell">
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
              <Field label="Almacenamiento" help="Espacio del celular, por ejemplo 64 GB o 128 GB.">
                <Input
                  value={form.storage}
                  onChange={(e) => update('storage', e.target.value)}
                  placeholder="128 GB"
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
              <Field
                label="Pago inicial"
                help={
                  canChangeInitial
                    ? 'Se propone al vender el celular, aparte de las cuotas.'
                    : 'Solo un administrador o super administrador puede cambiar este valor.'
                }
              >
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={form.initialPayment}
                  onChange={(e) => update('initialPayment', e.target.value)}
                  readOnly={!canChangeInitial}
                />
              </Field>
              <Field label="Frecuencia de las cuotas" help={PLAN_DESCRIPTION[form.frequency]}>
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
              <Field label="Número de cuotas" help="Definido por la frecuencia, aparte de la inicial.">
                <Input value={String(PLAN_INSTALLMENTS[form.frequency])} readOnly />
              </Field>
              <Checkbox
                className="x-tienda-clientform__wide"
                checked={form.forSale}
                onChange={(e) => update('forSale', e.target.checked)}
                label="Disponible para venta"
              />
            </div>

            {form.existingUnits.length > 0 ? (
              <div className="x-tienda-sell">
                <p className="x-tienda-sectionlabel">Unidades registradas</p>
                <ul className="x-tienda-unitlist">
                  {form.existingUnits.map((unit) => (
                    <li key={unit.id} className="x-tienda-unitlist__item">
                      <span className="x-tienda-unitlist__imei">{unit.imei || 'Sin IMEI'}</span>
                      <Badge tone={unit.status === 'available' ? 'neutral' : 'alert'}>
                        {unit.status === 'available' ? 'Disponible' : 'Vendido'}
                      </Badge>
                      {unit.hasImeiPhoto && storeId != null ? (
                        <ButtonAnchor
                          href={unitPhotoUrl(unit.id, storeId)}
                          target="_blank"
                          rel="noopener noreferrer"
                          size="sm"
                        >
                          Ver foto IMEI
                        </ButtonAnchor>
                      ) : null}
                      {canDeleteUnit ? (
                        <IconButton
                          label={`Eliminar unidad ${unit.imei || unit.id}`}
                          size="xs"
                          onClick={() => setConfirmDeleteUnit(unit)}
                        >
                          <IconTrash />
                        </IconButton>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="x-tienda-sell">
              <p className="x-tienda-sectionlabel">
                {form.id == null ? 'Unidades / IMEI' : 'Agregar unidades'}
              </p>
              <p className="x-tienda-phonelink__hint">
                Cada celular del mismo modelo es una unidad distinta: registra su IMEI y la foto del IMEI. Al vender
                uno, solo esa unidad pasa a vendida.
              </p>
              <PhoneSlotsLink
                title="Fotos del IMEI desde el celular"
                description="Genera un enlace para abrirlo en el celular y tomar ahí la foto de cada IMEI. Aparecerán en este formulario automáticamente."
                idleLabel="Vincular celular"
                slots={form.units.map((unit, index) => ({
                  key: unit.key,
                  title: `Foto del IMEI ${index + 1}${unit.imei.trim() ? ` · ${unit.imei.trim()}` : ''}`,
                  hint: 'Ubica la etiqueta del IMEI o la pantalla con el número dentro del recuadro.',
                  facing: 'environment',
                }))}
                onPhotos={(photos) =>
                  setForm((current) =>
                    current
                      ? {
                          ...current,
                          units: current.units.map((unit) =>
                            photos[unit.key] ? { ...unit, imeiPhoto: photos[unit.key] } : unit,
                          ),
                        }
                      : current,
                  )
                }
                onError={(message) => toast.push('err', 'Imagen no válida', message)}
              />
              {form.units.map((unit, index) => (
                <div key={unit.key} className="x-tienda-unitrow">
                  <Field label={`IMEI ${form.id == null ? `del celular ${index + 1}` : `nuevo ${index + 1}`}`}>
                    <Input
                      value={unit.imei}
                      onChange={(e) => updateUnit(unit.key, { imei: e.target.value })}
                      placeholder="356789012345678"
                      mono
                    />
                  </Field>
                  <PhotoInput
                    label={`Foto del IMEI ${index + 1}`}
                    help="Foto de la etiqueta o pantalla donde se lee el IMEI."
                    alt={`Foto del IMEI ${index + 1}`}
                    value={unit.imeiPhoto}
                    facing="environment"
                    hint="Ubica la etiqueta del IMEI o la pantalla con el número dentro del recuadro."
                    onChange={(next) => updateUnit(unit.key, { imeiPhoto: next })}
                    onError={(message) => toast.push('err', 'Imagen no válida', message)}
                  />
                  {form.id == null ? (
                    form.units.length > 1 ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => removeUnit(unit.key)}
                        aria-label={`Quitar IMEI ${index + 1}`}
                      >
                        Quitar
                      </Button>
                    ) : null
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => removeUnit(unit.key)}
                      aria-label={`Quitar IMEI nuevo ${index + 1}`}
                    >
                      Quitar
                    </Button>
                  )}
                </div>
              ))}
              <div>
                <Button size="sm" icon={<IconPlus />} onClick={addUnit}>
                  Agregar {form.id == null ? 'otro celular' : 'otra unidad'}
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={sell !== null}
        onClose={() => setSell(null)}
        title="Registrar venta"
        description={
          sell
            ? `${sell.product.name}${sell.product.storage ? ` · ${sell.product.storage}` : ''} · ${sell.product.quantity} disponibles`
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
            <PhoneSlotsLink
              title="Fotos de la venta desde el celular"
              description={
                sell.clientMode === 'new'
                  ? 'Genera un enlace para abrirlo en el celular y tomar ahí la foto del cliente, la cédula por ambos lados, la copia del RIF y las copias de cédula de las 3 referencias personales.'
                  : 'Genera un enlace para abrirlo en el celular y tomar ahí las copias de cédula de las 3 referencias personales.'
              }
              idleLabel="Vincular celular"
              slots={[
                ...(sell.clientMode === 'new'
                  ? [
                      {
                        key: 'client',
                        title: 'Foto del cliente',
                        hint: 'Ubica el rostro del cliente dentro del recuadro, con buena luz y sin gorra.',
                        facing: 'user' as const,
                      },
                      {
                        key: 'document',
                        title: 'Cédula · frente',
                        hint: 'Ubica la parte frontal de la cédula (foto y número) dentro del recuadro.',
                        facing: 'environment' as const,
                      },
                      {
                        key: 'document_back',
                        title: 'Cédula · reverso',
                        hint: 'Gira la cédula y ubica la parte trasera dentro del recuadro.',
                        facing: 'environment' as const,
                      },
                      {
                        key: 'rif',
                        title: 'Copia de RIF',
                        hint: 'Ubica el RIF del cliente dentro del recuadro.',
                        facing: 'environment' as const,
                      },
                    ]
                  : []),
                ...[0, 1, 2].map((index) => ({
                  key: `ref-${index + 1}`,
                  title: `Copia de cédula · referencia ${index + 1}`,
                  hint: 'Ubica la cédula de la referencia dentro del recuadro.',
                  facing: 'environment' as const,
                })),
              ]}
              onPhotos={(photos) =>
                setSell((current) => {
                  if (!current) return current;
                  const draft: ClientDraft = {
                    ...current.draft,
                    photo: photos.client ?? current.draft.photo,
                    documentPhoto: photos.document ?? current.draft.documentPhoto,
                    documentBackPhoto: photos.document_back ?? current.draft.documentBackPhoto,
                    rifPhoto: photos.rif ?? current.draft.rifPhoto,
                  };
                  const references = current.references.map((reference, index) => {
                    const photo = photos[`ref-${index + 1}`];
                    return photo ? { ...reference, photo } : reference;
                  });
                  return { ...current, draft, references };
                })
              }
              onError={(message) => toast.push('err', 'Imagen no válida', message)}
            />
            <div className="x-tienda-form">
              {sellUnitManaged ? (
                <Field
                  label="Celular / IMEI"
                  className="x-tienda-clientform__wide"
                  help="Selecciona la unidad exacta que se vende; las demás quedan disponibles."
                >
                  <Select
                    value={sell.unitId}
                    onChange={(e) =>
                      setSell((current) => (current ? { ...current, unitId: e.target.value } : current))
                    }
                  >
                    {sellUnits.length === 0 ? <option value="">Sin unidades disponibles</option> : null}
                    {sellUnits.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.imei || `Unidad #${unit.id}`}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <Field label="Cantidad">
                  <Input
                    type="number"
                    min="1"
                    max={sell.product.quantity}
                    step="1"
                    inputMode="numeric"
                    value={sell.quantity}
                    onChange={(e) =>
                      setSell((current) => (current ? { ...current, quantity: e.target.value } : current))
                    }
                  />
                </Field>
              )}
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
              <Field label="Tipo de venta" className="x-tienda-clientform__wide">
                <Segmented
                  aria-label="Tipo de venta"
                  options={SALE_MODES}
                  value={sell.saleMode}
                  onChange={(mode) =>
                    setSell((current) => (current ? { ...current, saleMode: mode } : current))
                  }
                />
              </Field>
              {sellCash ? (
                <Field label="Referencia del pago (opcional)" help="Si queda vacía se registra como Contado.">
                  <Input
                    value={sell.initialReference}
                    onChange={(e) =>
                      setSell((current) =>
                        current ? { ...current, initialReference: e.target.value } : current,
                      )
                    }
                    placeholder="Contado"
                    mono
                  />
                </Field>
              ) : (
                <>
                  <Field label="Frecuencia de pago" help={PLAN_DESCRIPTION[sell.frequency]}>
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
                  <Field label="Cuotas" help="Siempre aparte del pago inicial.">
                    <Input value={String(PLAN_INSTALLMENTS[sell.frequency])} readOnly />
                  </Field>
                  <Field
                    label="Pago inicial"
                    help={
                      canChangeInitial
                        ? `20% sugerido: ${formatMoney(sellTwentyPercent)}`
                        : 'Definido al registrar el celular. Solo un administrador o super administrador puede cambiarlo.'
                    }
                  >
                    <Input
                      type="number"
                      min="0"
                      max={sellTotal}
                      step="0.01"
                      inputMode="decimal"
                      value={sell.initialPayment}
                      onChange={(e) =>
                        setSell((current) =>
                          current ? { ...current, initialPayment: e.target.value } : current,
                        )
                      }
                      readOnly={!canChangeInitial}
                    />
                  </Field>
                </>
              )}
              <Field label="Total">
                <Input value={formatMoney(sellTotal)} readOnly />
              </Field>
              <Field label={sellCash ? 'Pago recibido' : 'Saldo financiado'}>
                <Input value={formatMoney(sellCash ? sellTotal : sellFinanced)} readOnly />
              </Field>
              {!sellCash ? (
                <Field label="Valor por cuota">
                  <Input value={formatMoney(sellInstallmentAmount)} readOnly />
                </Field>
              ) : null}
            </div>

            {!sellCash && sellInitial > 0 ? (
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
              <p className="x-tienda-sectionlabel">Referencias personales</p>
              <p className="x-tienda-phonelink__hint">
                Se requieren 3 referencias, cada una con su copia de cédula.
              </p>
              {sell.references.map((reference, index) => (
                <div key={index} className="x-tienda-reference">
                  <p className="x-tienda-sectionlabel">Referencia personal {index + 1}</p>
                  <div className="x-tienda-form">
                    <Field label="Nombre completo">
                      <Input
                        value={reference.fullName}
                        onChange={(e) => setReference(index, { fullName: e.target.value })}
                      />
                    </Field>
                    <Field label="Número de teléfono">
                      <Input
                        value={reference.phone}
                        onChange={(e) => setReference(index, { phone: e.target.value })}
                        inputMode="tel"
                        mono
                      />
                    </Field>
                    <Field label="Cédula">
                      <Input
                        value={reference.documentNumber}
                        onChange={(e) => setReference(index, { documentNumber: e.target.value })}
                        mono
                      />
                    </Field>
                    <Field label="Parentesco">
                      <Input
                        value={reference.relationship}
                        onChange={(e) => setReference(index, { relationship: e.target.value })}
                        placeholder="Familiar, amigo, vecino…"
                      />
                    </Field>
                    <div className="x-tienda-clientform__wide">
                      <PhotoInput
                        label={`Copia de cédula - referencia ${index + 1}`}
                        help="Obligatoria para registrar la venta."
                        alt={`Copia de cédula de la referencia ${index + 1}`}
                        value={reference.photo}
                        facing="environment"
                        hint="Ubica la cédula de la referencia dentro del recuadro."
                        onChange={(next) => setReference(index, { photo: next })}
                        onError={(message) => toast.push('err', 'Imagen no válida', message)}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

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
                  showPhoneLink={false}
                  onError={(message) => toast.push('err', 'Imagen no válida', message)}
                />
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <SaleDocumentModal
        open={documentSale !== null}
        saleId={documentSale?.id ?? null}
        saleLabel={
          documentSale
            ? `${documentSale.productName}${documentSale.unitImei ? ` · ${documentSale.unitImei}` : ''}`
            : undefined
        }
        storeId={storeId}
        onClose={() => setDocumentSale(null)}
        onUploaded={reload}
      />

      <Modal
        open={confirmDeleteUnit !== null}
        onClose={() => setConfirmDeleteUnit(null)}
        title="Eliminar unidad"
        role="alertdialog"
        description={
          confirmDeleteUnit
            ? `Se eliminará la unidad ${confirmDeleteUnit.imei || `#${confirmDeleteUnit.id}`} del inventario. Las ventas ya registradas se conservan.`
            : undefined
        }
        footer={
          <>
            <Button onClick={() => setConfirmDeleteUnit(null)}>Cancelar</Button>
            <Button
              variant="danger-primary"
              onClick={() => void deleteExistingUnit()}
              disabled={deletingUnit}
            >
              {deletingUnit ? 'Eliminando…' : 'Eliminar'}
            </Button>
          </>
        }
      />

      <Modal
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title="Eliminar celular"
        role="alertdialog"
        description={
          confirmDelete
            ? `Se eliminará "${confirmDelete.name}" del inventario con sus unidades. Las ventas ya registradas se conservan.`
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
