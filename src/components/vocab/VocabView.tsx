//* =========================================================================
//* 🎯 Component: VocabView
//* 📄 Description: 已收藏的單字本檢視、關鍵字搜尋與 JLPT 等級篩選
//* =========================================================================

// #region ⚛️ React Core
import { useMemo, useState } from "react";
// #endregion

// #region 📦 Third-party
import { BookOpen, Trash2 } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { useLearningStore } from "../../store/useLearningStore";
// #endregion

const jlptOptions = ["ALL", "N5", "N4", "N3", "N2", "N1"] as const;
type JlptFilter = (typeof jlptOptions)[number];

const VocabView = () => {
  // #region 💾 Local State
  const [keyword, setKeyword] = useState("");
  const [selectedLevel, setSelectedLevel] = useState<JlptFilter>("ALL");
  // #endregion

  // #region 🎣 Hooks
  const songs = useLearningStore((state) => state.songs);
  const savedVocab = useLearningStore((state) => state.savedVocab);
  const removeVocab = useLearningStore((state) => state.removeVocab);
  const openVocabSource = useLearningStore((state) => state.openVocabSource);
  const setActiveView = useLearningStore((state) => state.setActiveView);

  const filteredVocab = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    return savedVocab.filter((item) => {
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
  }, [savedVocab, keyword, selectedLevel]);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const handleResetFilters = () => {
    setKeyword("");
    setSelectedLevel("ALL");
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div id="vocab-view-root">
      <div className="page-header">
        <div>
          <h1 className="page-header__title">單字本</h1>
          <p className="page-header__desc">
            從歌詞分析面板收藏的單字與來源句型，集中查閱與複習。
          </p>
        </div>
      </div>

      {savedVocab.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__title">目前還沒有收藏單字</div>
          <p className="empty-state__desc">
            回到學習工作台，在右側分析面板點擊任一單字並按下「收藏」，它就會出現在這裡。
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
          <div className="filter-row">
            <div className="filter-row__left">
              <input
                type="search"
                className="input filter-row__search"
                placeholder="搜尋單字、讀音、意思或歌名..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
              <div className="chip-group" role="group" aria-label="JLPT 等級篩選">
                {jlptOptions.map((level) => (
                  <button
                    key={level}
                    type="button"
                    className="toggle-chip"
                    aria-pressed={selectedLevel === level}
                    onClick={() => setSelectedLevel(level)}
                  >
                    {level === "ALL" ? "全部等級" : level}
                  </button>
                ))}
              </div>
            </div>
            <span className="field__hint num">共 {filteredVocab.length} 筆</span>
          </div>

          {filteredVocab.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state__title">沒有符合條件的單字</div>
              <p className="empty-state__desc">
                試著切換其他 JLPT 等級或清除搜尋關鍵字。
              </p>
              <button type="button" className="btn" onClick={handleResetFilters}>
                重設篩選條件
              </button>
            </div>
          ) : (
            <div className="vocab-grid">
              {filteredVocab.map((item) => {
                const canJumpToSource = songs.some(
                  (song) =>
                    (item.sourceSongId && song.id === item.sourceSongId) ||
                    song.title === item.sourceSongTitle
                );

                return (
                  <article
                    key={item.id}
                    role={canJumpToSource ? "button" : undefined}
                    tabIndex={canJumpToSource ? 0 : undefined}
                    className={
                      canJumpToSource
                        ? "vocab-card vocab-card--clickable"
                        : "vocab-card"
                    }
                    onClick={() => {
                      if (canJumpToSource) openVocabSource(item);
                    }}
                    onKeyDown={(event) => {
                      if (!canJumpToSource) return;
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openVocabSource(item);
                      }
                    }}
                    title={canJumpToSource ? `點擊前往《${item.sourceSongTitle}》該句歌詞` : undefined}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                      <div className="vocab-card__top">
                        <div>
                          <div className="token-row__head">
                            <span className="vocab-card__surface">{item.surface}</span>
                            {item.reading && item.reading !== item.surface && (
                              <span className="vocab-card__reading">{item.reading}</span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="btn btn--sm btn--danger btn--icon"
                          onClick={(event) => {
                            event.stopPropagation();
                            removeVocab(item.id);
                          }}
                          aria-label={`移除 ${item.surface}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div className="vocab-card__meaning">{item.meaningZh}</div>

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

                    <div className="vocab-card__context">
                      <div className="vocab-card__line">{item.sourceLineText}</div>
                      <div className="vocab-card__source">
                        來源：{item.sourceSongTitle}
                        {!canJumpToSource ? "（歌曲已移除）" : ""}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
  // #endregion
};

export default VocabView;
