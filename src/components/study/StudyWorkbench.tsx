//* =========================================================================
//* 🎯 Component: StudyWorkbench
//* 📄 Description: 主學習工作台（YouTube 同步播放、手動打軸、歌詞列表、逐句分析）
//* =========================================================================

// #region ⚛️ React Core
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
// #endregion

// #region 📦 Third-party
import {
  BookText,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Disc3,
  Loader2,
  Mic2,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { useYouTubePlayer } from "../../hooks/useYouTubePlayer";
import {
  analyzeLyricLines,
  analyzeSongMoodGuide,
  hasConfiguredApiKey,
} from "../../services/llmAnalysisService";
import type { LrcLibTrack } from "../../services/lrclibService";
import {
  fetchLyricsPlusLyrics,
  mergeWordTimingsIntoLines,
} from "../../services/lyricsPlusService";
import { formatDurationSec } from "../../services/youtubeMetaService";
import { useLearningStore, type LineTimingPatch } from "../../store/useLearningStore";
import type { LyricLine } from "../../types/song";
import { parseLyricsInput } from "../../utils/lrcParser";
import { extractYouTubeVideoId, formatTimeMs } from "../../utils/youtube";
import LrcLibSearchPanel from "../common/LrcLibSearchPanel";
import AnalysisPanel from "./AnalysisPanel";
import LyricRow from "./LyricRow";
import PlayerDeck from "./PlayerDeck";
import SongMoodCard from "./SongMoodCard";
// #endregion

// 提前換句以抵銷 YouTube 時間回報延遲，讓每句首字在起音瞬間就能亮起；且不搶佔前一句的演唱時間
const TIGHT_GAP_THRESHOLD_MS = 600;
const TIGHT_SWITCH_LEAD_MS = 250;
const NORMAL_SWITCH_LEAD_MS = 260;

// 模組層級保存各歌曲解析的 AbortController，確保切換分頁再回來時仍可取消背景解析
const analysisAbortBySong = new Map<string, AbortController>();

function resolvePlayingLineId(
  lines: LyricLine[],
  currentTimeMs: number,
  syncOffsetMs: number
): string | null {
  let currentId: string | null = null;
  let prevEndMs: number | undefined;

  for (const line of lines) {
    if (line.startTimeMs === undefined) continue;
    const isTightTransition =
      prevEndMs !== undefined && line.startTimeMs - prevEndMs <= TIGHT_GAP_THRESHOLD_MS;
    const leadMs = isTightTransition ? TIGHT_SWITCH_LEAD_MS : NORMAL_SWITCH_LEAD_MS;
    const earliestAllowedMs = !isTightTransition && prevEndMs !== undefined ? prevEndMs : 0;
    const rawSwitchMs = Math.max(earliestAllowedMs, line.startTimeMs - leadMs);
    const switchTimeMs = Math.max(0, rawSwitchMs + syncOffsetMs);

    if (switchTimeMs <= currentTimeMs) {
      currentId = line.id;
    }
    prevEndMs = line.endTimeMs;
  }

  return currentId;
}

interface SyncStampButtonProps {
  subscribeTime: (listener: (timeMs: number) => void) => () => void;
  getSnapshotTimeMs: () => number;
  onStamp: () => void;
}

const SyncStampButton = ({
  subscribeTime,
  getSnapshotTimeMs,
  onStamp,
}: SyncStampButtonProps) => {
  const currentTimeMs = useSyncExternalStore(
    subscribeTime,
    getSnapshotTimeMs,
    getSnapshotTimeMs
  );
  return (
    <button type="button" className="btn btn--primary sync-banner__btn" onClick={onStamp}>
      記錄目前時間 ({formatTimeMs(currentTimeMs)})
    </button>
  );
};

interface StudyWorkbenchProps {
  onOpenImportModal: () => void;
}

const StudyWorkbench = ({ onOpenImportModal }: StudyWorkbenchProps) => {
  // #region 💾 Local State
  const [isSyncMode, setIsSyncMode] = useState(false);
  const [isLoopLine, setIsLoopLine] = useState(false);
  const [isInspectingAnnotation, setIsInspectingAnnotation] = useState(false);
  const [isPausedByInspect, setIsPausedByInspect] = useState(false);
  const [isMoodDrawerOpen, setIsMoodDrawerOpen] = useState(false);
  const [isVideoCollapsed, setIsVideoCollapsed] = useState(false);
  const [isFetchingWordSync, setIsFetchingWordSync] = useState(false);
  const [playingLineId, setPlayingLineId] = useState<string | null>(null);
  const [analysisNotice, setAnalysisNotice] = useState("");
  const [analysisError, setAnalysisError] = useState("");
  const [moodError, setMoodError] = useState("");
  const [quickLyrics, setQuickLyrics] = useState("");
  const [quickYoutubeUrl, setQuickYoutubeUrl] = useState("");
  const [youtubeError, setYoutubeError] = useState("");
  const [showQuickLrcSearch, setShowQuickLrcSearch] = useState(false);
  const [showReselectTimingPanel, setShowReselectTimingPanel] = useState(false);
  const [isEditingMeta, setIsEditingMeta] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editArtist, setEditArtist] = useState("");
  // #endregion

  // #region 🎣 Hooks
  const song = useLearningStore(
    (state) => state.songs.find((item) => item.id === state.activeSongId) ?? state.songs[0] ?? null
  );
  const songId = song?.id ?? "";
  const selectedLineId = useLearningStore((state) => state.selectedLineId);
  const savedVocab = useLearningStore((state) => state.savedVocab);
  const llmSettings = useLearningStore((state) => state.llmSettings);
  const displayOptions = useLearningStore((state) => state.displayOptions);
  const pendingAutoAnalyzeSongId = useLearningStore((state) => state.pendingAutoAnalyzeSongId);
  const analysisProgressState = useLearningStore((state) =>
    songId ? state.analyzingSongs[songId] ?? null : null
  );
  const isGeneratingMood = useLearningStore((state) =>
    songId ? Boolean(state.generatingMoodSongs[songId]) : false
  );

  const setActiveView = useLearningStore((state) => state.setActiveView);
  const setPendingAutoAnalyzeSongId = useLearningStore(
    (state) => state.setPendingAutoAnalyzeSongId
  );
  const setSongAnalyzingProgress = useLearningStore((state) => state.setSongAnalyzingProgress);
  const setSongGeneratingMood = useLearningStore((state) => state.setSongGeneratingMood);
  const setSelectedLineId = useLearningStore((state) => state.setSelectedLineId);
  const updateSongMeta = useLearningStore((state) => state.updateSongMeta);
  const updateSongLines = useLearningStore((state) => state.updateSongLines);
  const mergeSongAnalysis = useLearningStore((state) => state.mergeSongAnalysis);
  const mergeSongTimings = useLearningStore((state) => state.mergeSongTimings);
  const updateSongMoodGuide = useLearningStore((state) => state.updateSongMoodGuide);
  const updateSongYouTube = useLearningStore((state) => state.updateSongYouTube);
  const updateLineTimestamp = useLearningStore((state) => state.updateLineTimestamp);
  const updateSongSyncOffset = useLearningStore((state) => state.updateSongSyncOffset);
  const clearSongTimestamps = useLearningStore((state) => state.clearSongTimestamps);
  const toggleVocab = useLearningStore((state) => state.toggleVocab);
  const toggleDisplayOption = useLearningStore((state) => state.toggleDisplayOption);

  const isAnalyzing = analysisProgressState !== null;
  const analysisProgress = analysisProgressState
    ? `${analysisProgressState.done} / ${analysisProgressState.total}`
    : "";

  const isMountedRef = useRef(true);
  const activeSongIdRef = useRef(songId);
  activeSongIdRef.current = songId;
  const autoMoodAttemptedRef = useRef<Set<string>>(new Set());
  const noticeTimerRef = useRef<number | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);
  const pausedByInspectRef = useRef(false);
  const playingLineIdRef = useRef<string | null>(null);
  const wordSyncAbortRef = useRef<AbortController | null>(null);

  const {
    containerRef,
    isReady,
    isPlaying,
    settledTimeMs,
    durationMs,
    playbackRate,
    isMuted,
    playerError,
    subscribeTime,
    getSnapshotTimeMs,
    seekTo,
    togglePlay,
    play,
    pause,
    setPlaybackRate,
    toggleMute,
    getExactCurrentTimeMs,
    getInterpolatedTimeMs,
  } = useYouTubePlayer(song?.youtubeVideoId);

  const syncOffsetMs = song?.syncOffsetMs ?? 0;

  const getAdjustedTimeMs = useCallback(
    (rawTimeMs: number): number => Math.max(0, rawTimeMs + syncOffsetMs),
    [syncOffsetMs]
  );

  // 一次掃描計算統計數據，避免渲染期重複 3 次 filter
  const { syncedCount, wordSyncedCount, analyzedCount } = useMemo(() => {
    if (!song) return { syncedCount: 0, wordSyncedCount: 0, analyzedCount: 0 };
    let synced = 0;
    let wordSynced = 0;
    let analyzed = 0;
    for (const line of song.lines) {
      if (line.startTimeMs !== undefined) synced += 1;
      if (Array.isArray(line.syllables) && line.syllables.length > 0) wordSynced += 1;
      if (line.analyzed) analyzed += 1;
    }
    return { syncedCount: synced, wordSyncedCount: wordSynced, analyzedCount: analyzed };
  }, [song]);

  const selectedLineIndex = useMemo(() => {
    if (!song || song.lines.length === 0) return -1;
    const idx = song.lines.findIndex((line) => line.id === selectedLineId);
    return idx >= 0 ? idx : 0;
  }, [song, selectedLineId]);

  const selectedLine = useMemo(() => {
    if (!song || selectedLineIndex < 0) return null;
    return song.lines[selectedLineIndex] ?? null;
  }, [song, selectedLineIndex]);

  const playingLine = useMemo(() => {
    if (!song || !playingLineId) return null;
    return song.lines.find((line) => line.id === playingLineId) ?? null;
  }, [song, playingLineId]);

  // 優先採用該句本身的 endTimeMs（若有），避免兩句之間有長間奏時循環拉過整段間奏
  const loopEndMs = useMemo(() => {
    if (!song || selectedLineIndex < 0 || selectedLine?.startTimeMs === undefined) return null;
    const selectedAdjustedMs = Math.max(0, selectedLine.startTimeMs + syncOffsetMs);

    let nextAdjustedMs: number | null = null;
    for (let i = selectedLineIndex + 1; i < song.lines.length; i += 1) {
      const nextTime = song.lines[i].startTimeMs;
      if (nextTime !== undefined) {
        const candidate = Math.max(0, nextTime + syncOffsetMs);
        if (candidate > selectedAdjustedMs) {
          nextAdjustedMs = candidate;
          break;
        }
      }
    }

    if (
      selectedLine.endTimeMs !== undefined &&
      selectedLine.endTimeMs > selectedLine.startTimeMs
    ) {
      const endAdjustedMs = Math.max(selectedAdjustedMs + 300, selectedLine.endTimeMs + syncOffsetMs);
      return nextAdjustedMs !== null ? Math.min(endAdjustedMs, nextAdjustedMs) : endAdjustedMs;
    }

    return nextAdjustedMs ?? selectedAdjustedMs + 8000;
  }, [song, selectedLineIndex, selectedLine, syncOffsetMs]);

  // 切歌時完整重置所有曲目相關的暫態 UI 狀態並中止前曲逐字抓取
  useEffect(() => {
    wordSyncAbortRef.current?.abort();
    wordSyncAbortRef.current = null;
    setIsFetchingWordSync(false);
    setIsSyncMode(false);
    setIsLoopLine(false);
    setIsInspectingAnnotation(false);
    setIsPausedByInspect(false);
    pausedByInspectRef.current = false;
    setIsMoodDrawerOpen(false);
    setAnalysisNotice("");
    setAnalysisError("");
    setMoodError("");
    setYoutubeError("");
    setQuickLyrics("");
    setQuickYoutubeUrl("");
    setShowQuickLrcSearch(false);
    setShowReselectTimingPanel(false);
    setIsEditingMeta(false);
    playingLineIdRef.current = null;
    setPlayingLineId(null);
  }, [songId]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      wordSyncAbortRef.current?.abort();
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // 若切換到無時間軸的歌詞句，自動解除單句循環避免狀態卡死
  useEffect(() => {
    if (isLoopLine && selectedLine?.startTimeMs === undefined) {
      setIsLoopLine(false);
    }
  }, [isLoopLine, selectedLine?.startTimeMs]);

  // 以 ref 封裝高頻時間檢查所需參數，透過外部訂閱僅在「換句／循環／檢視暫停」時觸發 React 更新
  const playbackWatchRef = useRef({
    lines: song?.lines ?? [],
    syncOffsetMs,
    isPlaying,
    isReady,
    hasVideo: Boolean(song?.youtubeVideoId),
    isLoopLine,
    isInspectingAnnotation,
    isSyncMode,
    selectedLineStartMs: selectedLine?.startTimeMs,
    loopEndMs,
  });
  playbackWatchRef.current = {
    lines: song?.lines ?? [],
    syncOffsetMs,
    isPlaying,
    isReady,
    hasVideo: Boolean(song?.youtubeVideoId),
    isLoopLine,
    isInspectingAnnotation,
    isSyncMode,
    selectedLineStartMs: selectedLine?.startTimeMs,
    loopEndMs,
  };

  useEffect(() => {
    const handleTimeUpdate = (timeMs: number) => {
      const ctx = playbackWatchRef.current;
      const nextId = resolvePlayingLineId(ctx.lines, timeMs, ctx.syncOffsetMs);
      if (nextId !== playingLineIdRef.current) {
        playingLineIdRef.current = nextId;
        setPlayingLineId(nextId);
      }

      if (
        !ctx.isPlaying ||
        ctx.isSyncMode ||
        !ctx.hasVideo ||
        !ctx.isReady ||
        ctx.selectedLineStartMs === undefined ||
        ctx.loopEndMs === null
      ) {
        return;
      }

      const selectedAdjustedMs = Math.max(0, ctx.selectedLineStartMs + ctx.syncOffsetMs);

      if (ctx.isLoopLine && timeMs >= ctx.loopEndMs - 50) {
        seekTo(selectedAdjustedMs);
        return;
      }

      // 檢視單字或文法時，確認播放時間在該句範圍內、抵達句尾且尚未觸發暫停才自動暫停
      if (
        ctx.isInspectingAnnotation &&
        !ctx.isLoopLine &&
        !pausedByInspectRef.current &&
        timeMs >= selectedAdjustedMs &&
        timeMs >= ctx.loopEndMs - 50
      ) {
        pausedByInspectRef.current = true;
        setIsPausedByInspect(true);
        pause();
      }
    };

    handleTimeUpdate(getSnapshotTimeMs());
    return subscribeTime(handleTimeUpdate);
  }, [subscribeTime, getSnapshotTimeMs, seekTo, pause]);

  // 當歌詞時間軸或偏移量變更時，立即重新同步目前對應句
  useEffect(() => {
    const nextId = resolvePlayingLineId(song?.lines ?? [], getSnapshotTimeMs(), syncOffsetMs);
    if (nextId !== playingLineIdRef.current) {
      playingLineIdRef.current = nextId;
      setPlayingLineId(nextId);
    }
  }, [song?.lines, syncOffsetMs, getSnapshotTimeMs]);

  useEffect(() => {
    if (playingLineId && isPlaying && !isSyncMode && !isLoopLine && !isInspectingAnnotation) {
      setSelectedLineId(playingLineId);
    }
  }, [playingLineId, isPlaying, isSyncMode, isLoopLine, isInspectingAnnotation, setSelectedLineId]);

  // 移開單字／文法（結束檢視）時，若是因檢視而被自動暫停，延遲 120ms 後恢復播放
  useEffect(() => {
    if (isInspectingAnnotation) return;
    if (!pausedByInspectRef.current) return;

    const resumeTimer = window.setTimeout(() => {
      if (!pausedByInspectRef.current) return;
      pausedByInspectRef.current = false;
      setIsPausedByInspect(false);
      if (!isSyncMode && song?.youtubeVideoId && isReady) {
        play();
      }
    }, 120);

    return () => window.clearTimeout(resumeTimer);
  }, [isInspectingAnnotation, isSyncMode, song?.youtubeVideoId, isReady, play]);

  const prevIsPlayingRef = useRef(isPlaying);
  useEffect(() => {
    const wasPlaying = prevIsPlayingRef.current;
    prevIsPlayingRef.current = isPlaying;
    if (!wasPlaying && isPlaying && isPausedByInspect) {
      pausedByInspectRef.current = false;
      setIsPausedByInspect(false);
    }
  }, [isPlaying, isPausedByInspect]);

  const showAnalysisNotice = useCallback((message: string, forSongId?: string) => {
    if (!isMountedRef.current) return;
    if (forSongId && activeSongIdRef.current !== forSongId) return;

    setAnalysisNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) {
        setAnalysisNotice("");
      }
      noticeTimerRef.current = null;
    }, 4500);
  }, []);

  // #region 🌐 API Services
  const runGenerateMoodGuide = useCallback(
    async (
      targetSongId: string,
      songTitle: string,
      songArtist: string,
      linesToAnalyze: LyricLine[]
    ) => {
      if (linesToAnalyze.length === 0) return;
      if (!hasConfiguredApiKey(llmSettings)) {
        if (activeSongIdRef.current === targetSongId) {
          setMoodError("尚未設定 LLM API Key，請先至「設定」頁面填入。");
        }
        return;
      }

      if (activeSongIdRef.current === targetSongId) {
        setMoodError("");
      }
      setSongGeneratingMood(targetSongId, true);
      try {
        const guide = await analyzeSongMoodGuide(
          songTitle,
          songArtist,
          linesToAnalyze,
          llmSettings
        );
        updateSongMoodGuide(targetSongId, guide);
        showAnalysisNotice("曲目意境導讀已生成，可點上方「意境導讀」展開檢視！", targetSongId);
      } catch (error) {
        if (isMountedRef.current && activeSongIdRef.current === targetSongId) {
          setMoodError(error instanceof Error ? error.message : "生成意境導讀時發生未知錯誤。");
        }
      } finally {
        setSongGeneratingMood(targetSongId, false);
      }
    },
    [llmSettings, setSongGeneratingMood, updateSongMoodGuide, showAnalysisNotice]
  );

  const handleAnalyzeSong = useCallback(
    async (forceRefresh = false) => {
      if (!song || song.lines.length === 0) return;
      if (!hasConfiguredApiKey(llmSettings)) {
        setAnalysisError("尚未設定 LLM API Key，請先至「設定」頁面填入。");
        return;
      }

      setAnalysisError("");
      setAnalysisNotice("");

      const targetSongId = song.id;
      const targetSongTitle = song.title;
      const targetSongArtist = song.artist;
      const shouldGenerateMood = !song.moodGuide || forceRefresh;
      const uniqueCount = new Set(
        song.lines.map((line) => line.originalText.trim().replace(/\s+/g, " ")).filter(Boolean)
      ).size;

      analysisAbortBySong.get(targetSongId)?.abort();
      const controller = new AbortController();
      analysisAbortBySong.set(targetSongId, controller);
      setSongAnalyzingProgress(targetSongId, {
        done: 0,
        total: uniqueCount > 0 ? uniqueCount : song.lines.length,
      });

      try {
        const analyzedLines = await analyzeLyricLines(song.lines, llmSettings, {
          forceRefresh,
          signal: controller.signal,
          songContext: {
            title: targetSongTitle,
            artist: targetSongArtist,
          },
          onProgress: (done, total) => {
            setSongAnalyzingProgress(targetSongId, { done, total });
          },
          // 欄位級合併，避免覆蓋分析期間新增的時間軸或逐字音節
          onPartialPatches: (patches) => {
            mergeSongAnalysis(targetSongId, patches);
          },
        });

        const allAnalyzed = analyzedLines.length > 0 && analyzedLines.every((l) => l.analyzed);
        if (allAnalyzed && shouldGenerateMood) {
          autoMoodAttemptedRef.current.add(targetSongId);
          showAnalysisNotice("所有句子解析完成，正在自動生成意境導讀...", targetSongId);
          void runGenerateMoodGuide(targetSongId, targetSongTitle, targetSongArtist, analyzedLines);
        } else {
          showAnalysisNotice("整首歌詞解析完成！", targetSongId);
        }
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          showAnalysisNotice("已取消解析，已完成的句子已自動保留。", targetSongId);
        } else if (isMountedRef.current && activeSongIdRef.current === targetSongId) {
          setAnalysisError(error instanceof Error ? error.message : "解析時發生未知錯誤。");
        }
      } finally {
        if (analysisAbortBySong.get(targetSongId) === controller) {
          analysisAbortBySong.delete(targetSongId);
        }
        setSongAnalyzingProgress(targetSongId, null);
      }
    },
    [
      song,
      llmSettings,
      setSongAnalyzingProgress,
      mergeSongAnalysis,
      showAnalysisNotice,
      runGenerateMoodGuide,
    ]
  );

  const handleGenerateMoodGuide = useCallback(async () => {
    if (!song || song.lines.length === 0) return;
    await runGenerateMoodGuide(song.id, song.title, song.artist, song.lines);
  }, [song, runGenerateMoodGuide]);

  const handleCancelAnalyze = useCallback(() => {
    if (!songId) return;
    analysisAbortBySong.get(songId)?.abort();
  }, [songId]);

  const handleFetchWordSync = useCallback(async () => {
    if (!song || song.lines.length === 0 || isFetchingWordSync) return;

    const targetSongId = song.id;
    const controller = new AbortController();
    wordSyncAbortRef.current?.abort();
    wordSyncAbortRef.current = controller;

    setIsFetchingWordSync(true);
    setAnalysisError("");

    try {
      const result = await fetchLyricsPlusLyrics({
        title: song.title,
        artist: song.artist,
        durationSec: durationMs > 0 ? durationMs / 1000 : undefined,
        signal: controller.signal,
      });

      if (controller.signal.aborted || activeSongIdRef.current !== targetSongId) return;

      if (!result || result.type !== "Word") {
        showAnalysisNotice("LyricsPlus 目前查無此曲的逐字卡拉 OK 時間軸。", targetSongId);
        return;
      }

      const { lines: mergedLines, matchedCount } = mergeWordTimingsIntoLines(
        song.lines,
        result.lines
      );
      if (matchedCount === 0) {
        showAnalysisNotice("有找到逐字歌詞，但與目前歌詞文字差異過大無法自動對應。", targetSongId);
        return;
      }

      // 欄位級合併時間軸，避免覆蓋同時進行中的 LLM 分析結果
      const timingPatches: Record<string, LineTimingPatch> = {};
      for (const line of mergedLines) {
        timingPatches[line.id] = {
          startTimeMs: line.startTimeMs,
          endTimeMs: line.endTimeMs,
          syllables: line.syllables,
        };
      }
      mergeSongTimings(targetSongId, timingPatches);
      showAnalysisNotice(
        `已套用逐字卡拉 OK 時間軸（${matchedCount}/${song.lines.length} 句，來源：${result.source}）！`,
        targetSongId
      );
    } catch {
      if (!controller.signal.aborted && activeSongIdRef.current === targetSongId) {
        showAnalysisNotice("查詢 LyricsPlus 逐字時間軸失敗，請稍後再試。", targetSongId);
      }
    } finally {
      if (wordSyncAbortRef.current === controller) {
        wordSyncAbortRef.current = null;
      }
      if (isMountedRef.current && activeSongIdRef.current === targetSongId) {
        setIsFetchingWordSync(false);
      }
    }
  }, [song, isFetchingWordSync, durationMs, mergeSongTimings, showAnalysisNotice]);
  // #endregion

  // #region ⚙️ Logic / Handlers
  const hasApiKey = hasConfiguredApiKey(llmSettings);

  const handleStampCurrentLine = useCallback(() => {
    if (!song || song.lines.length === 0) return;
    const currentIndex = song.lines.findIndex((line) => line.id === (selectedLine?.id ?? ""));
    const targetIndex = currentIndex >= 0 ? currentIndex : 0;
    const targetLine = song.lines[targetIndex];
    const nowMs = getExactCurrentTimeMs();

    updateLineTimestamp(song.id, targetLine.id, Math.max(0, nowMs - syncOffsetMs));

    const nextLine = song.lines[targetIndex + 1];
    if (nextLine) {
      setSelectedLineId(nextLine.id);
    }
  }, [song, selectedLine?.id, getExactCurrentTimeMs, updateLineTimestamp, syncOffsetMs, setSelectedLineId]);

  const handleStampRef = useRef(handleStampCurrentLine);
  handleStampRef.current = handleStampCurrentLine;

  // 手動打軸空白鍵監聽：固定依賴避免反覆拆裝，並排除輸入元件與長按重複事件
  useEffect(() => {
    if (!isSyncMode || !songId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)
      ) {
        return;
      }
      if (event.code !== "Space") return;
      event.preventDefault();
      handleStampRef.current();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSyncMode, songId]);

  useEffect(() => {
    if (!song || !pendingAutoAnalyzeSongId || pendingAutoAnalyzeSongId !== song.id) return;
    setPendingAutoAnalyzeSongId(null);
    if (song.lines.length > 0 && hasConfiguredApiKey(llmSettings)) {
      void handleAnalyzeSong(false);
    }
  }, [song, pendingAutoAnalyzeSongId, llmSettings, setPendingAutoAnalyzeSongId, handleAnalyzeSong]);

  // 若歌曲的所有句子皆已解析完成但尚未有意境導讀，自動補執行一次意境導讀
  useEffect(() => {
    if (!song || song.lines.length === 0 || song.moodGuide) return;
    if (isAnalyzing || isGeneratingMood) return;
    if (!hasConfiguredApiKey(llmSettings)) return;
    if (autoMoodAttemptedRef.current.has(song.id)) return;

    const allLinesAnalyzed = song.lines.every((line) => line.analyzed);
    if (!allLinesAnalyzed) return;

    autoMoodAttemptedRef.current.add(song.id);
    void runGenerateMoodGuide(song.id, song.title, song.artist, song.lines);
  }, [song, isAnalyzing, isGeneratingMood, llmSettings, runGenerateMoodGuide]);

  const handleStartEditMeta = () => {
    if (!song) return;
    setEditTitle(song.title);
    setEditArtist(song.artist === "未填寫歌手" ? "" : song.artist);
    setIsEditingMeta(true);
  };

  const handleSaveEditMeta = () => {
    if (!song) return;
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) return;
    updateSongMeta(song.id, trimmedTitle, editArtist);
    setIsEditingMeta(false);
  };

  const handleCancelEditMeta = () => {
    setIsEditingMeta(false);
  };

  const handleNavigateLine = useCallback(
    (delta: -1 | 1) => {
      if (!song || selectedLineIndex < 0) return;
      const nextIndex = selectedLineIndex + delta;
      const targetLine = song.lines[nextIndex];
      if (!targetLine) return;

      pausedByInspectRef.current = false;
      setIsPausedByInspect(false);
      setSelectedLineId(targetLine.id);
      if (
        !isSyncMode &&
        isPlaying &&
        song.youtubeVideoId &&
        isReady &&
        targetLine.startTimeMs !== undefined
      ) {
        seekTo(getAdjustedTimeMs(targetLine.startTimeMs));
      }
    },
    [song, selectedLineIndex, setSelectedLineId, isSyncMode, isPlaying, isReady, seekTo, getAdjustedTimeMs]
  );

  const handlePrevLine = useMemo(
    () => (selectedLineIndex > 0 ? () => handleNavigateLine(-1) : undefined),
    [selectedLineIndex, handleNavigateLine]
  );

  const handleNextLine = useMemo(
    () =>
      song && selectedLineIndex >= 0 && selectedLineIndex < song.lines.length - 1
        ? () => handleNavigateLine(1)
        : undefined,
    [song, selectedLineIndex, handleNavigateLine]
  );

  const handleSetSyncOffset = useCallback(
    (offsetMs: number) => {
      if (!song) return;
      updateSongSyncOffset(song.id, offsetMs);
    },
    [song, updateSongSyncOffset]
  );

  const handleResetSyncOffset = useCallback(() => {
    if (!song || syncOffsetMs === 0) return;
    updateSongSyncOffset(song.id, 0);
  }, [song, syncOffsetMs, updateSongSyncOffset]);

  const firstSyncedLine = useMemo(() => {
    if (!song) return null;
    return song.lines.find((line) => line.startTimeMs !== undefined) ?? null;
  }, [song]);

  const handleAlignFirstLine = useCallback(() => {
    if (!song || !firstSyncedLine || firstSyncedLine.startTimeMs === undefined) return;
    const nowMs = getExactCurrentTimeMs();
    const nextOffsetMs = Math.max(
      -60000,
      Math.min(60000, Math.round(nowMs - firstSyncedLine.startTimeMs))
    );
    updateSongSyncOffset(song.id, nextOffsetMs);
    setSelectedLineId(firstSyncedLine.id);
    const sign = nextOffsetMs >= 0 ? "+" : "-";
    const secText = `${sign}${(Math.abs(nextOffsetMs) / 1000).toFixed(1)}s`;
    const preview = firstSyncedLine.originalText.slice(0, 12);
    showAnalysisNotice(
      `已將首句「${preview}」對齊至 ${formatTimeMs(nowMs)}（偏移 ${secText}）。`,
      song.id
    );
  }, [
    song,
    firstSyncedLine,
    getExactCurrentTimeMs,
    updateSongSyncOffset,
    setSelectedLineId,
    showAnalysisNotice,
  ]);

  const handleCyclePlaybackRate = useCallback(() => {
    const rates = [1, 0.85, 0.75];
    const currentIdx = rates.indexOf(playbackRate);
    const nextRate = rates[(currentIdx + 1) % rates.length];
    setPlaybackRate(nextRate);
  }, [playbackRate, setPlaybackRate]);

  const handleTogglePlay = useCallback(() => {
    pausedByInspectRef.current = false;
    togglePlay();
  }, [togglePlay]);

  const handleToggleVideoCollapsed = useCallback(() => {
    setIsVideoCollapsed((prev) => !prev);
  }, []);

  const handleClearTimestamps = useCallback(() => {
    if (!song) return;
    clearSongTimestamps(song.id);
  }, [song, clearSongTimestamps]);

  const handleToggleLoopLine = useCallback(() => {
    setIsLoopLine((prev) => {
      const next = !prev;
      if (next && song?.youtubeVideoId && isReady && selectedLine?.startTimeMs !== undefined) {
        seekTo(getAdjustedTimeMs(selectedLine.startTimeMs));
      }
      return next;
    });
  }, [song?.youtubeVideoId, isReady, selectedLine?.startTimeMs, seekTo, getAdjustedTimeMs]);

  const handleSelectPlayingLine = useMemo(
    () => (playingLine ? () => setSelectedLineId(playingLine.id) : undefined),
    [playingLine, setSelectedLineId]
  );

  const handlePanelSeekTo = useMemo(
    () =>
      song?.youtubeVideoId && isReady
        ? (rawTimeMs: number) => seekTo(getAdjustedTimeMs(rawTimeMs), true)
        : undefined,
    [song?.youtubeVideoId, isReady, seekTo, getAdjustedTimeMs]
  );

  const handleOpenSettings = useCallback(() => setActiveView("settings"), [setActiveView]);
  const handleAnalyzeDefault = useCallback(() => {
    void handleAnalyzeSong(false);
  }, [handleAnalyzeSong]);

  const handleSelectLyricRow = useCallback(
    (line: LyricLine) => {
      pausedByInspectRef.current = false;
      setIsPausedByInspect(false);
      setSelectedLineId(line.id);
      if (isSyncMode) return;
      if (line.startTimeMs !== undefined && song?.youtubeVideoId && isReady) {
        seekTo(getAdjustedTimeMs(line.startTimeMs));
      }
      if (
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 64rem)").matches &&
        spotlightRef.current
      ) {
        const rect = spotlightRef.current.getBoundingClientRect();
        if (rect.top < 80 || rect.top > window.innerHeight - 120) {
          spotlightRef.current.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }
      }
    },
    [setSelectedLineId, isSyncMode, song?.youtubeVideoId, isReady, seekTo, getAdjustedTimeMs]
  );

  const handleQuickAddLyrics = () => {
    if (!song) return;
    const parsed = parseLyricsInput(quickLyrics);
    if (parsed.length === 0) return;
    updateSongLines(song.id, parsed);
    setSelectedLineId(parsed[0].id);
    setQuickLyrics("");
    setShowQuickLrcSearch(false);
  };

  const handleApplyQuickLrcTrack = (track: LrcLibTrack) => {
    if (!song) return;
    const content = track.syncedLyrics ?? track.plainLyrics ?? "";
    const parsed = parseLyricsInput(content);
    if (parsed.length === 0) return;
    updateSongLines(song.id, parsed);
    setSelectedLineId(parsed[0].id);
    setQuickLyrics("");
    setShowQuickLrcSearch(false);
  };

  const handleReselectLrcTiming = (track: LrcLibTrack) => {
    if (!song || !track.syncedLyrics) return;
    const parsed = parseLyricsInput(track.syncedLyrics);
    if (parsed.length === 0) return;

    // 依正規化原文保留既有已解析的單字、文法、振假名與中文翻譯，避免重選時間軸洗掉解析成果
    const existingByText = new Map<string, LyricLine>();
    for (const line of song.lines) {
      if (!line.analyzed) continue;
      const key = line.originalText.trim().replace(/\s+/g, " ");
      if (key && !existingByText.has(key)) {
        existingByText.set(key, line);
      }
    }

    let preservedCount = 0;
    const mergedLines: LyricLine[] = parsed.map((line) => {
      const key = line.originalText.trim().replace(/\s+/g, " ");
      const prev = key ? existingByText.get(key) : undefined;
      if (!prev) return line;
      preservedCount += 1;
      return {
        ...line,
        translationZh: prev.translationZh,
        rubySegments: prev.rubySegments,
        tokens: prev.tokens,
        grammarPoints: prev.grammarPoints,
        analyzed: true,
      };
    });

    updateSongLines(song.id, mergedLines);
    updateSongSyncOffset(song.id, 0);
    setSelectedLineId(mergedLines[0].id);
    setShowReselectTimingPanel(false);
    showAnalysisNotice(
      `已切換時間軸為《${track.trackName}》（${formatDurationSec(track.duration)}，共 ${mergedLines.length} 句${preservedCount > 0 ? `，已保留 ${preservedCount} 句既有解析` : ""}）！`,
      song.id
    );
  };

  const handleAttachYouTube = useCallback(() => {
    if (!song) return;
    const id = extractYouTubeVideoId(quickYoutubeUrl);
    if (!id) {
      setYoutubeError("請輸入有效的 YouTube 網址或 11 碼影片 ID。");
      return;
    }
    setYoutubeError("");
    updateSongYouTube(song.id, quickYoutubeUrl.trim(), id);
    setQuickYoutubeUrl("");
  }, [song, quickYoutubeUrl, updateSongYouTube]);
  // #endregion

  // #region 🎨 Render UI
  if (!song) {
    return (
      <div id="study-workbench-empty" className="empty-state">
        <div className="empty-state__title">曲庫裡還沒有歌曲</div>
        <p className="empty-state__desc">
          新增一首歌曲，貼上 YouTube 連結與日文歌詞，即可開始逐句學習文法與單字。
        </p>
        <button type="button" className="btn btn--primary" onClick={onOpenImportModal}>
          <Plus size={16} />
          <span>新增第一首歌</span>
        </button>
      </div>
    );
  }

  const progressRatio =
    analysisProgressState && analysisProgressState.total > 0
      ? Math.min(1, Math.max(0, analysisProgressState.done / analysisProgressState.total))
      : 0;

  const isFullyAnalyzed = song.lines.length > 0 && analyzedCount === song.lines.length;
  const hasWordSync = wordSyncedCount > 0;

  return (
    <div id="study-workbench-root">
      <header className="song-banner">
        <div className="song-banner__main">
          <div className="song-banner__left">
            <div className="cover-thumb" aria-hidden="true">
              {song.youtubeVideoId ? (
                <img
                  src={`https://i.ytimg.com/vi/${song.youtubeVideoId}/mqdefault.jpg`}
                  alt=""
                />
              ) : (
                <Disc3 size={28} />
              )}
            </div>
            <div className="song-banner__meta">
              {isEditingMeta ? (
                <form
                  className="song-banner__edit-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleSaveEditMeta();
                  }}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === "Escape") {
                      event.preventDefault();
                      handleCancelEditMeta();
                    }
                  }}
                >
                  <div className="song-banner__edit-fields">
                    <input
                      type="text"
                      className="input song-banner__edit-input song-banner__edit-input--title"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="歌曲名稱"
                      aria-label="歌曲名稱"
                      maxLength={120}
                      autoFocus
                    />
                    <input
                      type="text"
                      className="input song-banner__edit-input song-banner__edit-input--artist"
                      value={editArtist}
                      onChange={(e) => setEditArtist(e.target.value)}
                      placeholder="歌手名稱（選填）"
                      aria-label="歌手名稱"
                      maxLength={80}
                    />
                  </div>
                  <div className="song-banner__edit-actions">
                    <button
                      type="submit"
                      className="btn btn--sm btn--primary"
                      disabled={!editTitle.trim()}
                    >
                      <Check size={14} />
                      <span>儲存</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      onClick={handleCancelEditMeta}
                    >
                      <X size={14} />
                      <span>取消</span>
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="song-banner__title-row">
                    <h1 className="song-banner__title">{song.title}</h1>
                    <button
                      type="button"
                      className="btn btn--ghost btn--icon song-banner__edit-btn"
                      onClick={handleStartEditMeta}
                      aria-label="編輯歌曲名稱與歌手"
                      title="編輯歌曲名稱與歌手"
                    >
                      <Pencil size={13} />
                    </button>
                  </div>
                  <div className="song-banner__sub">
                    <span className="song-banner__artist">{song.artist}</span>
                    <span className="song-banner__dot" aria-hidden="true">·</span>
                    <span className="song-banner__stat num">
                      解析 {analyzedCount}/{song.lines.length}
                    </span>
                  </div>
                </>
              )}
              {song.moodGuide && song.moodGuide.moodTags.length > 0 && (
                <div className="song-banner__mood-tags">
                  {song.moodGuide.moodTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="mood-pill"
                      onClick={() => setIsMoodDrawerOpen((prev) => !prev)}
                      title="點擊展開或收合意境導讀"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="song-banner__actions">
            {song.lines.length > 0 && (
              <button
                type="button"
                className={isMoodDrawerOpen ? "btn btn--sm btn--accent" : "btn btn--sm"}
                aria-expanded={isMoodDrawerOpen}
                onClick={() => setIsMoodDrawerOpen((prev) => !prev)}
              >
                <BookText size={14} />
                <span>{isGeneratingMood ? "生成意境中..." : "意境導讀"}</span>
                <ChevronDown
                  size={14}
                  className={
                    isMoodDrawerOpen
                      ? "section-toggle__chevron section-toggle__chevron--open"
                      : "section-toggle__chevron"
                  }
                />
              </button>
            )}

            {song.lines.length > 0 && (
              <button
                type="button"
                className={
                  isFullyAnalyzed && !isAnalyzing
                    ? "btn btn--sm btn--done btn--done-swap"
                    : "btn btn--sm btn--primary"
                }
                onClick={() => void handleAnalyzeSong(isFullyAnalyzed)}
                disabled={isAnalyzing}
                title={isFullyAnalyzed ? "已完成全曲解析，點擊可重新解析" : "使用 LLM 解析歌詞單字與文法"}
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 size={14} className="spin" />
                    <span>{`解析中 ${analysisProgress}`}</span>
                  </>
                ) : isFullyAnalyzed ? (
                  <>
                    <span className="btn__state btn__state--default">
                      <CheckCircle2 size={14} className="btn__check-icon" />
                      <span>已解析</span>
                    </span>
                    <span className="btn__state btn__state--hover" aria-hidden="true">
                      <RotateCw size={14} />
                      <span>重新解析</span>
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} />
                    <span>LLM 解析歌詞</span>
                  </>
                )}
              </button>
            )}

            {song.youtubeVideoId && song.lines.length > 0 && (
              <button
                type="button"
                className={
                  hasWordSync && !isFetchingWordSync
                    ? "btn btn--sm btn--done btn--done-swap"
                    : "btn btn--sm"
                }
                onClick={() => void handleFetchWordSync()}
                disabled={isFetchingWordSync}
                title={
                  hasWordSync
                    ? `已取得卡拉 OK 字幕（${wordSyncedCount}/${song.lines.length} 句），點擊可重新抓取（保留現有單字與文法解析）`
                    : "從開源社群 LyricsPlus 抓取逐字卡拉 OK 字幕（保留現有單字與文法解析）"
                }
              >
                {isFetchingWordSync ? (
                  <>
                    <Loader2 size={14} className="spin" />
                    <span>抓取中...</span>
                  </>
                ) : hasWordSync ? (
                  <>
                    <span className="btn__state btn__state--default">
                      <CheckCircle2 size={14} className="btn__check-icon" />
                      <span>
                        {wordSyncedCount === song.lines.length
                          ? "卡拉 OK 字幕"
                          : `卡拉 OK 字幕 ${wordSyncedCount}/${song.lines.length}`}
                      </span>
                    </span>
                    <span className="btn__state btn__state--hover" aria-hidden="true">
                      <RotateCw size={14} />
                      <span>重抓字幕</span>
                    </span>
                  </>
                ) : (
                  <>
                    <Mic2 size={14} />
                    <span>卡拉 OK 字幕</span>
                  </>
                )}
              </button>
            )}

            {song.youtubeVideoId && song.lines.length > 0 && (
              <button
                type="button"
                className={isSyncMode ? "btn btn--sm btn--accent" : "btn btn--sm"}
                onClick={() => setIsSyncMode((prev) => !prev)}
              >
                <Clock size={14} />
                <span>{isSyncMode ? "完成打軸" : "手動打軸"}</span>
              </button>
            )}
          </div>
        </div>

        {isMoodDrawerOpen && (
          <SongMoodCard
            moodGuide={song.moodGuide}
            hasLyrics={song.lines.length > 0}
            hasApiKey={hasApiKey}
            isGenerating={isGeneratingMood}
            errorMessage={moodError}
            onGenerate={handleGenerateMoodGuide}
            onOpenSettings={handleOpenSettings}
          />
        )}
      </header>

      {isAnalyzing && analysisProgressState && (
        <div className="analysis-progress-card" role="status" aria-live="polite">
          <div className="analysis-progress-card__head">
            <span className="analysis-progress-card__title">
              <Loader2 size={15} className="spin" aria-hidden="true" />
              <span>
                {analysisProgressState.done === 0
                  ? `正在解析歌詞（共 ${analysisProgressState.total} 句，等待模型回應...）`
                  : `正在解析歌詞 · ${analysisProgressState.done} / ${analysisProgressState.total} 句（每批自動儲存）`}
              </span>
            </span>
            <div className="analysis-progress-card__right">
              <span className="analysis-progress-card__pct num">
                {Math.round(progressRatio * 100)}%
              </span>
              <button
                type="button"
                className="btn btn--sm btn--ghost"
                onClick={handleCancelAnalyze}
              >
                取消
              </button>
            </div>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div
              className={
                analysisProgressState.done === 0
                  ? "progress-track__fill progress-track__fill--indeterminate"
                  : "progress-track__fill"
              }
              style={
                analysisProgressState.done === 0
                  ? undefined
                  : { transform: `scaleX(${progressRatio})` }
              }
            />
          </div>
        </div>
      )}

      {analysisNotice && !isAnalyzing && (
        <div className="alert alert--success analysis-notice" role="status" aria-live="polite">
          <span className="analysis-notice__content">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{analysisNotice}</span>
          </span>
          <button
            type="button"
            className="btn btn--sm btn--ghost btn--icon"
            onClick={() => setAnalysisNotice("")}
            aria-label="關閉通知"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="stage-grid">
        <PlayerDeck
          youtubeVideoId={song.youtubeVideoId}
          containerRef={containerRef}
          isReady={isReady}
          isPlaying={isPlaying}
          durationMs={durationMs}
          playbackRate={playbackRate}
          isMuted={isMuted}
          playerError={playerError}
          isVideoCollapsed={isVideoCollapsed}
          isSyncMode={isSyncMode}
          syncedCount={syncedCount}
          syncOffsetMs={syncOffsetMs}
          quickYoutubeUrl={quickYoutubeUrl}
          youtubeError={youtubeError}
          subscribeTime={subscribeTime}
          getSnapshotTimeMs={getSnapshotTimeMs}
          onSeekTo={seekTo}
          onTogglePlay={handleTogglePlay}
          onCyclePlaybackRate={handleCyclePlaybackRate}
          onToggleVideoCollapsed={handleToggleVideoCollapsed}
          onToggleMute={toggleMute}
          onClearTimestamps={handleClearTimestamps}
          onSetSyncOffset={handleSetSyncOffset}
          onResetSyncOffset={handleResetSyncOffset}
          onAlignFirstLine={firstSyncedLine ? handleAlignFirstLine : undefined}
          firstSyncedLineText={firstSyncedLine?.originalText}
          onQuickYoutubeUrlChange={setQuickYoutubeUrl}
          onAttachYouTube={handleAttachYouTube}
        />

        <div ref={spotlightRef} className="stage-spotlight">
          <AnalysisPanel
            songId={song.id}
            songTitle={song.title}
            line={selectedLine}
            lineIndex={selectedLineIndex}
            totalLines={song.lines.length}
            displayOptions={displayOptions}
            savedVocab={savedVocab}
            isAnalyzing={isAnalyzing}
            analysisError={analysisError}
            hasApiKey={hasApiKey}
            isPlaying={isPlaying}
            isLoopLine={isLoopLine}
            isInspecting={isInspectingAnnotation}
            isPausedByInspect={isPausedByInspect}
            playingLine={playingLine}
            settledTimeMs={settledTimeMs}
            getLiveTimeMs={song.youtubeVideoId && isReady ? getInterpolatedTimeMs : undefined}
            syncOffsetMs={syncOffsetMs}
            onPrevLine={handlePrevLine}
            onNextLine={handleNextLine}
            onToggleLoopLine={
              song.youtubeVideoId && isReady && selectedLine?.startTimeMs !== undefined
                ? handleToggleLoopLine
                : undefined
            }
            onSelectPlayingLine={handleSelectPlayingLine}
            onInspectingChange={setIsInspectingAnnotation}
            onSeekTo={handlePanelSeekTo}
            onToggleVocab={toggleVocab}
            onAnalyzeAll={handleAnalyzeDefault}
            onOpenSettings={handleOpenSettings}
          />
        </div>
      </div>

      {isSyncMode && song.lines.length > 0 && (
        <div className="sync-banner" role="status">
          <span className="sync-banner__text">
            打軸模式：唱到「{selectedLine?.originalText.slice(0, 14) ?? ""}」按空白鍵或點擊按鈕記錄時間。
          </span>
          <SyncStampButton
            subscribeTime={subscribeTime}
            getSnapshotTimeMs={getSnapshotTimeMs}
            onStamp={handleStampCurrentLine}
          />
        </div>
      )}

      <section className="lyric-sheet" aria-label="歌詞列表">
        <div className="toolbar">
          <div className="toolbar__group">
            <button
              type="button"
              className="toggle-chip"
              aria-pressed={displayOptions.showRuby}
              onClick={() => toggleDisplayOption("showRuby")}
            >
              振假名
            </button>
            <button
              type="button"
              className="toggle-chip"
              aria-pressed={displayOptions.showTranslation}
              onClick={() => toggleDisplayOption("showTranslation")}
            >
              中文翻譯
            </button>
          </div>
          <div className="toolbar__group">
            {song.lines.length > 0 && song.youtubeVideoId ? (
              <button
                type="button"
                className={showReselectTimingPanel ? "btn btn--sm btn--accent" : "btn btn--sm"}
                aria-expanded={showReselectTimingPanel}
                onClick={() => setShowReselectTimingPanel((prev) => !prev)}
                title="從 LRCLIB 重新選擇其他秒數版本的同步時間軸（保留已解析內容）"
              >
                <Search size={13} />
                <span>{showReselectTimingPanel ? "收合時間軸" : "重選時間軸"}</span>
              </button>
            ) : (
              <span className="field__hint">點選或移至上方單字可預覽意思；點下方任一句切換</span>
            )}
          </div>
        </div>

        {song.lines.length > 0 && showReselectTimingPanel && (
          <div style={{ marginBottom: "14px" }}>
            <LrcLibSearchPanel
              title="重新選擇 LRCLIB 時間軸（保留已解析單字與文法）"
              defaultTitle={song.title}
              defaultArtist={song.artist === "未填寫歌手" ? "" : song.artist}
              targetDurationSec={durationMs > 0 ? Math.round(durationMs / 1000) : null}
              autoSearch
              requireSynced
              onSelectTrack={handleReselectLrcTiming}
              onClose={() => setShowReselectTimingPanel(false)}
            />
          </div>
        )}

        {song.lines.length === 0 ? (
          <div className="well" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
              <div className="section-heading__title">這支影片還沒有歌詞</div>
              <button
                type="button"
                className="btn btn--sm"
                onClick={() => setShowQuickLrcSearch((prev) => !prev)}
              >
                <Search size={14} />
                <span>{showQuickLrcSearch ? "收合搜尋" : "從 LRCLIB 搜尋"}</span>
              </button>
            </div>
            <p className="field__hint">
              可先從公開歌詞庫 LRCLIB 搜尋同步歌詞，或直接貼上日文歌詞／LRC／SRT 內容。
            </p>
            {showQuickLrcSearch && (
              <LrcLibSearchPanel
                defaultTitle={song.title}
                defaultArtist={song.artist === "未填寫歌手" ? "" : song.artist}
                targetDurationSec={durationMs > 0 ? Math.round(durationMs / 1000) : null}
                onSelectTrack={handleApplyQuickLrcTrack}
                onClose={() => setShowQuickLrcSearch(false)}
              />
            )}
            <textarea
              className="textarea"
              aria-label="貼上日文歌詞或 LRC 內容"
              placeholder={"在此貼上日文歌詞或 LRC 格式...\n例如：朝の光が窓を叩いている"}
              value={quickLyrics}
              onChange={(e) => setQuickLyrics(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <button type="button" className="btn btn--primary" onClick={handleQuickAddLyrics}>
                <Upload size={14} />
                <span>加入歌詞</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="lyric-list">
            {song.lines.map((line) => (
              <LyricRow
                key={line.id}
                line={line}
                isSelected={selectedLine?.id === line.id}
                isActivePlaying={playingLineId === line.id && isPlaying}
                syncOffsetMs={syncOffsetMs}
                showRuby={displayOptions.showRuby}
                showTranslation={displayOptions.showTranslation}
                onSelect={handleSelectLyricRow}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
  // #endregion
};

export default StudyWorkbench;
