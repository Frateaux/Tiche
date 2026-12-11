import type { ArchiveSnapshotFile, DrawRecord } from "../engine/types";
import { getLocalDrawsDelta, saveLocalDrawsDelta } from "./localDb";

function toIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * SuperEnalotto draws run on Tuesday(2), Thursday(4), Friday(5), Saturday(6) at ~20:00 CET.
 * Returns true if there is likely at least one newer draw than latestDateIso.
 */
export function checkIsSyncRecommended(latestDateIso: string | null, now = new Date()): boolean {
  if (!latestDateIso) return true;
  const latest = new Date(`${latestDateIso}T12:00:00`);
  if (Number.isNaN(latest.getTime())) return true;

  const cursor = new Date(latest);
  cursor.setDate(cursor.getDate() + 1);
  const todayIso = toIsoDateLocal(now);

  while (toIsoDateLocal(cursor) <= todayIso) {
    const dow = cursor.getDay();
    const isDrawDay = dow === 2 || dow === 4 || dow === 5 || dow === 6;
    if (isDrawDay) {
      const cursorIso = toIsoDateLocal(cursor);
      if (cursorIso < todayIso) {
        return true;
      }
      // Today is a draw day: suggest sync after 20:15 local time
      const minutesNow = now.getHours() * 60 + now.getMinutes();
      if (minutesNow >= 20 * 60 + 15) {
        return true;
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return false;
}

export function mergeDrawLists(...lists: DrawRecord[][]): DrawRecord[] {
  const byDate = new Map<string, DrawRecord>();
  for (const list of lists) {
    for (const draw of list) {
      if (!draw || !draw.dateIso || !Array.isArray(draw.numbers) || draw.numbers.length !== 6) {
        continue;
      }
      const existing = byDate.get(draw.dateIso);
      if (!existing || existing.source === "snapshot") {
        byDate.set(draw.dateIso, {
          ...draw,
          numbers: [...draw.numbers].sort((a, b) => a - b),
        });
      }
    }
  }
  return Array.from(byDate.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso));
}

export async function loadInitialArchive(
  cloudDeltaLoader?: (afterDateIso: string) => Promise<DrawRecord[]>
): Promise<{
  draws: DrawRecord[];
  snapshotLatestDateIso: string | null;
  cloudDeltaCount: number;
}> {
  let snapshotDraws: DrawRecord[] = [];
  let snapshotLatestDateIso: string | null = null;

  try {
    const baseUrl = import.meta.env.BASE_URL || "./";
    const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
    const resp = await fetch(`${normalizedBase}data/historical_draws.json`);
    if (resp.ok) {
      const json = (await resp.json()) as ArchiveSnapshotFile;
      snapshotDraws = json.draws ?? [];
      snapshotLatestDateIso = json.latestDateIso ?? snapshotDraws[0]?.dateIso ?? null;
    }
  } catch {
    // Offline fallback relies on IndexedDB delta + PWA precache
  }

  const localDelta = await getLocalDrawsDelta();
  let cloudDelta: DrawRecord[] = [];
  if (cloudDeltaLoader && snapshotLatestDateIso) {
    try {
      cloudDelta = await cloudDeltaLoader(snapshotLatestDateIso);
      if (cloudDelta.length > 0) {
        await saveLocalDrawsDelta(cloudDelta);
      }
    } catch {
      // Cloud optional if offline or unauthenticated
    }
  }

  const draws = mergeDrawLists(snapshotDraws, localDelta, cloudDelta);
  return {
    draws,
    snapshotLatestDateIso,
    cloudDeltaCount: cloudDelta.length,
  };
}

export const GITHUB_AGENT_ACTIONS_URL =
  "https://github.com/Frateaux/Tiche/actions/workflows/sync-draws.yml";

const GITHUB_SNAPSHOT_URL =
  "https://raw.githubusercontent.com/Frateaux/Tiche/main/public/data/historical_draws.json";

/**
 * Fetches latest draws committed to the public GitHub repository (zero API quota cost).
 */
export async function fetchRemoteGitHubArchiveDraws(afterDateIso: string): Promise<DrawRecord[]> {
  try {
    const resp = await fetch(`${GITHUB_SNAPSHOT_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) return [];
    const json = (await resp.json()) as ArchiveSnapshotFile;
    if (!Array.isArray(json.draws)) return [];
    return json.draws.filter(
      (d) =>
        d &&
        typeof d.dateIso === "string" &&
        d.dateIso > afterDateIso &&
        Array.isArray(d.numbers) &&
        d.numbers.length === 6
    );
  } catch {
    return [];
  }
}
