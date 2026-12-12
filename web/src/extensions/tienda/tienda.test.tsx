import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderConsole, ROLES, stubApi } from '@mdmesh/console/testing';
import tienda from './index';

const stores = [
  {
    id: 1,
    name: 'Tienda Centro',
    address: 'Calle 10 # 5-20',
    phone: '3001234567',
    createdAt: 1,
    clientsCount: 1,
    productsCount: 1,
    unitsInStock: 3,
    salesCount: 1,
    revenue: 699000,
    profit: 149000,
  },
];

const products = [
  {
    id: 1,
    name: 'Galaxy A15',
    brand: 'Samsung',
    imei: '356789012345678',
    quantity: 3,
    purchasePrice: 550000,
    salePrice: 699000,
    installments: 12,
    frequency: 'monthly',
    profit: 149000,
    createdAt: 1,
  },
];

const clients = [
  {
    id: 1,
    fullName: 'Ana Pérez',
    documentNumber: '1020304050',
    address: 'Carrera 7 # 12-34',
    createdAt: 1,
    updatedAt: 1,
    hasPhoto: true,
    hasDocumentPhoto: true,
    hasDocumentBackPhoto: true,
  },
];

const sales = [
  {
    id: 1,
    productId: 1,
    productName: 'Galaxy A15',
    quantity: 1,
    unitSalePrice: 699000,
    unitPurchasePrice: 550000,
    total: 699000,
    profit: 149000,
    clientId: 1,
    clientName: 'Ana Pérez',
    documentNumber: '1020304050',
    installments: 12,
    frequency: 'monthly',
    installmentAmount: 58250,
    soldAt: 1730000000000,
  },
];

const week = { period: 'week', from: 0, to: 1, salesCount: 1, unitsSold: 1, revenue: 699000, profit: 149000 };
const biweekly = { ...week, period: 'biweekly' };
const month = { ...week, period: 'month' };

const history = {
  sales: [
    {
      ...sales[0],
      initialPayment: 100000,
      paid: 100000,
      balance: 599000,
      schedule: [
        { number: 0, dueAt: 1730000000000, amount: 100000, paid: 100000, balance: 0, status: 'paid' },
        { number: 1, dueAt: 1732592000000, amount: 58250, paid: 0, balance: 58250, status: 'overdue' },
      ],
      payments: [],
    },
  ],
  totalPurchased: 699000,
  totalPaid: 100000,
  totalDue: 599000,
};

const storeAdmins = [2];
const users = [{ id: 2, login: 'admin', name: 'Administrador' }];

function stubServer() {
  return stubApi((path, init) => {
    if (path.endsWith('/plugin/main/private/available')) return [{ identifier: 'tienda' }];
    if (path.includes('/plugins/tienda/private/photo-sessions')) {
      const session = { token: 'test-token', createdAt: 1, expiresAt: 9999999999999 };
      if (init?.method === 'POST') return session;
      return {
        ...session,
        clientPhoto: 'data:image/jpeg;base64,AAAA',
        documentPhoto: 'data:image/jpeg;base64,BBBB',
        documentBackPhoto: 'data:image/jpeg;base64,CCCC',
      };
    }
    if (path.includes('/plugins/tienda/private/stores/1/admins')) {
      return init?.method === 'PUT' ? null : storeAdmins;
    }
    if (path.includes('/private/users/all')) return users;
    if (path.includes('/plugins/tienda/private/clients/1/history')) return history;
    if (path.includes('/plugins/tienda/private/sales/1/payments')) return { ...sales[0], paid: 200000, balance: 499000 };
    if (path.includes('/plugins/tienda/private/stores')) return stores;
    if (path.includes('/plugins/tienda/private/products')) return products;
    if (path.includes('/plugins/tienda/private/clients')) return clients;
    if (path.includes('/plugins/tienda/private/sales')) return sales;
    if (path.includes('/plugins/tienda/private/stats')) {
      if (path.includes('period=biweekly')) return biweekly;
      if (path.includes('period=month')) return month;
      return week;
    }
    return null;
  });
}

describe('the tienda extension', () => {
  it('lists the stock with its prices, profit and installment plan', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/stock' });

    expect(await screen.findByText('Galaxy A15')).toBeTruthy();
    expect(await screen.findByText('$ 699.000')).toBeTruthy();
    expect(await screen.findByText('$ 149.000')).toBeTruthy();
    expect(await screen.findByText(/12 cuotas · Mensual/)).toBeTruthy();
  });

  it('filters the phones by model, brand or IMEI', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/stock?store=1' });

    expect(await screen.findByText('Galaxy A15')).toBeTruthy();
    const search = screen.getByLabelText('Buscar celulares');
    fireEvent.change(search, { target: { value: 'iPhone' } });
    expect(screen.queryByText('Galaxy A15')).toBeNull();
    expect(screen.getByText('Sin coincidencias')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'galaxy' } });
    expect(await screen.findByText('Galaxy A15')).toBeTruthy();
  });

  it('shows a client history with what was bought, paid and still owed', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/clientes?store=1' });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Historial' }));

    expect(await screen.findByText('Total comprado')).toBeTruthy();
    expect(await screen.findByText('Total pagado')).toBeTruthy();
    expect(await screen.findByText('Saldo pendiente')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ver cuotas' }));
    expect(await screen.findByRole('table', { name: 'Cronograma de cuotas' })).toBeTruthy();
    expect(screen.getByText('Cuota 1')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pagar' })).toBeTruthy();
  });

  it('assigns the administrators of one shop', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/tiendas' });

    expect(await screen.findByText('Tienda Centro')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Administradores' }));

    expect(await screen.findByText('Administrador · admin')).toBeTruthy();
    expect(await screen.findByRole('checkbox', { name: /Administrador/ })).toBeTruthy();
  });

  it('shows the sales statistics of the shop once they load', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/estadisticas' });

    expect(await screen.findByRole('heading', { name: 'Estadísticas' })).toBeTruthy();
    expect(await screen.findByText('Comparación por periodo')).toBeTruthy();
    expect(await screen.findByText('Ventas recientes')).toBeTruthy();
    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
  });

  it('lists the shops to a super-admin and offers to create one', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/tiendas' });

    expect(await screen.findByText('Tienda Centro')).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Crear tienda/ })).toBeTruthy();
  });

  it('hides the shops page from an admin', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/tiendas', user: ROLES.admin });

    expect(await screen.findByText(/don.t have access|no tienes acceso/i)).toBeTruthy();
  });

  it('lists the clients registered in the shop', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/clientes?store=1' });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    expect(await screen.findByText('1020304050')).toBeTruthy();
  });

  it('offers the camera and file upload for the client and both sides of the document', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/clientes?store=1' });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Agregar cliente/ }));

    expect(await screen.findByText('Foto del cliente')).toBeTruthy();
    expect(screen.getByText('Documento - frente')).toBeTruthy();
    expect(screen.getByText('Documento - reverso')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Tomar foto' })).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: 'Subir foto' })).toHaveLength(3);
  });

  it('creates a link for the phone to upload the photos', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/clientes?store=1' });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Agregar cliente/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vincular celular' }));

    expect(
      await screen.findByDisplayValue(/\/rest\/plugins\/tienda\/public\/capture\/test-token$/),
    ).toBeTruthy();
    // The immediate poll applies the three phone photos to the client form.
    expect(await screen.findByAltText('Foto del cliente')).toBeTruthy();
    expect(await screen.findByAltText('Frente del documento de identidad')).toBeTruthy();
    expect(await screen.findByAltText('Reverso del documento de identidad')).toBeTruthy();

    // A Docker/WSL origin can be replaced with the PC's LAN address, which the phone can reach.
    const base = screen.getByLabelText('Dirección para el celular');
    fireEvent.change(base, { target: { value: '192.168.68.100:5173' } });
    fireEvent.blur(base);
    expect(
      await screen.findByDisplayValue(
        'http://192.168.68.100:5173/rest/plugins/tienda/public/capture/test-token',
      ),
    ).toBeTruthy();
    localStorage.removeItem('tienda.phone.base');
  });

  it('hides the shops page from an admin even when it holds the manage permission', async () => {
    stubServer();
    renderConsole({
      extensions: [tienda],
      path: '/tienda/tiendas',
      user: {
        id: 98,
        login: 'store-admin',
        userRole: { id: 2, name: 'Admin', permissions: [{ name: 'plugin_tienda_manage' }] },
      },
    });

    expect(await screen.findByText(/don.t have access|no tienes acceso/i)).toBeTruthy();
  });

  it('keeps a view-only role from registering or editing clients', async () => {
    stubServer();
    renderConsole({
      extensions: [tienda],
      path: '/tienda/clientes?store=1',
      user: {
        id: 99,
        login: 'viewer',
        userRole: { id: 100, permissions: [{ name: 'plugin_tienda_view' }] },
      },
    });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ver fotos' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Agregar cliente/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Editar Ana Pérez/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Eliminar Ana Pérez/ })).toBeNull();
  });
});
