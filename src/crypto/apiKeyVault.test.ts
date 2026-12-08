import { describe, expect, it } from "vitest";
import {
  VaultError,
  decryptApiKey,
  encryptApiKey,
  isEncryptedVaultPayload,
} from "./apiKeyVault";

describe("apiKeyVault AES-256-GCM", () => {
  it("encrypts and decrypts a Gemini API key round-trip without exposing plaintext", async () => {
    const secretKey = "AIzaSyTestSecretKeyForTiche123456";
    const pin = "Tiche2026!";

    const payload = await encryptApiKey(secretKey, pin, { iterations: 100_000 });
    expect(isEncryptedVaultPayload(payload)).toBe(true);
    expect(JSON.stringify(payload)).not.toContain(secretKey);
    expect(JSON.stringify(payload)).not.toContain(pin);

    const decrypted = await decryptApiKey(payload, pin);
    expect(decrypted).toBe(secretKey);
  });

  it("rejects decryption with wrong PIN", async () => {
    const payload = await encryptApiKey("AIzaSyTestSecretKeyForTiche123456", "1234", {
      iterations: 100_000,
    });
    await expect(decryptApiKey(payload, "9999")).rejects.toThrowError(VaultError);
  });

  it("rejects decryption if ciphertext is tampered with", async () => {
    const payload = await encryptApiKey("AIzaSyTestSecretKeyForTiche123456", "1234", {
      iterations: 100_000,
    });
    const tampered = {
      ...payload,
      ciphertextBase64: "AAAA" + payload.ciphertextBase64.slice(4),
    };
    await expect(decryptApiKey(tampered, "1234")).rejects.toThrowError(VaultError);
  });
});
