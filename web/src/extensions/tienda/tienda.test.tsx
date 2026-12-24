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
    paymentBank: 'Banco de Venezuela',
    paymentPhone: '0414-1234567',
    paymentId: 'J-123456789',
    paymentHolder: 'Celluclock C.A.',
    kioskName: 'Celluclock',
    kioskPhone: '0424-5555555',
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
    storage: '128 GB',
    imei: '356789012345678',
    quantity: 1,
    purchasePrice: 550000,
    salePrice: 699000,
    initialPayment: 100000,
    forSale: true,
    installments: 5,
    frequency: 'monthly',
    profit: 149000,
    createdAt: 1,
    units: [
      {
        id: 11,
        productId: 1,
        imei: '356789012345678',
        status: 'available',
        createdAt: 1,
        hasImeiPhoto: true,
      },
    ],
  },
];

const clients = [
  {
    id: 1,
    fullName: 'Ana Pérez',
    documentNumber: '1020304050',
    address: 'Carrera 7 # 12-34',
    email: 'ana@correo.com',
    createdAt: 1,
    updatedAt: 1,
    hasPhoto: true,
    hasDocumentPhoto: true,
    hasDocumentBackPhoto: true,
    hasRifPhoto: true,
    totalDue: 650,
    creditActive: true,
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
    installments: 5,
    frequency: 'monthly',
    installmentAmount: 119800,
    initialPayment: 100000,
    cash: false,
    unitImei: '356789012345678',
    hasDocument: true,
    paid: 100000,
    balance: 599000,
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

function stubServer(agentPackage: string | undefined = 'com.mdmesh.agent.debug') {
  let slotKeys: string[] = [];
  return stubApi((path, init) => {
    if (path.endsWith('/plugin/main/private/available')) return [{ identifier: 'tienda' }];
    if (path.includes('/plugins/tienda/private/photo-sessions')) {
      if (init?.method === 'POST') {
        let slots: { key: string }[] = [];
        try {
          const body = JSON.parse(String(init.body ?? '{}')) as { slots?: { key: string }[] };
          slots = body.slots ?? [];
        } catch {
          slots = [];
        }
        slotKeys = slots.map((slot) => slot.key);
        return { token: 'test-token', createdAt: 1, expiresAt: 9999999999999 };
      }
      if (slotKeys.length > 0) {
        const photos: Record<string, string> = {};
        for (const key of slotKeys) photos[key] = 'data:image/jpeg;base64,DDDD';
        return {
          token: 'test-token',
          createdAt: 1,
          expiresAt: 9999999999999,
          slots: slotKeys.map((key) => ({ key, title: key })),
          photos,
        };
      }
      return {
        token: 'test-token',
        createdAt: 1,
        expiresAt: 9999999999999,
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
    if (path.includes('/plugins/tienda/private/sales/1/document')) return null;
    if (path.includes('/plugins/tienda/private/sales/1') && !path.includes('/payments')) {
      return {
        ...sales[0],
        initialPayment: 100000,
        paid: 100000,
        balance: 599000,
        references: [
          { position: 1, fullName: 'Luis Pérez', phone: '3001111111', documentNumber: '1010', relationship: 'Hermano', hasPhoto: true },
        ],
        schedule: [{ number: 0, dueAt: 1730000000000, amount: 100000, paid: 100000, balance: 0, status: 'paid' }],
      };
    }
    if (path.includes('/plugins/tienda/private/units/11')) return null;
    if (path.includes('/private/devices/search')) {
      return {
        devices: {
          items: [{ id: 1, number: 'WH-1', imei: '356789012345678', agentPackage }],
          totalItemsCount: 1,
        },
      };
    }
    if (path.includes('/private/agent/v1/devices/WH-1/commands')) return { id: 1 };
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
    expect((await screen.findAllByText('$ 149.000')).length).toBeGreaterThan(0);
    expect(await screen.findByText(/5 cuotas · Mensual/)).toBeTruthy();
    expect(await screen.findByText('Samsung · 128 GB')).toBeTruthy();
  });

  it('registers a phone with storage, IMEI photo, initial payment and the fixed installment plan', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/stock?store=1' });

    expect(await screen.findByText('Galaxy A15')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Agregar celular/ }));

    expect(await screen.findByText('Almacenamiento')).toBeTruthy();
    expect(screen.getByText('Pago inicial')).toBeTruthy();
    expect(screen.getByText('Disponible para venta')).toBeTruthy();
    expect(screen.getByText('IMEI del celular 1')).toBeTruthy();
    expect(screen.getByText('Foto del IMEI 1')).toBeTruthy();
    expect(screen.getByText('Fotos del IMEI desde el celular')).toBeTruthy();
    expect(screen.getByText('5 cuotas mensuales aparte de la inicial')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Vincular celular' }));
    expect(await screen.findByText('Tomar fotos desde el celular')).toBeTruthy();
    expect(await screen.findByAltText('Foto del IMEI 1')).toBeTruthy();
  });

  it('records a sale with three personal references, a cash option and the IMEI unit', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/stock?store=1' });

    expect(await screen.findByText('Galaxy A15')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Vender' }));

    expect(await screen.findByText('Referencia personal 1')).toBeTruthy();
    expect(screen.getByText('Referencia personal 2')).toBeTruthy();
    expect(screen.getByText('Referencia personal 3')).toBeTruthy();
    expect(screen.getByText('Copia de cédula - referencia 1')).toBeTruthy();
    expect(screen.getByText('Al contado')).toBeTruthy();
    expect(screen.getByText('En cuotas')).toBeTruthy();
    expect(screen.getByLabelText('Tipo de venta')).toBeTruthy();
    expect(screen.getByText('Fotos de la venta desde el celular')).toBeTruthy();

    fireEvent.click(screen.getByText('Cliente nuevo'));
    expect(screen.getByText('Copia de RIF')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Vincular celular' }));
    expect(await screen.findByText('Tomar fotos desde el celular')).toBeTruthy();
    expect(await screen.findByAltText('Copia de cédula de la referencia 1')).toBeTruthy();
    expect(await screen.findByAltText('Copia de cédula de la referencia 2')).toBeTruthy();
    expect(await screen.findByAltText('Copia del RIF')).toBeTruthy();
  });

  it('prefills the initial payment when selling and locks it for sellers', async () => {
    stubServer();
    renderConsole({
      extensions: [tienda],
      path: '/tienda/stock?store=1',
      user: {
        id: 98,
        login: 'seller',
        userRole: {
          id: 3,
          permissions: [{ name: 'plugin_tienda_view' }, { name: 'plugin_tienda_edit' }],
        },
      },
    });

    expect(await screen.findByText('Galaxy A15')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Vender' }));
    const initial = (await screen.findByLabelText('Pago inicial')) as HTMLInputElement;
    expect(initial.value).toBe('100000');
    expect(initial.readOnly).toBe(true);
  });

  it('lists the filtered sales page and blocks the sold device with a Custom Kiosk pinned to the MDMesh agent', async () => {
    const fetch = stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/ventas?store=1' });

    expect(await screen.findByRole('heading', { name: 'Ventas' })).toBeTruthy();
    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    expect(screen.getByText('Solo ventas con saldo pendiente')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear dispositivo' }));
    expect(await screen.findByText('Dispositivo bloqueado')).toBeTruthy();

    const post = fetch.mock.calls.find(([input, init]) => {
      const path = String(input);
      return init?.method === 'POST' && path.endsWith('/private/agent/v1/devices/WH-1/commands');
    });
    expect(post).toBeTruthy();
    const body = JSON.parse(String(post?.[1]?.body)) as { type: string; payload: string };
    expect(body.type).toBe('kiosk.enter');
    const payload = JSON.parse(body.payload) as {
      mode: string;
      pinPackage: string;
      allowedPackages: string[];
      exitMode: string;
      password?: string;
      paymentCompany?: string;
    };
    expect(payload.mode).toBe('single');
    expect(payload.pinPackage).toBe('com.mdmesh.agent.debug');
    expect(payload.allowedPackages).toEqual(['com.mdmesh.agent.debug']);
    expect(payload.exitMode).toBe('remote');
    expect(payload.paymentCompany).toBeUndefined();
  });

  it('blocks an installment sale from the client history with the MDMesh Custom Kiosk', async () => {
    const fetch = stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/clientes?store=1' });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Historial' }));
    expect(await screen.findByText('Total comprado')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear dispositivo' }));
    expect(await screen.findByText('Dispositivo bloqueado')).toBeTruthy();

    const post = fetch.mock.calls.find(([input, init]) => {
      const path = String(input);
      return init?.method === 'POST' && path.endsWith('/private/agent/v1/devices/WH-1/commands');
    });
    expect(post).toBeTruthy();
    const body = JSON.parse(String(post?.[1]?.body)) as { type: string; payload: string };
    expect(body.type).toBe('kiosk.enter');
    const payload = JSON.parse(body.payload) as { mode: string; pinPackage: string };
    expect(payload.mode).toBe('single');
    expect(payload.pinPackage).toBe('com.mdmesh.agent.debug');
  });

  it('pins the release MDMesh agent too when the device reports it', async () => {
    const fetch = stubServer('com.mdmesh.agent');
    renderConsole({ extensions: [tienda], path: '/tienda/ventas?store=1' });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear dispositivo' }));
    expect(await screen.findByText('Dispositivo bloqueado')).toBeTruthy();

    const post = fetch.mock.calls.find(
      ([input, init]) =>
        init?.method === 'POST' && String(input).endsWith('/private/agent/v1/devices/WH-1/commands'),
    );
    const payload = JSON.parse(
      (JSON.parse(String(post?.[1]?.body)) as { payload: string }).payload,
    ) as { mode: string; pinPackage: string; allowedPackages: string[] };
    expect(payload.mode).toBe('single');
    expect(payload.pinPackage).toBe('com.mdmesh.agent');
    expect(payload.allowedPackages).toEqual(['com.mdmesh.agent']);
  });

  it('deletes a registered unit from the phone editor for an admin', async () => {
    const fetch = stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/stock?store=1' });

    expect(await screen.findByText('Galaxy A15')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Galaxy A15' }));
    expect(await screen.findByText('Unidades registradas')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar unidad 356789012345678' }));
    expect(await screen.findByText('Eliminar unidad')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    expect(await screen.findByText('Unidad eliminada')).toBeTruthy();

    expect(
      fetch.mock.calls.some(
        ([input, init]) =>
          init?.method === 'DELETE' && String(input).includes('/plugins/tienda/private/units/11'),
      ),
    ).toBe(true);
  });

  it('hides unit deletion from a seller without the admin permission', async () => {
    stubServer();
    renderConsole({
      extensions: [tienda],
      path: '/tienda/stock?store=1',
      user: {
        id: 98,
        login: 'seller',
        userRole: {
          id: 3,
          permissions: [{ name: 'plugin_tienda_view' }, { name: 'plugin_tienda_edit' }],
        },
      },
    });

    expect(await screen.findByText('Galaxy A15')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Editar Galaxy A15' }));
    expect(await screen.findByText('Unidades registradas')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Eliminar unidad 356789012345678' })).toBeNull();
  });

  it('configures the mobile payment details shown on the kiosk', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/tiendas' });

    expect(await screen.findByText('Tienda Centro')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Crear tienda/ }));

    expect(await screen.findByText('Pago móvil para la pantalla kiosko')).toBeTruthy();
    expect(screen.getByText('Número de teléfono afiliado')).toBeTruthy();
    expect(screen.getByText('Nombre que muestra el kiosko')).toBeTruthy();
    expect(screen.getByText('Número de contacto de la empresa')).toBeTruthy();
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
    expect(await screen.findByText('Todas las ventas')).toBeTruthy();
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
    expect(screen.getByText('Crédito activo')).toBeTruthy();
    expect(screen.getByText('$ 650 pendiente')).toBeTruthy();
  });

  it('filters clients by pending installments and active credit', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/clientes?store=1' });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    fireEvent.click(screen.getByRole('combobox', { name: 'Estado de cuotas' }));
    fireEvent.click(await screen.findByRole('option', { name: /No deben/ }));
    expect(screen.getByText('Sin clientes para estos filtros')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
  });

  it('offers the camera and file upload for the client and both sides of the document', async () => {
    stubServer();
    renderConsole({ extensions: [tienda], path: '/tienda/clientes?store=1' });

    expect(await screen.findByText('Ana Pérez')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Agregar cliente/ }));

    expect(await screen.findByText('Foto del cliente')).toBeTruthy();
    expect(screen.getByText('Correo electrónico')).toBeTruthy();
    expect(screen.getByText('Cédula - frente')).toBeTruthy();
    expect(screen.getByText('Cédula - reverso')).toBeTruthy();
    expect(screen.getByText('Copia de RIF')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Tomar foto' })).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: 'Subir foto' })).toHaveLength(4);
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
    // The immediate poll applies the client and document phone photos, including the RIF copy.
    expect(await screen.findByAltText('Foto del cliente')).toBeTruthy();
    expect(await screen.findByAltText('Frente de la cédula')).toBeTruthy();
    expect(await screen.findByAltText('Reverso de la cédula')).toBeTruthy();
    expect(await screen.findByAltText('Copia del RIF')).toBeTruthy();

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
