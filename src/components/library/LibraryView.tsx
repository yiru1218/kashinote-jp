//* =========================================================================
//* 🎯 Component: LibraryView
//* 📄 Description: 歌曲列表管理、搜尋與匯入入口（唱片清單樣式）
//* =========================================================================

// #region ⚛️ React Core
import { useMemo, useState } from "react";
// #endregion

// #region 📦 Third-party
import { Disc3, Loader2, Plus, Trash2 } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { useLearningStore } from "../../store/useLearningStore";
// #endregion

interface LibraryViewProps {
  onOpenImportModal: () => void;
}

const LibraryView = ({ onOpenImportModal }: LibraryViewProps) => {
  // #region 💾 Local State
  const [keyword, setKeyword] = useState("");
  // #endregion

  // #region 🎣 Hooks
  const songs = useLearningStore((state) => state.songs);
  const activeSongId = useLearningStore((state) => state.activeSongId);
  const analyzingSongs = useLearningStore((state) => state.analyzingSongs);
  const selectSong = useLearningStore((state) => state.selectSong);
  const deleteSong = useLearningStore((state) => state.deleteSong);

  const filteredSongs = useMemo(() => {
    const query = keyword.trim().toLowerCase();
    if (!query) return songs;
    return songs.filter(
      (song) =>
        song.title.toLowerCase().includes(query) ||
        song.artist.toLowerCase().includes(query)
    );
  }, [songs, keyword]);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const handleDelete = (songId: string, title: string) => {
    if (window.confirm(`確定要刪除「${title}」嗎？`)) {
      deleteSong(songId);
    }
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div id="library-view-root">
      <div className="page-header">
        <div>
          <h1 className="page-header__title">曲庫</h1>
          <p className="page-header__desc">
            管理已匯入的 YouTube 歌曲與歌詞，所有資料均保存在本機瀏覽器。
          </p>
        </div>

        <button type="button" className="btn btn--primary" onClick={onOpenImportModal}>
          <Plus size={16} />
          <span>新增歌曲</span>
        </button>
      </div>

      <div className="filter-row">
        <div className="filter-row__left">
          <input
            type="search"
            className="input filter-row__search"
            aria-label="搜尋歌名或歌手"
            placeholder="搜尋歌名或歌手..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </div>
        <span className="field__hint num">共 {filteredSongs.length} 首</span>
      </div>

      {songs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__title">曲庫裡還沒有任何歌曲</div>
          <p className="empty-state__desc">
            貼上喜歡的日文歌 YouTube 連結與歌詞，開始你的第一篇逐句學習筆記。
          </p>
          <button type="button" className="btn btn--primary" onClick={onOpenImportModal}>
            <Plus size={15} />
            <span>新增第一首歌曲</span>
          </button>
        </div>
      ) : filteredSongs.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__title">找不到符合的歌曲</div>
          <p className="empty-state__desc">
            試著清除搜尋關鍵字，或新增一首你要練習的日文歌。
          </p>
          <button type="button" className="btn" onClick={() => setKeyword("")}>
            清除搜尋
          </button>
        </div>
      ) : (
        <div className="track-list">
          {filteredSongs.map((song) => {
            const analyzedCount = song.lines.filter((l) => l.analyzed).length;
            const isActive = song.id === activeSongId;
            const analyzingProgress = analyzingSongs[song.id];

            return (
              <div
                key={song.id}
                role="button"
                tabIndex={0}
                className={
                  isActive
                    ? "track-card track-card--clickable track-card--active"
                    : "track-card track-card--clickable"
                }
                onClick={() => selectSong(song.id)}
                onKeyDown={(event) => {
                  // 忽略由內部刪除按鈕冒泡上來的鍵盤事件
                  if (event.target !== event.currentTarget) return;
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectSong(song.id);
                  }
                }}
              >
                <div className="cover-thumb cover-thumb--sm" aria-hidden="true">
                  {song.youtubeVideoId ? (
                    <img
                      src={`https://i.ytimg.com/vi/${song.youtubeVideoId}/mqdefault.jpg`}
                      alt=""
                      loading="lazy"
                    />
                  ) : (
                    <Disc3 size={22} />
                  )}
                </div>

                <div className="track-card__info">
                  <div className="track-card__title">{song.title}</div>
                  <div className="track-card__sub">{song.artist}</div>
                </div>

                <div className="track-card__stats">
                  {analyzingProgress && (
                    <span className="tag tag--accent-soft num">
                      <Loader2 size={12} className="spin" aria-hidden="true" />
                      <span>
                        分析中 {analyzingProgress.done}/{analyzingProgress.total}
                      </span>
                    </span>
                  )}
                  {isActive && <span className="tag tag--on">學習中</span>}
                  <span className={song.youtubeVideoId ? "tag tag--in" : "tag tag--out"}>
                    {song.youtubeVideoId ? "已綁定影片" : "純歌詞"}
                  </span>
                  <span className="tag tag--out num">
                    分析 {analyzedCount}/{song.lines.length}
                  </span>
                </div>

                <div className="track-card__actions">
                  <button
                    type="button"
                    className="btn btn--sm btn--danger btn--icon"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDelete(song.id, song.title);
                    }}
                    aria-label={`刪除 ${song.title}`}
                    title={`刪除 ${song.title}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
  // #endregion
};

export default LibraryView;
