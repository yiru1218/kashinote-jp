//* =========================================================================
//* 🎯 Component: Sidebar
//* 📄 Description: 桌面版側邊導覽列（核心導覽、快速切歌清單、收合模式、精簡底部系統列）
//* =========================================================================

// #region ⚛️ React Core
import { memo, useMemo } from "react";
// #endregion

// #region 📦 Third-party
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  Cloud,
  CloudOff,
  Disc3,
  Library,
  Loader2,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Settings,
  Sun,
} from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { isSupabaseConfigured } from "../../lib/supabase";
import { useAuthStore } from "../../store/useAuthStore";
import { useLearningStore } from "../../store/useLearningStore";
import type { AppView } from "../../types/song";
import { formatSyncStatusLabel } from "../../utils/syncFormat";
// #endregion

interface SidebarProps {
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  onOpenImportModal: () => void;
  onOpenAuthModal: () => void;
}

const Sidebar = memo(({
  isCollapsed,
  onToggleCollapse,
  onOpenImportModal,
  onOpenAuthModal,
}: SidebarProps) => {
  // #region 💾 Local State
  // #endregion

  // #region 🎣 Hooks
  const activeView = useLearningStore((state) => state.activeView);
  const themeMode = useLearningStore((state) => state.themeMode);
  const songs = useLearningStore((state) => state.songs);
  const activeSongId = useLearningStore((state) => state.activeSongId);
  const vocabCount = useLearningStore((state) => state.savedVocab.length);
  const analyzingSongs = useLearningStore((state) => state.analyzingSongs);
  const setActiveView = useLearningStore((state) => state.setActiveView);
  const selectSong = useLearningStore((state) => state.selectSong);
  const toggleThemeMode = useLearningStore((state) => state.toggleThemeMode);

  const authUser = useAuthStore((state) => state.user);
  const syncStatus = useAuthStore((state) => state.syncStatus);
  const lastSyncedAt = useAuthStore((state) => state.lastSyncedAt);
  const syncError = useAuthStore((state) => state.syncError);
  const signOut = useAuthStore((state) => state.signOut);
  const syncNow = useAuthStore((state) => state.syncNow);

  const recentSongs = useMemo(() => {
    return [...songs].sort((a, b) => {
      const timeA = Date.parse(a.updatedAt) || 0;
      const timeB = Date.parse(b.updatedAt) || 0;
      return timeB - timeA;
    });
  }, [songs]);

  const syncStatusLabel = useMemo(
    () => formatSyncStatusLabel(syncStatus, lastSyncedAt),
    [syncStatus, lastSyncedAt]
  );
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const collapsedNavItems: Array<{ id: AppView; label: string; count?: number }> = [
    { id: "study", label: "學習工作台" },
    { id: "library", label: "曲庫", count: songs.length },
    { id: "vocab", label: "單字本", count: vocabCount },
  ];

  const handleSelectSidebarSong = (songId: string) => {
    if (songId === activeSongId) {
      setActiveView("study");
      return;
    }
    selectSong(songId);
  };

  const renderNavIcon = (id: AppView) => {
    if (id === "study") return <BookOpen size={16} />;
    if (id === "library") return <Library size={16} />;
    if (id === "vocab") return <Bookmark size={16} />;
    return <Settings size={16} />;
  };

  const renderSyncIcon = (size: number) => {
    if (syncStatus === "syncing") return <Loader2 size={size} className="spin" />;
    if (syncStatus === "error") return <AlertCircle size={size} />;
    return <Cloud size={size} />;
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <aside
      id="sidebar-root"
      className={isCollapsed ? "sidebar sidebar--collapsed" : "sidebar"}
      aria-label="側邊導覽"
    >
      <div className="sidebar__top">
        <div className="sidebar__header">
          <button
            type="button"
            className="brand"
            onClick={() => setActiveView("study")}
            title="回到學習工作台"
          >
            <span className="vinyl-mark" aria-hidden="true" />
            {!isCollapsed && (
              <span className="brand__text">
                <span className="brand__name">KashiNote</span>
                <span className="brand__sub">日文歌詞試聽筆記</span>
              </span>
            )}
          </button>

          <button
            type="button"
            className="btn btn--ghost btn--icon sidebar__collapse-btn"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? "展開側邊欄" : "收合側邊欄"}
            title={isCollapsed ? "展開側邊欄" : "收合側邊欄"}
          >
            {isCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="nav-list" aria-label="主要頁面">
          {isCollapsed ? (
            collapsedNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="nav-item"
                aria-current={activeView === item.id ? "page" : undefined}
                onClick={() => setActiveView(item.id)}
                title={
                  item.count !== undefined
                    ? `${item.label}（${item.count}）`
                    : item.label
                }
              >
                <span className="nav-item__left">{renderNavIcon(item.id)}</span>
              </button>
            ))
          ) : (
            <button
              type="button"
              className="nav-item"
              aria-current={activeView === "vocab" ? "page" : undefined}
              onClick={() => setActiveView("vocab")}
            >
              <span className="nav-item__left">
                <Bookmark size={16} />
                <span>單字本</span>
              </span>
              <span className="nav-item__count">{vocabCount}</span>
            </button>
          )}
        </nav>

        {isCollapsed && (
          <button
            type="button"
            className="btn btn--ghost btn--icon sidebar__rail-add-btn"
            onClick={onOpenImportModal}
            aria-label="新增歌曲"
            title="新增歌曲"
          >
            <Plus size={16} />
          </button>
        )}
      </div>

      {!isCollapsed && (
        <div className="sidebar__songs" aria-label="歌曲清單">
          <div className="sidebar-songs__head">
            <span className="sidebar-songs__heading">
              <span className="sidebar-songs__title">歌曲</span>
              <span className="sidebar-songs__count">{songs.length}</span>
            </span>

            <div className="sidebar-songs__actions">
              <button
                type="button"
                className={
                  activeView === "library"
                    ? "sidebar-songs__all-btn sidebar-songs__all-btn--active"
                    : "sidebar-songs__all-btn"
                }
                aria-current={activeView === "library" ? "page" : undefined}
                onClick={() => setActiveView("library")}
                title="管理全部曲庫"
              >
                查看全部
              </button>
              <button
                type="button"
                className="sidebar-songs__add-btn"
                onClick={onOpenImportModal}
                aria-label="新增歌曲"
                title="新增歌曲"
              >
                <Plus size={13} />
              </button>
            </div>
          </div>

          <ul className="sidebar-songs__list">
            {recentSongs.length === 0 ? (
              <li>
                <button
                  type="button"
                  className="sidebar-songs__empty"
                  onClick={onOpenImportModal}
                >
                  <Plus size={14} />
                  <span>新增第一首歌曲</span>
                </button>
              </li>
            ) : (
              recentSongs.map((song) => {
                const isSelectedSong = song.id === activeSongId;
                const isActiveStudy = isSelectedSong && activeView === "study";
                const analyzingProgress = analyzingSongs[song.id];
                return (
                  <li key={song.id}>
                    <button
                      type="button"
                      className={
                        isActiveStudy
                          ? "sidebar-song-item sidebar-song-item--active"
                          : "sidebar-song-item"
                      }
                      aria-current={isActiveStudy ? "page" : undefined}
                      onClick={() => handleSelectSidebarSong(song.id)}
                      title={`${song.title} — ${song.artist}`}
                    >
                      <span className="sidebar-song-item__art">
                        {song.youtubeVideoId ? (
                          <img
                            src={`https://i.ytimg.com/vi/${song.youtubeVideoId}/mqdefault.jpg`}
                            alt=""
                            loading="lazy"
                          />
                        ) : (
                          <Disc3 size={14} />
                        )}
                      </span>

                      <span className="sidebar-song-item__meta">
                        <span className="sidebar-song-item__title">{song.title}</span>
                        <span className="sidebar-song-item__artist">{song.artist}</span>
                      </span>

                      {analyzingProgress ? (
                        <span
                          className="sidebar-song-item__badge"
                          title={`AI 分析中 ${analyzingProgress.done}/${analyzingProgress.total}`}
                        >
                          <Loader2 size={12} className="spin" />
                        </span>
                      ) : isActiveStudy ? (
                        <span className="sidebar-song-item__dot" aria-hidden="true" />
                      ) : isSelectedSong ? (
                        <span
                          className="sidebar-song-item__dot sidebar-song-item__dot--muted"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      <div className="sidebar__bottom">
        <div className="sidebar-utilities">
          <button
            type="button"
            className="nav-item sidebar-utilities__settings"
            aria-current={activeView === "settings" ? "page" : undefined}
            onClick={() => setActiveView("settings")}
            title={isCollapsed ? "設定" : undefined}
          >
            <span className="nav-item__left">
              <Settings size={16} />
              {!isCollapsed && <span>設定</span>}
            </span>
          </button>

          <button
            type="button"
            className="btn btn--ghost btn--icon sidebar-utilities__theme"
            onClick={toggleThemeMode}
            aria-label={themeMode === "light" ? "切換為暗黑主題" : "切換為明亮主題"}
            title={themeMode === "light" ? "切換為暗黑主題" : "切換為明亮主題"}
          >
            {themeMode === "light" ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>

        {isSupabaseConfigured &&
          (authUser ? (
            isCollapsed ? (
              <button
                type="button"
                className={
                  syncStatus === "error"
                    ? "btn btn--ghost btn--icon sidebar-account-rail sidebar-account-rail--error"
                    : "btn btn--ghost btn--icon sidebar-account-rail"
                }
                onClick={() => void syncNow()}
                disabled={syncStatus === "syncing"}
                aria-label={`${authUser.email ?? "帳號"}（${syncStatusLabel}），點擊立即同步`}
                title={`${authUser.email ?? "帳號"}\n${syncError ?? syncStatusLabel}（點擊立即同步）`}
              >
                {renderSyncIcon(16)}
              </button>
            ) : (
              <div
                className="sidebar-account"
                title={syncError ?? `${authUser.email ?? ""}\n${syncStatusLabel}`}
              >
                <span
                  className={
                    syncStatus === "error"
                      ? "sidebar-account__icon sidebar-account__icon--error"
                      : "sidebar-account__icon"
                  }
                >
                  {renderSyncIcon(14)}
                </span>
                <span className="sidebar-account__info">
                  <span className="sidebar-account__email">{authUser.email}</span>
                  <span
                    className={
                      syncStatus === "error"
                        ? "sidebar-account__status sidebar-account__status--error"
                        : "sidebar-account__status"
                    }
                  >
                    {syncStatusLabel}
                  </span>
                </span>
                <div className="sidebar-account__actions">
                  <button
                    type="button"
                    className="btn btn--ghost btn--icon account-card__icon-btn"
                    onClick={() => void syncNow()}
                    disabled={syncStatus === "syncing"}
                    aria-label="立即同步"
                    title="立即同步"
                  >
                    <RefreshCw size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost btn--icon account-card__icon-btn"
                    onClick={() => void signOut()}
                    aria-label="登出帳號"
                    title="登出帳號"
                  >
                    <LogOut size={13} />
                  </button>
                </div>
              </div>
            )
          ) : (
            <button
              type="button"
              className={
                isCollapsed
                  ? "btn btn--ghost btn--icon sidebar-account-rail"
                  : "btn btn--ghost btn--block sidebar-login-btn"
              }
              onClick={onOpenAuthModal}
              aria-label="登入以雲端同步"
              title="登入以雲端同步"
            >
              <CloudOff size={15} />
              {!isCollapsed && <span>登入雲端同步</span>}
            </button>
          ))}
      </div>
    </aside>
  );
  // #endregion
});

export default Sidebar;
