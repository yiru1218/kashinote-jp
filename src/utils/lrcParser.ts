import type { LyricLine } from "../types/song";

export function createLineId(index: number): string {
  return `line-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
}

const SRT_TIMECODE_LINE_PATTERN =
  /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/;

const LRC_TIMESTAMP_GLOBAL_PATTERN = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const LRC_METADATA_PATTERN = /^\[(ar|ti|al|by|offset|re|ve|length):.*\]$/i;
const SRT_HTML_TAG_PATTERN = /<\/?(?:i|b|u|font|span|ruby|rt|rp)(?:\s+[^>]*)?>/gi;

function parseLrcTimestampMs(minutesStr: string, secondsStr: string, fracRaw = "0"): number {
  const minutes = Number(minutesStr);
  const seconds = Number(secondsStr);
  const fracMs =
    fracRaw.length === 3 ? Number(fracRaw) : Number(fracRaw.padEnd(2, "0")) * 10;
  return (minutes * 60 + seconds) * 1000 + fracMs;
}

/**
 * 解析 LRC（含壓縮多時間戳）/ SRT / 純文字歌詞，保留時間軸（若有）
 */
export function parseLyricsInput(rawInput: string): LyricLine[] {
  const normalized = rawInput.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  // 嚴格偵測 SRT 時間軸格式，避免純文字歌詞出現 "-->" 時被誤判
  if (SRT_TIMECODE_LINE_PATTERN.test(normalized)) {
    return parseSrt(normalized);
  }

  const rows = normalized.split("\n");
  const lines: LyricLine[] = [];
  let hasAnyTimestamp = false;

  for (const rawRow of rows) {
    const trimmed = rawRow.trim();
    if (!trimmed) continue;

    // 略過 LRC metadata 標籤，如 [ar:...] [ti:...]
    if (LRC_METADATA_PATTERN.test(trimmed)) continue;

    // 擷取行首所有連續時間戳，支援壓縮格式如 [00:12.50][01:20.30] 副歌
    const timestamps: number[] = [];
    let cursor = 0;
    LRC_TIMESTAMP_GLOBAL_PATTERN.lastIndex = 0;

    while (cursor < trimmed.length) {
      LRC_TIMESTAMP_GLOBAL_PATTERN.lastIndex = cursor;
      const match = LRC_TIMESTAMP_GLOBAL_PATTERN.exec(trimmed);
      if (!match || match.index !== cursor) break;
      timestamps.push(parseLrcTimestampMs(match[1], match[2], match[3]));
      cursor = match.index + match[0].length;
    }

    if (timestamps.length > 0) {
      const text = trimmed.slice(cursor).trim();
      if (!text) continue;
      hasAnyTimestamp = true;

      for (const startTimeMs of timestamps) {
        lines.push({
          id: createLineId(lines.length),
          startTimeMs,
          originalText: text,
          translationZh: "",
          tokens: [],
          grammarPoints: [],
          analyzed: false,
        });
      }
    } else {
      lines.push({
        id: createLineId(lines.length),
        originalText: trimmed,
        translationZh: "",
        tokens: [],
        grammarPoints: [],
        analyzed: false,
      });
    }
  }

  // 若含多時間戳展開或檔案時間亂序，依 startTimeMs 穩定排序
  if (hasAnyTimestamp && lines.every((line) => line.startTimeMs !== undefined)) {
    lines.sort((a, b) => (a.startTimeMs ?? 0) - (b.startTimeMs ?? 0));
  }

  return lines;
}

function parseSrt(rawSrt: string): LyricLine[] {
  const blocks = rawSrt.split(/\n{2,}/);
  const lines: LyricLine[] = [];

  for (const block of blocks) {
    const blockLines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const timeLineIndex = blockLines.findIndex((l) => SRT_TIMECODE_LINE_PATTERN.test(l));
    if (timeLineIndex < 0) continue;

    const match = blockLines[timeLineIndex].match(SRT_TIMECODE_LINE_PATTERN);
    if (!match) continue;

    const startTimeMs =
      ((Number(match[1]) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000 +
      Number(match[4]);
    const endTimeMs =
      ((Number(match[5]) * 60 + Number(match[6])) * 60 + Number(match[7])) * 1000 +
      Number(match[8]);

    const text = blockLines
      .slice(timeLineIndex + 1)
      .join(" ")
      .replace(SRT_HTML_TAG_PATTERN, "")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!text) continue;

    lines.push({
      id: createLineId(lines.length),
      startTimeMs,
      endTimeMs: endTimeMs > startTimeMs ? endTimeMs : undefined,
      originalText: text,
      translationZh: "",
      tokens: [],
      grammarPoints: [],
      analyzed: false,
    });
  }

  lines.sort((a, b) => (a.startTimeMs ?? 0) - (b.startTimeMs ?? 0));
  return lines;
}

/**
 * 產生簡單的文字雜湊，供 LLM 快取 key 使用
 */
export function hashText(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
