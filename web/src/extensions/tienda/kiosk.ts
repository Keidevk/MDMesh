import { findDeviceByImei, queueDeviceCommand, type Store } from './api';
import { formatMoney } from './money';

/**
 * Sends the sold phone (found in the MDM fleet by its IMEI) into the strict payment kiosk: no apps are allowed, all
 * system buttons are locked, the device has no on-device exit (the console unlocks it), and the screen shows the
 * company's mobile payment details and the amount the client still owes.
 */
export async function sendPaymentKiosk(
  imei: string | null | undefined,
  store: Store,
  amountDue: number,
): Promise<string> {
  const cleaned = imei?.trim();
  if (!cleaned) {
    throw new Error('Esta venta no tiene un IMEI de celular asociado.');
  }
  const device = await findDeviceByImei(cleaned);
  if (!device) {
    throw new Error(`No se encontró un dispositivo matriculado en MDM con el IMEI ${cleaned}.`);
  }
  const payload = {
    mode: 'payment',
    allowedPackages: [] as string[],
    exitMode: 'remote',
    features: {
      home: false,
      recents: false,
      notifications: false,
      systemInfo: false,
      keyguard: false,
      lockButtons: true,
      lockVolume: true,
    },
    theme: { backgroundColor: '#FFFFFF', textColor: '#0B3D91' },
    paymentCompany: store.kioskName?.trim() || 'Celluclock',
    paymentBank: store.paymentBank?.trim() || '',
    paymentPhone: store.paymentPhone?.trim() || '',
    paymentId: store.paymentId?.trim() || '',
    paymentHolder: store.paymentHolder?.trim() || '',
    paymentContactPhone: store.kioskPhone?.trim() || store.phone?.trim() || '',
    paymentAmount: formatMoney(Math.max(0, amountDue)),
  };
  await queueDeviceCommand(device.number, 'kiosk.enter', payload);
  return device.number;
}

/** Locks the screen of the sold phone (device.lock) without changing its kiosk. */
export async function lockSoldDevice(imei: string | null | undefined): Promise<string> {
  const cleaned = imei?.trim();
  if (!cleaned) {
    throw new Error('Esta venta no tiene un IMEI de celular asociado.');
  }
  const device = await findDeviceByImei(cleaned);
  if (!device) {
    throw new Error(`No se encontró un dispositivo matriculado en MDM con el IMEI ${cleaned}.`);
  }
  await queueDeviceCommand(device.number, 'device.lock');
  return device.number;
}

/** Ends the kiosk on the sold phone and gives the normal home screen back. */
export async function releaseSoldDevice(imei: string | null | undefined): Promise<string> {
  const cleaned = imei?.trim();
  if (!cleaned) {
    throw new Error('Esta venta no tiene un IMEI de celular asociado.');
  }
  const device = await findDeviceByImei(cleaned);
  if (!device) {
    throw new Error(`No se encontró un dispositivo matriculado en MDM con el IMEI ${cleaned}.`);
  }
  await queueDeviceCommand(device.number, 'kiosk.exit');
  return device.number;
}
