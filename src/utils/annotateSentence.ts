import type { GrammarPoint, LyricSyllable, LyricToken, RubySegment } from "../types/song";

export interface InlineRubyPiece {
  text: string;
  reading?: string;
  start: number;
  end: number;
}

export interface CharTiming {
  startTimeMs: number;
  endTimeMs: number;
}

export interface AnnotatedSpan {
  key: string;
  text: string;
  start: number;
  end: number;
  tokenIndex?: number;
  grammarIndices: number[];
  startingGrammarIndices: number[];
  endingGrammarIndices: number[];
  rubyPieces: InlineRubyPiece[];
}

interface CharAnnotation {
  tokenIndex?: number;
  grammarIndices: number[];
}

interface PositionedRuby {
  start: number;
  end: number;
  text: string;
  reading?: string;
}

const HIRAGANA_CHAR_RE = /^[\u3040-\u309fー]$/;
const KANJI_RE = /[\u3400-\u9fff々ヶヵ]/;
const NON_RUBY_EDGE_RE = /^[\s\u3000、。，．！？!?「」『』（）()［］[\]・…—―〜～♪♫"']+$/;

function katakanaToHiragana(str: string): string {
  return str.replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countKanji(str: string): number {
  let count = 0;
  for (const ch of Array.from(str)) {
    if (KANJI_RE.test(ch)) count += 1;
  }
  return count;
}

/**
 * 嘗試依內嵌平假名錨點拆分「漢字＋平假名＋漢字」複合區段
 * 例如：「飽き飽」(あきあ) → 飽(あ)＋き＋飽(あ)、「振り返」(ふりかえ) → 振(ふ)＋り＋返(かえ)
 */
function splitMixedKanjiHiragana(coreText: string, coreReading: string): RubySegment[] | null {
  const runs: Array<{ text: string; isHiragana: boolean }> = [];
  for (const ch of Array.from(coreText)) {
    const isHira = HIRAGANA_CHAR_RE.test(ch);
    const last = runs[runs.length - 1];
    if (last && last.isHiragana === isHira) {
      last.text += ch;
    } else {
      runs.push({ text: ch, isHiragana: isHira });
    }
  }

  // 至少需包含 2 個漢字段與 1 個中間平假名錨點，並限制段數與長度防止正則回溯
  const hasInternalHiragana = runs.some((r) => r.isHiragana);
  const kanjiRunCount = runs.filter((r) => !r.isHiragana && KANJI_RE.test(r.text)).length;
  if (!hasInternalHiragana || kanjiRunCount < 2 || kanjiRunCount > 6 || coreText.length > 24) {
    return null;
  }

  const pattern =
    "^" +
    runs.map((r) => (r.isHiragana ? escapeRegExp(r.text) : "(.+?)")).join("") +
    "$";
  const match = new RegExp(pattern).exec(coreReading);
  if (!match) return null;

  const result: RubySegment[] = [];
  let groupIndex = 1;
  for (const run of runs) {
    if (run.isHiragana) {
      result.push({ text: run.text });
    } else {
      const segReading = match[groupIndex] ?? "";
      groupIndex += 1;
      if (segReading && KANJI_RE.test(run.text) && run.text !== segReading) {
        result.push({ text: run.text, reading: segReading });
      } else {
        result.push({ text: run.text });
      }
    }
  }
  return result;
}

/**
 * 自動剝離漢字振假名區段前後共用的平假名（送假名／接頭辭），
 * 並拆分中間夾雜平假名的複合詞（如「飽き飽き」「振り返る」），避免標音錯位或重複。
 */
export function normalizeRubySegments(rubySegments?: RubySegment[]): RubySegment[] {
  if (!rubySegments || rubySegments.length === 0) return [];

  const normalized: RubySegment[] = [];

  for (const segment of rubySegments) {
    if (!segment.text) continue;
    const rawReading = segment.reading?.trim();

    if (!rawReading || !KANJI_RE.test(segment.text) || segment.text === rawReading) {
      normalized.push({ text: segment.text });
      continue;
    }

    const textChars = Array.from(segment.text);
    const readingChars = Array.from(rawReading);

    // 先分離前後純空白或標點（避免「 摩天楼」「摩天楼。」跨越單字邊界導致 sliceRubyPieces 丟棄讀音）
    let edgeLeadLen = 0;
    while (edgeLeadLen < textChars.length - 1 && NON_RUBY_EDGE_RE.test(textChars[edgeLeadLen])) {
      edgeLeadLen += 1;
    }
    let edgeTrailLen = 0;
    while (
      edgeTrailLen < textChars.length - edgeLeadLen - 1 &&
      NON_RUBY_EDGE_RE.test(textChars[textChars.length - 1 - edgeTrailLen])
    ) {
      edgeTrailLen += 1;
    }

    if (edgeLeadLen > 0) {
      normalized.push({ text: textChars.slice(0, edgeLeadLen).join("") });
    }

    const trimmedTextChars = textChars.slice(edgeLeadLen, textChars.length - edgeTrailLen);
    let rStart = 0;
    let rEnd = readingChars.length;
    while (rStart < rEnd - 1 && NON_RUBY_EDGE_RE.test(readingChars[rStart])) {
      rStart += 1;
    }
    while (rEnd > rStart + 1 && NON_RUBY_EDGE_RE.test(readingChars[rEnd - 1])) {
      rEnd -= 1;
    }
    const trimmedReadingChars = readingChars.slice(rStart, rEnd);

    let prefixLen = 0;
    while (
      prefixLen < trimmedTextChars.length - 1 &&
      prefixLen < trimmedReadingChars.length - 1 &&
      !KANJI_RE.test(trimmedTextChars[prefixLen]) &&
      katakanaToHiragana(trimmedTextChars[prefixLen]) ===
        katakanaToHiragana(trimmedReadingChars[prefixLen])
    ) {
      prefixLen += 1;
    }

    let suffixLen = 0;
    while (
      suffixLen < trimmedTextChars.length - prefixLen - 1 &&
      suffixLen < trimmedReadingChars.length - prefixLen - 1 &&
      !KANJI_RE.test(trimmedTextChars[trimmedTextChars.length - 1 - suffixLen]) &&
      katakanaToHiragana(trimmedTextChars[trimmedTextChars.length - 1 - suffixLen]) ===
        katakanaToHiragana(trimmedReadingChars[trimmedReadingChars.length - 1 - suffixLen])
    ) {
      suffixLen += 1;
    }

    if (prefixLen > 0) {
      normalized.push({ text: trimmedTextChars.slice(0, prefixLen).join("") });
    }

    const coreTextChars = trimmedTextChars.slice(prefixLen, trimmedTextChars.length - suffixLen);
    // 若殘餘漢字段前後仍誤黏了純平假名（例如 LLM 誤輸出 { text: "き飽", reading: "あ" }），僅從 text 剝離
    let extraLeadHira = 0;
    while (
      extraLeadHira < coreTextChars.length - 1 &&
      HIRAGANA_CHAR_RE.test(coreTextChars[extraLeadHira])
    ) {
      extraLeadHira += 1;
    }
    let extraTrailHira = 0;
    while (
      extraTrailHira < coreTextChars.length - extraLeadHira - 1 &&
      HIRAGANA_CHAR_RE.test(coreTextChars[coreTextChars.length - 1 - extraTrailHira])
    ) {
      extraTrailHira += 1;
    }

    if (extraLeadHira > 0) {
      normalized.push({ text: coreTextChars.slice(0, extraLeadHira).join("") });
    }

    const coreText = coreTextChars
      .slice(extraLeadHira, coreTextChars.length - extraTrailHira)
      .join("");
    const coreReading = trimmedReadingChars
      .slice(prefixLen, trimmedReadingChars.length - suffixLen)
      .join("");
    if (coreText) {
      if (coreReading && KANJI_RE.test(coreText) && coreText !== coreReading) {
        const splitPieces = splitMixedKanjiHiragana(coreText, coreReading);
        if (splitPieces) {
          normalized.push(...splitPieces);
        } else {
          normalized.push({ text: coreText, reading: coreReading });
        }
      } else {
        normalized.push({ text: coreText });
      }
    }

    if (extraTrailHira > 0) {
      normalized.push({
        text: coreTextChars.slice(coreTextChars.length - extraTrailHira).join(""),
      });
    }

    if (suffixLen > 0) {
      normalized.push({ text: trimmedTextChars.slice(trimmedTextChars.length - suffixLen).join("") });
    }

    if (edgeTrailLen > 0) {
      normalized.push({ text: textChars.slice(textChars.length - edgeTrailLen).join("") });
    }
  }

  return normalized;
}

function buildPositionedRuby(originalText: string, rubySegments?: RubySegment[]): PositionedRuby[] {
  const normalizedSegments = normalizeRubySegments(rubySegments);
  if (normalizedSegments.length === 0) return [];

  const result: PositionedRuby[] = [];
  let cursor = 0;

  for (const segment of normalizedSegments) {
    if (!segment.text) continue;

    // 略過純空白段，避免 LLM 多出空白時 indexOf(" ") 跨越大段歌詞跳到後方空白、吃掉中間漢字讀音
    if (!segment.reading && segment.text.trim().length === 0) {
      while (cursor < originalText.length && /\s/.test(originalText[cursor])) {
        cursor += 1;
      }
      continue;
    }

    if (segment.reading) {
      const foundAt = originalText.indexOf(segment.text, cursor);
      if (foundAt >= 0) {
        result.push({
          start: foundAt,
          end: foundAt + segment.text.length,
          text: segment.text,
          reading: segment.reading,
        });
        cursor = foundAt + segment.text.length;
      }
      continue;
    }

    // 無讀音的純假名／標點段僅在緊鄰游標視窗內推進，防止單字元誤跳過後方漢字
    const trimmedText = segment.text.trim();
    const maxLookahead = Math.min(originalText.length, cursor + Math.max(4, trimmedText.length + 2));
    const localIdx = originalText.slice(cursor, maxLookahead).indexOf(trimmedText);
    if (localIdx >= 0) {
      cursor = cursor + localIdx + trimmedText.length;
    }
  }

  return result;
}

/**
 * 若 rubySegments 遺漏部分漢字讀音，利用 tokens 的 surface／reading 自動補齊未覆蓋的漢字振假名
 */
function fillMissingPositionedRubyFromTokens(
  originalText: string,
  positionedRuby: PositionedRuby[],
  tokens?: LyricToken[]
): PositionedRuby[] {
  if (!tokens || tokens.length === 0 || !KANJI_RE.test(originalText)) {
    return positionedRuby;
  }

  const merged: PositionedRuby[] = [...positionedRuby];
  const hasOverlap = (start: number, end: number): boolean =>
    merged.some((seg) => seg.start < end && seg.end > start);

  // 偵測明顯截斷／錯位的舊有 ruby 區段（例如「飽き飽き」被誤標成單字「あ」），允許以完整的 token 讀音覆寫
  const isSuspectCorruptedRuby = (seg: PositionedRuby): boolean => {
    if (!seg.reading) return false;
    const kanjiCount = countKanji(seg.text);
    const hasHiragana = Array.from(seg.text).some((ch) => HIRAGANA_CHAR_RE.test(ch));
    return hasHiragana && kanjiCount >= 2 && Array.from(seg.reading).length < kanjiCount;
  };

  const candidates = tokens
    .map((token, index) => ({
      surface: token.surface?.trim() ?? "",
      reading: katakanaToHiragana(token.reading?.trim() ?? ""),
      index,
    }))
    .filter(
      (item) =>
        item.surface.length > 0 &&
        item.reading.length > 0 &&
        item.surface !== item.reading &&
        KANJI_RE.test(item.surface)
    )
    .sort((a, b) => b.surface.length - a.surface.length || a.index - b.index);

  for (const candidate of candidates) {
    const pieces = normalizeRubySegments([{ text: candidate.surface, reading: candidate.reading }]);
    const kanjiPieces = pieces.filter((p) => p.reading && KANJI_RE.test(p.text));
    if (kanjiPieces.length === 0) continue;

    let searchFrom = 0;
    while (searchFrom < originalText.length) {
      const foundAt = originalText.indexOf(candidate.surface, searchFrom);
      if (foundAt < 0) break;
      const surfaceEnd = foundAt + candidate.surface.length;

      // 若該單字範圍內僅有明顯異常截斷的舊 ruby，先移除再由 token 拆出的乾淨振假名補位
      const overlapping = merged.filter((seg) => seg.start < surfaceEnd && seg.end > foundAt);
      if (
        overlapping.length > 0 &&
        overlapping.every((seg) => seg.start >= foundAt && seg.end <= surfaceEnd && isSuspectCorruptedRuby(seg))
      ) {
        for (let i = merged.length - 1; i >= 0; i -= 1) {
          if (overlapping.includes(merged[i])) {
            merged.splice(i, 1);
          }
        }
      }

      let localCursor = 0;
      for (const piece of pieces) {
        if (!piece.text) continue;
        const pieceOffset = candidate.surface.indexOf(piece.text, localCursor);
        if (pieceOffset < 0) continue;
        localCursor = pieceOffset + piece.text.length;

        if (!piece.reading || !KANJI_RE.test(piece.text)) continue;
        const absStart = foundAt + pieceOffset;
        const absEnd = absStart + piece.text.length;
        if (!hasOverlap(absStart, absEnd)) {
          merged.push({
            start: absStart,
            end: absEnd,
            text: piece.text,
            reading: piece.reading,
          });
        }
      }

      searchFrom = surfaceEnd;
    }
  }

  merged.sort((a, b) => a.start - b.start);
  return merged;
}

/**
 * 將 rubySegments 與 tokens 合併補齊，回傳完整覆蓋 originalText 的 RubySegment 陣列
 */
export function enrichRubySegmentsWithTokens(
  originalText: string,
  rubySegments?: RubySegment[],
  tokens?: LyricToken[]
): RubySegment[] {
  const baseRuby = buildPositionedRuby(originalText, rubySegments);
  const enriched = fillMissingPositionedRubyFromTokens(originalText, baseRuby, tokens);
  if (enriched.length === 0) {
    return normalizeRubySegments(rubySegments);
  }

  const segments: RubySegment[] = [];
  let cursor = 0;
  for (const seg of enriched) {
    if (seg.start > cursor) {
      segments.push({ text: originalText.slice(cursor, seg.start) });
    }
    segments.push(seg.reading ? { text: seg.text, reading: seg.reading } : { text: seg.text });
    cursor = seg.end;
  }
  if (cursor < originalText.length) {
    segments.push({ text: originalText.slice(cursor) });
  }
  return segments;
}

function sliceRubyPieces(
  originalText: string,
  start: number,
  end: number,
  positionedRuby: PositionedRuby[]
): InlineRubyPiece[] {
  if (positionedRuby.length === 0) {
    return [{ text: originalText.slice(start, end), start, end }];
  }

  const pieces: InlineRubyPiece[] = [];
  let cursor = start;

  for (const seg of positionedRuby) {
    if (seg.end <= cursor) continue;
    if (seg.start >= end) break;

    if (seg.start > cursor) {
      pieces.push({ text: originalText.slice(cursor, seg.start), start: cursor, end: seg.start });
    }

    const sliceStart = Math.max(seg.start, cursor);
    const sliceEnd = Math.min(seg.end, end);
    const isFullSegment = sliceStart === seg.start && sliceEnd === seg.end;

    pieces.push({
      text: originalText.slice(sliceStart, sliceEnd),
      // 若標註區間切開一個 ruby 區塊，僅在完整覆蓋該段時保留讀音避免振假名錯位
      reading: isFullSegment ? seg.reading : undefined,
      start: sliceStart,
      end: sliceEnd,
    });
    cursor = sliceEnd;
  }

  if (cursor < end) {
    pieces.push({ text: originalText.slice(cursor, end), start: cursor, end });
  }

  return pieces;
}

/**
 * 將逐字／音節時間軸對應到 originalText 的每個字元位置
 */
export function buildCharTimingMap(
  originalText: string,
  syllables?: LyricSyllable[]
): Array<CharTiming | null> {
  const length = originalText.length;
  const result: Array<CharTiming | null> = Array.from({ length }, () => null);
  if (!syllables || syllables.length === 0 || length === 0) return result;

  const lowerOriginal = originalText.toLowerCase();
  let cursor = 0;

  for (const syl of syllables) {
    const cleanText = syl.text.trim();
    if (!cleanText) continue;

    while (cursor < length && /\s/.test(originalText[cursor])) {
      cursor += 1;
    }

    const needle = cleanText.toLowerCase();
    // 限制單一音節向後搜尋跨距，避免異體字失配後下一個單字元（如「の」「て」）誤跳到句尾
    const maxLookahead = Math.min(length, cursor + Math.max(8, needle.length * 4));
    const localFound = lowerOriginal.slice(cursor, maxLookahead).indexOf(needle);
    const foundAt = localFound >= 0 ? cursor + localFound : -1;

    if (foundAt < 0) {
      // 若音節內含空白差異，在合理視窗內逐字掃描對應
      const compactNeedle = needle.replace(/\s+/g, "");
      const matchedIndices: number[] = [];
      let scan = cursor;
      let needlePos = 0;
      while (scan < maxLookahead && needlePos < compactNeedle.length) {
        if (/\s/.test(originalText[scan])) {
          scan += 1;
          continue;
        }
        if (lowerOriginal[scan] === compactNeedle[needlePos]) {
          matchedIndices.push(scan);
          needlePos += 1;
        } else if (matchedIndices.length > 0) {
          break;
        }
        scan += 1;
      }

      if (needlePos === compactNeedle.length && matchedIndices.length > 0) {
        const dur = Math.max(40, syl.endTimeMs - syl.startTimeMs);
        const count = matchedIndices.length;
        for (let k = 0; k < count; k += 1) {
          result[matchedIndices[k]] = {
            startTimeMs: syl.startTimeMs + (dur * k) / count,
            endTimeMs: syl.startTimeMs + (dur * (k + 1)) / count,
          };
        }
        cursor = matchedIndices[count - 1] + 1;
      }
      continue;
    }

    const dur = Math.max(40, syl.endTimeMs - syl.startTimeMs);
    const charCount = cleanText.length;
    for (let k = 0; k < charCount; k += 1) {
      const idx = foundAt + k;
      if (idx < length) {
        result[idx] = {
          startTimeMs: syl.startTimeMs + (dur * k) / charCount,
          endTimeMs: syl.startTimeMs + (dur * (k + 1)) / charCount,
        };
      }
    }
    cursor = foundAt + charCount;
  }

  // 向後填補句中與句尾未被音節覆蓋的空白或標點
  let lastTiming: CharTiming | null = null;
  for (let i = 0; i < length; i += 1) {
    if (result[i]) {
      lastTiming = result[i];
    } else if (lastTiming) {
      result[i] = {
        startTimeMs: lastTiming.endTimeMs,
        endTimeMs: lastTiming.endTimeMs,
      };
    }
  }

  // 向前填補句首未被音節覆蓋的引號或符號（如「、（、♪）
  let firstTiming: CharTiming | null = null;
  for (let i = 0; i < length; i += 1) {
    if (result[i]) {
      firstTiming = result[i];
      break;
    }
  }
  if (firstTiming) {
    for (let i = 0; i < length && !result[i]; i += 1) {
      result[i] = {
        startTimeMs: firstTiming.startTimeMs,
        endTimeMs: firstTiming.startTimeMs,
      };
    }
  }

  return result;
}

/**
 * 計算片段 [start, end) 在指定播放時間點的卡拉 OK 進度（0~1；無資料時回傳 -1）
 */
export function computePieceKaraokeProgress(
  start: number,
  end: number,
  charTimings: Array<CharTiming | null>,
  lyricTimeMs: number
): number {
  let pieceStart = Number.POSITIVE_INFINITY;
  let pieceEnd = -1;

  for (let i = start; i < end; i += 1) {
    const timing = charTimings[i];
    if (!timing) continue;
    if (timing.startTimeMs < pieceStart) pieceStart = timing.startTimeMs;
    if (timing.endTimeMs > pieceEnd) pieceEnd = timing.endTimeMs;
  }

  if (pieceEnd < 0 || !Number.isFinite(pieceStart)) return -1;
  if (lyricTimeMs <= pieceStart) return 0;
  if (lyricTimeMs >= pieceEnd) return 1;

  const span = pieceEnd - pieceStart;
  if (span <= 0) return lyricTimeMs >= pieceStart ? 1 : 0;
  return Math.max(0, Math.min(1, (lyricTimeMs - pieceStart) / span));
}

interface GrammarCoreInfo {
  anchor: string;
  needsPrecedingWord: boolean;
}

/**
 * 從文法句型名稱萃取核心日文錨點詞（例如「～のか」→「のか」、「名詞＋で」→「で」且需連帶包住前置單字）
 * 若為跨距句型（如「～から～まで」中間含波浪號）則回傳 null 保留完整範圍
 */
function extractGrammarCoreAnchor(pattern: string): GrammarCoreInfo | null {
  const withoutParens = pattern.replace(/[（(][^）)]*[）)]/g, "").trim();
  if (!withoutParens) return null;

  const trimmedLeading = withoutParens.replace(/^[\u301C\uFF5E~・…]+/, "").trim();
  if (/[\u301C\uFF5E~]/.test(trimmedLeading)) return null;

  const hasConnector = /[＋+]/.test(trimmedLeading);
  const parts = trimmedLeading.split(/[＋+]/).map((s) => s.trim()).filter(Boolean);
  const tail = parts[parts.length - 1] ?? trimmedLeading;

  if (!/[ぁ-ゖァ-ヺー]/.test(tail)) return null;
  return {
    anchor: tail,
    needsPrecedingWord: hasConnector && parts.length >= 2,
  };
}

function expandToPrecedingToken(
  start: number,
  minBound: number,
  originalText: string,
  charMarks: CharAnnotation[]
): number {
  let cursor = start - 1;
  // 僅跳過緊鄰的空白字元
  while (cursor >= minBound && /\s/.test(originalText[cursor])) {
    cursor -= 1;
  }
  if (cursor < minBound) return start;

  const prevTokenIdx = charMarks[cursor]?.tokenIndex;
  if (prevTokenIdx !== undefined) {
    let tokenStart = cursor;
    while (tokenStart > minBound && charMarks[tokenStart - 1]?.tokenIndex === prevTokenIdx) {
      tokenStart -= 1;
    }
    return tokenStart;
  }

  // 若無對應 token，退回緊鄰的前一個完整 Unicode code point 邊界
  const prevChars = Array.from(originalText.slice(minBound, cursor + 1));
  if (prevChars.length === 0) return start;
  const fallbackChars = prevChars.slice(-Math.min(2, prevChars.length)).join("");
  return Math.max(minBound, cursor + 1 - fallbackChars.length);
}

const COLLOQUIAL_CONTRACTIONS: ReadonlyArray<readonly [string, string]> = [
  ["てい", "て"],
  ["でい", "で"],
  ["てお", "と"],
  ["でお", "ど"],
  ["てしま", "ちゃ"],
  ["でしま", "じゃ"],
];

function matchExactOrStem(
  rawExample: string,
  candidate: string
): { offset: number; length: number } | null {
  const exactOffset = rawExample.lastIndexOf(candidate);
  if (exactOffset >= 0) {
    return { offset: exactOffset, length: candidate.length };
  }

  if (candidate.length >= 2 && /[るうくぐすつぬぶむい]$/.test(candidate)) {
    const stem = candidate.slice(0, -1);
    if (stem.length >= 2 || (stem.length === 1 && /[てでとど]/.test(stem))) {
      const stemOffset = rawExample.lastIndexOf(stem);
      if (stemOffset >= 0) {
        return { offset: stemOffset, length: rawExample.length - stemOffset };
      }
    }
  }

  return null;
}

function findAnchorOffsetInExample(
  rawExample: string,
  anchor: string
): { offset: number; length: number } | null {
  const direct = matchExactOrStem(rawExample, anchor);
  if (direct) return direct;

  for (const [fullPrefix, shortPrefix] of COLLOQUIAL_CONTRACTIONS) {
    if (anchor.startsWith(fullPrefix)) {
      const contracted = shortPrefix + anchor.slice(fullPrefix.length);
      const matched = matchExactOrStem(rawExample, contracted);
      if (matched) return matched;
    }
  }

  return null;
}

function resolveGrammarRange(
  originalText: string,
  point: GrammarPoint,
  charMarks: CharAnnotation[]
): { start: number; end: number } | null {
  const rawExample = point.exampleInLine?.trim() ?? "";
  const coreInfo = extractGrammarCoreAnchor(point.pattern ?? "");

  if (rawExample) {
    const found = originalText.indexOf(rawExample);
    if (found >= 0) {
      if (coreInfo && rawExample.length > coreInfo.anchor.length) {
        const matched = findAnchorOffsetInExample(rawExample, coreInfo.anchor);
        if (matched) {
          let anchorStart = found + matched.offset;
          const anchorEnd = anchorStart + matched.length;
          if (coreInfo.needsPrecedingWord) {
            anchorStart = expandToPrecedingToken(anchorStart, found, originalText, charMarks);
          }
          return { start: anchorStart, end: anchorEnd };
        }
      }
      return { start: found, end: found + rawExample.length };
    }
  }

  if (coreInfo) {
    const foundCore = originalText.indexOf(coreInfo.anchor);
    if (foundCore >= 0) {
      const start = coreInfo.needsPrecedingWord
        ? expandToPrecedingToken(foundCore, 0, originalText, charMarks)
        : foundCore;
      return { start, end: foundCore + coreInfo.anchor.length };
    }
  }

  return null;
}

/**
 * 將單字拆解與文法範例直接對應到原句字元區間，產生可互動的標註片段
 */
export function buildAnnotatedSentence(
  originalText: string,
  rubySegments: RubySegment[] | undefined,
  tokens: LyricToken[],
  grammarPoints: GrammarPoint[]
): AnnotatedSpan[] {
  const length = originalText.length;
  if (length === 0) return [];

  const charMarks: CharAnnotation[] = Array.from({ length }, () => ({ grammarIndices: [] }));

  // 優先沿原句語序配對，保留較長詞先定位以避免短詞搶佔長詞內部片段
  const tokenCandidates = tokens
    .map((token, index) => ({ text: token.surface?.trim() ?? "", index }))
    .filter((item) => item.text.length > 0)
    .sort((a, b) => b.text.length - a.text.length || a.index - b.index);

  for (const candidate of tokenCandidates) {
    let searchFrom = 0;
    while (searchFrom < length) {
      const found = originalText.indexOf(candidate.text, searchFrom);
      if (found < 0) break;
      const end = found + candidate.text.length;
      const occupied = charMarks.slice(found, end).some((m) => m.tokenIndex !== undefined);
      if (!occupied) {
        for (let i = found; i < end; i += 1) {
          charMarks[i].tokenIndex = candidate.index;
        }
        break;
      }
      searchFrom = found + 1;
    }
  }

  // 標記文法重點對應的句中片段（允許與單字以及其他文法重疊）
  const grammarStartPositions = new Map<number, number>();
  const grammarEndPositions = new Map<number, number>();
  for (let index = 0; index < grammarPoints.length; index += 1) {
    const range = resolveGrammarRange(originalText, grammarPoints[index], charMarks);
    if (!range) continue;
    for (let i = range.start; i < range.end; i += 1) {
      if (!charMarks[i].grammarIndices.includes(index)) {
        charMarks[i].grammarIndices.push(index);
      }
    }
    grammarStartPositions.set(index, range.start);
    grammarEndPositions.set(index, range.end);
  }

  const sameGrammarList = (a: number[], b: number[]): boolean =>
    a.length === b.length && a.every((val, idx) => val === b[idx]);

  const positionedRuby = fillMissingPositionedRubyFromTokens(
    originalText,
    buildPositionedRuby(originalText, rubySegments),
    tokens
  );
  const spans: AnnotatedSpan[] = [];
  let start = 0;

  while (start < length) {
    const base = charMarks[start];
    let end = start + 1;
    while (
      end < length &&
      charMarks[end].tokenIndex === base.tokenIndex &&
      sameGrammarList(charMarks[end].grammarIndices, base.grammarIndices)
    ) {
      end += 1;
    }

    const startingGrammarIndices: number[] = [];
    const endingGrammarIndices: number[] = [];
    for (const gIdx of base.grammarIndices) {
      if (grammarStartPositions.get(gIdx) === start) {
        startingGrammarIndices.push(gIdx);
      }
      if (grammarEndPositions.get(gIdx) === end) {
        endingGrammarIndices.push(gIdx);
      }
    }

    spans.push({
      key: `${start}-${end}-${base.tokenIndex ?? "x"}-${base.grammarIndices.join(",") || "x"}`,
      text: originalText.slice(start, end),
      start,
      end,
      tokenIndex: base.tokenIndex,
      grammarIndices: [...base.grammarIndices],
      startingGrammarIndices,
      endingGrammarIndices,
      rubyPieces: sliceRubyPieces(originalText, start, end, positionedRuby),
    });

    start = end;
  }

  return spans;
}
