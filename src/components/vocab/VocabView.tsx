//* =========================================================================
//* 🎯 Component: VocabView
//* 📄 Description: 單字本（依歌曲／JLPT 篩選、背誦遮罩、日文發音、例句高亮、防誤刪復原）
//* =========================================================================

// #region ⚛️ React Core
import { useEffect, useMemo, useRef, useState } from "react";
// #endregion

// #region 📦 Third-party
import {
  ArrowUpRight,
  BookOpen,
  Eye,
  EyeOff,
  RotateCcw,
  Trash2,
  Volume2,
} from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { useLearningStore } from "../../store/useLearningStore";
import type { SavedVocabItem } from "../../types/song";
import CustomSelect, { type SelectOption } from "../common/CustomSelect";
// #endregion

const jlptOptions = ["ALL", "N5", "N4", "N3", "N2", "N1"] as const;
type JlptFilter = (typeof jlptOptions)[number];

const getVocabSongTitle = (item: SavedVocabItem): string => item.sourceSongTitle || "未知曲目";

const VocabView = () => {
  // #region 💾 Local State
  const [keyword, setKeyword] = useState("");
  const [selectedLevel, setSelectedLevel] = useState<JlptFilter>("ALL");
  const [selectedSongTitle, setSelectedSongTitle] = useState<string>("ALL");
  const [hideMeaning, setHideMeaning] = useState(false);
  const [hideReading, setHideReading] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [undoItem, setUndoItem] = useState<SavedVocabItem | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  // #endregion

  // #region 🎣 Hooks
  const songs = useLearningStore((state) => state.songs);
  const savedVocab = useLearningStore((state) => state.savedVocab);
  const removeVocab = useLearningStore((state) => state.removeVocab);
  const restoreVocab = useLearningStore((state) => state.restoreVocab);
  const openVocabSource = useLearningStore((state) => state.openVocabSource);
  const setActiveView = useLearningStore((state) => state.setActiveView);

  const supportsSpeech =
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof SpeechSynthesisUtterance !== "undefined";

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // 當切換遮罩開關時，重置已單張揭曉的狀態
  useEffect(() => {
    setRevealedIds({});
  }, [hideMeaning, hideReading]);

  // 以 O(1) Set 取代每張單字卡反覆掃描整個曲庫陣列
  const { songIdSet, songTitleSet } = useMemo(() => {
    const idSet = new Set<string>();
    const titleSet = new Set<string>();
    for (const song of songs) {
      idSet.add(song.id);
      titleSet.add(song.title);
    }
    return { songIdSet: idSet, songTitleSet: titleSet };
  }, [songs]);

  // 依歌曲名稱統計單字筆數，供下拉選單篩選
  const songFilterOptions = useMemo<SelectOption[]>(() => {
    const countMap = new Map<string, number>();
    for (const item of savedVocab) {
      const title = getVocabSongTitle(item);
      countMap.set(title, (countMap.get(title) ?? 0) + 1);
    }
    const entries = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
    return [
      { value: "ALL", label: "全部歌曲", hint: `${savedVocab.length}` },
      ...entries.map(([title, count]) => ({
        value: title,
        label: title,
        hint: `${count}`,
      })),
    ];
  }, [savedVocab]);

  // 若目前選取的歌曲已無任何單字，自動切回全部歌曲
  useEffect(() => {
    if (
      selectedSongTitle !== "ALL" &&
      !songFilterOptions.some((opt) => opt.value === selectedSongTitle)
    ) {
      setSelectedSongTitle("ALL");
    }
  }, [selectedSongTitle, songFilterOptions]);

  // 各 JLPT 等級筆數（配合目前歌曲與關鍵字條件）
  const jlptCounts = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    const counts: Record<JlptFilter, number> = {
      ALL: 0,
      N5: 0,
      N4: 0,
      N3: 0,
      N2: 0,
      N1: 0,
    };

    for (const item of savedVocab) {
      if (selectedSongTitle !== "ALL" && getVocabSongTitle(item) !== selectedSongTitle) {
        continue;
      }
      if (query) {
        const matched =
          item.surface.toLowerCase().includes(query) ||
          item.reading.toLowerCase().includes(query) ||
          item.meaningZh.toLowerCase().includes(query) ||
          item.sourceSongTitle.toLowerCase().includes(query);
        if (!matched) continue;
      }
      counts.ALL += 1;
      const lvl = item.jlptLevel?.toUpperCase() as JlptFilter | undefined;
      if (lvl && lvl !== "ALL" && lvl in counts) {
        counts[lvl] += 1;
      }
    }
    return counts;
  }, [savedVocab, keyword, selectedSongTitle]);

  const filteredVocab = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    return savedVocab.filter((item) => {
      if (selectedSongTitle !== "ALL" && getVocabSongTitle(item) !== selectedSongTitle) {
        return false;
      }
      if (selectedLevel !== "ALL" && item.jlptLevel?.toUpperCase() !== selectedLevel) {
        return false;
      }
      if (!query) return true;
      return (
        item.surface.toLowerCase().includes(query) ||
        item.reading.toLowerCase().includes(query) ||
        item.meaningZh.toLowerCase().includes(query) ||
        item.sourceSongTitle.toLowerCase().includes(query)
      );
    });
  }, [savedVocab, keyword, selectedLevel, selectedSongTitle]);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const handleResetFilters = () => {
    setKeyword("");
    setSelectedLevel("ALL");
    setSelectedSongTitle("ALL");
  };

  const handleRemoveWithUndo = (item: SavedVocabItem) => {
    removeVocab(item.id);
    setUndoItem(item);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    undoTimerRef.current = window.setTimeout(() => {
      setUndoItem(null);
      undoTimerRef.current = null;
    }, 5500);
  };

  const handleUndoRemove = () => {
    if (!undoItem) return;
    restoreVocab(undoItem);
    setUndoItem(null);
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  const handleSpeakJapanese = (item: SavedVocabItem) => {
    if (!supportsSpeech) return;
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(item.surface);
    utterance.lang = "ja-JP";
    utterance.rate = 0.92;

    const jaVoice = synth
      .getVoices()
      .find((voice) => voice.lang.toLowerCase().startsWith("ja"));
    if (jaVoice) {
      utterance.voice = jaVoice;
    }

    utterance.onstart = () => setSpeakingId(item.id);
    utterance.onend = () => setSpeakingId((prev) => (prev === item.id ? null : prev));
    utterance.onerror = () => setSpeakingId((prev) => (prev === item.id ? null : prev));
    synth.speak(utterance);
  };

  const handleToggleReveal = (itemId: string) => {
    if (!hideMeaning && !hideReading) return;
    setRevealedIds((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const renderHighlightedLine = (lineText: string, surface: string) => {
    if (!surface || !lineText) return lineText;
    const matchIndex = lineText.indexOf(surface);
    if (matchIndex < 0) return lineText;
    return (
      <>
        {lineText.slice(0, matchIndex)}
        <mark className="vocab-card__line-hl">{surface}</mark>
        {lineText.slice(matchIndex + surface.length)}
      </>
    );
  };

  const isStudyMaskOn = hideMeaning || hideReading;
  // #endregion

  // #region 🎨 Render UI
  return (
    <div id="vocab-view-root">
      <div className="page-header">
        <div>
          <h1 className="page-header__title">單字本</h1>
          <p className="page-header__desc">
            從歌詞分析面板收藏的單字與來源句型，支援遮罩背誦、發音與語境回跳。
          </p>
        </div>

        {savedVocab.length > 0 && (
          <div className="vocab-study-toggles" role="group" aria-label="背誦遮罩模式">
            <button
              type="button"
              className={hideMeaning ? "btn btn--sm btn--accent" : "btn btn--sm"}
              aria-pressed={hideMeaning}
              onClick={() => setHideMeaning((prev) => !prev)}
              title="遮住中文釋義，點擊卡片再揭曉"
            >
              {hideMeaning ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>遮住意思</span>
            </button>
            <button
              type="button"
              className={hideReading ? "btn btn--sm btn--accent" : "btn btn--sm"}
              aria-pressed={hideReading}
              onClick={() => setHideReading((prev) => !prev)}
              title="遮住假名讀音，點擊卡片再揭曉"
            >
              {hideReading ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>遮住讀音</span>
            </button>
          </div>
        )}
      </div>

      {savedVocab.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__title">目前還沒有收藏單字</div>
          <p className="empty-state__desc">
            回到學習工作台，在逐句分析面板點選任一單字並按下「收藏」，它就會出現在這裡。
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => setActiveView("study")}
          >
            <BookOpen size={15} />
            <span>前往學習工作台</span>
          </button>
        </div>
      ) : (
        <>
          <div className="vocab-toolbar">
            <div className="vocab-toolbar__search-row">
              <input
                type="search"
                className="input vocab-toolbar__search"
                aria-label="搜尋單字、讀音、意思或歌名"
                placeholder="搜尋單字、讀音、意思或歌名..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />

              <div className="vocab-toolbar__song-select">
                <CustomSelect
                  ariaLabel="依歌曲篩選單字"
                  value={selectedSongTitle}
                  options={songFilterOptions}
                  onChange={setSelectedSongTitle}
                />
              </div>
            </div>

            <div className="vocab-toolbar__chips-row">
              <div className="chip-group" role="group" aria-label="JLPT 等級篩選">
                {jlptOptions.map((level) => {
                  const count = jlptCounts[level];
                  return (
                    <button
                      key={level}
                      type="button"
                      className="toggle-chip"
                      aria-pressed={selectedLevel === level}
                      onClick={() => setSelectedLevel(level)}
                    >
                      <span>{level === "ALL" ? "全部等級" : level}</span>
                      {level !== "ALL" && count > 0 && (
                        <span className="toggle-chip__count num">{count}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              <span className="field__hint num">
                {isStudyMaskOn ? "點擊單字卡揭曉 · " : ""}共 {filteredVocab.length} 筆
              </span>
            </div>
          </div>

          {filteredVocab.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state__title">沒有符合條件的單字</div>
              <p className="empty-state__desc">
                試著切換其他歌曲、JLPT 等級或清除搜尋關鍵字。
              </p>
              <button type="button" className="btn" onClick={handleResetFilters}>
                重設篩選條件
              </button>
            </div>
          ) : (
            <div className="vocab-grid">
              {filteredVocab.map((item) => {
                const canJumpToSource = Boolean(
                  (item.sourceSongId && songIdSet.has(item.sourceSongId)) ||
                    songTitleSet.has(item.sourceSongTitle)
                );
                const isRevealed = Boolean(revealedIds[item.id]);
                const isMeaningMasked = hideMeaning && !isRevealed;
                const isReadingMasked = hideReading && !isRevealed;
                const isSpeaking = speakingId === item.id;

                return (
                  <article key={item.id} className="vocab-card">
                    <div
                      className={
                        isStudyMaskOn
                          ? "vocab-card__body vocab-card__body--maskable"
                          : "vocab-card__body"
                      }
                      role={isStudyMaskOn ? "button" : undefined}
                      tabIndex={isStudyMaskOn ? 0 : undefined}
                      onClick={() => handleToggleReveal(item.id)}
                      onKeyDown={(event) => {
                        if (!isStudyMaskOn) return;
                        // 忽略由內部朗讀／刪除按鈕冒泡上來的鍵盤事件
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          handleToggleReveal(item.id);
                        }
                      }}
                      title={
                        isStudyMaskOn
                          ? isRevealed
                            ? "點擊重新遮住"
                            : "點擊揭曉答案"
                          : undefined
                      }
                    >
                      <div className="vocab-card__top">
                        <div className="token-row__head">
                          <span className="vocab-card__surface">{item.surface}</span>
                          {item.reading && item.reading !== item.surface && (
                            <span
                              className={
                                isReadingMasked
                                  ? "vocab-card__reading vocab-card__masked"
                                  : "vocab-card__reading"
                              }
                            >
                              {item.reading}
                            </span>
                          )}
                        </div>

                        <div className="vocab-card__actions">
                          {supportsSpeech && (
                            <button
                              type="button"
                              className={
                                isSpeaking
                                  ? "btn btn--ghost btn--icon vocab-card__action-btn vocab-card__action-btn--speaking"
                                  : "btn btn--ghost btn--icon vocab-card__action-btn"
                              }
                              onClick={(event) => {
                                event.stopPropagation();
                                handleSpeakJapanese(item);
                              }}
                              aria-label={`朗讀 ${item.surface}`}
                              title="朗讀日文發音"
                            >
                              <Volume2 size={14} />
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn btn--ghost btn--icon vocab-card__action-btn vocab-card__action-btn--delete"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleRemoveWithUndo(item);
                            }}
                            aria-label={`移除 ${item.surface}`}
                            title="從單字本移除"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      <div
                        className={
                          isMeaningMasked
                            ? "vocab-card__meaning vocab-card__masked"
                            : "vocab-card__meaning"
                        }
                      >
                        {item.meaningZh}
                      </div>

                      <div className="vocab-card__meta">
                        {item.partOfSpeech && (
                          <span className="tag tag--out">{item.partOfSpeech}</span>
                        )}
                        {item.jlptLevel && (
                          <span className="tag tag--accent-soft">{item.jlptLevel}</span>
                        )}
                        {item.baseForm && item.baseForm !== item.surface && (
                          <span>原形：{item.baseForm}</span>
                        )}
                      </div>
                    </div>

                    {canJumpToSource ? (
                      <button
                        type="button"
                        className="vocab-card__context vocab-card__context--clickable"
                        onClick={() => openVocabSource(item)}
                        title={`前往《${item.sourceSongTitle}》該句歌詞`}
                      >
                        <span className="vocab-card__line">
                          {renderHighlightedLine(item.sourceLineText, item.surface)}
                        </span>
                        <span className="vocab-card__source-row">
                          <span className="vocab-card__source">
                            來源：{item.sourceSongTitle}
                          </span>
                          <span className="vocab-card__jump-hint">
                            <span>前往歌詞</span>
                            <ArrowUpRight size={13} />
                          </span>
                        </span>
                      </button>
                    ) : (
                      <div className="vocab-card__context">
                        <div className="vocab-card__line">
                          {renderHighlightedLine(item.sourceLineText, item.surface)}
                        </div>
                        <div className="vocab-card__source">
                          來源：{item.sourceSongTitle}（歌曲已移除）
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {undoItem && (
        <div className="undo-toast" role="status" aria-live="polite">
          <span>
            已移除「<strong>{undoItem.surface}</strong>」
          </span>
          <button
            type="button"
            className="btn btn--sm btn--accent undo-toast__btn"
            onClick={handleUndoRemove}
          >
            <RotateCcw size={13} />
            <span>復原</span>
          </button>
        </div>
      )}
    </div>
  );
  // #endregion
};

export default VocabView;
