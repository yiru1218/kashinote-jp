//* =========================================================================
//* 🎯 Component: SettingsView
//* 📄 Description: 外觀主題切換與 BYOK LLM API 設定頁面（Gemini / OpenAI 相容端點）
//* =========================================================================

// #region ⚛️ React Core
import { useEffect, useRef, useState } from "react";
// #endregion

// #region 📦 Third-party
import { Check, Moon, RefreshCw, Sun, Trash2 } from "lucide-react";
// #endregion

// #region 🏠 Local Assets & Components
import { fetchGeminiModels, fetchOpenAiModels } from "../../services/llmAnalysisService";
import { useLearningStore } from "../../store/useLearningStore";
import type { LlmProvider } from "../../types/song";
import CustomSelect, { type SelectOption } from "../common/CustomSelect";
// #endregion

const SettingsView = () => {
  // #region 💾 Local State
  const [savedNotice, setSavedNotice] = useState("");
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [isLoadingModels, setIsLoadingModels] = useState(false);
  const [modelError, setModelError] = useState("");
  const [availableOpenAiModels, setAvailableOpenAiModels] = useState<string[]>([]);
  const [isLoadingOpenAiModels, setIsLoadingOpenAiModels] = useState(false);
  const [openAiModelError, setOpenAiModelError] = useState("");
  // #endregion

  // #region 🎣 Hooks
  const themeMode = useLearningStore((state) => state.themeMode);
  const llmSettings = useLearningStore((state) => state.llmSettings);
  const setThemeMode = useLearningStore((state) => state.setThemeMode);
  const updateLlmSettings = useLearningStore((state) => state.updateLlmSettings);

  const isMountedRef = useRef(true);
  const noticeTimerRef = useRef<number | null>(null);
  const modelFetchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      modelFetchAbortRef.current?.abort();
      modelFetchAbortRef.current = null;
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);
  // #endregion

  // #region 🌐 API Services
  const handleLoadGeminiModels = async () => {
    modelFetchAbortRef.current?.abort();
    const controller = new AbortController();
    modelFetchAbortRef.current = controller;

    setModelError("");
    setIsLoadingModels(true);
    try {
      const models = await fetchGeminiModels(llmSettings.geminiApiKey, controller.signal);
      if (!isMountedRef.current || controller.signal.aborted) return;
      setAvailableModels(models);
      if (models.length === 0) {
        setModelError("這組 API Key 未回傳可用的 Gemini 模型。");
      } else {
        showSavedFeedback(`已載入 ${models.length} 個可用模型。`);
      }
    } catch (error) {
      if (!isMountedRef.current || controller.signal.aborted) return;
      setModelError(error instanceof Error ? error.message : "查詢模型失敗。");
    } finally {
      if (modelFetchAbortRef.current === controller) {
        modelFetchAbortRef.current = null;
      }
      if (isMountedRef.current) {
        setIsLoadingModels(false);
      }
    }
  };

  const handleLoadOpenAiModels = async () => {
    modelFetchAbortRef.current?.abort();
    const controller = new AbortController();
    modelFetchAbortRef.current = controller;

    setOpenAiModelError("");
    setIsLoadingOpenAiModels(true);
    try {
      const models = await fetchOpenAiModels(
        llmSettings.openAiApiKey,
        llmSettings.openAiBaseUrl,
        controller.signal
      );
      if (!isMountedRef.current || controller.signal.aborted) return;
      setAvailableOpenAiModels(models);
      if (models.length === 0) {
        setOpenAiModelError("這組 API Key 未回傳可用的 GPT 模型。");
      } else {
        showSavedFeedback(`已載入 ${models.length} 個可用 OpenAI 模型。`);
      }
    } catch (error) {
      if (!isMountedRef.current || controller.signal.aborted) return;
      setOpenAiModelError(error instanceof Error ? error.message : "查詢模型失敗。");
    } finally {
      if (modelFetchAbortRef.current === controller) {
        modelFetchAbortRef.current = null;
      }
      if (isMountedRef.current) {
        setIsLoadingOpenAiModels(false);
      }
    }
  };
  // #endregion

  // #region ⚙️ Logic / Handlers
  const showSavedFeedback = (message: string) => {
    setSavedNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) {
        setSavedNotice("");
      }
      noticeTimerRef.current = null;
    }, 2400);
  };

  const providerOptions: SelectOption[] = [
    {
      value: "gemini",
      label: "Google Gemini API",
      hint: "免費額度友善、JSON 結構化輸出穩定",
    },
    {
      value: "openai",
      label: "OpenAI (GPT) / 相容 API",
      hint: "官方 GPT API Key，亦支援 Groq / OpenRouter / 本地 Ollama",
    },
  ];

  const openAiPresetModels: SelectOption[] = [
    {
      value: "gpt-6-luna",
      label: "gpt-6-luna",
      hint: "推薦：最新 GPT-6 輕量主力、極低費用（約 NT$0.3/首）",
    },
    {
      value: "gpt-5.4-nano",
      label: "gpt-5.4-nano",
      hint: "輕量高速：日文與 JSON 輸出穩定（約 NT$0.7/首）",
    },
    {
      value: "gpt-5.4-mini",
      label: "gpt-5.4-mini",
      hint: "中階平衡：語氣與長句文法更細膩（約 NT$2.5/首）",
    },
    {
      value: "gpt-6-sol",
      label: "gpt-6-sol",
      hint: "高階：最新 GPT-6 中高階、意境賞析更深（約 NT$5.6/首）",
    },
  ];

  const openAiModelOptions: SelectOption[] = (() => {
    const presetMap = new Map(openAiPresetModels.map((item) => [item.value, item]));
    if (availableOpenAiModels.length === 0) {
      return openAiPresetModels;
    }
    const merged: SelectOption[] = [];
    const seen = new Set<string>();
    for (const preset of openAiPresetModels) {
      if (availableOpenAiModels.includes(preset.value)) {
        merged.push(preset);
        seen.add(preset.value);
      }
    }
    for (const modelName of availableOpenAiModels) {
      if (seen.has(modelName)) continue;
      merged.push(presetMap.get(modelName) ?? { value: modelName, label: modelName });
      seen.add(modelName);
    }
    return merged;
  })();

  const modelOptions: SelectOption[] = availableModels.map((modelName) => {
    let hint: string | undefined;
    if (modelName.includes("3.8-flash")) {
      hint = "推薦：速度快、翻譯與文法解釋均衡";
    } else if (modelName.includes("4-hydrogen")) {
      hint = "高階：語氣與長句分析更細膩";
    } else if (modelName.includes("flash-lite")) {
      hint = "極速省額度：適合整批快速掃過";
    }
    return {
      value: modelName,
      label: modelName,
      hint,
    };
  });

  const handleClearCache = () => {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith("kashinote:analysis-cache:")) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key));
    showSavedFeedback(`已清除 ${keysToRemove.length} 筆分析快取。`);
  };
  // #endregion

  // #region 🎨 Render UI
  return (
    <div id="settings-view-root">
      <div className="page-header">
        <div>
          <h1 className="page-header__title">設定</h1>
          <p className="page-header__desc">
            自訂外觀主題與 LLM API Key（BYOK）。所有設定與金鑰僅儲存於本機瀏覽器 localStorage。
          </p>
        </div>
      </div>

      <div className="settings-grid">
        <section className="well" style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div>
            <h2 className="section-heading__title">外觀主題</h2>
            <p className="field__hint" style={{ marginTop: "4px" }}>
              即時切換明亮或暗黑主題，設定會自動記住於此瀏覽器。
            </p>
          </div>

          <div className="theme-preview-grid" role="group" aria-label="外觀主題選擇">
            <button
              type="button"
              className={
                themeMode === "light"
                  ? "theme-preview-card theme-preview-card--active"
                  : "theme-preview-card"
              }
              aria-pressed={themeMode === "light"}
              onClick={() => setThemeMode("light")}
            >
              <div className="theme-preview-swatch theme-preview-swatch--light" aria-hidden="true">
                <div className="theme-preview-swatch__bars">
                  <span className="theme-preview-swatch__bar" />
                  <span className="theme-preview-swatch__bar theme-preview-swatch__bar--short" />
                </div>
                <span className="theme-preview-swatch__dot" />
              </div>
              <div className="theme-preview-card__title">
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <Sun size={15} />
                  <span>明亮主題</span>
                </span>
                {themeMode === "light" && <Check size={15} />}
              </div>
              <span className="field__hint">Daylight Sleeve · 清爽冷白與高對比炭黑</span>
            </button>

            <button
              type="button"
              className={
                themeMode === "dark"
                  ? "theme-preview-card theme-preview-card--active"
                  : "theme-preview-card"
              }
              aria-pressed={themeMode === "dark"}
              onClick={() => setThemeMode("dark")}
            >
              <div className="theme-preview-swatch theme-preview-swatch--dark" aria-hidden="true">
                <div className="theme-preview-swatch__bars">
                  <span className="theme-preview-swatch__bar" />
                  <span className="theme-preview-swatch__bar theme-preview-swatch__bar--short" />
                </div>
                <span className="theme-preview-swatch__dot" />
              </div>
              <div className="theme-preview-card__title">
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <Moon size={15} />
                  <span>暗黑主題</span>
                </span>
                {themeMode === "dark" && <Check size={15} />}
              </div>
              <span className="field__hint">Midnight Turntable · 深邃黑膠炭底與暖朱紅</span>
            </button>
          </div>
        </section>

        <div className="alert">
          未來若公開部署給多人使用，建議改透過後端 Serverless Proxy 轉發請求，避免在瀏覽器端暴露 API Key。
        </div>

        <section className="well" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div className="field">
            <label htmlFor="llm-provider-select" className="field__label">
              LLM 服務供應商
            </label>
            <CustomSelect
              id="llm-provider-select"
              ariaLabel="LLM 服務供應商"
              value={llmSettings.provider}
              options={providerOptions}
              onChange={(next) => updateLlmSettings({ provider: next as LlmProvider })}
            />
            <span className="field__hint">
              Gemini 與 OpenAI (GPT) 的 API Key 會各自獨立保存在本機，切換供應商不會清除另一邊的金鑰。
            </span>
          </div>

          {llmSettings.provider === "gemini" ? (
            <>
              <div className="field">
                <label htmlFor="gemini-key-input" className="field__label">
                  Gemini API Key
                </label>
                <input
                  id="gemini-key-input"
                  type="password"
                  className="input"
                  placeholder="AIza..."
                  value={llmSettings.geminiApiKey}
                  onChange={(e) => updateLlmSettings({ geminiApiKey: e.target.value })}
                />
              </div>

              <div className="field">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                  <label htmlFor="gemini-model-input" className="field__label">
                    模型名稱
                  </label>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => void handleLoadGeminiModels()}
                    disabled={isLoadingModels}
                  >
                    <RefreshCw size={13} className={isLoadingModels ? "spin" : undefined} />
                    <span>{isLoadingModels ? "查詢中" : "查詢可用模型"}</span>
                  </button>
                </div>

                {availableModels.length > 0 && (
                  <CustomSelect
                    ariaLabel="選擇已載入的 Gemini 模型"
                    value={availableModels.includes(llmSettings.geminiModel) ? llmSettings.geminiModel : ""}
                    placeholder="選擇已載入的模型..."
                    options={modelOptions}
                    onChange={(next) => updateLlmSettings({ geminiModel: next })}
                  />
                )}

                <input
                  id="gemini-model-input"
                  type="text"
                  className="input"
                  placeholder="gemini-3.8-flash"
                  value={llmSettings.geminiModel}
                  onChange={(e) => updateLlmSettings({ geminiModel: e.target.value })}
                />
                {modelError && (
                  <span className="field__hint" role="alert" style={{ color: "var(--color-error)" }}>
                    {modelError}
                  </span>
                )}
                <span className="field__hint">
                  預設使用 gemini-3.8-flash（速度快且 JSON 結構化穩定）；也可點右上角直接查詢你這組 Key 支援的最新清單（如 gemini-4-hydrogen 等）。
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="openai-key-input" className="field__label">
                  OpenAI (GPT) API Key
                </label>
                <input
                  id="openai-key-input"
                  type="password"
                  className="input"
                  placeholder="sk-..."
                  value={llmSettings.openAiApiKey}
                  onChange={(e) => updateLlmSettings({ openAiApiKey: e.target.value })}
                />
              </div>

              <div className="field">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                  <label htmlFor="openai-model-input" className="field__label">
                    模型名稱
                  </label>
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => void handleLoadOpenAiModels()}
                    disabled={isLoadingOpenAiModels}
                  >
                    <RefreshCw size={13} className={isLoadingOpenAiModels ? "spin" : undefined} />
                    <span>{isLoadingOpenAiModels ? "查詢中" : "查詢可用模型"}</span>
                  </button>
                </div>

                <CustomSelect
                  ariaLabel="選擇 OpenAI GPT 模型"
                  value={
                    openAiModelOptions.some((opt) => opt.value === llmSettings.openAiModel)
                      ? llmSettings.openAiModel
                      : ""
                  }
                  placeholder="選擇推薦或已載入的 GPT 模型..."
                  options={openAiModelOptions}
                  onChange={(next) => updateLlmSettings({ openAiModel: next })}
                />

                <input
                  id="openai-model-input"
                  type="text"
                  className="input"
                  placeholder="gpt-6-luna"
                  value={llmSettings.openAiModel}
                  onChange={(e) => updateLlmSettings({ openAiModel: e.target.value })}
                />
                {openAiModelError && (
                  <span className="field__hint" role="alert" style={{ color: "var(--color-error)" }}>
                    {openAiModelError}
                  </span>
                )}
                <span className="field__hint">
                  推薦使用 gpt-6-luna（最新 GPT-6 輕量版，費用最低且速度快）；也可點右上角查詢帳號可用清單或手動輸入其他模型 ID。
                </span>
              </div>

              <div className="field">
                <label htmlFor="openai-base-url" className="field__label">
                  Base URL
                </label>
                <input
                  id="openai-base-url"
                  type="text"
                  className="input"
                  placeholder="https://api.openai.com/v1"
                  value={llmSettings.openAiBaseUrl}
                  onChange={(e) => updateLlmSettings({ openAiBaseUrl: e.target.value })}
                />
                <span className="field__hint">
                  使用官方 OpenAI GPT API Key 時維持預設（https://api.openai.com/v1）即可，無需修改。
                </span>
              </div>
            </>
          )}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", paddingTop: "8px" }}>
            <button type="button" className="btn btn--sm" onClick={handleClearCache}>
              <Trash2 size={14} />
              <span>清除分析快取</span>
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => showSavedFeedback("設定已自動儲存至本機瀏覽器。")}
            >
              <Check size={15} />
              <span>確認儲存</span>
            </button>
          </div>
        </section>

        {savedNotice && (
          <div className="alert alert--success" role="status">
            {savedNotice}
          </div>
        )}
      </div>
    </div>
  );
  // #endregion
};

export default SettingsView;
