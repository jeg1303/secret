/**
 * Device-native biometric unlock (Fingerprint, Face ID, Face Unlock, Windows Hello)
 * powered by the WebAuthn Platform Authenticator API.
 *
 * Works over HTTPS on:
 *  - iOS / iPadOS (Face ID / Touch ID)
 *  - Android (Fingerprint / Face Unlock)
 *  - Windows (Windows Hello Face / Fingerprint)
 *  - macOS (Touch ID)
 */

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): ArrayBuffer {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const buf = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) view[i] = raw.charCodeAt(i);
  return buf;
}

function randomChallenge(): ArrayBuffer {
  const buf = new ArrayBuffer(32);
  crypto.getRandomValues(new Uint8Array(buf));
  return buf;
}

function utf8Buffer(text: string): ArrayBuffer {
  const encoded = new TextEncoder().encode(text);
  const buf = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buf).set(encoded);
  return buf;
}

export function getBiometricLabel(): string {
  if (typeof navigator === 'undefined') return 'Fingerprint / Face ID';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod|Macintosh/i.test(ua)) return 'Face ID / Touch ID';
  if (/Android/i.test(ua)) return 'Fingerprint / Face Unlock';
  if (/Windows/i.test(ua)) return 'Windows Hello (Face / Fingerprint)';
  return 'Fingerprint / Face ID';
}

export async function isBiometricAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  if (!window.isSecureContext) return false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export interface RegisterBiometricResult {
  ok: boolean;
  credentialId?: string;
  reason?: string;
}

export interface VerifyBiometricResult {
  ok: boolean;
  reason?: string;
  unavailable?: boolean;
}

export async function registerBiometric(user: {
  _id: string;
  userId: string;
  name: string;
}): Promise<RegisterBiometricResult> {
  const available = await isBiometricAvailable();
  if (!available) {
    return {
      ok: false,
      reason: window.isSecureContext
        ? 'No fingerprint or face scanner available on this device/browser.'
        : 'Biometrics require HTTPS.',
    };
  }

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(),
        rp: {
          name: 'NIRO',
          id: window.location.hostname,
        },
        user: {
          id: utf8Buffer(user._id),
          name: user.userId || user._id,
          displayName: user.name || user.userId || 'NIRO User',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },   // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential?.rawId) {
      return { ok: false, reason: 'Could not register biometric credential.' };
    }
    return { ok: true, credentialId: toBase64Url(new Uint8Array(credential.rawId)) };
  } catch (err) {
    const name = (err as { name?: string })?.name || '';
    if (name === 'NotAllowedError') {
      return { ok: false, reason: 'Biometric prompt cancelled or denied.' };
    }
    if (name === 'SecurityError') {
      return { ok: false, reason: 'Biometrics require a secure HTTPS origin.' };
    }
    if (name === 'NotSupportedError') {
      return { ok: false, reason: 'Biometric verification is not supported on this device.' };
    }
    return { ok: false, reason: 'Failed to enable fingerprint / face unlock.' };
  }
}

export async function verifyBiometric(
  credentialId: string
): Promise<VerifyBiometricResult> {
  if (!credentialId) {
    return { ok: false, reason: 'Biometric lock is not registered on this device.', unavailable: true };
  }
  const available = await isBiometricAvailable();
  if (!available) {
    return { ok: false, reason: 'Biometric scanner unavailable on this device.', unavailable: true };
  }

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(),
        rpId: window.location.hostname,
        allowCredentials: [
          {
            id: fromBase64Url(credentialId),
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion?.rawId) {
      return { ok: false, reason: 'Verification failed.' };
    }
    const returnedId = toBase64Url(new Uint8Array(assertion.rawId));
    if (returnedId !== credentialId) {
      return { ok: false, reason: 'Unrecognized biometric credential.' };
    }
    return { ok: true };
  } catch (err) {
    const name = (err as { name?: string })?.name || '';
    if (name === 'NotAllowedError') {
      return { ok: false, reason: 'Biometric check cancelled or did not match.' };
    }
    if (name === 'InvalidStateError' || name === 'NotFoundError') {
      return { ok: false, reason: 'Biometric credential no longer found on this device.', unavailable: true };
    }
    return { ok: false, reason: 'Could not verify fingerprint / face.' };
  }
}
