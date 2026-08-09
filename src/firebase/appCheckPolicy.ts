export interface AppCheckPolicyInput {
  enabled: boolean;
  siteKey: string;
  firebaseReady: boolean;
  emulators: boolean;
  mode: string;
  protocol: string;
  hostname: string;
}

function isLocalHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === 'localhost'
    || normalized === '127.0.0.1'
    || normalized === '::1'
    || normalized === '[::1]'
    || normalized.endsWith('.localhost');
}

/** App Check включается только явным production-флагом на настоящем HTTPS-хосте. */
export function shouldEnableAppCheck(input: AppCheckPolicyInput): boolean {
  return input.enabled
    && input.siteKey.trim() !== ''
    && input.firebaseReady
    && !input.emulators
    && input.mode !== 'test'
    && input.protocol === 'https:'
    && !isLocalHostname(input.hostname);
}
