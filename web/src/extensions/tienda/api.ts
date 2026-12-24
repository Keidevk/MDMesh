import { API_BASE, apiClient, type DeviceView } from '@mdmesh/console';

export type Frequency = 'weekly' | 'biweekly' | 'monthly';

/** The installment plan of each frequency, always separate from the down payment. */
export const PLAN_INSTALLMENTS: Record<Frequency, number> = {
  weekly: 18,
  biweekly: 9,
  monthly: 5,
};

export const PLAN_DESCRIPTION: Record<Frequency, string> = {
  weekly: '18 cuotas semanales aparte de la inicial',
  biweekly: '9 cuotas quincenales aparte de la inicial',
  monthly: '5 cuotas mensuales aparte de la inicial',
};

export interface Store {
  id: number;
  name: string;
  address: string | null;
  phone: string | null;
  paymentBank?: string | null;
  paymentPhone?: string | null;
  paymentId?: string | null;
  paymentHolder?: string | null;
  kioskName?: string | null;
  kioskPhone?: string | null;
  createdAt: number;
  clientsCount: number;
  productsCount: number;
  unitsInStock: number;
  salesCount: number;
  revenue: number;
  profit: number;
}

export interface StoreInput {
  id?: number;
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

export interface ProductUnit {
  id: number;
  productId: number;
  imei: string;
  status: 'available' | 'sold';
  saleId?: number | null;
  createdAt: number;
  soldAt?: number | null;
  hasImeiPhoto: boolean;
}

export interface ProductUnitInput {
  imei: string;
  imeiPhoto?: string | null;
}

export interface Product {
  id: number;
  name: string;
  brand: string | null;
  storage?: string | null;
  imei: string | null;
  quantity: number;
  purchasePrice: number;
  salePrice: number;
  initialPayment?: number;
  forSale?: boolean;
  installments: number;
  frequency: Frequency;
  profit: number;
  createdAt: number;
  units?: ProductUnit[];
}

export interface Client {
  id: number;
  fullName: string;
  documentNumber: string;
  address: string;
  email?: string | null;
  createdAt: number;
  updatedAt: number;
  hasPhoto: boolean;
  hasDocumentPhoto: boolean;
  hasDocumentBackPhoto: boolean;
  hasRifPhoto?: boolean;
  /** What the client still owes and whether an installment sale is still open. */
  totalDue?: number;
  creditActive?: boolean;
}

export interface ClientInput {
  fullName: string;
  documentNumber: string;
  address: string;
  email?: string | null;
  photo?: string | null;
  /** Front side of the identity document (cédula). */
  documentPhoto?: string | null;
  /** Back side of the identity document (cédula). */
  documentBackPhoto?: string | null;
  /** Copy of the client's RIF. */
  rifPhoto?: string | null;
}

export type ClientPhotoKind = 'client' | 'document' | 'document_back' | 'rif';

export interface PhotoSlot {
  key: string;
  title: string;
  hint?: string | null;
  facing?: 'user' | 'environment' | null;
}

/** A short-lived hand-off to a phone: it uploads photos and the console polls this session. */
export interface PhotoSession {
  token: string;
  createdAt: number;
  expiresAt: number;
  clientPhoto?: string | null;
  documentPhoto?: string | null;
  documentBackPhoto?: string | null;
  slots?: PhotoSlot[] | null;
  photos?: Record<string, string> | null;
}

export interface Installment {
  /** 0 is the down payment; 1..N are the financed installments. */
  number: number;
  dueAt: number;
  amount: number;
  paid: number;
  balance: number;
  status: 'paid' | 'partial' | 'pending' | 'overdue';
}

export interface Payment {
  id: number;
  installmentNumber: number;
  amount: number;
  reference: string | null;
  paidAt: number;
}

export interface SaleReference {
  position: number;
  fullName: string;
  phone: string;
  documentNumber: string;
  relationship: string;
  hasPhoto: boolean;
}

export interface SaleReferenceInput {
  fullName: string;
  phone: string;
  documentNumber: string;
  relationship: string;
  photo?: string | null;
}

export interface Sale {
  id: number;
  productId: number | null;
  productName: string;
  quantity: number;
  unitSalePrice: number;
  unitPurchasePrice: number;
  total: number;
  profit: number;
  clientId: number | null;
  clientName: string | null;
  documentNumber: string | null;
  installments: number;
  frequency: Frequency;
  installmentAmount: number;
  initialPayment: number;
  cash?: boolean;
  unitId?: number | null;
  unitImei?: string | null;
  soldAt: number;
  hasDocument?: boolean;
  /** In a client history: payments received and what is still owed on this sale. */
  paid?: number;
  balance?: number;
  schedule?: Installment[];
  payments?: Payment[];
  references?: SaleReference[];
}

export interface ClientHistory {
  sales: Sale[];
  totalPurchased: number;
  totalPaid: number;
  totalDue: number;
}

export interface StoreAdminCandidate {
  id: number;
  login: string;
  name?: string;
  email?: string;
}

export interface PeriodStats {
  period: string;
  from: number;
  to: number;
  salesCount: number;
  unitsSold: number;
  revenue: number;
  profit: number;
}

export type Period = 'week' | 'biweekly' | 'month';

export interface ProductInput {
  name: string;
  brand: string;
  storage: string;
  imei: string;
  quantity: number;
  purchasePrice: number;
  salePrice: number;
  initialPayment: number;
  forSale: boolean;
  installments: number;
  frequency: Frequency;
  units?: ProductUnitInput[];
}

export interface SaleInput {
  productId: number;
  unitId?: number | null;
  quantity: number;
  unitSalePrice: number;
  installments: number;
  frequency?: Frequency;
  soldAt?: number;
  cash?: boolean;
  initialPayment?: number;
  initialPaid?: boolean;
  initialPaymentReference?: string;
  initialPaidAt?: number;
  clientId?: number | null;
  client?: ClientInput | null;
  references: SaleReferenceInput[];
}

export interface PaymentInput {
  amount: number;
  installmentNumber: number;
  paidAt: number;
  reference: string;
}

export interface SalesFilters {
  q?: string;
  from?: string;
  to?: string;
  clientId?: number | null;
  productId?: number | null;
  frequency?: Frequency | '';
  cash?: boolean | null;
  withBalance?: boolean;
  limit?: number;
}

const BASE = '/plugins/tienda/private';

/** Add the shop the call works in, when one is selected. */
export function withStore(path: string, storeId?: number | null): string {
  if (storeId == null) return path;
  return `${path}${path.includes('?') ? '&' : '?'}store=${storeId}`;
}

export const listStores = () => apiClient.get<Store[]>(`${BASE}/stores`);

export const createStore = (store: StoreInput) => apiClient.post<Store>(`${BASE}/stores`, store);

export const updateStore = (store: StoreInput & { id: number }) => apiClient.put<void>(`${BASE}/stores`, store);

export const deleteStore = (id: number) => apiClient.del<void>(`${BASE}/stores/${id}`);

export const listStoreAdmins = (storeId: number) =>
  apiClient.get<number[]>(`${BASE}/stores/${storeId}/admins`);

export const setStoreAdmins = (storeId: number, userIds: number[]) =>
  apiClient.put<void>(`${BASE}/stores/${storeId}/admins`, { userIds });

/** The accounts of this organization, to pick a shop's administrators (a super-admin can read them). */
export const listStoreAdminCandidates = () =>
  apiClient.get<StoreAdminCandidate[]>('/private/users/all');

export const listProducts = (storeId?: number | null) =>
  apiClient.get<Product[]>(withStore(`${BASE}/products`, storeId));

export const createProduct = (product: ProductInput, storeId?: number | null) =>
  apiClient.post<Product>(withStore(`${BASE}/products`, storeId), product);

export const updateProduct = (product: ProductInput & { id: number }, storeId?: number | null) =>
  apiClient.put<Product>(withStore(`${BASE}/products`, storeId), product);

export const deleteProduct = (id: number, storeId?: number | null) =>
  apiClient.del<void>(withStore(`${BASE}/products/${id}`, storeId));

export const deleteUnit = (unitId: number, storeId?: number | null) =>
  apiClient.del<void>(withStore(`${BASE}/units/${unitId}`, storeId));

export const unitPhotoUrl = (unitId: number, storeId?: number | null) =>
  `${API_BASE}${withStore(`${BASE}/units/${unitId}/imei-photo`, storeId)}`;

export const listClients = (storeId?: number | null) =>
  apiClient.get<Client[]>(withStore(`${BASE}/clients`, storeId));

export const createClient = (client: ClientInput, storeId?: number | null) =>
  apiClient.post<Client>(withStore(`${BASE}/clients`, storeId), client);

export const updateClient = (client: ClientInput & { id: number }, storeId?: number | null) =>
  apiClient.put<Client>(withStore(`${BASE}/clients`, storeId), client);

export const deleteClient = (id: number, storeId?: number | null) =>
  apiClient.del<void>(withStore(`${BASE}/clients/${id}`, storeId));

export const clientPhotoUrl = (clientId: number, kind: ClientPhotoKind, storeId?: number | null) =>
  `${API_BASE}${withStore(`${BASE}/clients/${clientId}/photo/${kind}`, storeId)}`;

export const createPhotoSession = (slots?: PhotoSlot[]) =>
  apiClient.post<PhotoSession>(`${BASE}/photo-sessions`, slots && slots.length > 0 ? { slots } : {});

export const getPhotoSession = (token: string) =>
  apiClient.get<PhotoSession | null>(`${BASE}/photo-sessions/${encodeURIComponent(token)}`);

/**
 * The standalone page the phone opens: inside the API base, so it needs no console session. `phoneBase` lets the
 * console point the phone at a LAN address or domain when the browser was opened through a Docker/WSL address the
 * phone cannot reach.
 */
export function photoCaptureUrl(token: string, phoneBase?: string): string {
  const path = `/plugins/tienda/public/capture/${encodeURIComponent(token)}`;
  if (/^https?:\/\//i.test(API_BASE)) {
    return `${API_BASE.replace(/\/$/, '')}${path}`;
  }
  const configured =
    phoneBase?.trim() ||
    (import.meta.env.VITE_PHONE_BASE_URL as string | undefined)?.trim() ||
    window.location.origin;
  return `${configured.replace(/\/$/, '')}${API_BASE}${path}`;
}

export const listSales = (limit = 50, storeId?: number | null) =>
  apiClient.get<Sale[]>(withStore(`${BASE}/sales?limit=${limit}`, storeId));

function isoToEpoch(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date.getTime();
}

function isoEndOfDay(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}T23:59:59.999`);
  return Number.isNaN(date.getTime()) ? undefined : date.getTime();
}

export const searchSales = (filters: SalesFilters, storeId?: number | null) => {
  const params = new URLSearchParams();
  params.set('limit', String(filters.limit ?? 200));
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  const from = isoToEpoch(filters.from);
  const to = isoEndOfDay(filters.to);
  if (from != null) params.set('fromDate', String(from));
  if (to != null) params.set('toDate', String(to));
  if (filters.clientId != null) params.set('clientId', String(filters.clientId));
  if (filters.productId != null) params.set('productId', String(filters.productId));
  if (filters.frequency) params.set('frequency', filters.frequency);
  if (filters.cash === true) params.set('cash', 'true');
  if (filters.cash === false) params.set('cash', 'false');
  if (filters.withBalance) params.set('withBalance', 'true');
  return apiClient.get<Sale[]>(withStore(`${BASE}/sales?${params.toString()}`, storeId));
};

export const getSaleDetails = (id: number, storeId?: number | null) =>
  apiClient.get<Sale>(withStore(`${BASE}/sales/${id}`, storeId));

export const registerSale = (sale: SaleInput, storeId?: number | null) =>
  apiClient.post<Sale>(withStore(`${BASE}/sales`, storeId), sale);

export const uploadSaleDocument = (
  saleId: number,
  document: string,
  fileName: string | undefined,
  storeId?: number | null,
) =>
  apiClient.post<void>(withStore(`${BASE}/sales/${saleId}/document`, storeId), { document, fileName });

export const saleDocumentUrl = (saleId: number, storeId?: number | null) =>
  `${API_BASE}${withStore(`${BASE}/sales/${saleId}/document`, storeId)}`;

export const referencePhotoUrl = (saleId: number, position: number, storeId?: number | null) =>
  `${API_BASE}${withStore(`${BASE}/sales/${saleId}/references/${position}/photo`, storeId)}`;

export const getClientHistory = (clientId: number, storeId?: number | null) =>
  apiClient.get<ClientHistory>(withStore(`${BASE}/clients/${clientId}/history`, storeId));

export const registerPayment = (saleId: number, payment: PaymentInput, storeId?: number | null) =>
  apiClient.post<Sale>(withStore(`${BASE}/sales/${saleId}/payments`, storeId), payment);

export const getStats = (period: Period, storeId?: number | null) =>
  apiClient.get<PeriodStats>(withStore(`${BASE}/stats?period=${period}`, storeId));

// ------------------------------------------------------------------ MDM devices

interface DeviceSearchResponse {
  devices?: { items?: DeviceView[] };
}

/** Finds the enrolled MDM device whose IMEI matches the sold unit. */
export async function findDeviceByImei(imei: string): Promise<DeviceView | null> {
  const trimmed = imei.trim();
  if (!trimmed) return null;
  const res = await apiClient.post<DeviceSearchResponse>('/private/devices/search', {
    value: trimmed,
    pageSize: 50,
    pageNum: 1,
    fastSearch: true,
  });
  const items = res?.devices?.items ?? [];
  const needle = trimmed.toLowerCase();
  return (
    items.find((device) => (device.imei ?? '').trim().toLowerCase() === needle) ?? null
  );
}

/** Queues one agent-v1 command for a device (e.g. kiosk.enter, kiosk.exit or device.lock). */
export async function queueDeviceCommand(
  deviceNumber: string,
  type: string,
  payload?: Record<string, unknown>,
): Promise<void> {
  await apiClient.post(`/private/agent/v1/devices/${encodeURIComponent(deviceNumber)}/commands`, {
    type,
    payload: payload ? JSON.stringify(payload) : undefined,
  });
}

/** The message to show for a failed call, in the shop's language. */
export function messageOf(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Inténtalo de nuevo.';
}

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: 'Semanal',
  biweekly: 'Quincenal',
  monthly: 'Mensual',
};

export const FREQUENCY_OPTIONS: ReadonlyArray<{ value: Frequency; label: string }> = [
  { value: 'weekly', label: 'Semanal' },
  { value: 'biweekly', label: 'Quincenal' },
  { value: 'monthly', label: 'Mensual' },
];
