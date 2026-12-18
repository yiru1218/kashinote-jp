import type { LyricLine } from "../types/song";

function createLineId(index: number): string {
  return `line-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * 解析 LRC / SRT / 純文字歌詞，保留時間軸（若有）
 */
export function parseLyricsInput(rawInput: string): LyricLine[] {
  const normalized = rawInput.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  // 判斷是否為 SRT 格式（包含 --> 時間軸）
  if (normalized.includes("-->")) {
    return parseSrt(normalized);
  }

  // 逐行解析 LRC 或純文字
  const lrcPattern = /^\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]\s*(.*)$/;
  const rows = normalized.split("\n");
  const lines: LyricLine[] = [];

  for (const rawRow of rows) {
    const trimmed = rawRow.trim();
    if (!trimmed) continue;

    // 略過 LRC metadata 標籤，如 [ar:...] [ti:...]
    if (/^\[(ar|ti|al|by|offset|re|ve):.*\]$/i.test(trimmed)) continue;

    const match = trimmed.match(lrcPattern);
    if (match) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracRaw = match[3] ?? "0";
      const fracMs = fracRaw.length === 3 ? Number(fracRaw) : Number(fracRaw.padEnd(2, "0")) * 10;
      const text = match[4].trim();
      if (!text) continue;

      lines.push({
        id: createLineId(lines.length),
        startTimeMs: (minutes * 60 + seconds) * 1000 + fracMs,
        originalText: text,
        translationZh: "",
        tokens: [],
        grammarPoints: [],
        analyzed: false,
      });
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

  return lines;
}

function parseSrt(rawSrt: string): LyricLine[] {
  const blocks = rawSrt.split(/\n{2,}/);
  const timePattern = /(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->/;
  const lines: LyricLine[] = [];

  for (const block of blocks) {
    const blockLines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const timeLineIndex = blockLines.findIndex((l) => timePattern.test(l));
    if (timeLineIndex < 0) continue;

    const match = blockLines[timeLineIndex].match(timePattern);
    if (!match) continue;

    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    const ms = Number(match[4]);
    const text = blockLines.slice(timeLineIndex + 1).join(" ").trim();
    if (!text) continue;

    lines.push({
      id: createLineId(lines.length),
      startTimeMs: ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms,
      originalText: text,
      translationZh: "",
      tokens: [],
      grammarPoints: [],
      analyzed: false,
    });
  }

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
