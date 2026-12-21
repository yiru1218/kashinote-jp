//* =========================================================================
//* 🎯 Component: SongMoodCard
//* 📄 Description: 內嵌於曲目橫幅展開抽屜的整曲意境與日文語氣導讀面板
//* =========================================================================

// #region ⚛️ React Core
import { memo } from "react";
// #endregion

// #region 📦 Third-party
import { RefreshCw, Sparkles } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import type { SongMoodGuide } from "../../types/song";
// #endregion

interface SongMoodCardProps {
  moodGuide?: SongMoodGuide;
  hasLyrics: boolean;
  hasApiKey: boolean;
  isGenerating: boolean;
  errorMessage: string;
  onGenerate: () => void;
  onOpenSettings: () => void;
}

const SongMoodCard = memo(({
  moodGuide,
  hasLyrics,
  hasApiKey,
  isGenerating,
  errorMessage,
  onGenerate,
  onOpenSettings,
}: SongMoodCardProps) => {
  // #region 💾 Local State
  // #endregion

  // #region 🎣 Hooks
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  // #endregion

  // #region 🎨 Render UI
  return (
    <div id="song-mood-card-root" className="song-banner__drawer" aria-label="曲目意境導讀">
      <div className="mood-drawer__top">
        <span className="mood-card__label">曲目意境與日文語氣導讀</span>

        {hasLyrics && hasApiKey && (
          <button
            type="button"
            className={moodGuide ? "btn btn--sm btn--ghost" : "btn btn--sm btn--accent"}
            onClick={onGenerate}
            disabled={isGenerating}
          >
            {moodGuide ? <RefreshCw size={13} /> : <Sparkles size={13} />}
            <span>
              {isGenerating
                ? "生成中..."
                : moodGuide
                  ? "重新生成"
                  : "生成意境導讀"}
            </span>
          </button>
        )}
      </div>

      {errorMessage && (
        <div className="alert alert--error" role="alert">
          {errorMessage}
        </div>
      )}

      {isGenerating ? (
        <div className="analysis-loading" aria-busy="true">
          <div className="skeleton-line skeleton-line--med" />
          <div className="skeleton-line" />
        </div>
      ) : moodGuide ? (
        <div className="mood-card__grid mood-card__grid--drawer">
          <div className="mood-card__col">
            {moodGuide.themeZh && (
              <div className="mood-card__section">
                <div className="mood-card__label">主題與視角</div>
                <p className="mood-card__text">{moodGuide.themeZh}</p>
              </div>
            )}

            {moodGuide.toneStyleZh && (
              <div className="mood-card__section">
                <div className="mood-card__label">日文語氣特色</div>
                <p className="mood-card__text">{moodGuide.toneStyleZh}</p>
              </div>
            )}
          </div>

          {moodGuide.keyMotifs.length > 0 && (
            <div className="mood-card__col">
              <div className="mood-card__section">
                <div className="mood-card__label">關鍵意象</div>
                <div className="mood-motif-list">
                  {moodGuide.keyMotifs.map((motif, index) => (
                    <div key={`${motif.term}-${index}`} className="mood-motif-item">
                      <span className="mood-motif-item__term">{motif.term}</span>
                      <span className="mood-motif-item__desc">{motif.meaningZh}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mood-card__empty">
          <p className="field__hint">
            {!hasLyrics
              ? "加入歌詞後，即可生成整首歌的情感核心、敘事視角與日文語氣補充。"
              : hasApiKey
                ? "完成歌詞分析後會自動生成，或點右上角手動整理這首歌的情感主題、日文語氣特色與關鍵意象。"
                : "設定 LLM API Key 後，即可為這首歌生成意境與日文語氣導讀。"}
          </p>
          {hasLyrics && !hasApiKey && (
            <button type="button" className="btn btn--sm" onClick={onOpenSettings}>
              前往設定 API Key
            </button>
          )}
        </div>
      )}
    </div>
  );
  // #endregion
});

export default SongMoodCard;
