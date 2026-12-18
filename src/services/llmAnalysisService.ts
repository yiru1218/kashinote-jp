import type {
  GrammarPoint,
  LlmSettings,
  LyricLine,
  LyricToken,
  RubySegment,
  SongMoodGuide,
  SongMotif,
} from "../types/song";
import { hashText } from "../utils/lrcParser";

interface RawLineAnalysis {
  index: number;
  translationZh: string;
  rubySegments?: RubySegment[];
  tokens: LyricToken[];
  grammarPoints: GrammarPoint[];
}

interface CachedLineAnalysis {
  translationZh: string;
  rubySegments?: RubySegment[];
  tokens: LyricToken[];
  grammarPoints: GrammarPoint[];
}

const CACHE_PREFIX = "kashinote:analysis-cache:";
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxRetries = 2
): Promise<Response> {
  let lastResponse: Response | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const response = await fetch(url, init);
    if (response.ok || !RETRYABLE_STATUSES.has(response.status) || attempt === maxRetries) {
      return response;
    }
    lastResponse = response;
    await delay(1500 * (attempt + 1));
  }
  return lastResponse!;
}

function formatApiError(providerLabel: string, model: string, status: number, errorBody: string): string {
  if (status === 503) {
    return `${providerLabel} 模型（${model}）目前流量尖峰、暫時無法回應（HTTP 503）。已自動重試，建議稍後再試，或至「設定」暫時切換其他模型（例如 gemini-3.5-flash-lite）。`;
  }
  if (status === 429) {
    return `${providerLabel} 請求頻率超過上限（HTTP 429）。已自動重試，請稍候數秒再試。`;
  }
  return `${providerLabel} API 呼叫失敗（HTTP ${status}）：${errorBody.slice(0, 180)}`;
}

function normalizeLyricText(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

function getLineCacheKey(normalizedText: string, settings: LlmSettings): string {
  const modelTag = settings.provider === "gemini" ? settings.geminiModel : settings.openAiModel;
  return `${CACHE_PREFIX}line:${settings.provider}:${modelTag}:${hashText(normalizedText)}`;
}

function readLineCache(key: string): CachedLineAnalysis | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedLineAnalysis;
    if (!parsed || typeof parsed.translationZh !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLineCache(key: string, data: CachedLineAnalysis): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // 超過 localStorage 容量時靜默略過
  }
}

function buildPrompt(uniqueTexts: string[]): string {
  const numbered = uniqueTexts.map((text, index) => `${index}: ${text}`).join("\n");
  return `你是一位精通日文與繁體中文（台灣）的日語教師。請分析以下日文歌詞的每一句，並嚴格回傳 JSON 陣列（不要包含 markdown 說明文字）。

每一句需包含：
- index: 對應輸入的句號整數
- translationZh: 自然的繁體中文意譯
- rubySegments: 陣列，把原文依序拆段；有漢字的區段填 { "text": "漢字", "reading": "平假名讀音" }，純假名或標點填 { "text": "..." }（拼起來必須等於原句）
- tokens: 關鍵單字陣列（略過單純標點），每項含 surface, reading, baseForm, partOfSpeech（中文詞性如名詞/動詞/形容詞/助詞/副詞）, meaningZh, jlptLevel（N5~N1，不確定可留空）
- grammarPoints: 重點文法陣列，每項含 pattern（僅寫簡短日文句型名稱，不要加括號中文註解）, explanationZh（完整文法、方言、口語縮略或語氣說明）, exampleInLine（只填該文法在原句實際出現的最小精準片段：例如「～のか」填「のか」、「～ていく」若原句為「ぼやけてく」則填「てく」、「～に暮れる」填「に暮れた」、「名詞＋で」填「顔で」，不要填整個子句或整句歌詞）

回傳格式必須是 JSON 物件：{ "lines": [ ... ] }

待分析歌詞：
${numbered}`;
}

function parseJsonText<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = fencedMatch ? fencedMatch[1].trim() : trimmed;
  return JSON.parse(jsonText) as T;
}

function extractJsonObject(rawText: string): { lines: RawLineAnalysis[] } {
  const parsed = parseJsonText<{ lines?: RawLineAnalysis[] }>(rawText);
  if (!parsed || !Array.isArray(parsed.lines)) {
    throw new Error("LLM 回傳格式缺少 lines 陣列，請重試或確認模型設定。");
  }
  return { lines: parsed.lines };
}

async function requestJsonFromGemini(prompt: string, settings: LlmSettings): Promise<string> {
  const apiKey = settings.geminiApiKey.trim();
  if (!apiKey) {
    throw new Error("尚未設定 Gemini API Key，請先至「設定」頁面填入。");
  }
  const model = settings.geminiModel.trim() || "gemini-3.8-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetchWithRetry(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    throw new Error(formatApiError("Gemini", model, response.status, errorBody || response.statusText));
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Gemini API 未回傳任何文字內容。");
  }
  return text;
}

async function requestJsonFromOpenAi(prompt: string, settings: LlmSettings): Promise<string> {
  const apiKey = settings.openAiApiKey.trim();
  if (!apiKey) {
    throw new Error("尚未設定 OpenAI 相容 API Key，請先至「設定」頁面填入。");
  }
  const baseUrl = (settings.openAiBaseUrl.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = settings.openAiModel.trim() || "gpt-4o-mini";

  const response = await fetchWithRetry(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "You respond with valid JSON only." },
        { role: "user", content: prompt },
      ],
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => "");
    throw new Error(formatApiError("LLM", model, response.status, errorBody || response.statusText));
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("LLM API 未回傳任何文字內容。");
  }
  return text;
}

async function callGemini(prompt: string, settings: LlmSettings): Promise<RawLineAnalysis[]> {
  const text = await requestJsonFromGemini(prompt, settings);
  return extractJsonObject(text).lines;
}

async function callOpenAiCompatible(prompt: string, settings: LlmSettings): Promise<RawLineAnalysis[]> {
  const text = await requestJsonFromOpenAi(prompt, settings);
  return extractJsonObject(text).lines;
}

/**
 * 依使用者的 Gemini API Key 動態取得支援 generateContent 的模型清單
 */
export async function fetchGeminiModels(apiKey: string): Promise<string[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("請先填入 Gemini API Key 再查詢可用模型。");
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmedKey)}`
  );

  if (!response.ok) {
    throw new Error(`無法取得模型清單（HTTP ${response.status}），請確認 API Key 是否正確。`);
  }

  const data = (await response.json()) as {
    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  };

  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => (m.name ?? "").replace(/^models\//, ""))
    .filter((name) => name.length > 0 && name.startsWith("gemini-"))
    .sort((a, b) => b.localeCompare(a));
}

/**
 * 檢查是否已設定目前所選 provider 的 API Key
 */
export function hasConfiguredApiKey(settings: LlmSettings): boolean {
  if (settings.provider === "gemini") {
    return Boolean(settings.geminiApiKey.trim());
  }
  return Boolean(settings.openAiApiKey.trim());
}

/**
 * 逐批分析歌詞：先對重複歌詞去重並查詢單句級本地快取，僅將未命中且不重複的句子送給 LLM
 */
export async function analyzeLyricLines(
  lines: LyricLine[],
  settings: LlmSettings,
  options?: {
    forceRefresh?: boolean;
    onProgress?: (done: number, total: number) => void;
    onPartialResult?: (partialLines: LyricLine[]) => void;
  }
): Promise<LyricLine[]> {
  if (lines.length === 0) return [];

  // 1. 依正規化文字去重，避免重複副歌多次消耗 Token
  const uniqueTexts: string[] = [];
  const seenTexts = new Set<string>();
  for (const line of lines) {
    const normalized = normalizeLyricText(line.originalText);
    if (!normalized || seenTexts.has(normalized)) continue;
    seenTexts.add(normalized);
    uniqueTexts.push(normalized);
  }

  const analysisByText = new Map<string, CachedLineAnalysis>();
  const pendingTexts: string[] = [];

  for (const text of uniqueTexts) {
    if (!options?.forceRefresh) {
      const cached = readLineCache(getLineCacheKey(text, settings));
      if (cached) {
        analysisByText.set(text, cached);
        continue;
      }
    }
    pendingTexts.push(text);
  }

  const applyMapToLines = (): LyricLine[] =>
    lines.map((line) => {
      const normalized = normalizeLyricText(line.originalText);
      const found = analysisByText.get(normalized);
      if (!found) return line;
      return {
        ...line,
        translationZh: found.translationZh || line.translationZh,
        rubySegments: found.rubySegments ?? line.rubySegments,
        tokens: found.tokens,
        grammarPoints: found.grammarPoints,
        analyzed: true,
      };
    });

  const totalUnique = uniqueTexts.length;
  let completedUnique = analysisByText.size;
  options?.onProgress?.(completedUnique, totalUnique);
  if (completedUnique > 0) {
    options?.onPartialResult?.(applyMapToLines());
  }

  // 2. 僅將尚未快取的唯一句子分批（每批最多 12 句）送給 LLM，每批完成立即回寫
  const chunkSize = 12;
  for (let start = 0; start < pendingTexts.length; start += chunkSize) {
    const chunk = pendingTexts.slice(start, start + chunkSize);
    const prompt = buildPrompt(chunk);
    const rawChunk =
      settings.provider === "gemini"
        ? await callGemini(prompt, settings)
        : await callOpenAiCompatible(prompt, settings);

    for (const item of rawChunk) {
      const targetText = chunk[item.index];
      if (!targetText) continue;
      const entry: CachedLineAnalysis = {
        translationZh: item.translationZh ?? "",
        rubySegments: Array.isArray(item.rubySegments) ? item.rubySegments : undefined,
        tokens: Array.isArray(item.tokens) ? item.tokens : [],
        grammarPoints: Array.isArray(item.grammarPoints) ? item.grammarPoints : [],
      };
      analysisByText.set(targetText, entry);
      writeLineCache(getLineCacheKey(targetText, settings), entry);
    }

    completedUnique = Math.min(completedUnique + chunk.length, totalUnique);
    options?.onProgress?.(completedUnique, totalUnique);
    options?.onPartialResult?.(applyMapToLines());
  }

  // 3. 將最終結果回填至所有對應歌詞列（含重複出現的句子）
  return applyMapToLines();
}

/**
 * 針對整首日文歌詞生成意境、敘事視角、日文語氣特色與關鍵意象導讀
 */
export async function analyzeSongMoodGuide(
  songTitle: string,
  artist: string,
  lines: LyricLine[],
  settings: LlmSettings
): Promise<SongMoodGuide> {
  const uniqueLyrics: string[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const normalized = normalizeLyricText(line.originalText);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    uniqueLyrics.push(normalized);
    if (uniqueLyrics.length >= 60) break;
  }

  if (uniqueLyrics.length === 0) {
    throw new Error("此歌曲尚無歌詞內容，無法生成意境導讀。");
  }

  const prompt = `你是一位精通日文歌詞賞析與日語語感教學的老師。請閱讀以下日文歌詞，以繁體中文（台灣）撰寫精煉且有深度的曲目意境導讀，並嚴格回傳 JSON 物件（不要包含 markdown 說明文字）。

歌曲：${songTitle}
歌手：${artist}

請回傳以下 JSON 結構：
{
  "moodTags": ["2到4個簡短氛圍標籤，每個2到5字，例如：反諷浪漫、都會夜景、第一人稱獨白"],
  "themeZh": "2到3句精煉說明這首歌的核心主題、敘事視角與情感張力",
  "toneStyleZh": "2句說明日文語氣與用詞特色（例如自稱詞、口語縮略、助詞省略、詩意反諷等，幫助學習者理解語感）",
  "keyMotifs": [
    { "term": "歌詞中出現的日文關鍵意象詞（最多3個）", "meaningZh": "簡短一句說明在歌中的象徵意涵" }
  ]
}

歌詞內容：
${uniqueLyrics.join("\n")}`;

  const rawText =
    settings.provider === "gemini"
      ? await requestJsonFromGemini(prompt, settings)
      : await requestJsonFromOpenAi(prompt, settings);

  const parsed = parseJsonText<{
    moodTags?: unknown;
    themeZh?: unknown;
    toneStyleZh?: unknown;
    keyMotifs?: unknown;
  }>(rawText);

  const moodTags = Array.isArray(parsed.moodTags)
    ? parsed.moodTags.filter((t): t is string => typeof t === "string" && t.trim().length > 0).slice(0, 4)
    : [];

  const keyMotifs: SongMotif[] = Array.isArray(parsed.keyMotifs)
    ? parsed.keyMotifs
        .filter(
          (item): item is SongMotif =>
            Boolean(item) &&
            typeof (item as SongMotif).term === "string" &&
            typeof (item as SongMotif).meaningZh === "string"
        )
        .slice(0, 3)
    : [];

  const themeZh = typeof parsed.themeZh === "string" ? parsed.themeZh.trim() : "";
  const toneStyleZh = typeof parsed.toneStyleZh === "string" ? parsed.toneStyleZh.trim() : "";

  if (!themeZh && !toneStyleZh) {
    throw new Error("LLM 未回傳完整的意境導讀內容，請再試一次。");
  }

  return {
    moodTags,
    themeZh,
    toneStyleZh,
    keyMotifs,
    generatedAt: new Date().toISOString(),
  };
}
