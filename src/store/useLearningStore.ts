import { create } from "zustand";
import { persist } from "zustand/middleware";
import { demoSongs } from "../data/demoSongs";
import type {
  AppView,
  DisplayOptions,
  LlmSettings,
  LyricLine,
  LyricToken,
  SavedVocabItem,
  Song,
  SongMoodGuide,
  ThemeMode,
} from "../types/song";

export type LineAnalysisPatch = Pick<
  LyricLine,
  "rubySegments" | "translationZh" | "tokens" | "grammarPoints" | "analyzed"
>;

export type LineTimingPatch = Pick<LyricLine, "startTimeMs" | "endTimeMs" | "syllables">;

interface LearningState {
  activeView: AppView;
  themeMode: ThemeMode;
  songs: Song[];
  activeSongId: string;
  selectedLineId: string | null;
  savedVocab: SavedVocabItem[];
  llmSettings: LlmSettings;
  displayOptions: DisplayOptions;
  pendingAutoAnalyzeSongId: string | null;
  analyzingSongs: Record<string, { done: number; total: number }>;
  generatingMoodSongs: Record<string, boolean>;

  setActiveView: (view: AppView) => void;
  setPendingAutoAnalyzeSongId: (songId: string | null) => void;
  setSongAnalyzingProgress: (
    songId: string,
    progress: { done: number; total: number } | null
  ) => void;
  setSongGeneratingMood: (songId: string, isGenerating: boolean) => void;
  setThemeMode: (mode: ThemeMode) => void;
  toggleThemeMode: () => void;
  selectSong: (songId: string) => void;
  addSong: (song: Song) => void;
  updateSongMeta: (songId: string, title: string, artist: string) => void;
  updateSongLines: (songId: string, lines: LyricLine[]) => void;
  mergeSongAnalysis: (songId: string, patchesByLineId: Record<string, LineAnalysisPatch>) => void;
  mergeSongTimings: (songId: string, patchesByLineId: Record<string, LineTimingPatch>) => void;
  updateSongMoodGuide: (songId: string, moodGuide: SongMoodGuide) => void;
  updateSongYouTube: (songId: string, youtubeUrl: string, youtubeVideoId?: string) => void;
  updateLineTimestamp: (songId: string, lineId: string, startTimeMs: number) => void;
  updateSongSyncOffset: (songId: string, syncOffsetMs: number) => void;
  clearSongTimestamps: (songId: string) => void;
  deleteSong: (songId: string) => void;
  setSelectedLineId: (lineId: string | null) => void;
  toggleVocab: (
    token: LyricToken,
    sourceSongTitle: string,
    sourceLineText: string,
    sourceSongId?: string,
    sourceLineId?: string
  ) => void;
  openVocabSource: (item: SavedVocabItem) => boolean;
  removeVocab: (vocabId: string) => void;
  restoreVocab: (item: SavedVocabItem) => void;
  updateLlmSettings: (partial: Partial<LlmSettings>) => void;
  toggleDisplayOption: (key: keyof DisplayOptions) => void;
  hydrateFromCloud: (payload: {
    songs: Song[];
    savedVocab: SavedVocabItem[];
    themeMode: ThemeMode;
    displayOptions: DisplayOptions;
  }) => void;
  resetUserData: () => void;
}

const defaultLlmSettings: LlmSettings = {
  provider: "gemini",
  geminiApiKey: "",
  geminiModel: "gemini-3.8-flash",
  openAiBaseUrl: "https://api.openai.com/v1",
  openAiApiKey: "",
  openAiModel: "gpt-4o-mini",
};

const defaultDisplayOptions: DisplayOptions = {
  showRuby: true,
  showTranslation: true,
};

const initialDemoSong = demoSongs[0];

export const useLearningStore = create<LearningState>()(
  persist(
    (set) => ({
      activeView: "study",
      themeMode: "light",
      songs: demoSongs,
      activeSongId: initialDemoSong?.id ?? "",
      selectedLineId: initialDemoSong?.lines[0]?.id ?? null,
      savedVocab: [],
      llmSettings: defaultLlmSettings,
      displayOptions: defaultDisplayOptions,
      pendingAutoAnalyzeSongId: null,
      analyzingSongs: {},
      generatingMoodSongs: {},

      setActiveView: (view) => set({ activeView: view }),

      setPendingAutoAnalyzeSongId: (songId) => set({ pendingAutoAnalyzeSongId: songId }),

      setSongAnalyzingProgress: (songId, progress) =>
        set((state) => {
          const next = { ...state.analyzingSongs };
          if (progress === null) {
            delete next[songId];
          } else {
            next[songId] = progress;
          }
          return { analyzingSongs: next };
        }),

      setSongGeneratingMood: (songId, isGenerating) =>
        set((state) => {
          const next = { ...state.generatingMoodSongs };
          if (!isGenerating) {
            delete next[songId];
          } else {
            next[songId] = true;
          }
          return { generatingMoodSongs: next };
        }),

      setThemeMode: (mode) => set({ themeMode: mode }),

      toggleThemeMode: () =>
        set((state) => ({
          themeMode: state.themeMode === "light" ? "dark" : "light",
        })),

      selectSong: (songId) =>
        set((state) => {
          const target = state.songs.find((s) => s.id === songId);
          return {
            activeSongId: songId,
            selectedLineId: target?.lines[0]?.id ?? null,
            activeView: "study",
          };
        }),

      addSong: (song) =>
        set((state) => ({
          songs: [song, ...state.songs],
          activeSongId: song.id,
          selectedLineId: song.lines[0]?.id ?? null,
          activeView: "study",
        })),

      updateSongMeta: (songId, title, artist) =>
        set((state) => {
          const nextTitle = title.trim();
          if (!nextTitle) return state;
          const nextArtist = artist.trim() || "未填寫歌手";
          const targetSong = state.songs.find((song) => song.id === songId);
          if (!targetSong) return state;
          if (targetSong.title === nextTitle && targetSong.artist === nextArtist) {
            return state;
          }
          const prevTitle = targetSong.title;

          return {
            songs: state.songs.map((song) =>
              song.id === songId
                ? {
                    ...song,
                    title: nextTitle,
                    artist: nextArtist,
                    updatedAt: new Date().toISOString(),
                  }
                : song
            ),
            savedVocab:
              prevTitle !== nextTitle
                ? state.savedVocab.map((item) =>
                    item.sourceSongId === songId ||
                    (!item.sourceSongId && item.sourceSongTitle === prevTitle)
                      ? { ...item, sourceSongTitle: nextTitle }
                      : item
                  )
                : state.savedVocab,
          };
        }),

      updateSongLines: (songId, lines) =>
        set((state) => ({
          songs: state.songs.map((song) =>
            song.id === songId
              ? { ...song, lines, updatedAt: new Date().toISOString() }
              : song
          ),
        })),

      // 欄位級合併分析結果，避免覆蓋分析期間新增的時間軸或逐字音節
      mergeSongAnalysis: (songId, patchesByLineId) =>
        set((state) => {
          const hasSong = state.songs.some((song) => song.id === songId);
          if (!hasSong) return state;

          return {
            songs: state.songs.map((song) => {
              if (song.id !== songId) return song;
              let changed = false;
              const nextLines = song.lines.map((line) => {
                const patch = patchesByLineId[line.id];
                if (!patch) return line;
                changed = true;
                return {
                  ...line,
                  rubySegments: patch.rubySegments,
                  translationZh: patch.translationZh,
                  tokens: patch.tokens,
                  grammarPoints: patch.grammarPoints,
                  analyzed: patch.analyzed,
                };
              });
              if (!changed) return song;
              return {
                ...song,
                lines: nextLines,
                updatedAt: new Date().toISOString(),
              };
            }),
          };
        }),

      // 欄位級合併時間軸與逐字音節，避免覆蓋進行中的 LLM 分析結果
      mergeSongTimings: (songId, patchesByLineId) =>
        set((state) => {
          const hasSong = state.songs.some((song) => song.id === songId);
          if (!hasSong) return state;

          return {
            songs: state.songs.map((song) => {
              if (song.id !== songId) return song;
              let changed = false;
              const nextLines = song.lines.map((line) => {
                const patch = patchesByLineId[line.id];
                if (!patch) return line;
                changed = true;
                return {
                  ...line,
                  startTimeMs: patch.startTimeMs,
                  endTimeMs: patch.endTimeMs,
                  syllables: patch.syllables,
                };
              });
              if (!changed) return song;
              return {
                ...song,
                lines: nextLines,
                updatedAt: new Date().toISOString(),
              };
            }),
          };
        }),

      updateSongMoodGuide: (songId, moodGuide) =>
        set((state) => ({
          songs: state.songs.map((song) =>
            song.id === songId
              ? { ...song, moodGuide, updatedAt: new Date().toISOString() }
              : song
          ),
        })),

      updateSongYouTube: (songId, youtubeUrl, youtubeVideoId) =>
        set((state) => ({
          songs: state.songs.map((song) =>
            song.id === songId
              ? { ...song, youtubeUrl, youtubeVideoId, updatedAt: new Date().toISOString() }
              : song
          ),
        })),

      updateLineTimestamp: (songId, lineId, startTimeMs) =>
        set((state) => ({
          songs: state.songs.map((song) =>
            song.id === songId
              ? {
                  ...song,
                  updatedAt: new Date().toISOString(),
                  lines: song.lines.map((line) =>
                    line.id === lineId
                      ? { ...line, startTimeMs: Math.max(0, Math.round(startTimeMs)) }
                      : line
                  ),
                }
              : song
          ),
        })),

      updateSongSyncOffset: (songId, syncOffsetMs) =>
        set((state) => {
          const clampedOffset = Math.max(-30000, Math.min(30000, Math.round(syncOffsetMs)));
          return {
            songs: state.songs.map((song) =>
              song.id === songId
                ? {
                    ...song,
                    syncOffsetMs: clampedOffset,
                    updatedAt: new Date().toISOString(),
                  }
                : song
            ),
          };
        }),

      clearSongTimestamps: (songId) =>
        set((state) => ({
          songs: state.songs.map((song) =>
            song.id === songId
              ? {
                  ...song,
                  syncOffsetMs: 0,
                  updatedAt: new Date().toISOString(),
                  lines: song.lines.map((line) => ({
                    ...line,
                    startTimeMs: undefined,
                    endTimeMs: undefined,
                    syllables: undefined,
                  })),
                }
              : song
          ),
        })),

      deleteSong: (songId) =>
        set((state) => {
          const remaining = state.songs.filter((s) => s.id !== songId);
          const nextActive =
            state.activeSongId === songId ? remaining[0]?.id ?? "" : state.activeSongId;
          const nextSong = remaining.find((s) => s.id === nextActive);

          const nextAnalyzing = { ...state.analyzingSongs };
          delete nextAnalyzing[songId];
          const nextGeneratingMood = { ...state.generatingMoodSongs };
          delete nextGeneratingMood[songId];

          return {
            songs: remaining,
            activeSongId: nextActive,
            selectedLineId:
              state.activeSongId === songId
                ? nextSong?.lines[0]?.id ?? null
                : state.selectedLineId,
            analyzingSongs: nextAnalyzing,
            generatingMoodSongs: nextGeneratingMood,
            pendingAutoAnalyzeSongId:
              state.pendingAutoAnalyzeSongId === songId ? null : state.pendingAutoAnalyzeSongId,
          };
        }),

      setSelectedLineId: (lineId) => set({ selectedLineId: lineId }),

      toggleVocab: (token, sourceSongTitle, sourceLineText, sourceSongId, sourceLineId) =>
        set((state) => {
          const key = `${token.baseForm || token.surface}::${token.reading}`;
          const exists = state.savedVocab.find((item) => item.id === key);
          if (exists) {
            return { savedVocab: state.savedVocab.filter((item) => item.id !== key) };
          }
          const newItem: SavedVocabItem = {
            id: key,
            surface: token.surface,
            reading: token.reading,
            baseForm: token.baseForm || token.surface,
            partOfSpeech: token.partOfSpeech,
            meaningZh: token.meaningZh,
            jlptLevel: token.jlptLevel,
            sourceSongId,
            sourceLineId,
            sourceSongTitle,
            sourceLineText,
            savedAt: new Date().toISOString(),
          };
          return { savedVocab: [newItem, ...state.savedVocab] };
        }),

      openVocabSource: (item) => {
        let matched = false;
        set((state) => {
          const targetSong =
            (item.sourceSongId
              ? state.songs.find((s) => s.id === item.sourceSongId)
              : undefined) ??
            state.songs.find((s) => s.title === item.sourceSongTitle);

          if (!targetSong) return state;
          matched = true;

          const normalizedLine = item.sourceLineText.trim();
          const targetLine =
            (item.sourceLineId
              ? targetSong.lines.find((l) => l.id === item.sourceLineId)
              : undefined) ??
            targetSong.lines.find((l) => l.originalText.trim() === normalizedLine) ??
            targetSong.lines[0];

          return {
            activeSongId: targetSong.id,
            selectedLineId: targetLine?.id ?? null,
            activeView: "study",
          };
        });
        return matched;
      },

      removeVocab: (vocabId) =>
        set((state) => ({
          savedVocab: state.savedVocab.filter((item) => item.id !== vocabId),
        })),

      restoreVocab: (item) =>
        set((state) => {
          if (state.savedVocab.some((existing) => existing.id === item.id)) {
            return state;
          }
          return { savedVocab: [item, ...state.savedVocab] };
        }),

      updateLlmSettings: (partial) =>
        set((state) => ({
          llmSettings: { ...state.llmSettings, ...partial },
        })),

      toggleDisplayOption: (key) =>
        set((state) => ({
          displayOptions: {
            ...state.displayOptions,
            [key]: !state.displayOptions[key],
          },
        })),

      hydrateFromCloud: ({ songs, savedVocab, themeMode, displayOptions }) =>
        set((state) => {
          const nextActiveSong =
            songs.find((s) => s.id === state.activeSongId) ?? songs[0] ?? null;
          const nextSelectedLineId =
            nextActiveSong &&
            nextActiveSong.lines.some((l) => l.id === state.selectedLineId)
              ? state.selectedLineId
              : nextActiveSong?.lines[0]?.id ?? null;

          return {
            songs,
            savedVocab,
            themeMode,
            displayOptions,
            activeSongId: nextActiveSong?.id ?? "",
            selectedLineId: nextSelectedLineId,
          };
        }),

      // 登出時隔離前一位帳號的本機歌曲與單字，避免切換帳號時誤上傳
      resetUserData: () =>
        set({
          songs: demoSongs,
          activeSongId: initialDemoSong?.id ?? "",
          selectedLineId: initialDemoSong?.lines[0]?.id ?? null,
          savedVocab: [],
          pendingAutoAnalyzeSongId: null,
          analyzingSongs: {},
          generatingMoodSongs: {},
        }),
    }),
    {
      name: "kashinote:store-v1",
      version: 2,
      // 排除高頻變動的 selectedLineId，避免播放換句時頻繁同步序列化整份曲庫
      partialize: (state) => ({
        themeMode: state.themeMode,
        songs: state.songs,
        activeSongId: state.activeSongId,
        savedVocab: state.savedVocab,
        llmSettings: state.llmSettings,
        displayOptions: state.displayOptions,
      }),
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<LearningState>;
        // 只要本機曾存過曲庫陣列（包含已全數刪空），就尊重使用者狀態不自動補回示範曲
        const songs = Array.isArray(persisted.songs) ? persisted.songs : currentState.songs;
        const activeSong =
          songs.find((song) => song.id === persisted.activeSongId) ?? songs[0];

        return {
          ...currentState,
          ...persisted,
          songs,
          activeSongId: activeSong?.id ?? "",
          selectedLineId: activeSong?.lines[0]?.id ?? null,
          savedVocab: Array.isArray(persisted.savedVocab) ? persisted.savedVocab : [],
          themeMode: persisted.themeMode === "dark" ? "dark" : "light",
          llmSettings: {
            ...defaultLlmSettings,
            ...(persisted.llmSettings ?? {}),
          },
          displayOptions: {
            ...defaultDisplayOptions,
            ...(persisted.displayOptions ?? {}),
          },
        };
      },
    }
  )
);
