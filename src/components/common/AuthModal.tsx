//* =========================================================================
//* 🎯 Component: AuthModal
//* 📄 Description: Email + 密碼登入與註冊 Modal（用於啟用雲端學習紀錄同步）
//* =========================================================================

// #region ⚛️ React Core
import { useEffect, useRef, useState, type FormEvent } from "react";
// #endregion

// #region 📦 Third-party
import { Cloud, Loader2, LogIn, UserPlus, X } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { useAuthStore } from "../../store/useAuthStore";
// #endregion

type AuthMode = "signin" | "signup";

interface AuthModalProps {
  onClose: () => void;
}

const AuthModal = ({ onClose }: AuthModalProps) => {
  // #region 💾 Local State
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [noticeMessage, setNoticeMessage] = useState("");
  // #endregion

  // #region 🎣 Hooks
  const isAuthLoading = useAuthStore((state) => state.isAuthLoading);
  const signInWithEmail = useAuthStore((state) => state.signInWithEmail);
  const signUpWithEmail = useAuthStore((state) => state.signUpWithEmail);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isAuthLoadingRef = useRef(isAuthLoading);
  isAuthLoadingRef.current = isAuthLoading;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const firstInput = modalRef.current?.querySelector<HTMLElement>("input, button");
    firstInput?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isAuthLoadingRef.current) {
        onCloseRef.current();
        return;
      }

      if (event.key === "Tab" && modalRef.current) {
        const focusables = modalRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.();
    };
  }, []);
  // #endregion

  // #region 🌐 API Services
  // #endregion

  // #region ⚙️ Logic / Handlers
  const handleSwitchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage("");
    setNoticeMessage("");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setNoticeMessage("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage("請輸入 Email。");
      return;
    }
    if (password.length < 6) {
      setErrorMessage("密碼長度至少需要 6 個字元。");
      return;
    }

    if (mode === "signup") {
      if (password !== confirmPassword) {
        setErrorMessage("兩次輸入的密碼不一致。");
        return;
      }
      const result = await signUpWithEmail(trimmedEmail, password);
      if (!result.ok) {
        setErrorMessage(result.message ?? "註冊失敗，請稍後再試。");
        return;
      }
      if (result.needsEmailConfirmation) {
        setNoticeMessage(result.message ?? "請至信箱完成驗證。");
        return;
      }
      onClose();
      return;
    }

    const result = await signInWithEmail(trimmedEmail, password);
    if (!result.ok) {
      setErrorMessage(result.message ?? "登入失敗，請稍後再試。");
      return;
    }
    onClose();
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div
      id="auth-modal-backdrop"
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isAuthLoading) {
          onClose();
        }
      }}
    >
      <div ref={modalRef} className="modal auth-modal">
        <div className="modal__header">
          <div className="auth-modal__heading">
            <Cloud size={18} />
            <h2 id="auth-modal-title" className="modal__title">
              {mode === "signin" ? "登入雲端同步" : "建立同步帳號"}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--icon"
            onClick={onClose}
            disabled={isAuthLoading}
            aria-label="關閉"
          >
            <X size={18} />
          </button>
        </div>

        <div
          className="auth-tabs"
          role="tablist"
          aria-label="切換登入或註冊"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              handleSwitchMode(mode === "signin" ? "signup" : "signin");
            }
          }}
        >
          <button
            id="auth-tab-signin"
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            aria-controls="auth-tabpanel"
            className={mode === "signin" ? "auth-tabs__btn auth-tabs__btn--active" : "auth-tabs__btn"}
            onClick={() => handleSwitchMode("signin")}
          >
            <LogIn size={14} />
            <span>登入</span>
          </button>
          <button
            id="auth-tab-signup"
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            aria-controls="auth-tabpanel"
            className={mode === "signup" ? "auth-tabs__btn auth-tabs__btn--active" : "auth-tabs__btn"}
            onClick={() => handleSwitchMode("signup")}
          >
            <UserPlus size={14} />
            <span>註冊</span>
          </button>
        </div>

        <div
          id="auth-tabpanel"
          role="tabpanel"
          aria-labelledby={mode === "signin" ? "auth-tab-signin" : "auth-tab-signup"}
        >
          <p className="auth-modal__desc">
            登入後會自動合併並同步你的曲庫、歌詞解析、時間軸與單字本。AI API Key 僅保留於瀏覽器本機，不會上傳至雲端。
          </p>

          <form onSubmit={handleSubmit} className="auth-form">
            <div className="field">
              <label htmlFor="auth-email-input" className="field__label">
                Email
              </label>
              <input
                id="auth-email-input"
                type="email"
                className="input"
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isAuthLoading}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password-input" className="field__label">
                密碼（至少 6 碼）
              </label>
              <input
                id="auth-password-input"
                type="password"
                className="input"
                placeholder="輸入密碼"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isAuthLoading}
                required
              />
            </div>

            {mode === "signup" && (
              <div className="field">
                <label htmlFor="auth-confirm-password-input" className="field__label">
                  確認密碼
                </label>
                <input
                  id="auth-confirm-password-input"
                  type="password"
                  className="input"
                  placeholder="再次輸入密碼"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  disabled={isAuthLoading}
                  required
                />
              </div>
            )}

            {errorMessage && (
              <div className="alert alert--error" role="alert">
                <span>{errorMessage}</span>
              </div>
            )}

            {noticeMessage && (
              <div className="alert" role="status">
                <span>{noticeMessage}</span>
              </div>
            )}

            <div className="auth-form__actions">
              <button
                type="button"
                className="btn"
                onClick={onClose}
                disabled={isAuthLoading}
              >
                取消
              </button>
              <button
                type="submit"
                className="btn btn--primary"
                disabled={isAuthLoading}
              >
                {isAuthLoading ? (
                  <Loader2 size={15} className="spin" />
                ) : mode === "signin" ? (
                  <LogIn size={15} />
                ) : (
                  <UserPlus size={15} />
                )}
                <span>
                  {isAuthLoading
                    ? "處理中..."
                    : mode === "signin"
                      ? "登入並同步"
                      : "註冊並登入"}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
  // #endregion
};

export default AuthModal;
