import { API_BASE, apiClient } from '@mdmesh/console';

export type Frequency = 'weekly' | 'biweekly' | 'monthly';

export interface Store {
  id: number;
  name: string;
  address: string | null;
  phone: string | null;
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
}

export interface Product {
  id: number;
  name: string;
  brand: string | null;
  imei: string | null;
  quantity: number;
  purchasePrice: number;
  salePrice: number;
  installments: number;
  frequency: Frequency;
  profit: number;
  createdAt: number;
}

export interface Client {
  id: number;
  fullName: string;
  documentNumber: string;
  address: string;
  createdAt: number;
  updatedAt: number;
  hasPhoto: boolean;
  hasDocumentPhoto: boolean;
  hasDocumentBackPhoto: boolean;
}

export interface ClientInput {
  fullName: string;
  documentNumber: string;
  address: string;
  photo?: string | null;
  /** Front side of the identity document. */
  documentPhoto?: string | null;
  /** Back side of the identity document. */
  documentBackPhoto?: string | null;
}

export type ClientPhotoKind = 'client' | 'document' | 'document_back';

/** A short-lived hand-off to a phone: it uploads the three photos, the console polls this session. */
export interface PhotoSession {
  token: string;
  createdAt: number;
  expiresAt: number;
  clientPhoto?: string | null;
  documentPhoto?: string | null;
  documentBackPhoto?: string | null;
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
  soldAt: number;
  /** In a client history: payments received and what is still owed on this sale. */
  paid?: number;
  balance?: number;
  schedule?: Installment[];
  payments?: Payment[];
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
  imei: string;
  quantity: number;
  purchasePrice: number;
  salePrice: number;
  installments: number;
  frequency: Frequency;
}

export interface SaleInput {
  productId: number;
  quantity: number;
  unitSalePrice: number;
  installments: number;
  frequency?: Frequency;
  soldAt?: number;
  initialPayment?: number;
  initialPaid?: boolean;
  initialPaymentReference?: string;
  initialPaidAt?: number;
  clientId?: number | null;
  client?: ClientInput | null;
}

export interface PaymentInput {
  amount: number;
  installmentNumber: number;
  paidAt: number;
  reference: string;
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

export const createPhotoSession = () => apiClient.post<PhotoSession>(`${BASE}/photo-sessions`, {});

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

export const registerSale = (sale: SaleInput, storeId?: number | null) =>
  apiClient.post<Sale>(withStore(`${BASE}/sales`, storeId), sale);

export const getClientHistory = (clientId: number, storeId?: number | null) =>
  apiClient.get<ClientHistory>(withStore(`${BASE}/clients/${clientId}/history`, storeId));

export const registerPayment = (saleId: number, payment: PaymentInput, storeId?: number | null) =>
  apiClient.post<Sale>(withStore(`${BASE}/sales/${saleId}/payments`, storeId), payment);

export const getStats = (period: Period, storeId?: number | null) =>
  apiClient.get<PeriodStats>(withStore(`${BASE}/stats?period=${period}`, storeId));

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
