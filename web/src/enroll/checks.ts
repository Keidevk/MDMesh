// Checks the Enroll page runs before an admin hands a QR code to a device. A device keeps the server address from the
// code for good (only a factory reset changes it), and a Wi-Fi it can't join stops setup at the Wi-Fi step, so both
// are caught here, where they can still be fixed, rather than on the device.

import type { WifiConfig } from './provisioning';

export interface AddressProblem {
  /**
   * blocks: devices that scan this code can't enroll; caution: only some can, or later moves will hurt. Both are
   * pre-flight problems (shown amber, not red: nothing has failed yet).
   */
  severity: 'blocks' | 'caution';
  text: string;
}

function hostOf(u: URL): string {
  return u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

function isLoopback(host: string): boolean {
  return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127\./.test(host) || host === '0.0.0.0';
}

function isPrivate(host: string): boolean {
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return true;
  // Carrier-grade NAT (100.64.0.0/10), which Tailscale also uses.
  const cg = /^100\.(\d+)\./.exec(host);
  if (cg && Number(cg[1]) >= 64 && Number(cg[1]) <= 127) return true;
  const m = /^172\.(\d+)\./.exec(host);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe80:/.test(host)) return true;
  return host.endsWith('.local') || host.endsWith('.lan') || host.endsWith('.internal') || (!host.includes('.') && !host.includes(':'));
}

/**
 * What is wrong with the address a code made here gives devices: `origin` is where this console is open (the code
 * carries it), `baseUrl` the server's own setting (`base.url`, null when unknown). null when nothing is.
 */
export function addressProblem(origin: string, baseUrl: string | null): AddressProblem | null {
  let here: URL;
  try {
    here = new URL(origin);
  } catch {
    return null;
  }
  const host = hostOf(here);
  let server: URL | null = null;
  try {
    server = baseUrl && baseUrl.trim() ? new URL(baseUrl.trim()) : null;
  } catch {
    server = null;
  }
  const serverOrigin = server && server.protocol.startsWith('http') ? server.origin : null;
  const openThere = serverOrigin && serverOrigin !== here.origin ? ` Abre la consola en ${serverOrigin} y crea el código allí.` : '';

  if (isLoopback(host)) {
    return {
      severity: 'blocks',
      text: `Esta consola está abierta en ${here.origin}, a la que solo puede llegar esta computadora, así que un dispositivo que escanee este código no puede inscribirse.${openThere || ' Abre la consola en la dirección pública https:// del servidor y crea el código allí.'}`,
    };
  }
  if (here.protocol !== 'https:') {
    return {
      severity: 'blocks',
      text: `Esta consola está abierta por http://. Android 9 y versiones posteriores solo se inscriben por https://, así que la mayoría de los dispositivos que escaneen este código no podrán llegar al servidor.${openThere || ' Abre la consola en su dirección https:// y crea el código allí.'}`,
    };
  }
  if (serverOrigin && serverOrigin !== here.origin) {
    return {
      severity: 'caution',
      text: `Esta consola está abierta en ${here.origin}, pero la dirección del servidor es ${serverOrigin}. El código da a los dispositivos ${here.origin}, y lo conservan hasta un restablecimiento de fábrica.${openThere}`,
    };
  }
  if (isPrivate(host)) {
    return {
      severity: 'caution',
      text: `Los dispositivos que escaneen este código usan ${here.origin}, una dirección local: solo se inscriben en esta red y conservan esa dirección hasta un restablecimiento de fábrica.`,
    };
  }
  return null;
}

/**
 * Why Wi-Fi from this form can't go into the code, or null. A QR code with a network the device can't join stops
 * setup at the Wi-Fi step; without one, the device asks for Wi-Fi on its screen.
 */
export function wifiProblem(wifi: WifiConfig | undefined): string | null {
  if (!wifi || !wifi.ssid.trim()) return null;
  const security = wifi.security ?? (wifi.password ? 'WPA' : 'NONE');
  if (security === 'EAP') {
    return "El Wi-Fi empresarial (EAP) no se puede unir desde un código QR, así que se omite: conecta el dispositivo al Wi-Fi en su pantalla o usa aquí una red WPA o abierta.";
  }
  if (security !== 'NONE' && !wifi.password) {
    return 'Ingresa la contraseña de Wi-Fi o elige Abierta. Hasta entonces la red se omite del código y el dispositivo pide Wi-Fi en su pantalla.';
  }
  if (security === 'WPA' && wifi.password) {
    const p = wifi.password;
    const hexKey = p.length === 64 && /^[0-9a-fA-F]+$/.test(p);
    if (p.length < 8 || (p.length > 63 && !hexKey)) {
      return 'Una contraseña WPA tiene de 8 a 63 caracteres (o es una clave hexadecimal de 64 dígitos), así que el dispositivo no pudo unirse con esta. Se omite del código hasta que se corrija.';
    }
  }
  if (security === 'WEP' && wifi.password) {
    const p = wifi.password;
    const ok = p.length === 5 || p.length === 13 || ((p.length === 10 || p.length === 26) && /^[0-9a-fA-F]+$/.test(p));
    if (!ok) {
      return 'Una clave WEP tiene 5 o 13 caracteres, o 10 o 26 dígitos hexadecimales, así que el dispositivo no pudo unirse con esta. Se omite del código hasta que se corrija.';
    }
  }
  return null;
}
