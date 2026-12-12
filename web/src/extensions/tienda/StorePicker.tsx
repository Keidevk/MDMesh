import { Select } from '@mdmesh/console';
import type { StoreSelection } from './useStores';

/**
 * The shop selector: one shop needs no picker, and the shop name travels in the page subtitle instead. Shown on the
 * inventory, clients and statistics pages so a super-admin can move between all shops (and an assigned account between
 * the shops it administers).
 */
export function StorePicker({ selection }: { selection: StoreSelection }) {
  const stores = selection.stores;
  if (!stores || stores.length <= 1) return null;
  return (
    <Select
      aria-label="Tienda"
      value={selection.storeId ?? ''}
      onChange={(e) => selection.selectStore(Number(e.target.value))}
    >
      {stores.map((store) => (
        <option key={store.id} value={store.id}>
          {store.name}
        </option>
      ))}
    </Select>
  );
}
