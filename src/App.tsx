//* =========================================================================
//* 🎯 Component: App
//* 📄 Description: KashiNote 應用程式主殼層、側邊導覽與明亮/暗黑主題切換
//* =========================================================================

// #region ⚛️ React Core
import { useEffect, useMemo, useRef, useState } from "react";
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
  Plus,
  RefreshCw,
  Settings,
  Sun,
} from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import AuthModal from "./components/common/AuthModal";
import ImportSongModal from "./components/common/ImportSongModal";
import LibraryView from "./components/library/LibraryView";
import SettingsView from "./components/settings/SettingsView";
import StudyWorkbench from "./components/study/StudyWorkbench";
import VocabView from "./components/vocab/VocabView";
import { isSupabaseConfigured } from "./lib/supabase";
import { useAuthStore } from "./store/useAuthStore";
import { useLearningStore } from "./store/useLearningStore";
import type { AppView } from "./types/song";
// #endregion

const App = () => {
  // #region 💾 Local State
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isMobileAccountOpen, setIsMobileAccountOpen] = useState(false);
  const mobileAccountRef = useRef<HTMLDivElement | null>(null);
  // #endregion

  // #region 🎣 Hooks
  const activeView = useLearningStore((state) => state.activeView);
  const themeMode = useLearningStore((state) => state.themeMode);
  const songs = useLearningStore((state) => state.songs);
  const activeSongId = useLearningStore((state) => state.activeSongId);
  const vocabCount = useLearningStore((state) => state.savedVocab.length);
  const setActiveView = useLearningStore((state) => state.setActiveView);
  const setThemeMode = useLearningStore((state) => state.setThemeMode);
  const toggleThemeMode = useLearningStore((state) => state.toggleThemeMode);
  const addSong = useLearningStore((state) => state.addSong);
  const setPendingAutoAnalyzeSongId = useLearningStore(
    (state) => state.setPendingAutoAnalyzeSongId
  );

  const authUser = useAuthStore((state) => state.user);
  const syncStatus = useAuthStore((state) => state.syncStatus);
  const lastSyncedAt = useAuthStore((state) => state.lastSyncedAt);
  const syncError = useAuthStore((state) => state.syncError);
  const initAuth = useAuthStore((state) => state.initAuth);
  const signOut = useAuthStore((state) => state.signOut);
  const syncNow = useAuthStore((state) => state.syncNow);

  const activeSong = useMemo(
    () => songs.find((item) => item.id === activeSongId) ?? songs[0] ?? null,
    [songs, activeSongId]
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", themeMode);
  }, [themeMode]);

  useEffect(() => {
    return initAuth();
  }, [initAuth]);

  useEffect(() => {
    if (!authUser) {
      setIsMobileAccountOpen(false);
    }
  }, [authUser]);

  useEffect(() => {
    if (!isMobileAccountOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (mobileAccountRef.current && !mobileAccountRef.current.contains(event.target as Node)) {
        setIsMobileAccountOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMobileAccountOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileAccountOpen]);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const navItems: Array<{ id: AppView; label: string; mobileLabel: string; count?: number }> = [
    { id: "study", label: "學習工作台", mobileLabel: "學習" },
    { id: "library", label: "曲庫", mobileLabel: "曲庫", count: songs.length },
    { id: "vocab", label: "單字本", mobileLabel: "單字", count: vocabCount },
    { id: "settings", label: "設定", mobileLabel: "設定" },
  ];

  const renderNavIcon = (id: AppView) => {
    if (id === "study") return <BookOpen size={16} />;
    if (id === "library") return <Library size={16} />;
    if (id === "vocab") return <Bookmark size={16} />;
    return <Settings size={16} />;
  };

  const syncStatusLabel = useMemo(() => {
    if (syncStatus === "syncing") return "同步中...";
    if (syncStatus === "error") return "同步失敗";
    if (syncStatus === "synced" && lastSyncedAt) {
      const formattedTime = new Date(lastSyncedAt).toLocaleTimeString("zh-TW", {
        hour: "2-digit",
        minute: "2-digit",
      });
      return `已同步 ${formattedTime}`;
    }
    return "雲端已連線";
  }, [syncStatus, lastSyncedAt]);
  // #endregion

  // #region 🎨 Render UI
  return (
    <div id="app-root" className="app-shell">
      <aside className="sidebar" aria-label="側邊導覽">
        <div className="sidebar__top">
          <button type="button" className="brand" onClick={() => setActiveView("study")}>
            <span className="vinyl-mark" aria-hidden="true" />
            <span className="brand__text">
              <span className="brand__name">KashiNote</span>
              <span className="brand__sub">日文歌詞試聽筆記</span>
            </span>
          </button>

          <button
            type="button"
            className="btn btn--primary btn--block"
            onClick={() => setIsImportOpen(true)}
          >
            <Plus size={16} />
            <span>新增歌曲</span>
          </button>

          <nav className="nav-list" aria-label="主要頁面">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="nav-item"
                aria-current={activeView === item.id ? "page" : undefined}
                onClick={() => setActiveView(item.id)}
              >
                <span className="nav-item__left">
                  {renderNavIcon(item.id)}
                  <span>{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="nav-item__count">{item.count}</span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="sidebar__bottom">
          {activeSong && (
            <button
              type="button"
              className="now-playing-card"
              onClick={() => setActiveView("study")}
              title="回到目前學習曲目"
            >
              <span className="now-playing-card__art">
                {activeSong.youtubeVideoId ? (
                  <img
                    src={`https://i.ytimg.com/vi/${activeSong.youtubeVideoId}/mqdefault.jpg`}
                    alt=""
                  />
                ) : (
                  <Disc3 size={18} />
                )}
              </span>
              <span className="now-playing-card__meta">
                <span className="now-playing-card__title">{activeSong.title}</span>
                <span className="now-playing-card__artist">{activeSong.artist}</span>
              </span>
            </button>
          )}

          {isSupabaseConfigured && (
            authUser ? (
              <div className="account-card" title={syncError ?? authUser.email ?? undefined}>
                <div className="account-card__top">
                  <span className="account-card__status">
                    {syncStatus === "syncing" ? (
                      <Loader2 size={13} className="spin" />
                    ) : syncStatus === "error" ? (
                      <AlertCircle size={13} />
                    ) : (
                      <Cloud size={13} />
                    )}
                    <span
                      className={
                        syncStatus === "error"
                          ? "account-card__status-text account-card__status-text--error"
                          : "account-card__status-text"
                      }
                    >
                      {syncStatusLabel}
                    </span>
                  </span>

                  <div className="account-card__actions">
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
                <span className="account-card__email">{authUser.email}</span>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--block account-login-btn"
                onClick={() => setIsAuthOpen(true)}
              >
                <CloudOff size={15} />
                <span>登入以雲端同步</span>
              </button>
            )
          )}

          <div className="theme-switch" role="group" aria-label="切換明亮或暗黑主題">
            <button
              type="button"
              className={
                themeMode === "light"
                  ? "theme-switch__btn theme-switch__btn--active"
                  : "theme-switch__btn"
              }
              aria-pressed={themeMode === "light"}
              onClick={() => setThemeMode("light")}
            >
              <Sun size={14} />
              <span>明亮</span>
            </button>
            <button
              type="button"
              className={
                themeMode === "dark"
                  ? "theme-switch__btn theme-switch__btn--active"
                  : "theme-switch__btn"
              }
              aria-pressed={themeMode === "dark"}
              onClick={() => setThemeMode("dark")}
            >
              <Moon size={14} />
              <span>暗黑</span>
            </button>
          </div>
        </div>
      </aside>

      <div className="app-body">
        <header className="mobile-topbar">
          <div className="mobile-topbar__row">
            <button type="button" className="brand" onClick={() => setActiveView("study")}>
              <span className="vinyl-mark" aria-hidden="true" />
              <span className="brand__text">
                <span className="brand__name">KashiNote</span>
              </span>
            </button>

            <div className="mobile-topbar__actions">
              {isSupabaseConfigured && (
                <div ref={mobileAccountRef} className="mobile-account-wrap">
                  <button
                    type="button"
                    className={
                      syncStatus === "error"
                        ? "btn btn--sm btn--icon mobile-account-trigger mobile-account-trigger--error"
                        : isMobileAccountOpen
                          ? "btn btn--sm btn--icon btn--accent"
                          : "btn btn--sm btn--icon"
                    }
                    onClick={() =>
                      authUser ? setIsMobileAccountOpen((prev) => !prev) : setIsAuthOpen(true)
                    }
                    aria-expanded={authUser ? isMobileAccountOpen : undefined}
                    aria-haspopup={authUser ? "dialog" : undefined}
                    aria-label={authUser ? `帳號與雲端同步（${syncStatusLabel}）` : "登入以雲端同步"}
                    title={authUser ? `${authUser.email}（${syncStatusLabel}）` : "登入以雲端同步"}
                  >
                    {syncStatus === "syncing" ? (
                      <Loader2 size={15} className="spin" />
                    ) : syncStatus === "error" ? (
                      <AlertCircle size={15} />
                    ) : authUser ? (
                      <Cloud size={15} />
                    ) : (
                      <CloudOff size={15} />
                    )}
                  </button>

                  {authUser && isMobileAccountOpen && (
                    <div className="mobile-account-popover" role="dialog" aria-label="帳號與雲端同步">
                      <div className="mobile-account-popover__head">
                        <span className="account-card__status">
                          {syncStatus === "syncing" ? (
                            <Loader2 size={13} className="spin" />
                          ) : syncStatus === "error" ? (
                            <AlertCircle size={13} />
                          ) : (
                            <Cloud size={13} />
                          )}
                          <span
                            className={
                              syncStatus === "error"
                                ? "account-card__status-text account-card__status-text--error"
                                : "account-card__status-text"
                            }
                          >
                            {syncStatusLabel}
                          </span>
                        </span>
                      </div>
                      <div className="mobile-account-popover__email">{authUser.email}</div>
                      {syncError && (
                        <div className="mobile-account-popover__error" role="alert">
                          {syncError}
                        </div>
                      )}
                      <div className="mobile-account-popover__actions">
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => void syncNow()}
                          disabled={syncStatus === "syncing"}
                        >
                          <RefreshCw size={13} />
                          <span>立即同步</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--ghost"
                          onClick={() => {
                            setIsMobileAccountOpen(false);
                            void signOut();
                          }}
                        >
                          <LogOut size={13} />
                          <span>登出</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <button
                type="button"
                className="btn btn--sm btn--icon"
                onClick={toggleThemeMode}
                aria-label={themeMode === "light" ? "切換為暗黑主題" : "切換為明亮主題"}
                title={themeMode === "light" ? "切換為暗黑主題" : "切換為明亮主題"}
              >
                {themeMode === "light" ? <Moon size={15} /> : <Sun size={15} />}
              </button>
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => setIsImportOpen(true)}
              >
                <Plus size={14} />
                <span className="mobile-add-btn__label">新增</span>
              </button>
            </div>
          </div>

          <nav className="mobile-nav" aria-label="行動版頁面導覽">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="nav-item"
                aria-current={activeView === item.id ? "page" : undefined}
                onClick={() => setActiveView(item.id)}
              >
                <span className="nav-item__left">
                  {renderNavIcon(item.id)}
                  <span>{item.mobileLabel}</span>
                </span>
                {item.count !== undefined && (
                  <span className="nav-item__count">{item.count}</span>
                )}
              </button>
            ))}
          </nav>
        </header>

        <main className="main-content">
          {activeView === "study" && (
            <StudyWorkbench onOpenImportModal={() => setIsImportOpen(true)} />
          )}
          {activeView === "library" && (
            <LibraryView onOpenImportModal={() => setIsImportOpen(true)} />
          )}
          {activeView === "vocab" && <VocabView />}
          {activeView === "settings" && <SettingsView />}
        </main>

        <footer className="footer">
          <div className="footer__inner">
            <span>KashiNote：日文歌詞逐句文法學習工具</span>
            <span>
              {authUser
                ? "學習紀錄已啟用雲端同步（AI API Key 僅儲存於你的瀏覽器本機）"
                : "API Key 與學習資料僅儲存於你的瀏覽器 localStorage（登入後可雲端同步）"}
            </span>
          </div>
        </footer>
      </div>

      {isImportOpen && (
        <ImportSongModal
          onClose={() => setIsImportOpen(false)}
          onCreate={(song, autoAnalyze) => {
            addSong(song);
            if (autoAnalyze) {
              setPendingAutoAnalyzeSongId(song.id);
            }
          }}
        />
      )}

      {isAuthOpen && <AuthModal onClose={() => setIsAuthOpen(false)} />}
    </div>
  );
  // #endregion
};

export default App;
