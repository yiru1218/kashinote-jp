import { describe, expect, it } from "vitest";
import { demoSongs } from "../../data/demoSongs";
import {
  buildAnnotatedSentence,
  buildCharTimingMap,
  computePieceKaraokeProgress,
  normalizeRubySegments,
} from "../annotateSentence";

describe("buildAnnotatedSentence", () => {
  it("正確標註示範曲第一句的全部文法重點（含 A が B を〜）", () => {
    const firstLine = demoSongs[0].lines[0];
    const spans = buildAnnotatedSentence(
      firstLine.originalText,
      firstLine.rubySegments,
      firstLine.tokens,
      firstLine.grammarPoints
    );

    const allGrammarIndices = new Set(spans.flatMap((s) => s.grammarIndices));
    expect(allGrammarIndices.has(0)).toBe(true);
    expect(allGrammarIndices.has(1)).toBe(true);
    expect(spans.map((s) => s.text).join("")).toBe(firstLine.originalText);
  });

  it("支援口語縮約與名詞＋助詞前置詞擴張", () => {
    const text = "悲しい顔で笑ってる";
    const tokens = [
      {
        surface: "顔",
        reading: "かお",
        baseForm: "顔",
        partOfSpeech: "名詞",
        meaningZh: "表情、臉",
      },
      {
        surface: "笑ってる",
        reading: "わらってる",
        baseForm: "笑う",
        partOfSpeech: "動詞",
        meaningZh: "笑著",
      },
    ];
    const grammarPoints = [
      {
        pattern: "名詞＋で",
        explanationZh: "表示狀態或方式",
        exampleInLine: "顔で",
      },
      {
        pattern: "〜ている",
        explanationZh: "口語省略い",
        exampleInLine: "笑ってる",
      },
    ];

    const spans = buildAnnotatedSentence(text, undefined, tokens, grammarPoints);
    const g0Text = spans
      .filter((s) => s.grammarIndices.includes(0))
      .map((s) => s.text)
      .join("");
    const g1Text = spans
      .filter((s) => s.grammarIndices.includes(1))
      .map((s) => s.text)
      .join("");

    expect(g0Text).toBe("顔で");
    expect(g1Text).toBe("てる");
  });

  it("當 rubySegments 多出空白或空白位置與原句不同時，不遺漏中間漢字振假名", () => {
    const text = "決して辿り付かない 海へ行こう";
    const rubySegments = [
      { text: "決", reading: "けっ" },
      { text: "して" },
      { text: " " },
      { text: "辿", reading: "たど" },
      { text: "り" },
      { text: "付", reading: "つ" },
      { text: "かない" },
      { text: " " },
      { text: "海", reading: "うみ" },
      { text: "へ" },
      { text: "行", reading: "い" },
      { text: "こう" },
    ];

    const spans = buildAnnotatedSentence(text, rubySegments, [], []);
    const allRuby = spans
      .flatMap((s) => s.rubyPieces)
      .filter((p) => p.reading)
      .map((p) => `${p.text}(${p.reading})`);

    expect(allRuby).toEqual(["決(けっ)", "辿(たど)", "付(つ)", "海(うみ)", "行(い)"]);
  });

  it("自動剝離送假名與接頭平假名，避免重複標音且保留熟字訓", () => {
    const normalized = normalizeRubySegments([
      { text: "解れた", reading: "ほつれた" },
      { text: "引っぱって", reading: "ひっぱって" },
      { text: "お花", reading: "おはな" },
      { text: "今日", reading: "きょう" },
      { text: "カタカナ", reading: "かたかな" },
    ]);

    expect(normalized).toEqual([
      { text: "解", reading: "ほつ" },
      { text: "れた" },
      { text: "引", reading: "ひ" },
      { text: "っぱって" },
      { text: "お" },
      { text: "花", reading: "はな" },
      { text: "今日", reading: "きょう" },
      { text: "カタカナ" },
    ]);
  });
});

describe("buildCharTimingMap & computePieceKaraokeProgress", () => {
  it("向前填補開頭符號時間並避免單音節跳躍到句尾", () => {
    const text = "「朝の光が窓を叩いている」";
    const timings = buildCharTimingMap(text, [
      { text: "朝", startTimeMs: 1000, endTimeMs: 1400 },
      { text: "の", startTimeMs: 1400, endTimeMs: 1600 },
      { text: "光", startTimeMs: 1600, endTimeMs: 2000 },
    ]);

    // 開頭「應向前繼承「朝」的開始時間
    expect(timings[0]?.startTimeMs).toBe(1000);
    // 結尾」應向後繼承最後有效音節的結束時間
    expect(timings[text.length - 1]?.endTimeMs).toBe(2000);

    expect(computePieceKaraokeProgress(1, 2, timings, 1000)).toBe(0);
    expect(computePieceKaraokeProgress(1, 2, timings, 1200)).toBeCloseTo(0.5, 2);
    expect(computePieceKaraokeProgress(1, 2, timings, 1500)).toBe(1);
  });
});
