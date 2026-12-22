import {
  defineExtension,
  IconCards,
  IconConfigurations,
  IconDevices,
  IconHistory,
  IconTable,
  lazyComponent,
  ORDER,
  type CurrentUser,
} from '@mdmesh/console';

/** Shops are managed by a super-admin only, whatever other permissions an account holds. */
const STORE_MANAGER = {
  permission: 'plugin_tienda_manage',
  when: ({ user }: { user: CurrentUser }) => user.superAdmin,
} as const;

export default defineExtension({
  id: 'tienda',
  apiVersion: 1,
  title: 'Tienda',
  requires: { serverPlugin: 'tienda' },
  contributions: [
    {
      slot: 'nav.item',
      id: 'tienda-tiendas',
      order: ORDER.navItem.apps + 40,
      label: 'Tiendas',
      icon: IconConfigurations,
      to: '/tienda/tiendas',
      requires: STORE_MANAGER,
    },
    {
      slot: 'nav.item',
      id: 'tienda-stock',
      order: ORDER.navItem.apps + 50,
      label: 'Celulares',
      icon: IconCards,
      to: '/tienda/stock',
    },
    {
      slot: 'nav.item',
      id: 'tienda-ventas',
      order: ORDER.navItem.apps + 55,
      label: 'Ventas',
      icon: IconHistory,
      to: '/tienda/ventas',
    },
    {
      slot: 'nav.item',
      id: 'tienda-clientes',
      order: ORDER.navItem.apps + 60,
      label: 'Clientes',
      icon: IconDevices,
      to: '/tienda/clientes',
    },
    {
      slot: 'nav.item',
      id: 'tienda-stats',
      order: ORDER.navItem.apps + 70,
      label: 'Estadísticas',
      icon: IconTable,
      to: '/tienda/estadisticas',
    },
    {
      slot: 'route.page',
      id: 'tienda-tiendas',
      path: '/tienda/tiendas',
      requires: STORE_MANAGER,
      component: lazyComponent(() => import('./StoresPage'), 'StoresPage'),
    },
    {
      slot: 'route.page',
      id: 'tienda-stock',
      path: '/tienda/stock',
      requires: { permission: 'plugin_tienda_view' },
      component: lazyComponent(() => import('./StockPage'), 'StockPage'),
    },
    {
      slot: 'route.page',
      id: 'tienda-ventas',
      path: '/tienda/ventas',
      requires: { permission: 'plugin_tienda_view' },
      component: lazyComponent(() => import('./SalesPage'), 'SalesPage'),
    },
    {
      slot: 'route.page',
      id: 'tienda-clientes',
      path: '/tienda/clientes',
      requires: { permission: 'plugin_tienda_view' },
      component: lazyComponent(() => import('./ClientsPage'), 'ClientsPage'),
    },
    {
      slot: 'route.page',
      id: 'tienda-estadisticas',
      path: '/tienda/estadisticas',
      requires: { permission: 'plugin_tienda_view' },
      component: lazyComponent(() => import('./StatsPage'), 'StatsPage'),
    },
  ],
});
