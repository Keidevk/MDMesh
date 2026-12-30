import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  Field,
  IconAlert,
  IconConfigurations,
  IconPencil,
  IconPlus,
  IconTrash,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SkeletonRows,
  StatCell,
  Table,
  useToast,
  type Column,
} from '@mdmesh/console';
import {
  createStore,
  deleteStore,
  listStoreAdminCandidates,
  listStoreAdmins,
  listStores,
  messageOf,
  setStoreAdmins,
  updateStore,
  type Store,
  type StoreAdminCandidate,
} from './api';
import { formatMoney, formatNumber } from './money';
import './tienda.css';

interface StoreForm {
  id: number | null;
  name: string;
  address: string;
  phone: string;
  paymentBank: string;
  paymentPhone: string;
  paymentId: string;
  paymentHolder: string;
  kioskName: string;
  kioskPhone: string;
}

const EMPTY_STORE: StoreForm = {
  id: null,
  name: '',
  address: '',
  phone: '',
  paymentBank: '',
  paymentPhone: '',
  paymentId: '',
  paymentHolder: '',
  kioskName: 'Celluclock',
  kioskPhone: '',
};

export function StoresPage() {
  const toast = useToast();
  const [stores, setStores] = useState<Store[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState<StoreForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [adminStore, setAdminStore] = useState<Store | null>(null);
  const [adminIds, setAdminIds] = useState<number[] | null>(null);
  const [adminCandidates, setAdminCandidates] = useState<StoreAdminCandidate[] | null>(null);
  const [adminError, setAdminError] = useState('');
  const [savingAdmins, setSavingAdmins] = useState(false);
  const [confirmDeleteStore, setConfirmDeleteStore] = useState<Store | null>(null);
  const [deletingStore, setDeletingStore] = useState(false);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    setError(null);
    listStores()
      .then((rows) => {
        if (alive) setStores(rows ?? []);
      })
      .catch((e) => {
        if (!alive) return;
        setStores([]);
        setError(messageOf(e));
      });
    return () => {
      alive = false;
    };
  }, [version]);

  const update = (key: keyof StoreForm, value: string) =>
    setForm((current) => (current ? { ...current, [key]: value } : current));

  const save = async () => {
    if (!form) return;
    const name = form.name.trim();
    if (!name) {
      toast.push('err', 'Falta el nombre', 'Escribe el nombre de la tienda antes de guardar.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name,
        address: form.address.trim(),
        phone: form.phone.trim(),
        paymentBank: form.paymentBank.trim(),
        paymentPhone: form.paymentPhone.trim(),
        paymentId: form.paymentId.trim(),
        paymentHolder: form.paymentHolder.trim(),
        kioskName: form.kioskName.trim(),
        kioskPhone: form.kioskPhone.trim(),
      };
      if (form.id === null) {
        await createStore(payload);
        toast.push('ok', 'Tienda creada', name);
      } else {
        await updateStore({ ...payload, id: form.id });
        toast.push('ok', 'Tienda actualizada', name);
      }
      setForm(null);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo guardar la tienda', messageOf(e));
    } finally {
      setSaving(false);
    }
  };

  const list = stores ?? [];
  const totals = list.reduce(
    (acc, store) => {
      acc.clients += store.clientsCount;
      acc.units += store.unitsInStock;
      acc.revenue += store.revenue;
      return acc;
    },
    { clients: 0, units: 0, revenue: 0 },
  );

  const openAdmins = async (store: Store) => {
    setAdminStore(store);
    setAdminIds(null);
    setAdminCandidates(null);
    setAdminError('');
    try {
      const [ids, users] = await Promise.all([listStoreAdmins(store.id), listStoreAdminCandidates()]);
      setAdminIds(ids ?? []);
      setAdminCandidates(users ?? []);
    } catch (e) {
      setAdminError(messageOf(e));
    }
  };

  const removeStore = async () => {
    if (!confirmDeleteStore) return;
    setDeletingStore(true);
    try {
      await deleteStore(confirmDeleteStore.id);
      toast.push('ok', 'Tienda eliminada', confirmDeleteStore.name);
      setConfirmDeleteStore(null);
      reload();
    } catch (e) {
      toast.push('err', 'No se pudo eliminar la tienda', messageOf(e));
    } finally {
      setDeletingStore(false);
    }
  };

  const saveAdmins = async () => {
    if (!adminStore || adminIds === null) return;
    setSavingAdmins(true);
    setAdminError('');
    try {
      await setStoreAdmins(adminStore.id, adminIds);
      toast.push('ok', 'Administradores guardados', adminStore.name);
      setAdminStore(null);
    } catch (e) {
      setAdminError(messageOf(e));
    } finally {
      setSavingAdmins(false);
    }
  };

  const columns: Column<Store>[] = [
    {
      key: 'name',
      header: 'Tienda',
      cell: (store) => (
        <div className="x-tienda-model">
          <span className="x-tienda-model__name">{store.name}</span>
          {store.address ? <span className="x-tienda-model__brand">{store.address}</span> : null}
        </div>
      ),
    },
    {
      key: 'clientsCount',
      header: 'Clientes',
      align: 'right',
      cell: (store) => formatNumber(store.clientsCount),
    },
    {
      key: 'unitsInStock',
      header: 'Stock',
      align: 'right',
      cell: (store) => formatNumber(store.unitsInStock),
    },
    {
      key: 'salesCount',
      header: 'Ventas',
      align: 'right',
      cell: (store) => formatNumber(store.salesCount),
    },
    { key: 'revenue', header: 'Ingresos', align: 'right', mono: true, cell: (store) => formatMoney(store.revenue) },
    { key: 'profit', header: 'Ganancia', align: 'right', mono: true, cell: (store) => formatMoney(store.profit) },
    {
      key: 'actions',
      header: 'Acciones',
      headerHidden: true,
      shrink: true,
      cell: (store) => (
        <div className="x-tienda-actions">
          <ButtonLink size="sm" to={`/tienda/stock?store=${store.id}`}>
            Inventario
          </ButtonLink>
          <ButtonLink size="sm" to={`/tienda/clientes?store=${store.id}`}>
            Clientes
          </ButtonLink>
          <ButtonLink size="sm" to={`/tienda/estadisticas?store=${store.id}`}>
            Estadísticas
          </ButtonLink>
          <Button size="sm" onClick={() => void openAdmins(store)}>
            Administradores
          </Button>
          <IconButton
            label={`Editar ${store.name}`}
            size="xs"
            onClick={() =>
              setForm({
                id: store.id,
                name: store.name,
                address: store.address ?? '',
                phone: store.phone ?? '',
                paymentBank: store.paymentBank ?? '',
                paymentPhone: store.paymentPhone ?? '',
                paymentId: store.paymentId ?? '',
                paymentHolder: store.paymentHolder ?? '',
                kioskName: store.kioskName ?? 'Celluclock',
                kioskPhone: store.kioskPhone ?? '',
              })
            }
          >
            <IconPencil />
          </IconButton>
          <IconButton
            label={`Eliminar ${store.name}`}
            size="xs"
            onClick={() => setConfirmDeleteStore(store)}
          >
            <IconTrash />
          </IconButton>
        </div>
      ),
    },
  ];

  return (
    <div className="x-tienda-page">
      <PageHeader
        title="Tiendas"
        subtitle="Crea las tiendas del negocio y revisa el resumen de cada una."
        actions={
          <Button variant="primary" icon={<IconPlus />} onClick={() => setForm(EMPTY_STORE)}>
            Crear tienda
          </Button>
        }
      />

      {error ? (
        <Callout tone="alert" role="alert" icon={<IconAlert />}>
          <div className="x-tienda-error">
            <span>No se pudieron cargar las tiendas. {error}</span>
            <Button size="sm" onClick={reload}>
              Reintentar
            </Button>
          </div>
        </Callout>
      ) : null}

      {stores === null ? (
        <Card padding="list" clip>
          <SkeletonRows count={3} label="Cargando tiendas" />
        </Card>
      ) : (
        <>
          <Card>
            <dl className="x-tienda-stats">
              <StatCell label="Tiendas" value={formatNumber(list.length)} />
              <StatCell label="Clientes registrados" value={formatNumber(totals.clients)} />
              <StatCell label="Unidades en stock" value={formatNumber(totals.units)} />
              <StatCell label="Ingresos totales" value={formatMoney(totals.revenue)} />
            </dl>
          </Card>

          <Card padding="list" clip>
            <CardHeader
              title="Tiendas"
              subtitle={`${list.length} ${list.length === 1 ? 'tienda' : 'tiendas'}`}
              inset
            />
            <Table
              aria-label="Tiendas"
              columns={columns}
              rows={list}
              rowKey={(store) => store.id}
              empty={
                <EmptyState bare icon={<IconConfigurations />} title="Sin tiendas todavía">
                  Crea la primera tienda para empezar a registrar inventario y ventas.
                </EmptyState>
              }
            />
          </Card>
        </>
      )}

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id == null ? 'Crear tienda' : 'Editar tienda'}
        description="Cada tienda tiene su propio inventario, clientes y estadísticas."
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
            <Field label="Nombre de la tienda">
              <Input
                value={form.name}
                onChange={(e) => update('name', e.target.value)}
                autoFocus
                placeholder="Tienda Centro"
              />
            </Field>
            <Field label="Dirección">
              <Input
                value={form.address}
                onChange={(e) => update('address', e.target.value)}
                placeholder="Opcional"
              />
            </Field>
            <Field label="Teléfono">
              <Input
                value={form.phone}
                onChange={(e) => update('phone', e.target.value)}
                placeholder="Opcional"
              />
            </Field>
            <p className="x-tienda-sectionlabel x-tienda-clientform__wide">Pago móvil para la pantalla kiosko</p>
            <Field label="Banco" help="Banco que aparece en la pantalla de pago.">
              <Input
                value={form.paymentBank}
                onChange={(e) => update('paymentBank', e.target.value)}
                placeholder="Banco de Venezuela"
              />
            </Field>
            <Field label="Número de teléfono afiliado" help="Número afiliado de la empresa para pago móvil.">
              <Input
                value={form.paymentPhone}
                onChange={(e) => update('paymentPhone', e.target.value)}
                placeholder="0414-1234567"
                mono
              />
            </Field>
            <Field label="Cédula / RIF de la empresa">
              <Input
                value={form.paymentId}
                onChange={(e) => update('paymentId', e.target.value)}
                placeholder="J-123456789"
                mono
              />
            </Field>
            <Field label="Titular de la cuenta">
              <Input
                value={form.paymentHolder}
                onChange={(e) => update('paymentHolder', e.target.value)}
                placeholder="Nombre de la empresa"
              />
            </Field>
            <Field
              label="Número de contacto de la empresa"
              help="Teléfono que ve el cliente en la pantalla kiosko para reportar su pago."
            >
              <Input
                value={form.kioskPhone}
                onChange={(e) => update('kioskPhone', e.target.value)}
                placeholder="0414-1234567"
                mono
              />
            </Field>
            <Field
              label="Nombre que muestra el kiosko"
              help="Se muestra junto al pago móvil; por defecto Celluclock."
            >
              <Input
                value={form.kioskName}
                onChange={(e) => update('kioskName', e.target.value)}
                placeholder="Celluclock"
              />
            </Field>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={adminStore !== null}
        onClose={() => setAdminStore(null)}
        title={`Administradores de ${adminStore?.name ?? ''}`}
        description="Estas cuentas solo verán esta tienda: su inventario, clientes, ventas y estadísticas."
        dismissOnBackdrop={false}
        footer={
          <>
            <Button onClick={() => setAdminStore(null)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={() => void saveAdmins()}
              disabled={savingAdmins || adminIds === null}
            >
              {savingAdmins ? 'Guardando…' : 'Guardar'}
            </Button>
          </>
        }
      >
        {adminError ? (
          <Callout tone="alert" role="alert">
            {adminError}
          </Callout>
        ) : null}
        {adminIds === null || adminCandidates === null ? (
          <SkeletonRows count={3} label="Cargando administradores" />
        ) : adminCandidates.length === 0 ? (
          <EmptyState bare title="No hay usuarios para asignar">
            Crea una cuenta en Configuración → Usuarios y roles y asígnala aquí.
          </EmptyState>
        ) : (
          <fieldset className="x-tienda-adminlist">
            <legend>Cuentas de la organización</legend>
            {adminCandidates.map((candidate) => (
              <Checkbox
                key={candidate.id}
                className="x-tienda-adminlist__choice"
                checked={adminIds.includes(candidate.id)}
                onChange={(e) =>
                  setAdminIds((current) =>
                    e.target.checked
                      ? [...(current ?? []), candidate.id]
                      : (current ?? []).filter((id) => id !== candidate.id),
                  )
                }
                label={
                  <span>
                    {candidate.name ? `${candidate.name} · ` : ''}
                    {candidate.login}
                  </span>
                }
              />
            ))}
          </fieldset>
        )}
      </Modal>

      <Modal
        open={confirmDeleteStore !== null}
        onClose={() => setConfirmDeleteStore(null)}
        title="Eliminar tienda"
        role="alertdialog"
        description={
          confirmDeleteStore
            ? `Se eliminará "${confirmDeleteStore.name}" con su inventario, clientes, ventas y pagos.`
            : undefined
        }
        footer={
          <>
            <Button onClick={() => setConfirmDeleteStore(null)}>Cancelar</Button>
            <Button
              variant="danger-primary"
              onClick={() => void removeStore()}
              disabled={deletingStore}
            >
              {deletingStore ? 'Eliminando…' : 'Eliminar tienda'}
            </Button>
          </>
        }
      />
    </div>
  );
}
