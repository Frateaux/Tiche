import { GoogleGenAI } from "@google/genai";
import type { HistoricalIndex } from "../engine/historicalIndex";
import type { DrawRecord, GeneratedLine } from "../engine/types";

export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";
const GEMINI_FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
];

let resolvedModelCache: string | null = null;

function isModelNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes("404") ||
    lower.includes("not_found") ||
    lower.includes("not found") ||
    lower.includes("non è più disponibile") ||
    lower.includes("no longer available")
  );
}

async function discoverAvailableGeminiModel(apiKey: string): Promise<string | null> {
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const eligible = (data.models ?? [])
      .filter(
        (m) =>
          typeof m.name === "string" &&
          m.name.includes("gemini") &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent")
      )
      .map((m) => m.name!.replace(/^models\//, ""));

    const preferred =
      eligible.find((name) => name.includes("3.5-flash-lite")) ??
      eligible.find((name) => name.includes("3.5-flash")) ??
      eligible.find((name) => name.includes("flash")) ??
      eligible[0] ??
      null;
    return preferred;
  } catch {
    return null;
  }
}

async function generateContentResilient(
  ai: GoogleGenAI,
  apiKey: string,
  contents: string,
  config: Record<string, unknown>
) {
  const candidates = Array.from(
    new Set([resolvedModelCache ?? GEMINI_DEFAULT_MODEL, ...GEMINI_FALLBACK_MODELS])
  );

  let lastErr: unknown;
  for (const model of candidates) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config,
      });
      resolvedModelCache = model;
      return response;
    } catch (err) {
      lastErr = err;
      if (!isModelNotFoundError(err)) {
        throw err;
      }
    }
  }

  const discovered = await discoverAvailableGeminiModel(apiKey);
  if (discovered && !candidates.includes(discovered)) {
    const response = await ai.models.generateContent({
      model: discovered,
      contents,
      config,
    });
    resolvedModelCache = discovered;
    return response;
  }

  throw lastErr;
}

interface RawGeminiDraw {
  dateIso?: unknown;
  dateDisplay?: unknown;
  concorso?: unknown;
  numbers?: unknown;
  jolly?: unknown;
  superStar?: unknown;
  sourceUrl?: unknown;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const dt = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().startsWith(value);
}

function isoToDisplay(dateIso: string): string {
  const [y, m, d] = dateIso.split("-");
  return `${d}/${m}/${y}`;
}

function parseBall(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isInteger(num) || num < 1 || num > 90) return null;
  return num;
}

function extractJsonBlock(text: string): unknown {
  const trimmed = text.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const start = candidate.search(/[\[{]/);
  const end = Math.max(candidate.lastIndexOf("]"), candidate.lastIndexOf("}"));
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("La risposta di Gemini non contiene un blocco JSON valido.");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

export function validateGeminiDraws(
  rawPayload: unknown,
  latestDateIso: string,
  todayIso: string
): DrawRecord[] {
  let list: RawGeminiDraw[] = [];
  if (Array.isArray(rawPayload)) {
    list = rawPayload as RawGeminiDraw[];
  } else if (rawPayload && typeof rawPayload === "object" && Array.isArray((rawPayload as Record<string, unknown>).draws)) {
    list = (rawPayload as { draws: RawGeminiDraw[] }).draws;
  }

  const byDate = new Map<string, DrawRecord>();
  for (const item of list) {
    if (!item || typeof item.dateIso !== "string") continue;
    const dateIso = item.dateIso.trim();
    if (!isValidIsoDate(dateIso)) continue;
    if (dateIso <= latestDateIso || dateIso > todayIso) continue;
    if (!Array.isArray(item.numbers) || item.numbers.length !== 6) continue;

    const nums = item.numbers.map((x) => Number(x));
    if (nums.some((n) => !Number.isInteger(n) || n < 1 || n > 90)) continue;
    const unique = Array.from(new Set(nums)).sort((a, b) => a - b);
    if (unique.length !== 6) continue;

    const jolly = parseBall(item.jolly);
    const superStar = parseBall(item.superStar);
    const concorso =
      typeof item.concorso === "string" || typeof item.concorso === "number"
        ? String(item.concorso).trim().slice(0, 32) || null
        : null;
    const sourceUrl = typeof item.sourceUrl === "string" ? item.sourceUrl.trim() : undefined;

    byDate.set(dateIso, {
      dateIso,
      dateDisplay: isoToDisplay(dateIso),
      concorso,
      numbers: unique,
      jolly,
      superStar,
      source: "gemini_search",
      sourceUrl,
    });
  }

  return Array.from(byDate.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso));
}

/**
 * Queries Gemini API with Google Search Grounding to retrieve verified SuperEnalotto draws
 * occurred strictly after latestDateIso up to today.
 */
export async function syncMissingDrawsWithGemini(
  latestDateIso: string,
  apiKey: string
): Promise<{ draws: DrawRecord[]; groundingSources: string[] }> {
  const ai = new GoogleGenAI({ apiKey });
  const todayIso = new Date().toISOString().slice(0, 10);

  const prompt = [
    `Cerca sul web le estrazioni ufficiali del SuperEnalotto italiano avvenute DOPO il ${latestDateIso} fino ad oggi (${todayIso}).`,
    `Usa solo fonti ufficiali affidabili (es. superenalotto.it, sisal.it, estrazionilotto.it, agimeg).`,
    `Restituisci ESCLUSIVAMENTE un JSON valido con questo schema esatto:`,
    `{"draws":[{"dateIso":"YYYY-MM-DD","concorso":"numero o null","numbers":[n1,n2,n3,n4,n5,n6],"jolly":numero_o_null,"superStar":numero_o_null,"sourceUrl":"url"}]}`,
    `Regole: numbers deve avere 6 interi distinti ordinati 1..90; se non ci sono estrazioni ufficiali dopo il ${latestDateIso}, restituisci {"draws":[]}. Non inventare mai numeri.`,
  ].join("\n");

  const response = await generateContentResilient(ai, apiKey, prompt, {
    tools: [{ googleSearch: {} }],
    temperature: 0,
  });

  const text = response.text ?? "";
  const parsedJson = extractJsonBlock(text);
  const draws = validateGeminiDraws(parsedJson, latestDateIso, todayIso);

  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const groundingSources = chunks
    .map((c) => c.web?.uri)
    .filter((uri): uri is string => typeof uri === "string" && uri.length > 0);

  return { draws, groundingSources: Array.from(new Set(groundingSources)) };
}

/**
 * Generates an optional Italian statistical commentary for the user's generated lines.
 */
export async function generateAiStatisticalNote(
  lines: GeneratedLine[],
  index: HistoricalIndex,
  apiKey: string
): Promise<string> {
  const ai = new GoogleGenAI({ apiKey });
  const topDelay = index.topOverdue.slice(0, 6).map((s) => `${s.number} (rit. ${s.currentDelay})`).join(", ");
  const topFreq = index.topFrequent.slice(0, 6).map((s) => `${s.number} (${s.frequency}x)`).join(", ");
  const linesText = lines
    .slice(0, 12)
    .map(
      (l, idx) =>
        `#${idx + 1}: [${l.numbers.join(", ")}]${l.superStar ? ` SS:${l.superStar}` : ""} (somma=${l.metrics.sum}, pari=${l.metrics.evenCount}, bassi=${l.metrics.lowCount})`
    )
    .join("\n");

  const prompt = [
    `Sei Tiche, analista statistico del SuperEnalotto. Commenta in italiano in modo sintetico (massimo 140 parole, tono professionale e realistico) queste sestine appena generate sull'archivio di ${index.totalDraws} concorsi (ultimo: ${index.latestDraw?.dateDisplay ?? "N/D"}).`,
    `Top frequenti: ${topFreq}`,
    `Top ritardatari: ${topDelay}`,
    `Sestine generate:`,
    linesText,
    `Ricorda brevemente che nessun filtro garantisce la vincita ma serve solo a evitare combinazioni statisticamente improbabili o affollate.`,
  ].join("\n");

  const response = await generateContentResilient(ai, apiKey, prompt, {
    temperature: 0.4,
  });

  return (response.text ?? "").trim();
}
