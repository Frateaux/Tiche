import { describe, expect, it } from "vitest";
import {
  clearDeviceRememberedKey,
  isAutoUnlockEnabled,
  loadDeviceRememberedKey,
  saveDeviceRememberedKey,
  setAutoUnlockEnabled,
} from "./deviceAutoUnlock";

describe("deviceAutoUnlock", () => {
  it("remembers and restores an API key using a non-extractable CryptoKey without storing plaintext", async () => {
    setAutoUnlockEnabled(true);
    const apiKey = "AIzaSyPersistentDeviceTestKey987654";

    await saveDeviceRememberedKey(apiKey);
    const storedRaw = globalThis.localStorage.getItem("tiche_device_session_v1") ?? "";
    expect(storedRaw).not.toBe("");
    expect(storedRaw).not.toContain(apiKey);

    const restored = await loadDeviceRememberedKey();
    expect(restored).toBe(apiKey);
  });

  it("clears the remembered session cleanly and respects auto-unlock toggle", async () => {
    const apiKey = "AIzaSyPersistentDeviceTestKey987654";
    await saveDeviceRememberedKey(apiKey);

    setAutoUnlockEnabled(false);
    expect(isAutoUnlockEnabled()).toBe(false);
    expect(await loadDeviceRememberedKey()).toBeNull();

    setAutoUnlockEnabled(true);
    await clearDeviceRememberedKey();
    expect(await loadDeviceRememberedKey()).toBeNull();
  });
});
