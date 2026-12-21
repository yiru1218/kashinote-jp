import { describe, expect, it } from "vitest";
import { extractYouTubeVideoId, formatTimeMs } from "../youtube";

describe("extractYouTubeVideoId", () => {
  const sampleId = "dQw4w9WgXcQ";

  it("支援直接輸入 11 碼影片 ID 與各種 YouTube 網址格式", () => {
    expect(extractYouTubeVideoId(sampleId)).toBe(sampleId);
    expect(extractYouTubeVideoId(`https://www.youtube.com/watch?v=${sampleId}&t=30`)).toBe(sampleId);
    expect(extractYouTubeVideoId(`https://youtu.be/${sampleId}?si=abc`)).toBe(sampleId);
    expect(extractYouTubeVideoId(`https://music.youtube.com/watch?v=${sampleId}`)).toBe(sampleId);
    expect(extractYouTubeVideoId(`https://www.youtube.com/shorts/${sampleId}`)).toBe(sampleId);
    expect(extractYouTubeVideoId(`https://www.youtube-nocookie.com/embed/${sampleId}`)).toBe(sampleId);
    expect(extractYouTubeVideoId(`https://www.youtube.com/v/${sampleId}`)).toBe(sampleId);
  });

  it("支援省略 https:// 協定的 YouTube 網址", () => {
    expect(extractYouTubeVideoId(`youtu.be/${sampleId}`)).toBe(sampleId);
    expect(extractYouTubeVideoId(`www.youtube.com/watch?v=${sampleId}`)).toBe(sampleId);
  });

  it("遇到無效網址或空字串回傳 undefined", () => {
    expect(extractYouTubeVideoId("")).toBeUndefined();
    expect(extractYouTubeVideoId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeUndefined();
    expect(extractYouTubeVideoId("not-a-valid-id")).toBeUndefined();
  });
});

describe("formatTimeMs", () => {
  it("正確格式化毫秒並安全處理異常數值", () => {
    expect(formatTimeMs(0)).toBe("00:00");
    expect(formatTimeMs(65400)).toBe("01:05");
    expect(formatTimeMs(undefined)).toBe("--:--");
    expect(formatTimeMs(-100)).toBe("--:--");
    expect(formatTimeMs(Number.NaN)).toBe("--:--");
    expect(formatTimeMs(Number.POSITIVE_INFINITY)).toBe("--:--");
  });
});
