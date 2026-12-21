import { describe, expect, it } from "vitest";
import { hashText, parseLyricsInput } from "../lrcParser";

describe("parseLyricsInput", () => {
  it("可解析標準 LRC 並跳過 metadata 標籤", () => {
    const raw = `
[ti:朝露のホーム]
[ar:KashiNote]
[00:01.50] 朝の光が窓を叩いている
[01:02.345] 言いそびれた言葉をポケットにしまった
`;
    const lines = parseLyricsInput(raw);
    expect(lines).toHaveLength(2);
    expect(lines[0].startTimeMs).toBe(1500);
    expect(lines[0].originalText).toBe("朝の光が窓を叩いている");
    expect(lines[1].startTimeMs).toBe(62345);
  });

  it("支援壓縮多時間戳 LRC 展開並依時間排序", () => {
    const raw = `
[00:10.00][01:20.50] 忘れたくても忘れられない声がある
[00:30.00] 次の駅まであと少し歩いてみよう
`;
    const lines = parseLyricsInput(raw);
    expect(lines).toHaveLength(3);
    expect(lines.map((l) => l.startTimeMs)).toEqual([10000, 30000, 80500]);
    expect(lines[0].originalText).toBe("忘れたくても忘れられない声がある");
    expect(lines[2].originalText).toBe("忘れたくても忘れられない声がある");
  });

  it("可解析 SRT 並保留 endTimeMs 與清除基本樣式標籤", () => {
    const raw = `1
00:00:01,200 --> 00:00:04,800
<i>朝の光が窓を叩いている</i>

2
00:00:05,000 --> 00:00:09,500
言いそびれた言葉を
ポケットにしまった
`;
    const lines = parseLyricsInput(raw);
    expect(lines).toHaveLength(2);
    expect(lines[0].startTimeMs).toBe(1200);
    expect(lines[0].endTimeMs).toBe(4800);
    expect(lines[0].originalText).toBe("朝の光が窓を叩いている");
    expect(lines[1].startTimeMs).toBe(5000);
    expect(lines[1].endTimeMs).toBe(9500);
    expect(lines[1].originalText).toBe("言いそびれた言葉を ポケットにしまった");
  });

  it("純文字歌詞包含 --> 箭頭時不會誤判為 SRT", () => {
    const raw = "A --> B へと向かう\n次の駅まで歩こう";
    const lines = parseLyricsInput(raw);
    expect(lines).toHaveLength(2);
    expect(lines[0].originalText).toBe("A --> B へと向かう");
    expect(lines[0].startTimeMs).toBeUndefined();
  });

  it("hashText 針對相同輸入產生一致雜湊、不同輸入產生不同雜湊", () => {
    expect(hashText("朝の光")).toBe(hashText("朝の光"));
    expect(hashText("朝の光")).not.toBe(hashText("夜の光"));
  });
});
