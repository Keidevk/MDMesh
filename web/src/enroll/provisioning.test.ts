import { describe, expect, it } from 'vitest';
import { buildProvisioningPayload } from './provisioning';

describe('buildProvisioningPayload', () => {
  const payload = (token: string, wifi?: Parameters<typeof buildProvisioningPayload>[1]) =>
    JSON.parse(buildProvisioningPayload(token, wifi)) as Record<string, unknown>;

  it('embeds the enrollment token and server URL in the admin extras bundle', () => {
    const p = payload('enroll-token-1');
    const extras = p['android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE'] as Record<string, string>;

    expect(extras).toEqual({
      'com.mdmesh.ENROLL_TOKEN': 'enroll-token-1',
      'com.mdmesh.SERVER_URL': window.location.origin,
    });
    expect(p['android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME']).toBe(
      'com.mdmesh.agent.debug/com.mdmesh.agent.admin.AdminReceiver',
    );
    expect(p['android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM']).toBe(
      'YMEWhg_-ydciRFgtdOZbQ-W_aPPz7orHKuqfn13Ujaw',
    );
    expect(p['android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION']).toBe(
      `${window.location.origin}/files/agent.apk`,
    );
    expect(p['android.app.extra.PROVISIONING_SKIP_ENCRYPTION']).toBe(true);
    expect(p['android.app.extra.PROVISIONING_LEAVE_ALL_SYSTEM_APPS_ENABLED']).toBe(true);
  });

  it('adds Wi-Fi only when the network is joinable', () => {
    const withWifi = payload('tok', { ssid: 'Office', password: 'correct horse', security: 'WPA' });
    expect(withWifi['android.app.extra.PROVISIONING_WIFI_SSID']).toBe('Office');
    expect(withWifi['android.app.extra.PROVISIONING_WIFI_SECURITY_TYPE']).toBe('WPA');
    expect(withWifi['android.app.extra.PROVISIONING_WIFI_PASSWORD']).toBe('correct horse');

    const open = payload('tok', { ssid: 'Guest', security: 'NONE' });
    expect(open['android.app.extra.PROVISIONING_WIFI_SECURITY_TYPE']).toBe('NONE');
    expect(open['android.app.extra.PROVISIONING_WIFI_PASSWORD']).toBeUndefined();

    const invalid = payload('tok', { ssid: 'Office', password: 'short', security: 'WPA' });
    expect(invalid['android.app.extra.PROVISIONING_WIFI_SSID']).toBeUndefined();
  });
});
