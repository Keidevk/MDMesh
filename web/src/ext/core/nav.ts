import { paths } from '../../routes';
import { IconApps, IconConfigurations, IconDevices, IconEnroll, IconOverview, IconSettings } from '../../ui/icons';
import type { NavItemContribution } from '../types';
import { DeviceCountBadge } from './DeviceCountBadge';
import { ORDER } from './order';

/** The sidebar. Who sees an item follows its page's permission (core/access.ts). */
export const CORE_NAV: readonly NavItemContribution[] = [
  { slot: 'nav.item', id: 'overview', order: ORDER.navItem.overview, label: 'Resumen', icon: IconOverview, to: paths.overview },
  {
    slot: 'nav.item',
    id: 'devices',
    order: ORDER.navItem.devices,
    label: 'Dispositivos',
    icon: IconDevices,
    to: paths.devices,
    badge: DeviceCountBadge,
  },
  {
    slot: 'nav.item',
    id: 'configurations',
    order: ORDER.navItem.configurations,
    label: 'Configuraciones',
    icon: IconConfigurations,
    to: paths.configurations,
  },
  { slot: 'nav.item', id: 'apps', order: ORDER.navItem.apps, label: 'Aplicaciones', icon: IconApps, to: paths.apps },
  { slot: 'nav.item', id: 'enroll', order: ORDER.navItem.enroll, label: 'Inscribir', icon: IconEnroll, to: paths.enroll },
  { slot: 'nav.item', id: 'settings', order: ORDER.navItem.settings, label: 'Configuración', icon: IconSettings, to: paths.settings },
];
