import type { LineAnalysisPatch } from "../store/useLearningStore";
import type {
  GrammarPoint,
  LlmSettings,
  LyricLine,
  LyricToken,
  RubySegment,
  SongMoodGuide,
  SongMotif,
} from "../types/song";
import { enrichRubySegmentsWithTokens, normalizeRubySegments } from "../utils/annotateSentence";
import { hashText } from "../utils/lrcParser";

interface RawLineAnalysis {
  index: number;
  translationZh?: unknown;
  rubySegments?: unknown;
  tokens?: unknown;
  grammarPoints?: unknown;
}

interface CachedLineAnalysis {
  sourceText?: string;
  cachedAt?: number;
  translationZh: string;
  rubySegments?: RubySegment[];
  tokens: LyricToken[];
  grammarPoints: GrammarPoint[];
}

const CACHE_PREFIX = "kashinote:analysis-cache:";
const MAX_LINE_CACHE_ENTRIES = 500;
const REQUEST_TIMEOUT_MS = 60000;
const MODEL_LIST_TIMEOUT_MS = 15000;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timerId);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timerId = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  let timedOut = false;
  const timeoutId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new Error(`請求逾時（超過 ${Math.round(timeoutMs / 1000)} 秒），請稍後再試。`);
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  options?: { maxRetries?: number; timeoutMs?: number; signal?: AbortSignal }
): Promise<Response> {
  const maxRetries = options?.maxRetries ?? 2;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const signal = options?.signal;

  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetchWithTimeout(url, init, timeoutMs, signal);
      if (response.ok || !RETRYABLE_STATUSES.has(response.status) || attempt === maxRetries) {
        return response;
      }
      lastResponse = response;
      await delay(1500 * (attempt + 1), signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      lastError = error;
      if (attempt === maxRetries) throw error;
      await delay(1500 * (attempt + 1), signal);
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError instanceof Error ? lastError : new Error("LLM 請求失敗。");
}

function validateOpenAiBaseUrl(rawBaseUrl: string): string {
  const normalized = (rawBaseUrl.trim() || "https://api.openai.com/v1").replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error("OpenAI 相容 API 的 Base URL 格式不正確，請檢查設定。");
  }

  const isLocalHost =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "[::1]";

  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalHost)) {
    throw new Error(
      "基於安全考量，非本機的 OpenAI 相容端點必須使用 https:// 協定（本機 Ollama 可使用 http://localhost）。"
    );
  }

  return normalized;
}

function formatApiError(providerLabel: string, model: string, status: number, errorBody: string): string {
  if (status === 503) {
    return `${providerLabel} 模型（${model}）目前流量尖峰、暫時無法回應（HTTP 503）。已自動重試，建議稍後再試，或至「設定」暫時切換其他可用模型。`;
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

function sanitizeRubySegments(raw: unknown): RubySegment[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleaned: RubySegment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.text !== "string" || obj.text.length === 0) continue;
    const reading =
      typeof obj.reading === "string" && obj.reading.trim().length > 0
        ? obj.reading.trim()
        : undefined;
    cleaned.push(reading ? { text: obj.text, reading } : { text: obj.text });
  }
  const normalized = normalizeRubySegments(cleaned);
  return normalized.length > 0 ? normalized : undefined;
}

function sanitizeTokens(raw: unknown): LyricToken[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: LyricToken[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const surface = typeof obj.surface === "string" ? obj.surface.trim() : "";
    if (!surface) continue;
    const reading = typeof obj.reading === "string" ? obj.reading.trim() : "";
    const baseForm =
      typeof obj.baseForm === "string" && obj.baseForm.trim() ? obj.baseForm.trim() : surface;
    const partOfSpeech = typeof obj.partOfSpeech === "string" ? obj.partOfSpeech.trim() : "詞彙";
    const meaningZh = typeof obj.meaningZh === "string" ? obj.meaningZh.trim() : "";
    const jlptRaw = typeof obj.jlptLevel === "string" ? obj.jlptLevel.trim().toUpperCase() : "";
    const jlptLevel = /^N[1-5]$/.test(jlptRaw) ? jlptRaw : undefined;

    cleaned.push({
      surface,
      reading,
      baseForm,
      partOfSpeech,
      meaningZh,
      jlptLevel,
    });
  }
  return cleaned;
}

function sanitizeGrammarPoints(raw: unknown): GrammarPoint[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: GrammarPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const pattern = typeof obj.pattern === "string" ? obj.pattern.trim() : "";
    const explanationZh = typeof obj.explanationZh === "string" ? obj.explanationZh.trim() : "";
    if (!pattern || !explanationZh) continue;
    const exampleInLine =
      typeof obj.exampleInLine === "string" && obj.exampleInLine.trim()
        ? obj.exampleInLine.trim()
        : undefined;

    cleaned.push({
      pattern,
      explanationZh,
      exampleInLine,
    });
  }
  return cleaned;
}

function readLineCache(key: string, expectedText: string): CachedLineAnalysis | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedLineAnalysis;
    if (!parsed || typeof parsed.translationZh !== "string") return null;
    // 若快取存有原文，核對避免 32-bit hash 碰撞
    if (parsed.sourceText !== undefined && parsed.sourceText !== expectedText) {
      return null;
    }
    const tokens = sanitizeTokens(parsed.tokens);
    const enrichedRuby = enrichRubySegmentsWithTokens(
      expectedText,
      sanitizeRubySegments(parsed.rubySegments),
      tokens
    );
    return {
      sourceText: expectedText,
      cachedAt: parsed.cachedAt,
      translationZh: parsed.translationZh,
      rubySegments: enrichedRuby.length > 0 ? enrichedRuby : undefined,
      tokens,
      grammarPoints: sanitizeGrammarPoints(parsed.grammarPoints),
    };
  } catch {
    return null;
  }
}

function pruneLineCacheIfNeeded(): void {
  try {
    const entries: Array<{ key: string; cachedAt: number }> = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(CACHE_PREFIX)) continue;
      let cachedAt = 0;
      try {
        const parsed = JSON.parse(localStorage.getItem(key) ?? "") as { cachedAt?: number };
        if (typeof parsed?.cachedAt === "number") cachedAt = parsed.cachedAt;
      } catch {
        // 損毀資料排在最前優先清除
      }
      entries.push({ key, cachedAt });
    }

    if (entries.length < MAX_LINE_CACHE_ENTRIES) return;
    entries.sort((a, b) => a.cachedAt - b.cachedAt);
    const removeCount = entries.length - Math.floor(MAX_LINE_CACHE_ENTRIES * 0.85);
    for (let i = 0; i < removeCount; i += 1) {
      localStorage.removeItem(entries[i].key);
    }
  } catch {
    // 忽略儲存空間讀取異常
  }
}

function writeLineCache(key: string, data: CachedLineAnalysis): void {
  const payload = JSON.stringify({ ...data, cachedAt: Date.now() });
  try {
    localStorage.setItem(key, payload);
  } catch {
    // 若配額不足，先淘汰舊快取再嘗試寫入一次
    pruneLineCacheIfNeeded();
    try {
      localStorage.setItem(key, payload);
    } catch {
      // 仍超過配額時靜默略過，不影響主要 store 存檔
    }
  }
}

interface LlmPromptPayload {
  systemInstruction: string;
  userPrompt: string;
  geminiResponseSchema?: Record<string, unknown>;
  openAiJsonSchema?: {
    name: string;
    strict: boolean;
    schema: Record<string, unknown>;
  };
}

export interface SongAnalysisContext {
  title?: string;
  artist?: string;
}

const LINE_ANALYSIS_SYSTEM_PROMPT = `你是一位精通日文與繁體中文（台灣）的日語教師。請分析使用者提供的日文歌詞，並嚴格回傳符合規範的 JSON 物件（不要包含 markdown 或任何額外說明文字）。

回傳格式必須為：{ "lines": [ ... ] }

規則：
1. lines 陣列長度與 index（從 0 開始的整數）必須完整對應「待分析歌詞」中的每一句，不可遺漏、重複或合併句子；若提供「歌曲資訊」或「前文語境」，僅供人稱、語氣與讀音判斷參考，切勿將其輸出至 lines 中。
2. translationZh：自然流暢的繁體中文（台灣）意譯（純英文或外語句亦提供自然中譯；若原句為片假名音譯的英文短句，例如「アイムアルーザー」，請在中譯後以括號附註原文英文，如「我是個失敗者（I'm a loser）」）。
3. rubySegments：依序將原句完整拆段，所有 text 依序拼接必須完全等於原句（含空白與標點）。
   - 句中「每一個」出現的漢字（包含簡單常見漢字如 君、人、生、私、夜、耐）都必須獨立拆出並填寫平假名 reading，絕不可遺漏任何一個漢字。
   - 僅對漢字或熟字訓（如「今日」→「きょう」）填 { "text": "漢字", "reading": "平假名讀音" }；凡是有填 reading 的區段，text 開頭與結尾都不可夾帶平假名（不可輸出「き飽」「飽き」這類混雜區段），平假名一律獨立成段且不填 reading。
   - 送假名請拆分出來不要與漢字合併（例：「食べる」→ { "text": "食", "reading": "た" }、{ "text": "べる" }；「耐えられる」→ { "text": "耐", "reading": "た" }、{ "text": "えられる" }）。
   - 詞彙中間夾雜平假名或為疊詞時（如「振り返る」、「引っ張って」、「飽き飽き」），請依個別漢字拆段，勿將中間假名合併標音，也不可只寫一半讀音（例：「振り返る」→「振(ふ)」「り」「返(かえ)」「る」；「飽き飽き」→「飽(あ)」「き」「飽(あ)」「き」）。
   - 空白與標點符號請獨立成段（不填 reading），切勿與漢字合併在同一段（例：「 摩天楼」須拆為「 」與「摩天楼(まてんろう)」）。
   - 純平假名、片假名、英文、數字與標點只填 { "text": "..." }，不要填 reading（或設為 null）。
4. tokens：按原句出現順序抽取關鍵單字陣列（略過純標點；僅限純拉丁字母外語句或純無意義吟唱／擬聲詞句如「La la la」可回傳 []）。
   - 片假名外來語與片假名音譯英文（如「アイムアルーザー」、「ルーザー」、「メロディー」）必須收錄為 token，不可略過；其 partOfSpeech 可填「外來語」，並在 meaningZh 附註對應的原文英文（例：「失敗者（loser）」、「我是個失敗者（I'm a loser）」）。
   - 收錄粒度：以實詞（名詞、動詞、い形容詞、な形容詞、副詞、代名詞、感動詞、慣用語、外來語）為主；單字助詞或接續詞僅在具特殊語氣或學習價值時收錄，避免重複拆解基礎助詞（如一般格助詞 の／に／を／が／は）。
   - surface：原句中實際出現的逐字連續子字串（保留原本活用形，不可改寫或補字）。
   - reading：surface 的平假名讀音。
   - baseForm：辭書形（原形）；無活用詞與 surface 相同。
   - partOfSpeech：簡短中文詞性（名詞、い形容詞、な形容詞、副詞、助詞、助動詞、接續詞、代名詞、感動詞、慣用語、外來語）；**若為動詞，請標示動詞分類與自／他動詞**（如：五段自動詞、五段他動詞、一段自動詞、一段他動詞、サ變動詞、カ變動詞；若自他兩用則寫五段動詞／一段動詞）。
   - meaningZh：依本句語境的簡明繁體中文（台灣）釋義；**若為動詞且在句中有活用變化（非辭書形），請於釋義後以括號附註本句活用形**（如：て形、た形、ない形、ます形、可能形、受身形、使役形、命令形、意志形、條件形、口語縮略；例：「忍受、承受（可能形）」、「回頭看、回顧（て形）」）。
   - jlptLevel：N5～N1，不確定請留空字串 ""。
5. grammarPoints：每句擷取 0～3 個重點文法陣列（若無明顯文法重點或為純外語／極短嘆詞，請直接回傳 []，勿勉強湊數）。
   - pattern：僅寫簡短日文句型名稱，不要加括號中文註解。
   - explanationZh：以繁體中文（台灣）完整說明文法、方言、口語縮略或語氣用法。
   - exampleInLine：必須是原句中實際出現的逐字連續子字串，只取該文法對應的最小精準片段（例：「～のか」填「のか」、「～ていく」若原句為「ぼやけてく」填「てく」、「～に暮れる」填「に暮れた」、「名詞＋で」填「顔で」），不要填整個子句或整句歌詞，也不可自行還原省略字。

輸出範例（輸入「0: 振り返ってく夜に」）：
{
  "lines": [
    {
      "index": 0,
      "translationZh": "在逐漸回望的夜裡",
      "rubySegments": [
        { "text": "振", "reading": "ふ" },
        { "text": "り" },
        { "text": "返", "reading": "かえ" },
        { "text": "ってく" },
        { "text": "夜", "reading": "よる" },
        { "text": "に" }
      ],
      "tokens": [
        {
          "surface": "振り返って",
          "reading": "ふりかえって",
          "baseForm": "振り返る",
          "partOfSpeech": "五段他動詞",
          "meaningZh": "回頭看、回顧（て形）",
          "jlptLevel": "N3"
        },
        {
          "surface": "夜",
          "reading": "よる",
          "baseForm": "夜",
          "partOfSpeech": "名詞",
          "meaningZh": "夜晚",
          "jlptLevel": "N5"
        }
      ],
      "grammarPoints": [
        {
          "pattern": "～ていく",
          "explanationZh": "「～ていく」的口語縮略形「～てく」，表示動作或狀態隨時間持續發展下去。",
          "exampleInLine": "ってく"
        }
      ]
    }
  ]
}`;

const LINE_ANALYSIS_GEMINI_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  required: ["lines"],
  properties: {
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["index", "translationZh", "rubySegments", "tokens", "grammarPoints"],
        properties: {
          index: { type: "INTEGER" },
          translationZh: { type: "STRING" },
          rubySegments: {
            type: "ARRAY",
            description: "依序完整拆分原句；句中每一個漢字都必須拆出並附上平假名 reading，不可遺漏",
            items: {
              type: "OBJECT",
              required: ["text"],
              properties: {
                text: { type: "STRING" },
                reading: {
                  type: "STRING",
                  description: "當 text 包含漢字時必填平假名讀音；純假名或標點省略",
                },
              },
            },
          },
          tokens: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              required: ["surface", "reading", "baseForm", "partOfSpeech", "meaningZh", "jlptLevel"],
              properties: {
                surface: { type: "STRING" },
                reading: { type: "STRING" },
                baseForm: { type: "STRING" },
                partOfSpeech: { type: "STRING" },
                meaningZh: { type: "STRING" },
                jlptLevel: { type: "STRING" },
              },
            },
          },
          grammarPoints: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              required: ["pattern", "explanationZh"],
              properties: {
                pattern: { type: "STRING" },
                explanationZh: { type: "STRING" },
                exampleInLine: { type: "STRING" },
              },
            },
          },
        },
      },
    },
  },
};

const LINE_ANALYSIS_OPENAI_SCHEMA = {
  name: "lyric_line_analysis",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["lines"],
    properties: {
      lines: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["index", "translationZh", "rubySegments", "tokens", "grammarPoints"],
          properties: {
            index: { type: "integer" },
            translationZh: { type: "string" },
            rubySegments: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["text", "reading"],
                properties: {
                  text: { type: "string" },
                  reading: { type: ["string", "null"] },
                },
              },
            },
            tokens: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["surface", "reading", "baseForm", "partOfSpeech", "meaningZh", "jlptLevel"],
                properties: {
                  surface: { type: "string" },
                  reading: { type: "string" },
                  baseForm: { type: "string" },
                  partOfSpeech: { type: "string" },
                  meaningZh: { type: "string" },
                  jlptLevel: { type: "string" },
                },
              },
            },
            grammarPoints: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["pattern", "explanationZh", "exampleInLine"],
                properties: {
                  pattern: { type: "string" },
                  explanationZh: { type: "string" },
                  exampleInLine: { type: ["string", "null"] },
                },
              },
            },
          },
        },
      },
    },
  },
};

const MOOD_GUIDE_SYSTEM_PROMPT = `你是一位精通日文歌詞賞析與日語語感教學的老師。請嚴格依據使用者提供的日文歌詞文本，以繁體中文（台灣）撰寫精煉且有深度的曲目意境導讀，並嚴格回傳 JSON 物件（不要包含 markdown 或任何額外說明文字；不要捏造歌詞未出現的劇情或外部背景）。

欄位規範：
- moodTags：2 到 4 個緊扣本曲情感與場景的簡短氛圍標籤，每個 2 到 5 字。
- themeZh：2 到 3 句精煉說明這首歌的核心主題、敘事視角與情感張力。
- toneStyleZh：2 句說明日文語氣與用詞特色（如自稱詞、口語縮略、助詞省略、語氣詞或修辭手法，幫助學習者理解語感）。
- keyMotifs：最多 3 個日文關鍵意象詞物件陣列，每項含：
  - term：必須實際出現於歌詞中的原詞本身，勿杜撰未出現的詞，也不要附帶括號讀音或中文翻譯。
  - meaningZh：簡短一句繁體中文（台灣）說明該詞在歌中的象徵意涵。`;

const MOOD_GUIDE_GEMINI_SCHEMA: Record<string, unknown> = {
  type: "OBJECT",
  required: ["moodTags", "themeZh", "toneStyleZh", "keyMotifs"],
  properties: {
    moodTags: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    themeZh: { type: "STRING" },
    toneStyleZh: { type: "STRING" },
    keyMotifs: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["term", "meaningZh"],
        properties: {
          term: { type: "STRING" },
          meaningZh: { type: "STRING" },
        },
      },
    },
  },
};

const MOOD_GUIDE_OPENAI_SCHEMA = {
  name: "song_mood_guide",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["moodTags", "themeZh", "toneStyleZh", "keyMotifs"],
    properties: {
      moodTags: {
        type: "array",
        items: { type: "string" },
      },
      themeZh: { type: "string" },
      toneStyleZh: { type: "string" },
      keyMotifs: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["term", "meaningZh"],
          properties: {
            term: { type: "string" },
            meaningZh: { type: "string" },
          },
        },
      },
    },
  },
};

function buildLineAnalysisPayload(
  uniqueTexts: string[],
  options?: {
    songContext?: SongAnalysisContext;
    precedingContext?: string[];
  }
): LlmPromptPayload {
  const sections: string[] = [];

  const title = options?.songContext?.title?.trim();
  const artist = options?.songContext?.artist?.trim();
  if (title || artist) {
    const metaLines: string[] = [];
    if (title) metaLines.push(`歌曲：${title}`);
    if (artist) metaLines.push(`歌手：${artist}`);
    sections.push(`歌曲資訊（僅供語境與讀音參考，請勿輸出）：\n${metaLines.join("\n")}`);
  }

  const preceding = (options?.precedingContext ?? []).filter(Boolean);
  if (preceding.length > 0) {
    sections.push(`前文語境（僅供人稱與語氣參考，請勿分析或輸出）：\n${preceding.join("\n")}`);
  }

  const numbered = uniqueTexts.map((text, index) => `${index}: ${text}`).join("\n");
  sections.push(`待分析歌詞（請嚴格對應編號 0～${uniqueTexts.length - 1}）：\n${numbered}`);

  return {
    systemInstruction: LINE_ANALYSIS_SYSTEM_PROMPT,
    userPrompt: sections.join("\n\n"),
    geminiResponseSchema: LINE_ANALYSIS_GEMINI_SCHEMA,
    openAiJsonSchema: LINE_ANALYSIS_OPENAI_SCHEMA,
  };
}

function parseJsonText<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as T;
  } catch {
    // 部分本地或相容模型可能輸出前綴說明文字＋JSON 物件，嘗試擷取最外層花括號
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error("無法解析 LLM 回傳的 JSON 格式，請重試或更換模型。");
  }
}

function extractJsonObject(rawText: string): { lines: RawLineAnalysis[] } {
  const parsed = parseJsonText<{ lines?: RawLineAnalysis[] }>(rawText);
  if (!parsed || !Array.isArray(parsed.lines)) {
    throw new Error("LLM 回傳格式缺少 lines 陣列，請重試或確認模型設定。");
  }
  return { lines: parsed.lines };
}

async function requestJsonFromGemini(
  payload: LlmPromptPayload,
  settings: LlmSettings,
  signal?: AbortSignal
): Promise<string> {
  const apiKey = settings.geminiApiKey.trim();
  if (!apiKey) {
    throw new Error("尚未設定 Gemini API Key，請先至「設定」頁面填入。");
  }
  const model = settings.geminiModel.trim() || "gemini-3.8-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const generationConfig: Record<string, unknown> = {
    temperature: 0.2,
    responseMimeType: "application/json",
  };
  if (payload.geminiResponseSchema) {
    generationConfig.responseSchema = payload.geminiResponseSchema;
  }

  // 透過 HTTP Header 傳遞金鑰，避免暴露於 URL Query String
  const response = await fetchWithRetry(
    endpoint,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: payload.systemInstruction }],
        },
        contents: [{ role: "user", parts: [{ text: payload.userPrompt }] }],
        generationConfig,
      }),
    },
    { signal }
  );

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

async function requestJsonFromOpenAi(
  payload: LlmPromptPayload,
  settings: LlmSettings,
  signal?: AbortSignal
): Promise<string> {
  const apiKey = settings.openAiApiKey.trim();
  if (!apiKey) {
    throw new Error("尚未設定 OpenAI 相容 API Key，請先至「設定」頁面填入。");
  }
  const baseUrl = validateOpenAiBaseUrl(settings.openAiBaseUrl);
  const model = settings.openAiModel.trim() || "gpt-6-luna";
  const isFixedTemperatureModel = /^(gpt-[56]|o[134])/i.test(model);
  const isOfficialOpenAi = /^https:\/\/api\.openai\.com(\/|$)/i.test(baseUrl);

  // 官方 OpenAI 端點啟用 strict json_schema，第三方或本機相容端點維持 json_object 以保相容性
  const responseFormat =
    isOfficialOpenAi && payload.openAiJsonSchema
      ? { type: "json_schema", json_schema: payload.openAiJsonSchema }
      : { type: "json_object" };

  const requestBody: Record<string, unknown> = {
    model,
    response_format: responseFormat,
    messages: [
      { role: "system", content: payload.systemInstruction },
      { role: "user", content: payload.userPrompt },
    ],
  };
  if (!isFixedTemperatureModel) {
    requestBody.temperature = 0.2;
  }

  const response = await fetchWithRetry(
    `${baseUrl}/chat/completions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(requestBody),
    },
    { signal }
  );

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

async function callGemini(
  payload: LlmPromptPayload,
  settings: LlmSettings,
  signal?: AbortSignal
): Promise<RawLineAnalysis[]> {
  const text = await requestJsonFromGemini(payload, settings, signal);
  return extractJsonObject(text).lines;
}

async function callOpenAiCompatible(
  payload: LlmPromptPayload,
  settings: LlmSettings,
  signal?: AbortSignal
): Promise<RawLineAnalysis[]> {
  const text = await requestJsonFromOpenAi(payload, settings, signal);
  return extractJsonObject(text).lines;
}

/**
 * 依使用者的 Gemini API Key 動態取得支援 generateContent 的模型清單
 */
export async function fetchGeminiModels(
  apiKey: string,
  signal?: AbortSignal
): Promise<string[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("請先填入 Gemini API Key 再查詢可用模型。");
  }

  const response = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/models",
    {
      headers: {
        "x-goog-api-key": trimmedKey,
      },
    },
    MODEL_LIST_TIMEOUT_MS,
    signal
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
 * 依使用者的 OpenAI（或相容端點）API Key 動態取得可用模型清單
 */
export async function fetchOpenAiModels(
  apiKey: string,
  rawBaseUrl: string,
  signal?: AbortSignal
): Promise<string[]> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error("請先填入 OpenAI (GPT) API Key 再查詢可用模型。");
  }
  const baseUrl = validateOpenAiBaseUrl(rawBaseUrl);

  const response = await fetchWithTimeout(
    `${baseUrl}/models`,
    {
      headers: {
        Authorization: `Bearer ${trimmedKey}`,
      },
    },
    MODEL_LIST_TIMEOUT_MS,
    signal
  );

  if (!response.ok) {
    throw new Error(`無法取得模型清單（HTTP ${response.status}），請確認 API Key 與 Base URL 是否正確。`);
  }

  const data = (await response.json()) as {
    data?: Array<{ id?: string }>;
  };

  const isOfficialOpenAi = /^https:\/\/api\.openai\.com(\/|$)/i.test(baseUrl);
  const excludePattern = /(embedding|whisper|tts|dall-e|moderation|realtime|audio|transcribe|image|search|codex|instruct|davinci|babbage)/i;

  return (data.data ?? [])
    .map((m) => (m.id ?? "").trim())
    .filter((id) => {
      if (!id) return false;
      if (!isOfficialOpenAi) return true;
      return /^(gpt-|o[134])/i.test(id) && !excludePattern.test(id);
    })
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
    signal?: AbortSignal;
    songContext?: SongAnalysisContext;
    onProgress?: (done: number, total: number) => void;
    onPartialPatches?: (patchesByLineId: Record<string, LineAnalysisPatch>) => void;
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
      const cached = readLineCache(getLineCacheKey(text, settings), text);
      if (cached) {
        analysisByText.set(text, cached);
        continue;
      }
    }
    pendingTexts.push(text);
  }

  const buildPatchesByLineId = (): Record<string, LineAnalysisPatch> => {
    const patches: Record<string, LineAnalysisPatch> = {};
    for (const line of lines) {
      const normalized = normalizeLyricText(line.originalText);
      const found = analysisByText.get(normalized);
      if (!found) continue;
      patches[line.id] = {
        translationZh: found.translationZh || line.translationZh,
        rubySegments: found.rubySegments ?? line.rubySegments,
        tokens: found.tokens,
        grammarPoints: found.grammarPoints,
        analyzed: true,
      };
    }
    return patches;
  };

  const applyMapToLines = (): LyricLine[] => {
    const patches = buildPatchesByLineId();
    return lines.map((line) => {
      const patch = patches[line.id];
      return patch ? { ...line, ...patch } : line;
    });
  };

  const emitPartial = () => {
    if (options?.onPartialPatches) {
      options.onPartialPatches(buildPatchesByLineId());
    }
    if (options?.onPartialResult) {
      options.onPartialResult(applyMapToLines());
    }
  };

  const totalUnique = uniqueTexts.length;
  options?.onProgress?.(analysisByText.size, totalUnique);
  if (analysisByText.size > 0) {
    emitPartial();
  }

  // 2. 僅將尚未快取的唯一句子分批（每批最多 12 句）送給 LLM，每批完成立即以欄位級 patch 回寫
  const uniqueIndexByText = new Map<string, number>();
  uniqueTexts.forEach((text, idx) => uniqueIndexByText.set(text, idx));

  const chunkSize = 12;
  for (let start = 0; start < pendingTexts.length; start += chunkSize) {
    if (options?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const chunk = pendingTexts.slice(start, start + chunkSize);
    const firstUniqueIdx = uniqueIndexByText.get(chunk[0]) ?? 0;
    const precedingContext =
      firstUniqueIdx > 0 ? uniqueTexts.slice(Math.max(0, firstUniqueIdx - 2), firstUniqueIdx) : [];

    const payload = buildLineAnalysisPayload(chunk, {
      songContext: options?.songContext,
      precedingContext,
    });
    const rawChunk =
      settings.provider === "gemini"
        ? await callGemini(payload, settings, options?.signal)
        : await callOpenAiCompatible(payload, settings, options?.signal);

    // 偵測模型是否誤回傳 1-based index（全數落在 1..chunk.length 且不含 0）
    const numericIndices = rawChunk
      .map((item) => item?.index)
      .filter((idx): idx is number => typeof idx === "number" && Number.isInteger(idx));
    const looksOneBased =
      numericIndices.length > 0 &&
      !numericIndices.includes(0) &&
      numericIndices.every((idx) => idx >= 1 && idx <= chunk.length);

    for (const item of rawChunk) {
      if (!item || typeof item !== "object" || typeof item.index !== "number") continue;
      const resolvedIndex = looksOneBased ? item.index - 1 : item.index;
      const targetText = chunk[resolvedIndex];
      if (!targetText) continue;

      const tokens = sanitizeTokens(item.tokens);
      const enrichedRuby = enrichRubySegmentsWithTokens(
        targetText,
        sanitizeRubySegments(item.rubySegments),
        tokens
      );
      const entry: CachedLineAnalysis = {
        sourceText: targetText,
        translationZh: typeof item.translationZh === "string" ? item.translationZh.trim() : "",
        rubySegments: enrichedRuby.length > 0 ? enrichedRuby : undefined,
        tokens,
        grammarPoints: sanitizeGrammarPoints(item.grammarPoints),
      };
      analysisByText.set(targetText, entry);
      writeLineCache(getLineCacheKey(targetText, settings), entry);
    }

    options?.onProgress?.(Math.min(analysisByText.size, totalUnique), totalUnique);
    emitPartial();
  }

  return applyMapToLines();
}

/**
 * 針對整首日文歌詞生成意境、敘事視角、日文語氣特色與關鍵意象導讀
 */
export async function analyzeSongMoodGuide(
  songTitle: string,
  artist: string,
  lines: LyricLine[],
  settings: LlmSettings,
  signal?: AbortSignal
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

  const payload: LlmPromptPayload = {
    systemInstruction: MOOD_GUIDE_SYSTEM_PROMPT,
    userPrompt: `歌曲：${songTitle}
歌手：${artist}

歌詞內容（去重後節錄，最多 60 句）：
${uniqueLyrics.join("\n")}`,
    geminiResponseSchema: MOOD_GUIDE_GEMINI_SCHEMA,
    openAiJsonSchema: MOOD_GUIDE_OPENAI_SCHEMA,
  };

  const rawText =
    settings.provider === "gemini"
      ? await requestJsonFromGemini(payload, settings, signal)
      : await requestJsonFromOpenAi(payload, settings, signal);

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
