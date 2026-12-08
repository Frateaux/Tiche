export interface EncryptedVaultPayload {
  ciphertextBase64: string;
  saltBase64: string;
  ivBase64: string;
  iterations: number;
  version: 1;
  updatedAt: string;
}

export interface EncryptOptions {
  iterations?: number;
}

export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
const MIN_PBKDF2_ITERATIONS = 100_000;
const SALT_LENGTH_BYTES = 16;
const IV_LENGTH_BYTES = 12;

export class VaultError extends Error {
  readonly code: "INVALID_INPUT" | "WRONG_PIN_OR_CORRUPTED" | "UNSUPPORTED_CRYPTO";

  constructor(code: VaultError["code"], message: string) {
    super(message);
    this.name = "VaultError";
    this.code = code;
  }
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new VaultError(
      "UNSUPPORTED_CRYPTO",
      "Web Crypto API non disponibile in questo browser/contesto (richiede HTTPS o localhost)."
    );
  }
  return subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
  usages: KeyUsage[]
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    {
      name: "AES-GCM",
      length: 256,
    },
    false,
    usages
  );
}

/**
 * Encrypts a Gemini API key client-side using PBKDF2-SHA256 + AES-256-GCM.
 * The returned payload contains zero plaintext secret material.
 */
export async function encryptApiKey(
  plainApiKey: string,
  passphrase: string,
  options: EncryptOptions = {}
): Promise<EncryptedVaultPayload> {
  const cleanKey = plainApiKey.trim();
  const cleanPin = passphrase.trim();
  if (cleanKey.length < 10) {
    throw new VaultError("INVALID_INPUT", "La chiave API Gemini inserita non sembra valida.");
  }
  if (cleanPin.length < 4) {
    throw new VaultError("INVALID_INPUT", "Il PIN o passphrase di sblocco deve avere almeno 4 caratteri.");
  }

  const iterations = options.iterations ?? DEFAULT_PBKDF2_ITERATIONS;
  if (!Number.isInteger(iterations) || iterations < MIN_PBKDF2_ITERATIONS) {
    throw new VaultError("INVALID_INPUT", "Numero di iterazioni PBKDF2 non valido.");
  }

  const subtle = getSubtleCrypto();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));
  const aesKey = await deriveAesGcmKey(cleanPin, salt, iterations, ["encrypt"]);

  const encoded = new TextEncoder().encode(cleanKey);
  const cipherBuffer = await subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv as BufferSource,
    },
    aesKey,
    encoded
  );

  return {
    ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    iterations,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Decrypts a stored AES-256-GCM Gemini vault payload into volatile memory only.
 */
export async function decryptApiKey(
  payload: EncryptedVaultPayload,
  passphrase: string
): Promise<string> {
  const cleanPin = passphrase.trim();
  if (!cleanPin) {
    throw new VaultError("INVALID_INPUT", "Inserisci il PIN o passphrase per sbloccare il Vault.");
  }
  if (!payload || payload.version !== 1 || !payload.ciphertextBase64 || !payload.saltBase64 || !payload.ivBase64) {
    throw new VaultError("WRONG_PIN_OR_CORRUPTED", "Payload cifrato non valido o corrotto.");
  }

  const subtle = getSubtleCrypto();
  try {
    const salt = base64ToBytes(payload.saltBase64);
    const iv = base64ToBytes(payload.ivBase64);
    const ciphertext = base64ToBytes(payload.ciphertextBase64);
    const aesKey = await deriveAesGcmKey(cleanPin, salt, payload.iterations, ["decrypt"]);

    const decrypted = await subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv as BufferSource,
      },
      aesKey,
      ciphertext as BufferSource
    );

    const keyText = new TextDecoder().decode(decrypted).trim();
    if (!keyText) {
      throw new VaultError("WRONG_PIN_OR_CORRUPTED", "Chiave decifrata vuota.");
    }
    return keyText;
  } catch (err) {
    if (err instanceof VaultError) {
      throw err;
    }
    throw new VaultError("WRONG_PIN_OR_CORRUPTED", "PIN errato o payload cifrato alterato.");
  }
}

export function isEncryptedVaultPayload(value: unknown): value is EncryptedVaultPayload {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate.version === 1 &&
    typeof candidate.ciphertextBase64 === "string" &&
    typeof candidate.saltBase64 === "string" &&
    typeof candidate.ivBase64 === "string" &&
    typeof candidate.iterations === "number" &&
    !("apiKey" in candidate) &&
    !("plainApiKey" in candidate)
  );
}
