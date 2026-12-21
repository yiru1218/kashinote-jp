//* =========================================================================
//* 🎯 Component: StudyWorkbench
//* 📄 Description: 主學習工作台（YouTube 同步播放、手動打軸、歌詞列表、逐句分析）
//* =========================================================================

// #region ⚛️ React Core
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
// #endregion

// #region 📦 Third-party
import { BookText, CheckCircle2, ChevronDown, Clock, Disc3, Loader2, Pause, Play, Plus, Search, Sparkles, Upload, Video, VideoOff, Volume2, VolumeX, X } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { useYouTubePlayer } from "../../hooks/useYouTubePlayer";
import {
  analyzeLyricLines,
  analyzeSongMoodGuide,
  hasConfiguredApiKey,
} from "../../services/llmAnalysisService";
import type { LrcLibTrack } from "../../services/lrclibService";
import { useLearningStore } from "../../store/useLearningStore";
import { parseLyricsInput } from "../../utils/lrcParser";
import { extractYouTubeVideoId, formatTimeMs } from "../../utils/youtube";
import LrcLibSearchPanel from "../common/LrcLibSearchPanel";
import RubyText from "../common/RubyText";
import AnalysisPanel from "./AnalysisPanel";
import SongMoodCard from "./SongMoodCard";
// #endregion

interface StudyWorkbenchProps {
  onOpenImportModal: () => void;
}

const StudyWorkbench = ({ onOpenImportModal }: StudyWorkbenchProps) => {
  // #region 💾 Local State
  const [isSyncMode, setIsSyncMode] = useState(false);
  const [isLoopLine, setIsLoopLine] = useState(false);
  const [isInspectingAnnotation, setIsInspectingAnnotation] = useState(false);
  const [isMoodDrawerOpen, setIsMoodDrawerOpen] = useState(false);
  const [isVideoCollapsed, setIsVideoCollapsed] = useState(false);
  const [analysisNotice, setAnalysisNotice] = useState("");
  const [analysisError, setAnalysisError] = useState("");
  const [moodError, setMoodError] = useState("");
  const [quickLyrics, setQuickLyrics] = useState("");
  const [quickYoutubeUrl, setQuickYoutubeUrl] = useState("");
  const [youtubeError, setYoutubeError] = useState("");
  const [showQuickLrcSearch, setShowQuickLrcSearch] = useState(false);
  // #endregion

  // #region 🎣 Hooks
  const songs = useLearningStore((state) => state.songs);
  const activeSongId = useLearningStore((state) => state.activeSongId);
  const selectedLineId = useLearningStore((state) => state.selectedLineId);
  const savedVocab = useLearningStore((state) => state.savedVocab);
  const llmSettings = useLearningStore((state) => state.llmSettings);
  const displayOptions = useLearningStore((state) => state.displayOptions);
  const pendingAutoAnalyzeSongId = useLearningStore((state) => state.pendingAutoAnalyzeSongId);
  const analyzingSongs = useLearningStore((state) => state.analyzingSongs);
  const generatingMoodSongs = useLearningStore((state) => state.generatingMoodSongs);

  const setActiveView = useLearningStore((state) => state.setActiveView);
  const setPendingAutoAnalyzeSongId = useLearningStore(
    (state) => state.setPendingAutoAnalyzeSongId
  );
  const setSongAnalyzingProgress = useLearningStore((state) => state.setSongAnalyzingProgress);
  const setSongGeneratingMood = useLearningStore((state) => state.setSongGeneratingMood);
  const setSelectedLineId = useLearningStore((state) => state.setSelectedLineId);
  const updateSongLines = useLearningStore((state) => state.updateSongLines);
  const updateSongMoodGuide = useLearningStore((state) => state.updateSongMoodGuide);
  const updateSongYouTube = useLearningStore((state) => state.updateSongYouTube);
  const updateLineTimestamp = useLearningStore((state) => state.updateLineTimestamp);
  const updateSongSyncOffset = useLearningStore((state) => state.updateSongSyncOffset);
  const clearSongTimestamps = useLearningStore((state) => state.clearSongTimestamps);
  const toggleVocab = useLearningStore((state) => state.toggleVocab);
  const toggleDisplayOption = useLearningStore((state) => state.toggleDisplayOption);

  const song = useMemo(
    () => songs.find((item) => item.id === activeSongId) ?? songs[0] ?? null,
    [songs, activeSongId]
  );

  const analysisProgressState = song ? analyzingSongs[song.id] ?? null : null;
  const isAnalyzing = analysisProgressState !== null;
  const isGeneratingMood = song ? Boolean(generatingMoodSongs[song.id]) : false;
  const analysisProgress = analysisProgressState
    ? `${analysisProgressState.done} / ${analysisProgressState.total}`
    : "";
  const autoMoodAttemptedRef = useRef<Set<string>>(new Set());

  const {
    containerRef,
    isReady,
    isPlaying,
    currentTimeMs,
    durationMs,
    playbackRate,
    isMuted,
    seekTo,
    togglePlay,
    pause,
    setPlaybackRate,
    toggleMute,
    getExactCurrentTimeMs,
  } = useYouTubePlayer(song?.youtubeVideoId);

  // 全曲統一基準延後 0.2 秒
  const BASE_LYRIC_SYNC_OFFSET_MS = 200;
  const syncOffsetMs = song?.syncOffsetMs ?? 0;
  const effectiveSyncOffsetMs = BASE_LYRIC_SYNC_OFFSET_MS + syncOffsetMs;

  const getAdjustedTimeMs = (rawTimeMs: number): number =>
    Math.max(0, rawTimeMs + effectiveSyncOffsetMs);

  const playingLine = useMemo(() => {
    if (!song) return null;
    const syncedLines = song.lines.filter((line) => line.startTimeMs !== undefined);
    if (syncedLines.length === 0) return null;

    let current = null;
    for (const line of song.lines) {
      if (
        line.startTimeMs !== undefined &&
        Math.max(0, line.startTimeMs + effectiveSyncOffsetMs) <= currentTimeMs
      ) {
        current = line;
      }
    }
    return current;
  }, [song, currentTimeMs, effectiveSyncOffsetMs]);

  const playingLineId = playingLine?.id ?? null;

  const noticeTimerRef = useRef<number | null>(null);
  const spotlightRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setIsLoopLine(false);
    setIsInspectingAnnotation(false);
    setIsMoodDrawerOpen(false);
    setAnalysisNotice("");
  }, [song?.id]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const selectedLineIndex = useMemo(() => {
    if (!song || song.lines.length === 0) return -1;
    const idx = song.lines.findIndex((line) => line.id === selectedLineId);
    return idx >= 0 ? idx : 0;
  }, [song, selectedLineId]);

  const selectedLine = useMemo(() => {
    if (!song || selectedLineIndex < 0) return null;
    return song.lines[selectedLineIndex] ?? null;
  }, [song, selectedLineIndex]);

  const loopEndMs = useMemo(() => {
    if (!song || selectedLineIndex < 0 || selectedLine?.startTimeMs === undefined) return null;
    const selectedAdjustedMs = Math.max(0, selectedLine.startTimeMs + effectiveSyncOffsetMs);
    for (let i = selectedLineIndex + 1; i < song.lines.length; i += 1) {
      const nextTime = song.lines[i].startTimeMs;
      if (nextTime !== undefined) {
        const nextAdjustedMs = Math.max(0, nextTime + effectiveSyncOffsetMs);
        if (nextAdjustedMs > selectedAdjustedMs) {
          return nextAdjustedMs;
        }
      }
    }
    return selectedAdjustedMs + 8000;
  }, [song, selectedLineIndex, selectedLine, effectiveSyncOffsetMs]);

  useEffect(() => {
    if (playingLineId && isPlaying && !isSyncMode && !isLoopLine && !isInspectingAnnotation) {
      setSelectedLineId(playingLineId);
    }
  }, [playingLineId, isPlaying, isSyncMode, isLoopLine, isInspectingAnnotation, setSelectedLineId]);

  useEffect(() => {
    if (
      !isLoopLine ||
      !isPlaying ||
      isSyncMode ||
      !song?.youtubeVideoId ||
      !isReady ||
      selectedLine?.startTimeMs === undefined ||
      loopEndMs === null
    ) {
      return;
    }

    if (currentTimeMs >= loopEndMs - 50) {
      seekTo(Math.max(0, selectedLine.startTimeMs + effectiveSyncOffsetMs));
    }
  }, [
    isLoopLine,
    isPlaying,
    isSyncMode,
    song?.youtubeVideoId,
    isReady,
    selectedLine,
    loopEndMs,
    currentTimeMs,
    effectiveSyncOffsetMs,
    seekTo,
  ]);

  // 檢視單字或文法時，等目前這句唱完後自動暫停播放（單句循環模式除外）
  useEffect(() => {
    if (
      !isInspectingAnnotation ||
      isLoopLine ||
      !isPlaying ||
      isSyncMode ||
      !song?.youtubeVideoId ||
      !isReady ||
      selectedLine?.startTimeMs === undefined ||
      loopEndMs === null
    ) {
      return;
    }

    if (currentTimeMs >= loopEndMs - 50) {
      pause();
    }
  }, [
    isInspectingAnnotation,
    isLoopLine,
    isPlaying,
    isSyncMode,
    song?.youtubeVideoId,
    isReady,
    selectedLine,
    loopEndMs,
    currentTimeMs,
    pause,
  ]);

  useEffect(() => {
    if (!isSyncMode || !song) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (event.code !== "Space") return;
      event.preventDefault();
      handleStampCurrentLine();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => {
    if (!song || !pendingAutoAnalyzeSongId || pendingAutoAnalyzeSongId !== song.id) return;
    setPendingAutoAnalyzeSongId(null);
    if (song.lines.length > 0 && hasConfiguredApiKey(llmSettings)) {
      void handleAnalyzeSong(false);
    }
  }, [song, pendingAutoAnalyzeSongId, llmSettings, setPendingAutoAnalyzeSongId]);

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
  }, [song, isAnalyzing, isGeneratingMood, llmSettings]);
  // #endregion

  const showAnalysisNotice = (message: string) => {
    setAnalysisNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setAnalysisNotice("");
      noticeTimerRef.current = null;
    }, 4500);
  };

  // #region 🌐 API Services
  const runGenerateMoodGuide = async (
    songId: string,
    songTitle: string,
    songArtist: string,
    linesToAnalyze: NonNullable<typeof song>["lines"]
  ) => {
    if (linesToAnalyze.length === 0) return;
    if (!hasConfiguredApiKey(llmSettings)) {
      setMoodError("尚未設定 LLM API Key，請先至「設定」頁面填入。");
      return;
    }

    setMoodError("");
    setSongGeneratingMood(songId, true);
    try {
      const guide = await analyzeSongMoodGuide(songTitle, songArtist, linesToAnalyze, llmSettings);
      updateSongMoodGuide(songId, guide);
      showAnalysisNotice("曲目意境導讀已生成，可點上方「意境導讀」展開檢視！");
    } catch (error) {
      setMoodError(error instanceof Error ? error.message : "生成意境導讀時發生未知錯誤。");
    } finally {
      setSongGeneratingMood(songId, false);
    }
  };

  const handleAnalyzeSong = async (forceRefresh = false) => {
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
    setSongAnalyzingProgress(targetSongId, { done: 0, total: song.lines.length });

    try {
      const analyzedLines = await analyzeLyricLines(song.lines, llmSettings, {
        forceRefresh,
        onProgress: (done, total) => {
          setSongAnalyzingProgress(targetSongId, { done, total });
        },
        onPartialResult: (partialLines) => {
          updateSongLines(targetSongId, partialLines);
        },
      });
      updateSongLines(targetSongId, analyzedLines);

      const allAnalyzed = analyzedLines.length > 0 && analyzedLines.every((l) => l.analyzed);
      if (allAnalyzed && shouldGenerateMood) {
        autoMoodAttemptedRef.current.add(targetSongId);
        showAnalysisNotice("所有句子解析完成，正在自動生成意境導讀...");
        void runGenerateMoodGuide(targetSongId, targetSongTitle, targetSongArtist, analyzedLines);
      } else {
        showAnalysisNotice("整首歌詞分析完成！");
      }
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : "分析時發生未知錯誤。");
    } finally {
      setSongAnalyzingProgress(targetSongId, null);
    }
  };

  const handleGenerateMoodGuide = async () => {
    if (!song || song.lines.length === 0) return;
    await runGenerateMoodGuide(song.id, song.title, song.artist, song.lines);
  };
  // #endregion

  // #region ⚙️ Logic / Handlers
  const syncedCount = song ? song.lines.filter((l) => l.startTimeMs !== undefined).length : 0;
  const analyzedCount = song ? song.lines.filter((l) => l.analyzed).length : 0;
  const hasApiKey = hasConfiguredApiKey(llmSettings);

  const handleNavigateLine = (delta: -1 | 1) => {
    if (!song || selectedLineIndex < 0) return;
    const nextIndex = selectedLineIndex + delta;
    const targetLine = song.lines[nextIndex];
    if (!targetLine) return;

    setSelectedLineId(targetLine.id);
    if (!isSyncMode && isPlaying && song.youtubeVideoId && isReady && targetLine.startTimeMs !== undefined) {
      seekTo(getAdjustedTimeMs(targetLine.startTimeMs));
    }
  };

  const handleAdjustSyncOffset = (deltaMs: number) => {
    if (!song) return;
    updateSongSyncOffset(song.id, syncOffsetMs + deltaMs);
  };

  const handleResetSyncOffset = () => {
    if (!song || syncOffsetMs === 0) return;
    updateSongSyncOffset(song.id, 0);
  };

  const formatSyncOffsetLabel = (offsetMs: number): string => {
    if (offsetMs === 0) return "0.0s";
    const sign = offsetMs > 0 ? "+" : "-";
    return `${sign}${(Math.abs(offsetMs) / 1000).toFixed(1)}s`;
  };

  const handleCyclePlaybackRate = () => {
    const rates = [1, 0.85, 0.75];
    const currentIdx = rates.indexOf(playbackRate);
    const nextRate = rates[(currentIdx + 1) % rates.length];
    setPlaybackRate(nextRate);
  };

  const progressPct =
    durationMs > 0 ? Math.min(100, Math.max(0, (currentTimeMs / durationMs) * 100)) : 0;

  const handleToggleLoopLine = () => {
    setIsLoopLine((prev) => {
      const next = !prev;
      if (next && song?.youtubeVideoId && isReady && selectedLine?.startTimeMs !== undefined) {
        seekTo(getAdjustedTimeMs(selectedLine.startTimeMs));
      }
      return next;
    });
  };

  const handleStampCurrentLine = () => {
    if (!song || song.lines.length === 0) return;
    const currentIndex = song.lines.findIndex((line) => line.id === (selectedLine?.id ?? ""));
    const targetIndex = currentIndex >= 0 ? currentIndex : 0;
    const targetLine = song.lines[targetIndex];
    const nowMs = getExactCurrentTimeMs();

    updateLineTimestamp(song.id, targetLine.id, Math.max(0, nowMs - effectiveSyncOffsetMs));

    const nextLine = song.lines[targetIndex + 1];
    if (nextLine) {
      setSelectedLineId(nextLine.id);
    }
  };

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

  const handleAttachYouTube = () => {
    if (!song) return;
    const id = extractYouTubeVideoId(quickYoutubeUrl);
    if (!id) {
      setYoutubeError("請輸入有效的 YouTube 網址或 11 碼影片 ID。");
      return;
    }
    setYoutubeError("");
    updateSongYouTube(song.id, quickYoutubeUrl.trim(), id);
    setQuickYoutubeUrl("");
  };
  // #endregion

  // #region 🎨 Render UI
  if (!song) {
    return (
      <div id="study-empty" className="empty-state">
        <h1 className="empty-state__title">還沒有任何歌曲</h1>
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
              <div className="song-banner__title-row">
                <h1 className="song-banner__title">{song.title}</h1>
              </div>
              <div className="song-banner__sub">
                <span className="song-banner__artist">{song.artist}</span>
                <span className="song-banner__dot" aria-hidden="true">·</span>
                <span className="song-banner__stat num">
                  分析 {analyzedCount}/{song.lines.length}
                </span>
                <span className="song-banner__dot" aria-hidden="true">·</span>
                <span className="song-banner__stat num">
                  時間軸 {syncedCount}/{song.lines.length}
                </span>
              </div>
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
                className="btn btn--sm btn--primary"
                onClick={() => handleAnalyzeSong(analyzedCount === song.lines.length)}
                disabled={isAnalyzing}
              >
                <Sparkles size={14} />
                <span>
                  {isAnalyzing
                    ? `分析中 ${analysisProgress}`
                    : analyzedCount === song.lines.length
                      ? "重新分析"
                      : "LLM 分析歌詞"}
                </span>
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
            onGenerate={() => void handleGenerateMoodGuide()}
            onOpenSettings={() => setActiveView("settings")}
          />
        )}
      </header>

      {isAnalyzing && analysisProgressState && (
        <div className="analysis-progress-card" role="status" aria-live="polite">
          <div className="analysis-progress-card__head">
            <span className="analysis-progress-card__title">
              <Loader2 size={15} className="spin-icon" aria-hidden="true" />
              <span>
                正在進行 LLM 逐句分析（不重複句 {analysisProgressState.done} / {analysisProgressState.total}，每批完成會即時儲存）
              </span>
            </span>
            <span className="analysis-progress-card__pct num">
              {analysisProgressState.total > 0
                ? Math.round((analysisProgressState.done / analysisProgressState.total) * 100)
                : 0}
              %
            </span>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div
              className="progress-track__fill"
              style={{
                width: `${
                  analysisProgressState.total > 0
                    ? Math.round((analysisProgressState.done / analysisProgressState.total) * 100)
                    : 0
                }%`,
              }}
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
        <section className="stage-player" aria-label="YouTube 播放器">
          <div className={isVideoCollapsed ? "player-deck player-deck--collapsed" : "player-deck"}>
            {song.youtubeVideoId ? (
              <>
                <div className={isVideoCollapsed ? "player-frame player-frame--collapsed" : "player-frame"}>
                  <div ref={containerRef} />
                </div>

                <div className="player-controls-panel">
                  <div className="player-scrubber-row">
                    <span className="player-time num">{formatTimeMs(currentTimeMs)}</span>
                    <input
                      type="range"
                      className="player-scrubber"
                      min={0}
                      max={durationMs > 0 ? durationMs : 100}
                      step={250}
                      value={durationMs > 0 ? Math.min(currentTimeMs, durationMs) : 0}
                      disabled={!isReady || durationMs <= 0}
                      aria-label="播放進度"
                      style={{ "--seek-pct": `${progressPct}%` } as CSSProperties}
                      onChange={(e) => seekTo(Number(e.target.value))}
                    />
                    <span className="player-time num">
                      {durationMs > 0 ? formatTimeMs(durationMs) : isReady ? "--:--" : "載入中"}
                    </span>
                  </div>

                  <div className="player-transport">
                    <div className="player-transport__side">
                      <button
                        type="button"
                        className={
                          playbackRate !== 1
                            ? "btn btn--sm btn--accent num"
                            : "btn btn--sm btn--ghost num"
                        }
                        onClick={handleCyclePlaybackRate}
                        disabled={!isReady}
                        title="切換播放倍速（1.0x / 0.85x / 0.75x）"
                      >
                        {playbackRate.toFixed(playbackRate === 1 ? 1 : 2)}x
                      </button>
                    </div>

                    <div className="player-transport__center">
                      <button
                        type="button"
                        className="player-play-btn"
                        onClick={togglePlay}
                        disabled={!isReady}
                        aria-label={isPlaying ? "暫停" : "播放"}
                        title={isPlaying ? "暫停" : "播放"}
                      >
                        {isPlaying ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: "2px" }} />}
                      </button>
                    </div>

                    <div className="player-transport__side player-transport__side--right">
                      {syncedCount > 0 && isSyncMode && (
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          onClick={() => clearSongTimestamps(song.id)}
                          title="清除整首歌的時間軸"
                        >
                          清除軸
                        </button>
                      )}
                      <button
                        type="button"
                        className={
                          isVideoCollapsed
                            ? "btn btn--sm btn--accent btn--icon"
                            : "btn btn--sm btn--ghost btn--icon"
                        }
                        onClick={() => setIsVideoCollapsed((prev) => !prev)}
                        aria-pressed={isVideoCollapsed}
                        aria-label={isVideoCollapsed ? "展開 MV 畫面" : "收合 MV 畫面"}
                        title={isVideoCollapsed ? "展開 MV 畫面" : "收合 MV 畫面"}
                      >
                        {isVideoCollapsed ? <VideoOff size={16} /> : <Video size={16} />}
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost btn--icon"
                        onClick={toggleMute}
                        disabled={!isReady}
                        aria-label={isMuted ? "取消靜音" : "靜音"}
                        title={isMuted ? "取消靜音" : "靜音"}
                      >
                        {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                      </button>
                    </div>
                  </div>

                  {syncedCount > 0 && !isSyncMode && (
                    <div className="player-sync-bar" aria-label="歌詞換句時間微調">
                      <div className="player-sync-bar__meta">
                        <span className="player-sync-bar__label">換句微調</span>
                        <button
                          type="button"
                          className={
                            syncOffsetMs !== 0
                              ? "player-sync-bar__value player-sync-bar__value--active num"
                              : "player-sync-bar__value num"
                          }
                          onClick={handleResetSyncOffset}
                          disabled={syncOffsetMs === 0}
                          title={
                            syncOffsetMs !== 0
                              ? "點擊歸零（恢復預設基準 +0.2s）"
                              : "目前使用預設基準（+0.2s）"
                          }
                        >
                          {formatSyncOffsetLabel(syncOffsetMs)}
                        </button>
                      </div>
                      <div className="player-sync-bar__steps" role="group" aria-label="調整歌詞換句偏移量">
                        <button
                          type="button"
                          className="player-sync-bar__btn num"
                          onClick={() => handleAdjustSyncOffset(-500)}
                          title="提前 0.5 秒換句"
                        >
                          -0.5
                        </button>
                        <button
                          type="button"
                          className="player-sync-bar__btn num"
                          onClick={() => handleAdjustSyncOffset(-100)}
                          title="提前 0.1 秒換句"
                        >
                          -0.1
                        </button>
                        <button
                          type="button"
                          className="player-sync-bar__btn num"
                          onClick={() => handleAdjustSyncOffset(100)}
                          title="延後 0.1 秒換句"
                        >
                          +0.1
                        </button>
                        <button
                          type="button"
                          className="player-sync-bar__btn num"
                          onClick={() => handleAdjustSyncOffset(500)}
                          title="延後 0.5 秒換句"
                        >
                          +0.5
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="player-empty">
                <Disc3 size={28} aria-hidden="true" />
                <p>此歌曲尚未綁定 YouTube 影片，目前為純歌詞閱讀模式。</p>
                <div className="player-empty__form">
                  <input
                    type="text"
                    className="input"
                    placeholder="貼上 YouTube 網址以開啟同步播放"
                    value={quickYoutubeUrl}
                    onChange={(e) => setQuickYoutubeUrl(e.target.value)}
                  />
                  <button type="button" className="btn" onClick={handleAttachYouTube}>
                    綁定
                  </button>
                </div>
                {youtubeError && (
                  <span className="field__hint" style={{ color: "var(--color-error)" }}>
                    {youtubeError}
                  </span>
                )}
              </div>
            )}
          </div>
        </section>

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
            playingLine={playingLine}
            onPrevLine={selectedLineIndex > 0 ? () => handleNavigateLine(-1) : undefined}
            onNextLine={
              selectedLineIndex >= 0 && selectedLineIndex < song.lines.length - 1
                ? () => handleNavigateLine(1)
                : undefined
            }
            onToggleLoopLine={
              song.youtubeVideoId && isReady && selectedLine?.startTimeMs !== undefined
                ? handleToggleLoopLine
                : undefined
            }
            onSelectPlayingLine={
              playingLine ? () => setSelectedLineId(playingLine.id) : undefined
            }
            syncOffsetMs={effectiveSyncOffsetMs}
            onInspectingChange={setIsInspectingAnnotation}
            onSeekTo={
              song.youtubeVideoId && isReady
                ? (rawTimeMs) => seekTo(getAdjustedTimeMs(rawTimeMs), true)
                : undefined
            }
            onToggleVocab={toggleVocab}
            onAnalyzeAll={() => handleAnalyzeSong(false)}
            onOpenSettings={() => setActiveView("settings")}
          />
        </div>
      </div>

      {isSyncMode && song.lines.length > 0 && (
        <div className="sync-banner" role="status">
          <span className="sync-banner__text">
            打軸模式：唱到「{selectedLine?.originalText.slice(0, 14) ?? ""}」按空白鍵或點擊按鈕記錄時間。
          </span>
          <button
            type="button"
            className="btn btn--primary sync-banner__btn"
            onClick={handleStampCurrentLine}
          >
            記錄目前時間 ({formatTimeMs(currentTimeMs)})
          </button>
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
          <span className="field__hint">點選或移至上方單字可預覽意思；點下方任一句切換</span>
        </div>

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
                onSelectTrack={handleApplyQuickLrcTrack}
                onClose={() => setShowQuickLrcSearch(false)}
              />
            )}
            <textarea
              className="textarea"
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
            {song.lines.map((line) => {
              const isSelected = selectedLine?.id === line.id;
              const isActivePlaying = playingLineId === line.id && isPlaying;
              const rowClass = isActivePlaying
                ? "lyric-row lyric-row--playing"
                : isSelected
                  ? "lyric-row lyric-row--selected"
                  : "lyric-row";

              return (
                <button
                  key={line.id}
                  type="button"
                  className={rowClass}
                  onClick={() => {
                    setSelectedLineId(line.id);
                    if (isSyncMode) return;
                    if (line.startTimeMs !== undefined && song.youtubeVideoId && isReady) {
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
                  }}
                >
                  <span className="lyric-row__time-wrap">
                    {isActivePlaying && <span className="live-dot live-dot--playing" aria-hidden="true" />}
                    <span className="lyric-row__time num">
                      {formatTimeMs(
                        line.startTimeMs !== undefined
                          ? getAdjustedTimeMs(line.startTimeMs)
                          : undefined
                      )}
                    </span>
                  </span>
                  <div className="lyric-row__body">
                    <div className="lyric-row__jp">
                      <RubyText
                        text={line.originalText}
                        segments={line.rubySegments}
                        showRuby={displayOptions.showRuby}
                      />
                    </div>
                    {displayOptions.showTranslation && line.translationZh && (
                      <span className="lyric-row__zh">{line.translationZh}</span>
                    )}
                  </div>
                  <span className="lyric-row__action">
                    <span className={line.analyzed ? "tag tag--in" : "tag tag--out"}>
                      {line.analyzed ? `${line.grammarPoints.length} 文法` : "待分析"}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
  // #endregion
};

export default StudyWorkbench;
