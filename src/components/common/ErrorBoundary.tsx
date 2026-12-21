//* =========================================================================
//* 🎯 Component: ErrorBoundary
//* 📄 Description: 應用程式頂層錯誤邊界，避免未預期例外造成整頁白屏
//* =========================================================================

// #region ⚛️ React Core
import { Component, type ErrorInfo, type ReactNode } from "react";
// #endregion

// #region 📦 Third-party
// #endregion

// #region 🏠 Local Assets & Components
// #endregion

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: "",
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || "發生未知渲染錯誤。",
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[KashiNote] ErrorBoundary caught an error:", error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div id="error-boundary-root" className="empty-state" style={{ margin: "48px auto", maxWidth: "520px" }}>
        <h1 className="empty-state__title">畫面發生非預期錯誤</h1>
        <p className="empty-state__desc">
          你的歌曲與學習紀錄仍安全保存在本機瀏覽器中，請重新整理頁面恢復使用。
        </p>
        {this.state.errorMessage && (
          <div className="alert alert--error" role="alert" style={{ width: "100%", textAlign: "left" }}>
            {this.state.errorMessage}
          </div>
        )}
        <button type="button" className="btn btn--primary" onClick={this.handleReload}>
          重新整理頁面
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
