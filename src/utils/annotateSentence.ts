import type { GrammarPoint, LyricToken, RubySegment } from "../types/song";

export interface InlineRubyPiece {
  text: string;
  reading?: string;
}

export interface AnnotatedSpan {
  key: string;
  text: string;
  start: number;
  end: number;
  tokenIndex?: number;
  grammarIndex?: number;
  grammarIndices: number[];
  startingGrammarIndices: number[];
  endingGrammarIndices: number[];
  rubyPieces: InlineRubyPiece[];
}

export type ActiveAnnotation =
  | { type: "token"; index: number }
  | { type: "grammar"; index: number }
  | null;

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

function buildPositionedRuby(originalText: string, rubySegments?: RubySegment[]): PositionedRuby[] {
  if (!rubySegments || rubySegments.length === 0) return [];

  const result: PositionedRuby[] = [];
  let cursor = 0;

  for (const segment of rubySegments) {
    if (!segment.text) continue;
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
  }

  return result;
}

function sliceRubyPieces(
  originalText: string,
  start: number,
  end: number,
  positionedRuby: PositionedRuby[]
): InlineRubyPiece[] {
  if (positionedRuby.length === 0) {
    return [{ text: originalText.slice(start, end) }];
  }

  const pieces: InlineRubyPiece[] = [];
  let cursor = start;

  for (const seg of positionedRuby) {
    if (seg.end <= cursor) continue;
    if (seg.start >= end) break;

    // 補上前段沒有對應 ruby segment 的純文字
    if (seg.start > cursor) {
      pieces.push({ text: originalText.slice(cursor, seg.start) });
    }

    const sliceStart = Math.max(seg.start, cursor);
    const sliceEnd = Math.min(seg.end, end);
    const isFullSegment = sliceStart === seg.start && sliceEnd === seg.end;

    pieces.push({
      text: originalText.slice(sliceStart, sliceEnd),
      // 若單字切開了一個 ruby 區塊，僅在完整覆蓋該段時保留讀音避免錯位
      reading: isFullSegment ? seg.reading : undefined,
    });
    cursor = sliceEnd;
  }

  if (cursor < end) {
    pieces.push({ text: originalText.slice(cursor, end) });
  }

  return pieces;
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

  // 若中間出現 波浪號（含 U+301C 〜、U+FF5E ～、U+007E ~，如 〜から〜まで），代表跨距句型，不縮短範圍
  const trimmedLeading = withoutParens.replace(/^[\u301C\uFF5E~・…]+/, "").trim();
  if (/[\u301C\uFF5E~]/.test(trimmedLeading)) return null;

  // 若包含「＋」或「+」（如 名詞＋で、動詞未然形＋んで），標記需往前包含緊鄰的前置單字
  const hasConnector = /[＋+]/.test(trimmedLeading);
  const parts = trimmedLeading.split(/[＋+]/).map((s) => s.trim()).filter(Boolean);
  const tail = parts[parts.length - 1] ?? trimmedLeading;

  // 只接受包含平假名／片假名／漢字的實際日文詞，排除純中文術語（如「命令形」）
  if (!/[ぁ-ゖァ-ヺー]/.test(tail)) return null;
  return {
    anchor: tail,
    needsPrecedingWord: hasConnector && parts.length >= 2,
  };
}

function expandToPrecedingToken(
  start: number,
  minBound: number,
  charMarks: CharAnnotation[]
): number {
  let cursor = start - 1;
  // 略過空白
  while (cursor >= minBound && charMarks[cursor]?.tokenIndex === undefined && cursor > start - 2) {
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

  return Math.max(minBound, start - 2);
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

  // 處理動詞／形容詞辭書形在句中產生活用變化（例如「に暮れる」→「に暮れた」、「になる」→「になった」、「てく」→「てった」）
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

  // 處理日文常見口語縮約（ている→てる、ていく→てく、ておく→とく、てしまう→ちゃう 等）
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
      // 只要能在 exampleInLine 內精準定位核心文法詞（如「まで」「のか」「で」「に暮れた」），就收斂到最精準的位置
      if (coreInfo && rawExample.length > coreInfo.anchor.length) {
        const matched = findAnchorOffsetInExample(rawExample, coreInfo.anchor);
        if (matched) {
          let anchorStart = found + matched.offset;
          const anchorEnd = anchorStart + matched.length;
          if (coreInfo.needsPrecedingWord) {
            anchorStart = expandToPrecedingToken(anchorStart, found, charMarks);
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
        ? expandToPrecedingToken(foundCore, 0, charMarks)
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

  // 先標記單字（較長的詞優先，避免短詞覆蓋長詞）
  const tokenCandidates = tokens
    .map((token, index) => ({ text: token.surface?.trim() ?? "", index }))
    .filter((item) => item.text.length > 0)
    .sort((a, b) => b.text.length - a.text.length);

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

  // 再標記文法重點對應的句中片段（允許與單字以及其他文法重疊）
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

  const positionedRuby = buildPositionedRuby(originalText, rubySegments);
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
      grammarIndex: base.grammarIndices[0],
      grammarIndices: [...base.grammarIndices],
      startingGrammarIndices,
      endingGrammarIndices,
      rubyPieces: sliceRubyPieces(originalText, start, end, positionedRuby),
    });

    start = end;
  }

  return spans;
}
