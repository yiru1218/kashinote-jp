import { describe, expect, it } from "vitest";
import type { Song } from "../../types/song";
import { mergeLocalAndCloudData } from "../cloudSyncService";
import { parseYouTubeMusicTitle } from "../youtubeMetaService";

function createSong(overrides: Partial<Song>): Song {
  return {
    id: "song-1",
    title: "測試曲",
    artist: "測試歌手",
    sourceType: "custom",
    createdAt: "2025-01-01T00:00:00.000Z",
    updatedAt: "2025-01-01T00:00:00.000Z",
    lines: [],
    ...overrides,
  };
}

describe("mergeLocalAndCloudData", () => {
  it("以 updatedAt 較新者勝出，並在雲端缺少 syncOffsetMs 時保留本機偏移值", () => {
    const localOlder = createSong({
      id: "s1",
      title: "本地舊版",
      syncOffsetMs: -200,
      updatedAt: "2025-02-01T00:00:00.000Z",
    });
    const cloudNewer = createSong({
      id: "s1",
      title: "雲端新版",
      syncOffsetMs: undefined,
      updatedAt: "2025-03-01T00:00:00.000Z",
    });
    const localNewer = createSong({
      id: "s2",
      title: "本地新版",
      updatedAt: "2025-04-01T00:00:00.000Z",
    });

    const result = mergeLocalAndCloudData(
      {
        songs: [localOlder, localNewer],
        savedVocab: [],
        preferences: {
          themeMode: "dark",
          displayOptions: { showRuby: true, showTranslation: true },
        },
      },
      {
        songs: [cloudNewer],
        savedVocab: [],
        preferences: null,
      }
    );

    const s1 = result.mergedSongs.find((s) => s.id === "s1");
    expect(s1?.title).toBe("雲端新版");
    expect(s1?.syncOffsetMs).toBe(-200);
    expect(result.songsToUpload.map((s) => s.id)).toEqual(["s2"]);
    expect(result.shouldUploadPreferences).toBe(true);
  });

  it("既有雲端帳號登入時，若雲端已無示範曲則不會讓本機預設示範曲復活", () => {
    const localDemo = createSong({
      id: "demo-morning-station",
      title: "朝露のホーム（示範曲）",
      sourceType: "demo",
    });
    const cloudCustom = createSong({
      id: "song-user-1",
      title: "夜に駆ける",
      sourceType: "custom",
    });

    const result = mergeLocalAndCloudData(
      {
        songs: [localDemo],
        savedVocab: [],
        preferences: {
          themeMode: "light",
          displayOptions: { showRuby: true, showTranslation: true },
        },
      },
      {
        songs: [cloudCustom],
        savedVocab: [],
        preferences: {
          themeMode: "dark",
          displayOptions: { showRuby: true, showTranslation: true },
        },
      }
    );

    expect(result.mergedSongs.map((s) => s.id)).toEqual(["song-user-1"]);
    expect(result.songsToUpload).toHaveLength(0);
  });

  it("既有雲端帳號已清空全部歌曲（含示範曲）但存有偏好時，登入也不會塞回示範曲", () => {
    const localDemo = createSong({
      id: "demo-morning-station",
      sourceType: "demo",
    });

    const result = mergeLocalAndCloudData(
      {
        songs: [localDemo],
        savedVocab: [],
        preferences: {
          themeMode: "light",
          displayOptions: { showRuby: true, showTranslation: true },
        },
      },
      {
        songs: [],
        savedVocab: [],
        preferences: {
          themeMode: "dark",
          displayOptions: { showRuby: true, showTranslation: true },
        },
      }
    );

    expect(result.mergedSongs).toHaveLength(0);
    expect(result.songsToUpload).toHaveLength(0);
  });

  it("全新空白雲端帳號首次登入時仍會保留並同步本機示範曲", () => {
    const localDemo = createSong({
      id: "demo-morning-station",
      sourceType: "demo",
    });

    const result = mergeLocalAndCloudData(
      {
        songs: [localDemo],
        savedVocab: [],
        preferences: {
          themeMode: "light",
          displayOptions: { showRuby: true, showTranslation: true },
        },
      },
      {
        songs: [],
        savedVocab: [],
        preferences: null,
      }
    );

    expect(result.mergedSongs.map((s) => s.id)).toEqual(["demo-morning-station"]);
    expect(result.songsToUpload.map((s) => s.id)).toEqual(["demo-morning-station"]);
  });
});

describe("parseYouTubeMusicTitle", () => {
  it("先清除前綴雜訊括號再擷取日式書名號歌名", () => {
    const parsed = parseYouTubeMusicTitle(
      "【公式MV】YOASOBI「夜に駆ける」 Official Music Video",
      "Ayase / YOASOBI Official Channel"
    );
    expect(parsed.title).toBe("夜に駆ける");
    expect(parsed.artist).toBe("YOASOBI");
  });

  it("可解析 歌手 - 歌名 格式", () => {
    const parsed = parseYouTubeMusicTitle(
      "米津玄師 - KICK BACK / Kenshi Yonezu",
      "Kenshi Yonezu Official"
    );
    expect(parsed.title).toBe("KICK BACK");
    expect(parsed.artist).toBe("米津玄師");
  });
});
