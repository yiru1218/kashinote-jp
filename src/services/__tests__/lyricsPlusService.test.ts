import { describe, expect, it } from "vitest";
import type { LyricLine } from "../../types/song";
import { mergeWordTimingsIntoLines } from "../lyricsPlusService";

function makeLine(id: string, text: string, startTimeMs?: number): LyricLine {
  return {
    id,
    originalText: text,
    startTimeMs,
    translationZh: "",
    tokens: [],
    grammarPoints: [],
    analyzed: false,
  };
}

function makeFetchedLine(
  id: string,
  text: string,
  syllables: Array<{ text: string; startTimeMs: number; endTimeMs: number }>
): LyricLine {
  return {
    id,
    originalText: text,
    startTimeMs: syllables[0]?.startTimeMs,
    endTimeMs: syllables[syllables.length - 1]?.endTimeMs,
    syllables,
    translationZh: "",
    tokens: [],
    grammarPoints: [],
    analyzed: false,
  };
}

describe("mergeWordTimingsIntoLines", () => {
  it("keeps exact per-line MV startTimeMs even when MV has intro and mid-song interlude offsets", () => {
    const existingLines: LyricLine[] = [
      makeLine("l1", "多分、私じゃなくていいね", 14000),
      makeLine("l2", "余裕のない二人だったし", 17000),
      // 模擬 MV 中段多出額外劇情偏移（+22s 而非 +14s）
      makeLine("l3", "ずっと話そうと思ってた", 34000),
      makeLine("l4", "きっと私たち合わないね", 38000),
    ];

    const fetchedLines: LyricLine[] = [
      makeFetchedLine("f1", "多分、私じゃなくていいね", [
        { text: "多分、", startTimeMs: 500, endTimeMs: 1500 },
        { text: "私じゃなくていいね", startTimeMs: 1500, endTimeMs: 3200 },
      ]),
      makeFetchedLine("f2", "余裕のない二人だったし", [
        { text: "余裕のない", startTimeMs: 4000, endTimeMs: 5200 },
        { text: "二人だったし", startTimeMs: 5200, endTimeMs: 6800 },
      ]),
      makeFetchedLine("f3", "ずっと話そうと思ってた", [
        { text: "ずっと話そうと思ってた", startTimeMs: 12000, endTimeMs: 15000 },
      ]),
      makeFetchedLine("f4", "きっと私たち合わないね", [
        { text: "きっと私たち合わないね", startTimeMs: 16000, endTimeMs: 18500 },
      ]),
    ];

    const { lines, matchedCount } = mergeWordTimingsIntoLines(existingLines, fetchedLines);

    expect(matchedCount).toBe(4);
    expect(lines[0].startTimeMs).toBe(14000);
    expect(lines[1].startTimeMs).toBe(17000);
    expect(lines[2].startTimeMs).toBe(34000);
    expect(lines[3].startTimeMs).toBe(38000);
    // 句內逐字相對時間保留（0.5s~1.5s -> 14.0s~15.0s）
    expect(lines[0].syllables?.[0]).toEqual({
      text: "多分",
      startTimeMs: 14000,
      endTimeMs: 15000,
    });
    expect(lines[0].syllables?.[1]).toEqual({
      text: "私じゃなくていいね",
      startTimeMs: 15000,
      endTimeMs: 16700,
    });
  });

  it("keeps raw LyricsPlus timings when existing lines have no timestamps", () => {
    const existingLines: LyricLine[] = [
      makeLine("l1", "多分、私じゃなくていいね"),
      makeLine("l2", "余裕のない二人だったし"),
    ];
    const fetchedLines: LyricLine[] = [
      makeFetchedLine("f1", "多分、私じゃなくていいね", [
        { text: "多分、私じゃなくていいね", startTimeMs: 500, endTimeMs: 3200 },
      ]),
      makeFetchedLine("f2", "余裕のない二人だったし", [
        { text: "余裕のない二人だったし", startTimeMs: 4000, endTimeMs: 6800 },
      ]),
    ];

    const { lines, matchedCount } = mergeWordTimingsIntoLines(existingLines, fetchedLines);

    expect(matchedCount).toBe(2);
    expect(lines[0].startTimeMs).toBe(500);
    expect(lines[1].startTimeMs).toBe(4000);
  });
});
