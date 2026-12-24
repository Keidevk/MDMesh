import { findDeviceByImei, queueDeviceCommand } from './api';

const AGENT_RELEASE = 'com.mdmesh.agent';
const AGENT_DEBUG = 'com.mdmesh.agent.debug';
const AGENT_PACKAGES = [AGENT_RELEASE, AGENT_DEBUG] as const;

function agentPackageFor(device: { agentPackage?: string }): string {
  const reported = device.agentPackage?.trim();
  if (reported && (AGENT_PACKAGES as readonly string[]).includes(reported)) return reported;
  return AGENT_RELEASE;
}

/**
 * Sends the sold phone (found in the MDM fleet by its IMEI) into a one-time Custom Kiosk pinned to a single app: the
 * MDMesh agent itself (release or debug build, whichever the device reports). All system buttons are locked, the
 * device has no on-device exit, and the console unblocks it with kiosk.exit.
 */
export async function blockSoldDevice(imei: string | null | undefined): Promise<string> {
  const cleaned = imei?.trim();
  if (!cleaned) {
    throw new Error('Esta venta no tiene un IMEI de celular asociado.');
  }
  const device = await findDeviceByImei(cleaned);
  if (!device) {
    throw new Error(`No se encontró un dispositivo matriculado en MDM con el IMEI ${cleaned}.`);
  }
  const reportado = device.agentPackage?.trim();
  const agentPackage = agentPackageFor(device);
  // If the server did not report the agent build, allow both so a debug build can still be pinned by the agent.
  const allowedPackages = reportado ? [agentPackage] : [...AGENT_PACKAGES];
  const payload = {
    mode: 'single',
    pinPackage: agentPackage,
    allowedPackages,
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
  };
  await queueDeviceCommand(device.number, 'kiosk.enter', payload);
  return device.imei?.trim() || device.number;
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
  return device.imei?.trim() || device.number;
}
