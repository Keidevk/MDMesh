import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  ButtonLink,
  Callout,
  Card,
  CardHeader,
  EmptyState,
  IconAlert,
  IconTable,
  PageHeader,
  Segmented,
  SkeletonRows,
  StatCell,
  Table,
  usePermission,
  type Column,
} from '@mdmesh/console';
import {
  FREQUENCY_LABEL,
  getStats,
  listSales,
  messageOf,
  type Period,
  type PeriodStats,
  type Sale,
} from './api';
import { formatDate, formatMoney, formatNumber } from './money';
import { StorePicker } from './StorePicker';
import { useStores } from './useStores';
import './tienda.css';

const PERIODS: ReadonlyArray<{ value: Period; label: string }> = [
  { value: 'week', label: 'Semanal' },
  { value: 'biweekly', label: 'Quincenal' },
  { value: 'month', label: 'Mensual' },
];

const PERIOD_LABEL: Record<Period, string> = {
  week: 'Últimos 7 días',
  biweekly: 'Últimos 15 días',
  month: 'Últimos 30 días',
};

interface CompareRow {
  key: Period;
  label: string;
  data: PeriodStats;
}

const COMPARE_COLUMNS: Column<CompareRow>[] = [
  { key: 'label', header: 'Periodo', cell: (row) => row.label },
  { key: 'salesCount', header: 'Ventas', align: 'right', cell: (row) => formatNumber(row.data.salesCount) },
  { key: 'unitsSold', header: 'Unidades', align: 'right', cell: (row) => formatNumber(row.data.unitsSold) },
  { key: 'revenue', header: 'Ingresos', align: 'right', mono: true, cell: (row) => formatMoney(row.data.revenue) },
  { key: 'profit', header: 'Ganancia', align: 'right', mono: true, cell: (row) => formatMoney(row.data.profit) },
];

const SALE_COLUMNS: Column<Sale>[] = [
  { key: 'productName', header: 'Producto', cell: (sale) => sale.productName },
  { key: 'clientName', header: 'Cliente', cell: (sale) => sale.clientName || '—' },
  { key: 'quantity', header: 'Cant.', align: 'right', cell: (sale) => formatNumber(sale.quantity) },
  { key: 'unitSalePrice', header: 'Precio', align: 'right', mono: true, cell: (sale) => formatMoney(sale.unitSalePrice) },
  { key: 'total', header: 'Total', align: 'right', mono: true, cell: (sale) => formatMoney(sale.total) },
  {
    key: 'plan',
    header: 'Plan',
    cell: (sale) =>
      sale.cash ? 'Contado' : `${formatNumber(sale.installments)} · ${FREQUENCY_LABEL[sale.frequency]}`,
  },
  {
    key: 'installmentAmount',
    header: 'Valor cuota',
    align: 'right',
    mono: true,
    cell: (sale) => (sale.cash ? '—' : formatMoney(sale.installmentAmount)),
  },
  { key: 'profit', header: 'Ganancia', align: 'right', mono: true, cell: (sale) => formatMoney(sale.profit) },
  { key: 'soldAt', header: 'Fecha', cell: (sale) => formatDate(sale.soldAt) },
];

export function StatsPage() {
  const selection = useStores();
  const canManage = usePermission({
    permission: 'plugin_tienda_manage',
    when: ({ user }) => user.superAdmin,
  });
  const storeId = selection.storeId;

  const [period, setPeriod] = useState<Period>('week');
  const [stats, setStats] = useState<Record<Period, PeriodStats> | null>(null);
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (storeId == null) {
      setStats(null);
      setSales(null);
      return;
    }
    let alive = true;
    setError(null);
    setStats(null);
    setSales(null);
    Promise.all([
      getStats('week', storeId),
      getStats('biweekly', storeId),
      getStats('month', storeId),
      // 0 means every sale registered in the shop, with no time or quantity cutoff.
      listSales(0, storeId),
    ])
      .then(([week, biweekly, month, recent]) => {
        if (!alive) return;
        setStats({ week, biweekly, month });
        setSales(recent ?? []);
      })
      .catch((e) => {
        if (alive) setError(messageOf(e));
      });
    return () => {
      alive = false;
    };
  }, [storeId, version]);

  const loading = selection.stores === null || (storeId != null && (stats === null || sales === null));
  const current = stats?.[period] ?? null;
  const compareRows: CompareRow[] = stats
    ? PERIODS.map(({ value, label }) => ({ key: value, label, data: stats[value] }))
    : [];
  const noStores = selection.stores !== null && selection.stores.length === 0;

  return (
    <div className="x-tienda-page">
      <PageHeader
        title="Estadísticas"
        subtitle={
          selection.selected
            ? `Ventas, ingresos y ganancia de ${selection.selected.name} por periodo.`
            : 'Ventas, ingresos y ganancia de la tienda por periodo.'
        }
        actions={
          <div className="x-tienda-pageactions">
            <StorePicker selection={selection} />
            <Segmented aria-label="Periodo" options={PERIODS} value={period} onChange={setPeriod} />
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
            <span>No se pudieron cargar las estadísticas. {error}</span>
            <Button size="sm" onClick={reload}>
              Reintentar
            </Button>
          </div>
        </Callout>
      ) : null}

      {loading ? (
        <Card padding="list" clip>
          <SkeletonRows count={4} label="Cargando estadísticas" />
        </Card>
      ) : noStores ? (
        <Card padding="list" clip>
          <EmptyState
            icon={<IconTable />}
            title={canManage ? 'No hay tiendas todavía' : 'No tienes tiendas asignadas'}
          >
            {canManage ? (
              <ButtonLink to="/tienda/tiendas">Crear una tienda</ButtonLink>
            ) : (
              'Pide al super administrador que te asigne una tienda.'
            )}
          </EmptyState>
        </Card>
      ) : stats && sales ? (
        <>
          <Card>
            <CardHeader title={PERIOD_LABEL[period]} subtitle="Ventana móvil que termina hoy." />
            <dl className="x-tienda-stats">
              <StatCell label="Ingresos" value={formatMoney(current?.revenue ?? 0)} />
              <StatCell label="Ganancia" value={formatMoney(current?.profit ?? 0)} />
              <StatCell label="Unidades vendidas" value={formatNumber(current?.unitsSold ?? 0)} />
              <StatCell label="Ventas" value={formatNumber(current?.salesCount ?? 0)} />
            </dl>
          </Card>

          <Card padding="list" clip>
            <CardHeader title="Comparación por periodo" inset />
            <Table
              aria-label="Comparación por periodo"
              columns={COMPARE_COLUMNS}
              rows={compareRows}
              rowKey={(row) => row.key}
            />
          </Card>

          <Card padding="list" clip>
            <CardHeader title="Todas las ventas" subtitle="Todas las ventas registradas en la tienda." inset />
            <Table
              aria-label="Todas las ventas"
              columns={SALE_COLUMNS}
              rows={sales}
              rowKey={(sale) => sale.id}
              empty={
                <EmptyState bare title="Sin ventas todavía">
                  Registra una venta desde el inventario.
                </EmptyState>
              }
            />
          </Card>
        </>
      ) : null}
    </div>
  );
}
