import type { LyricLine, LyricSyllable } from "../types/song";
import { createLineId } from "../utils/lrcParser";

const LYRICS_PLUS_ENDPOINTS = ["https://lyricsplus.binimum.org"];

// LyricsPlus 首次冷快取查詢上游可能需要 8~10 秒，預留 12 秒避免提早中斷
const REQUEST_TIMEOUT_MS = 12000;
const PAIR_CONCURRENCY = 2;

interface RawLyricsPlusSyllable {
  time?: number;
  duration?: number;
  text?: string;
}

interface RawLyricsPlusLine {
  time?: number;
  duration?: number;
  text?: string;
  syllabus?: RawLyricsPlusSyllable[];
}

interface RawLyricsPlusResponse {
  type?: string;
  metadata?: {
    source?: string;
    title?: string;
    artist?: string;
  };
  lyrics?: RawLyricsPlusLine[];
}

interface LyricsPlusResult {
  type: "Word" | "Line";
  source: string;
  title?: string;
  artist?: string;
  lines: LyricLine[];
  lrcText: string;
}

function formatLrcTimestamp(ms: number): string {
  const safeMs = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  const centis = Math.floor((safeMs % 1000) / 10);
  return `[${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(centis).padStart(2, "0")}]`;
}

function formatLinesToLrc(lines: LyricLine[]): string {
  return lines
    .map((line) =>
      line.startTimeMs !== undefined
        ? `${formatLrcTimestamp(line.startTimeMs)} ${line.originalText}`
        : line.originalText
    )
    .join("\n");
}

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\u3000・、。,.!?！？「」『』()（）\[\]'"`~〜～\-—…]/g, "");
}

function parseRawLyrics(rawLines: RawLyricsPlusLine[]): {
  lines: LyricLine[];
  hasSyllables: boolean;
} {
  const lines: LyricLine[] = [];
  let hasSyllables = false;

  for (const item of rawLines) {
    const text = (item.text ?? "").trim();
    if (!text) continue;

    const startTimeMs =
      typeof item.time === "number" && Number.isFinite(item.time) && item.time >= 0
        ? Math.round(item.time)
        : undefined;
    const endTimeMs =
      startTimeMs !== undefined &&
      typeof item.duration === "number" &&
      Number.isFinite(item.duration) &&
      item.duration > 0
        ? Math.round(startTimeMs + item.duration)
        : undefined;

    let syllables: LyricSyllable[] | undefined;
    if (Array.isArray(item.syllabus) && item.syllabus.length > 0) {
      const parsedSyllables: LyricSyllable[] = [];
      for (const syl of item.syllabus) {
        if (
          typeof syl.text === "string" &&
          syl.text.length > 0 &&
          typeof syl.time === "number" &&
          Number.isFinite(syl.time) &&
          syl.time >= 0
        ) {
          const sylStart = Math.round(syl.time);
          const sylDur =
            typeof syl.duration === "number" && Number.isFinite(syl.duration) && syl.duration > 0
              ? Math.round(syl.duration)
              : 180;
          parsedSyllables.push({
            text: syl.text,
            startTimeMs: sylStart,
            endTimeMs: sylStart + sylDur,
          });
        }
      }
      if (parsedSyllables.length > 0) {
        syllables = parsedSyllables;
        hasSyllables = true;
      }
    }

    lines.push({
      id: createLineId(lines.length),
      startTimeMs,
      endTimeMs,
      syllables,
      originalText: text,
      translationZh: "",
      tokens: [],
      grammarPoints: [],
      analyzed: false,
    });
  }

  return { lines, hasSyllables };
}

async function querySingleEndpoint(
  baseUrl: string,
  params: URLSearchParams,
  externalSignal?: AbortSignal
): Promise<LyricsPlusResult | null> {
  if (externalSignal?.aborted) return null;

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${baseUrl}/v2/lyrics/get?${params.toString()}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const data = (await response.json()) as RawLyricsPlusResponse;
    if (!Array.isArray(data.lyrics) || data.lyrics.length === 0) return null;

    const { lines, hasSyllables } = parseRawLyrics(data.lyrics);
    if (lines.length === 0) return null;

    const isWord = data.type === "Word" || hasSyllables;
    return {
      type: isWord ? "Word" : "Line",
      source: data.metadata?.source || "LyricsPlus",
      title: data.metadata?.title,
      artist: data.metadata?.artist,
      lines,
      lrcText: formatLinesToLrc(lines),
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

function isResultCompatibleWithDuration(
  result: LyricsPlusResult,
  durationSec?: number | null
): boolean {
  if (typeof durationSec !== "number" || !Number.isFinite(durationSec) || durationSec <= 0) {
    return true;
  }

  let lastMs = 0;
  for (const line of result.lines) {
    const end = line.endTimeMs ?? line.startTimeMs ?? 0;
    if (end > lastMs) lastMs = end;
  }
  if (lastMs <= 0) return true;

  const lastSec = lastMs / 1000;
  // 若歌詞最後一句超過影片長度 35 秒以上，或影片是完整版但歌詞明顯過短（例如 TV Size），視為版本不符
  if (lastSec > durationSec + 35) return false;
  if (durationSec >= 180 && lastSec < durationSec * 0.45) return false;
  return true;
}

function uniqueNonEmpty(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

function buildTitleCandidates(rawTitle: string): string[] {
  const base = rawTitle
    .replace(/【[^】]*】/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\((?:official|music video|mv|lyric video|audio|full|ver\.?|version)[^)]*\)/gi, " ")
    .replace(/（(?:示範曲|官方|完整版|歌詞)[^）]*）/g, " ")
    .replace(/[「」『』]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const candidates = [base, rawTitle.trim()];

  if (/[\/／|｜]/.test(base)) {
    const parts = base.split(/[\/／|｜]/).map((s) => s.trim());
    candidates.push(...parts);
  }
  if (/\s[-–—]\s/.test(base)) {
    const parts = base.split(/\s[-–—]\s/).map((s) => s.trim());
    candidates.push(...parts);
  }
  const withoutParens = base.replace(/\([^)]*\)|（[^）]*）/g, "").trim();
  if (withoutParens) {
    candidates.push(withoutParens);
  }

  const jpMatch = withoutParens.match(/[\u3040-\u30ff\u3400-\u9fffー々]+/g);
  const latinMatch = withoutParens.match(/[A-Za-z0-9][A-Za-z0-9\s.'&-]*[A-Za-z0-9]|[A-Za-z0-9]/g);
  if (jpMatch && latinMatch) {
    const jpPart = jpMatch.join(" ").trim();
    const latinPart = latinMatch.join(" ").trim();
    if (jpPart.length >= 2) candidates.push(jpPart);
    if (latinPart.length >= 2) candidates.push(latinPart);
  }

  return uniqueNonEmpty(candidates).slice(0, 4);
}

function buildArtistCandidates(rawArtist?: string): string[] {
  if (!rawArtist) return [];
  const trimmed = rawArtist.trim();
  if (!trimmed || trimmed === "未填寫歌手") return [];

  const cleaned = trimmed
    .replace(/\s*-\s*Topic$/i, "")
    .replace(/\s*(Official\s*)?(YouTube\s*)?Channel$/i, "")
    .replace(/\s*Official$/i, "")
    .replace(/\s*VEVO$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  const candidates: string[] = [cleaned];

  if (/[\/／&＆、,]/.test(cleaned)) {
    const parts = cleaned
      .split(/[\/／&＆、,]/)
      .map((s) => s.trim())
      .filter(Boolean);
    candidates.push(...parts.reverse());
  }

  const jpMatch = cleaned.match(/[\u3040-\u30ff\u3400-\u9fffー々]+/g);
  const latinMatch = cleaned.match(/[A-Za-z0-9][A-Za-z0-9\s.'&-]*[A-Za-z0-9]|[A-Za-z0-9]/g);
  if (jpMatch && latinMatch) {
    const jpPart = jpMatch.join(" ").trim();
    const latinPart = latinMatch.join(" ").trim();
    if (jpPart.length >= 2) candidates.push(jpPart);
    if (latinPart.length >= 2) candidates.push(latinPart);
  }

  return uniqueNonEmpty(candidates).slice(0, 4);
}

interface ItunesTrackResult {
  trackName?: string;
  artistName?: string;
}

async function lookupCanonicalItunesMetadata(
  title: string,
  artist: string,
  externalSignal?: AbortSignal
): Promise<{ titles: string[]; artists: string[] }> {
  if (externalSignal?.aborted) return { titles: [], artists: [] };

  const term = `${title} ${artist}`.trim();
  const countries = ["JP", "US"];

  const fetchRegion = async (country: string): Promise<ItunesTrackResult[]> => {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", onAbort, { once: true });
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=3&country=${country}`;
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) return [];
      const data = (await response.json()) as { results?: ItunesTrackResult[] };
      return Array.isArray(data.results) ? data.results : [];
    } catch {
      return [];
    } finally {
      window.clearTimeout(timeoutId);
      externalSignal?.removeEventListener("abort", onAbort);
    }
  };

  const regionResults = await Promise.all(countries.map(fetchRegion));
  const titles: string[] = [];
  const artists: string[] = [];

  for (const results of regionResults) {
    const top = results[0];
    if (!top) continue;
    if (top.trackName) {
      const cleanTrack = top.trackName.replace(/\s*\([^)]*\)\s*$/g, "").trim();
      if (cleanTrack) titles.push(cleanTrack);
      titles.push(top.trackName.trim());
    }
    if (top.artistName) {
      artists.push(top.artistName.trim());
    }
  }

  return {
    titles: uniqueNonEmpty(titles).slice(0, 4),
    artists: uniqueNonEmpty(artists).slice(0, 4),
  };
}

/**
 * 透過開源社群 LyricsPlus 公開端點查詢逐字卡拉 OK（Word-synced）歌詞
 * 支援 AbortSignal、有限併發查詢、時長相容性檢查與 iTunes 原曲名反查
 */
export async function fetchLyricsPlusLyrics(options: {
  title: string;
  artist?: string;
  durationSec?: number | null;
  signal?: AbortSignal;
}): Promise<LyricsPlusResult | null> {
  const titleCandidates = buildTitleCandidates(options.title);
  const artistCandidates = buildArtistCandidates(options.artist);

  if (titleCandidates.length === 0 || artistCandidates.length === 0) {
    return null;
  }

  const triedKeys = new Set<string>();
  let fallbackLineResult: LyricsPlusResult | null = null;
  const externalSignal = options.signal;

  const tryPairs = async (
    titles: string[],
    artists: string[],
    maxAttempts: number
  ): Promise<LyricsPlusResult | null> => {
    const pairs: Array<{ title: string; artist: string }> = [];
    for (const title of titles) {
      for (const artist of artists) {
        if (pairs.length >= maxAttempts) break;
        const key = `${title.toLowerCase()}::${artist.toLowerCase()}`;
        if (triedKeys.has(key)) continue;
        triedKeys.add(key);
        pairs.push({ title, artist });
      }
      if (pairs.length >= maxAttempts) break;
    }

    for (let i = 0; i < pairs.length; i += PAIR_CONCURRENCY) {
      if (externalSignal?.aborted) return null;

      const batch = pairs.slice(i, i + PAIR_CONCURRENCY);
      const batchController = new AbortController();
      const onExternalAbort = () => batchController.abort();
      externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

      try {
        const batchResults = await Promise.all(
          batch.map(async ({ title, artist }) => {
            const params = new URLSearchParams();
            params.set("title", title);
            params.set("artist", artist);
            params.set("source", "apple,lyricsplus,musixmatch-word,spotify");
            if (
              typeof options.durationSec === "number" &&
              Number.isFinite(options.durationSec) &&
              options.durationSec > 0
            ) {
              params.set("duration", String(Math.round(options.durationSec)));
            }

            for (const endpoint of LYRICS_PLUS_ENDPOINTS) {
              const result = await querySingleEndpoint(endpoint, params, batchController.signal);
              if (!result) continue;
              if (!isResultCompatibleWithDuration(result, options.durationSec)) continue;
              if (result.type === "Word") {
                batchController.abort();
                return result;
              }
              if (!fallbackLineResult) {
                fallbackLineResult = result;
              }
            }
            return null;
          })
        );

        const wordHit = batchResults.find((item): item is LyricsPlusResult => item !== null);
        if (wordHit) return wordHit;
      } finally {
        externalSignal?.removeEventListener("abort", onExternalAbort);
      }
    }

    return null;
  };

  // 第一階段：以清理後的歌名與歌手候選配對查詢
  const directWord = await tryPairs(titleCandidates, artistCandidates, 4);
  if (directWord || externalSignal?.aborted) return directWord;

  // 第二階段：透過 iTunes Search API 反查標準日文曲名後重試
  const canonical = await lookupCanonicalItunesMetadata(
    titleCandidates[0],
    artistCandidates[0],
    externalSignal
  );
  if (externalSignal?.aborted) return null;

  if (canonical.titles.length > 0 || canonical.artists.length > 0) {
    const mergedTitles = uniqueNonEmpty([...canonical.titles, ...titleCandidates]);
    const mergedArtists = uniqueNonEmpty([...artistCandidates, ...canonical.artists]);
    const canonicalWord = await tryPairs(mergedTitles, mergedArtists, 6);
    if (canonicalWord) return canonicalWord;
  }

  return fallbackLineResult;
}

function computeCharOverlapRatio(a: string, b: string): number {
  if (!a || !b) return 0;
  const counts = new Map<string, number>();
  for (const ch of a) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let overlap = 0;
  for (const ch of b) {
    const remain = counts.get(ch) ?? 0;
    if (remain > 0) {
      overlap += 1;
      counts.set(ch, remain - 1);
    }
  }
  return (2 * overlap) / (a.length + b.length);
}

interface FlatSyllableChar {
  normChar: string;
  rawChar: string;
  syllableId: number;
  startTimeMs: number;
  endTimeMs: number;
}

/**
 * 將 LyricsPlus 逐字時間軸透過「連續音節串流」無損套用到現有歌詞列：
 * 保留已完成的 LLM 單字、文法與翻譯分析，並依高信心錨點估算偏移後補齊微差句與英文句
 */
export function mergeWordTimingsIntoLines(
  existingLines: LyricLine[],
  fetchedLines: LyricLine[]
): { lines: LyricLine[]; matchedCount: number } {
  const flatChars: FlatSyllableChar[] = [];
  let syllableSeq = 0;

  for (const fLine of fetchedLines) {
    if (!fLine.syllables || fLine.syllables.length === 0) continue;
    for (const syl of fLine.syllables) {
      syllableSeq += 1;
      const chars = Array.from(syl.text);
      const normEntries: Array<{ normChar: string; rawChar: string }> = [];
      for (const ch of chars) {
        const norm = normalizeForMatch(ch);
        if (norm) {
          normEntries.push({ normChar: norm, rawChar: ch });
        }
      }
      if (normEntries.length === 0) continue;

      const dur = Math.max(40, syl.endTimeMs - syl.startTimeMs);
      const count = normEntries.length;
      for (let k = 0; k < count; k += 1) {
        flatChars.push({
          normChar: normEntries[k].normChar,
          rawChar: normEntries[k].rawChar,
          syllableId: syllableSeq,
          startTimeMs: Math.round(syl.startTimeMs + (dur * k) / count),
          endTimeMs: Math.round(syl.startTimeMs + (dur * (k + 1)) / count),
        });
      }
    }
  }

  if (flatChars.length === 0) {
    return { lines: existingLines, matchedCount: 0 };
  }

  const flatNormStr = flatChars.map((c) => c.normChar).join("");
  let streamCursor = 0;
  let matchedCount = 0;
  const matchedIndices = new Set<number>();
  const timeDeltas: number[] = [];

  // 第一階段：高信心精準串流比對，避免短句誤跳鎖死 streamCursor
  const exactPass = existingLines.map((line, lineIdx) => {
    const targetNorm = normalizeForMatch(line.originalText);
    if (!targetNorm) return line;

    const isShortLine = targetNorm.length <= 3;
    const lookaheadWindow = isShortLine
      ? Math.max(60, targetNorm.length * 16)
      : Math.max(400, targetNorm.length * 12);
    const maxLookahead = Math.min(flatNormStr.length, streamCursor + lookaheadWindow);
    const searchSlice = flatNormStr.slice(streamCursor, maxLookahead);

    let bestRelativePos = -1;
    let bestTimeDiff = Number.POSITIVE_INFINITY;
    let searchFrom = 0;

    while (searchFrom < searchSlice.length) {
      const idx = searchSlice.indexOf(targetNorm, searchFrom);
      if (idx < 0) break;

      const absStart = streamCursor + idx;
      const candStartMs = flatChars[absStart].startTimeMs;
      const timeDiff =
        line.startTimeMs !== undefined ? Math.abs(candStartMs - line.startTimeMs) : idx;

      if (timeDiff < bestTimeDiff) {
        bestTimeDiff = timeDiff;
        bestRelativePos = idx;
      }

      if (line.startTimeMs === undefined || timeDiff <= 2500) {
        break;
      }
      searchFrom = idx + 1;
    }

    if (bestRelativePos < 0) return line;
    // 短句若找不到時間接近者且跨距過大，留給第二階段避免錯誤推進 cursor
    if (isShortLine && line.startTimeMs !== undefined && bestTimeDiff > 6000) {
      return line;
    }

    const matchStart = streamCursor + bestRelativePos;
    const matchEnd = matchStart + targetNorm.length;
    streamCursor = matchEnd;

    const lineSyllables: LyricSyllable[] = [];
    for (let i = matchStart; i < matchEnd; i += 1) {
      const item = flatChars[i];
      const prev = lineSyllables[lineSyllables.length - 1];
      const prevChar = i > matchStart ? flatChars[i - 1] : null;

      if (prev && prevChar && prevChar.syllableId === item.syllableId) {
        prev.text += item.rawChar;
        prev.endTimeMs = item.endTimeMs;
      } else {
        lineSyllables.push({
          text: item.rawChar,
          startTimeMs: item.startTimeMs,
          endTimeMs: item.endTimeMs,
        });
      }
    }

    if (lineSyllables.length === 0) return line;
    matchedCount += 1;
    matchedIndices.add(lineIdx);
    const fetchedLineStartMs = lineSyllables[0].startTimeMs;
    if (line.startTimeMs !== undefined) {
      timeDeltas.push(fetchedLineStartMs - line.startTimeMs);
      // 若原句已有時間軸，保留原句起唱時間，僅將 LyricsPlus 句內逐字相對節奏錨定到原句 startTimeMs
      const localShiftMs = line.startTimeMs - fetchedLineStartMs;
      const anchoredSyllables = lineSyllables.map((syl) => {
        const start = Math.max(0, Math.round(syl.startTimeMs + localShiftMs));
        const end = Math.max(start + 40, Math.round(syl.endTimeMs + localShiftMs));
        return { ...syl, startTimeMs: start, endTimeMs: end };
      });
      return {
        ...line,
        startTimeMs: line.startTimeMs,
        endTimeMs: anchoredSyllables[anchoredSyllables.length - 1].endTimeMs,
        syllables: anchoredSyllables,
      };
    }

    return {
      ...line,
      startTimeMs: fetchedLineStartMs,
      endTimeMs: lineSyllables[lineSyllables.length - 1].endTimeMs,
      syllables: lineSyllables,
    };
  });

  // 計算第一階段高信心錨點的中位數偏移，僅供第二階段搜尋模糊候選視窗使用
  let medianDeltaMs = 0;
  if (timeDeltas.length > 0) {
    const sorted = [...timeDeltas].sort((a, b) => a - b);
    medianDeltaMs = sorted[Math.floor(sorted.length / 2)];
  }

  // 第二階段：以偏移校正後的時間窗做模糊補齊（保留原句 startTimeMs，僅參考候選的句長）
  const usedFetchedIndices = new Set<number>();
  const fuzzyPass = exactPass.map((line, lineIdx) => {
    if (matchedIndices.has(lineIdx) || line.startTimeMs === undefined) return line;
    const targetNorm = normalizeForMatch(line.originalText);
    if (!targetNorm) return line;

    const expectedStartMs = line.startTimeMs + medianDeltaMs;
    let bestCandIndex = -1;
    let bestScore = 0;

    for (let fIdx = 0; fIdx < fetchedLines.length; fIdx += 1) {
      if (usedFetchedIndices.has(fIdx)) continue;
      const fLine = fetchedLines[fIdx];
      if (fLine.startTimeMs === undefined || fLine.endTimeMs === undefined) continue;
      if (!fLine.syllables || fLine.syllables.length === 0) continue;

      const timeDiff = Math.abs(fLine.startTimeMs - expectedStartMs);
      if (timeDiff > 3500) continue;

      const fNorm = normalizeForMatch(fLine.originalText);
      const overlap = computeCharOverlapRatio(targetNorm, fNorm);
      const containsBoost =
        fNorm.includes(targetNorm.slice(0, Math.max(2, Math.floor(targetNorm.length * 0.5))))
          ? 0.35
          : 0;
      const score = overlap + containsBoost;

      if (score >= 0.45 && score > bestScore) {
        bestScore = score;
        bestCandIndex = fIdx;
      }
    }

    if (bestCandIndex < 0) return line;
    const bestCand = fetchedLines[bestCandIndex];
    if (bestCand.startTimeMs === undefined || bestCand.endTimeMs === undefined) return line;

    usedFetchedIndices.add(bestCandIndex);
    matchedCount += 1;
    matchedIndices.add(lineIdx);
    const candDurationMs = Math.max(400, bestCand.endTimeMs - bestCand.startTimeMs);
    const anchoredEndMs = line.startTimeMs + candDurationMs;

    return {
      ...line,
      startTimeMs: line.startTimeMs,
      endTimeMs: anchoredEndMs,
      syllables: [
        {
          text: line.originalText,
          startTimeMs: line.startTimeMs,
          endTimeMs: anchoredEndMs,
        },
      ],
    };
  });

  // 第三階段：若有足夠錨點，為剩餘已有時間軸但未配對到的句子補上平順區間（維持原 startTimeMs 不動）
  const completedLines =
    matchedCount >= 3
      ? fuzzyPass.map((line, idx) => {
          if (matchedIndices.has(idx) || line.startTimeMs === undefined) return line;

          const start = line.startTimeMs;
          let end = start + 3200;

          for (let j = idx + 1; j < fuzzyPass.length; j += 1) {
            const nextStart = fuzzyPass[j].startTimeMs;
            if (nextStart !== undefined && nextStart > start + 250) {
              end = Math.min(start + 8000, nextStart - 80);
              break;
            }
          }

          if (end <= start + 150) {
            end = start + 1800;
          }

          matchedCount += 1;
          return {
            ...line,
            startTimeMs: start,
            endTimeMs: end,
            syllables: [
              {
                text: line.originalText,
                startTimeMs: start,
                endTimeMs: end,
              },
            ],
          };
        })
      : fuzzyPass;

  // 防重疊校正：確保每句 endTimeMs 與逐字結束時間不超過下一句起唱時間
  const clampedLines = completedLines.map((line, idx) => {
    if (line.startTimeMs === undefined || line.endTimeMs === undefined) return line;
    let nextStartMs: number | undefined;
    for (let j = idx + 1; j < completedLines.length; j += 1) {
      if (completedLines[j].startTimeMs !== undefined) {
        nextStartMs = completedLines[j].startTimeMs;
        break;
      }
    }
    if (nextStartMs === undefined || line.endTimeMs <= nextStartMs - 40) {
      return line;
    }

    const maxEndMs = Math.max(line.startTimeMs + 120, nextStartMs - 40);
    return {
      ...line,
      endTimeMs: maxEndMs,
      syllables: line.syllables?.map((syl) => {
        const clampedStart = Math.min(syl.startTimeMs, maxEndMs - 40);
        const clampedEnd = Math.min(syl.endTimeMs, maxEndMs);
        return {
          ...syl,
          startTimeMs: Math.max(line.startTimeMs ?? 0, clampedStart),
          endTimeMs: Math.max(Math.max(line.startTimeMs ?? 0, clampedStart) + 40, clampedEnd),
        };
      }),
    };
  });

  return { lines: clampedLines, matchedCount };
}
