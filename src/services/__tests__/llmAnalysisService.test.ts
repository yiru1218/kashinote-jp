import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LlmSettings, LyricLine } from "../../types/song";
import { analyzeLyricLines, analyzeSongMoodGuide } from "../llmAnalysisService";

function makeLine(id: string, originalText: string): LyricLine {
  return {
    id,
    originalText,
    translationZh: "",
    tokens: [],
    grammarPoints: [],
    analyzed: false,
  };
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

const BASE_SETTINGS: LlmSettings = {
  provider: "gemini",
  geminiApiKey: "test-gemini-key",
  geminiModel: "gemini-2.5-flash",
  openAiApiKey: "test-openai-key",
  openAiBaseUrl: "https://api.openai.com/v1",
  openAiModel: "gpt-4o-mini",
};

describe("llmAnalysisService", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
    });
    vi.stubGlobal("localStorage", createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends systemInstruction, responseSchema, songContext, and precedingContext for Gemini", async () => {
    const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      requests.push({ url: String(input), body });

      const userText = (
        (body.contents as Array<{ parts: Array<{ text: string }> }>)[0]?.parts[0]?.text ?? ""
      );
      const lineMatches = [...userText.matchAll(/^(\d+): (.+)$/gm)];
      const responseLines = lineMatches.map((m) => ({
        index: Number(m[1]),
        translationZh: `譯：${m[2]}`,
        rubySegments: [{ text: m[2] }],
        tokens: [],
        grammarPoints: [],
      }));

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: JSON.stringify({ lines: responseLines }) }],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    // 14 句唯一歌詞會分成 2 批（12 + 2），第 2 批應帶入前 2 句作為前文語境
    const lines = Array.from({ length: 14 }, (_, i) => makeLine(`l-${i}`, `歌詞テスト${i}`));
    const result = await analyzeLyricLines(lines, BASE_SETTINGS, {
      forceRefresh: true,
      songContext: { title: "夜に駆ける", artist: "YOASOBI" },
    });

    expect(result).toHaveLength(14);
    expect(result.every((l) => l.analyzed)).toBe(true);
    expect(requests).toHaveLength(2);

    const firstBody = requests[0].body as {
      systemInstruction?: { parts?: Array<{ text?: string }> };
      contents?: Array<{ parts?: Array<{ text?: string }> }>;
      generationConfig?: { responseMimeType?: string; responseSchema?: Record<string, unknown> };
    };
    expect(firstBody.systemInstruction?.parts?.[0]?.text).toContain("輸出範例");
    expect(firstBody.generationConfig?.responseMimeType).toBe("application/json");
    expect(firstBody.generationConfig?.responseSchema).toBeDefined();

    const firstUserText = firstBody.contents?.[0]?.parts?.[0]?.text ?? "";
    expect(firstUserText).toContain("歌曲：夜に駆ける");
    expect(firstUserText).toContain("歌手：YOASOBI");
    expect(firstUserText).not.toContain("前文語境");

    const secondUserText =
      (requests[1].body as { contents?: Array<{ parts?: Array<{ text?: string }> }> }).contents?.[0]
        ?.parts?.[0]?.text ?? "";
    expect(secondUserText).toContain("前文語境");
    expect(secondUserText).toContain("歌詞テスト10");
    expect(secondUserText).toContain("歌詞テスト11");
  });

  it("uses strict json_schema on official OpenAI endpoint and sanitizes nullable fields", async () => {
    let capturedBody: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    lines: [
                      {
                        index: 0,
                        translationZh: "回望夜晚",
                        rubySegments: [
                          { text: "夜", reading: "よる" },
                          { text: "に", reading: null },
                        ],
                        tokens: [],
                        grammarPoints: [
                          {
                            pattern: "～に",
                            explanationZh: "表示時間點",
                            exampleInLine: null,
                          },
                        ],
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    const openAiSettings: LlmSettings = {
      ...BASE_SETTINGS,
      provider: "openai",
      openAiBaseUrl: "https://api.openai.com/v1",
    };

    const result = await analyzeLyricLines([makeLine("l-1", "夜に")], openAiSettings, {
      forceRefresh: true,
    });

    expect((capturedBody.response_format as { type?: string })?.type).toBe("json_schema");
    expect((capturedBody.messages as Array<{ role: string; content: string }>)[0].role).toBe("system");
    expect((capturedBody.messages as Array<{ role: string; content: string }>)[0].content).toContain(
      "輸出範例"
    );
    expect(result[0].rubySegments).toEqual([{ text: "夜", reading: "よる" }, { text: "に" }]);
    expect(result[0].grammarPoints[0].exampleInLine).toBeUndefined();
  });

  it("falls back to json_object on non-official OpenAI-compatible endpoints", async () => {
    let capturedBody: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    lines: [
                      {
                        index: 0,
                        translationZh: "你好",
                        rubySegments: [{ text: "こんにちは" }],
                        tokens: [],
                        grammarPoints: [],
                      },
                    ],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    const localSettings: LlmSettings = {
      ...BASE_SETTINGS,
      provider: "openai",
      openAiBaseUrl: "http://localhost:11434/v1",
    };

    await analyzeLyricLines([makeLine("l-1", "こんにちは")], localSettings, {
      forceRefresh: true,
    });

    expect(capturedBody.response_format).toEqual({ type: "json_object" });
  });

  it("sends structured schema and systemInstruction for analyzeSongMoodGuide", async () => {
    let capturedBody: Record<string, unknown> = {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        moodTags: ["深夜獨白", "微苦"],
                        themeZh: "描寫深夜裡回顧過往的孤獨與釋懷。",
                        toneStyleZh: "大量使用口語縮略，語氣貼近內心獨白。",
                        keyMotifs: [{ term: "夜", meaningZh: "象徵內心沉澱的時刻" }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      })
    );

    const guide = await analyzeSongMoodGuide(
      "夜に駆ける",
      "YOASOBI",
      [makeLine("l-1", "沈むように溶けてゆくように")],
      BASE_SETTINGS
    );

    const body = capturedBody as {
      systemInstruction?: { parts?: Array<{ text?: string }> };
      contents?: Array<{ parts?: Array<{ text?: string }> }>;
      generationConfig?: { responseSchema?: Record<string, unknown> };
    };
    expect(body.systemInstruction?.parts?.[0]?.text).toContain("不要附帶括號讀音或中文翻譯");
    expect(body.contents?.[0]?.parts?.[0]?.text).toContain("去重後節錄");
    expect(body.generationConfig?.responseSchema).toBeDefined();
    expect(guide.moodTags).toEqual(["深夜獨白", "微苦"]);
    expect(guide.keyMotifs).toEqual([{ term: "夜", meaningZh: "象徵內心沉澱的時刻" }]);
  });
});
