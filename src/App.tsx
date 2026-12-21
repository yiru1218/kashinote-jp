//* =========================================================================
//* 🎯 Component: App
//* 📄 Description: KashiNote 應用程式主殼層、側邊導覽、次要視圖懶載入與明亮/暗黑主題切換
//* =========================================================================

// #region ⚛️ React Core
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
// #endregion

// #region 📦 Third-party
import {
  AlertCircle,
  BookOpen,
  Bookmark,
  Cloud,
  CloudOff,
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
import Sidebar from "./components/common/Sidebar";
import StudyWorkbench from "./components/study/StudyWorkbench";
import { isSupabaseConfigured } from "./lib/supabase";
import { useAuthStore } from "./store/useAuthStore";
import { useLearningStore } from "./store/useLearningStore";
import type { AppView, Song } from "./types/song";
import { formatSyncStatusLabel } from "./utils/syncFormat";

const LibraryView = lazy(() => import("./components/library/LibraryView"));
const VocabView = lazy(() => import("./components/vocab/VocabView"));
const SettingsView = lazy(() => import("./components/settings/SettingsView"));
const ImportSongModal = lazy(() => import("./components/common/ImportSongModal"));
const AuthModal = lazy(() => import("./components/common/AuthModal"));
// #endregion

const SIDEBAR_COLLAPSED_STORAGE_KEY = "kashinote-sidebar-collapsed";

const ViewFallback = () => (
  <div className="analysis-loading" aria-busy="true" style={{ padding: "24px 0" }}>
    <div className="skeleton-line skeleton-line--med" />
    <div className="skeleton-line" />
    <div className="skeleton-line skeleton-line--short" />
  </div>
);

const App = () => {
  // #region 💾 Local State
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isMobileAccountOpen, setIsMobileAccountOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const mobileAccountRef = useRef<HTMLDivElement | null>(null);
  // #endregion

  // #region 🎣 Hooks
  const activeView = useLearningStore((state) => state.activeView);
  const themeMode = useLearningStore((state) => state.themeMode);
  const songsCount = useLearningStore((state) => state.songs.length);
  const vocabCount = useLearningStore((state) => state.savedVocab.length);
  const setActiveView = useLearningStore((state) => state.setActiveView);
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

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", themeMode);
  }, [themeMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SIDEBAR_COLLAPSED_STORAGE_KEY,
        isSidebarCollapsed ? "true" : "false"
      );
    } catch {
      // Ignore storage write errors
    }
  }, [isSidebarCollapsed]);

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

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarCollapsed((prev) => !prev);
  }, []);

  const handleOpenImportModal = useCallback(() => {
    setIsImportOpen(true);
  }, []);

  const handleCloseImportModal = useCallback(() => {
    setIsImportOpen(false);
  }, []);

  const handleOpenAuthModal = useCallback(() => {
    setIsAuthOpen(true);
  }, []);

  const handleCloseAuthModal = useCallback(() => {
    setIsAuthOpen(false);
  }, []);

  const handleCreateSong = useCallback(
    (song: Song, autoAnalyze: boolean) => {
      addSong(song);
      if (autoAnalyze) {
        setPendingAutoAnalyzeSongId(song.id);
      }
    },
    [addSong, setPendingAutoAnalyzeSongId]
  );

  const syncStatusLabel = useMemo(
    () => formatSyncStatusLabel(syncStatus, lastSyncedAt),
    [syncStatus, lastSyncedAt]
  );
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const navItems: Array<{ id: AppView; label: string; mobileLabel: string; count?: number }> = [
    { id: "study", label: "學習工作台", mobileLabel: "學習" },
    { id: "library", label: "曲庫", mobileLabel: "曲庫", count: songsCount },
    { id: "vocab", label: "單字本", mobileLabel: "單字", count: vocabCount },
    { id: "settings", label: "設定", mobileLabel: "設定" },
  ];

  const renderNavIcon = (id: AppView) => {
    if (id === "study") return <BookOpen size={16} />;
    if (id === "library") return <Library size={16} />;
    if (id === "vocab") return <Bookmark size={16} />;
    return <Settings size={16} />;
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div
      id="app-root"
      className={isSidebarCollapsed ? "app-shell app-shell--collapsed" : "app-shell"}
    >
      <Sidebar
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        onOpenImportModal={handleOpenImportModal}
        onOpenAuthModal={handleOpenAuthModal}
      />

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
                onClick={handleOpenImportModal}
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
            <StudyWorkbench onOpenImportModal={handleOpenImportModal} />
          )}
          <Suspense fallback={<ViewFallback />}>
            {activeView === "library" && (
              <LibraryView onOpenImportModal={handleOpenImportModal} />
            )}
            {activeView === "vocab" && <VocabView />}
            {activeView === "settings" && <SettingsView />}
          </Suspense>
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
        <Suspense fallback={null}>
          <ImportSongModal onClose={handleCloseImportModal} onCreate={handleCreateSong} />
        </Suspense>
      )}

      {isAuthOpen && (
        <Suspense fallback={null}>
          <AuthModal onClose={handleCloseAuthModal} />
        </Suspense>
      )}
    </div>
  );
  // #endregion
};

export default App;
