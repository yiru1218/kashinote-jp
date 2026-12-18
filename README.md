# KashiNote — 日文歌詞逐句學習工具

搭配 **YouTube 同步播放**、**漢字振假名（Ruby）**、**手動打軸**、**BYOK AI 逐句文法／單字分析**與 **Supabase 雲端同步**的日文歌詞學習網頁應用。

內建原創示範曲《朝露のホーム》，無需設定 API Key 或登入帳號即可直接體驗完整的逐句互動標註、單字收藏與介面操作。

---

## 功能特色

### 1. YouTube 智慧匯入與同步播放
- **自動抓歌與歌詞比對**：貼上 YouTube 連結或 11 碼影片 ID，自動透過 YouTube oEmbed 解析歌名／歌手並去除常見 MV 雜訊字樣，同時透過背景 YouTube IFrame 讀取影片長度，自動搜尋 [LRCLIB](https://lrclib.net/) 公開歌詞庫並以 **±5 秒片長容差**優先匹配同步歌詞。
- **支援多元歌詞來源**：內建 LRCLIB 線上搜尋面板、本機檔案上傳（`.lrc` / `.srt` / `.txt`）、直接貼上歌詞，或先留空建立曲目後再補貼。
- **播放器控制**：支援拖曳進度條、靜音切換、三段倍速循環（`1.0x` / `0.85x` / `0.75x`）、收合 MV 畫面保留純音訊播放，以及未綁定影片時的純歌詞閱讀模式。
- **歌詞跟隨與單句循環**：播放時提前 `250ms` 自動高亮跟隨目前演唱句，並提供「切至目前句」與**單句循環**練習。

### 2. 手動打軸（Sync Mode）
- 針對沒有時間軸或時間偏移的純文字歌詞，可進入「手動打軸」模式。
- 播放影片時按下 `Space` 空白鍵（或點擊「記錄目前時間」），即時將目前精確時間點寫入選取句子並自動推進至下一句；亦支援一鍵清除全曲時間軸。

### 3. AI 逐句分析與整曲意境導讀（BYOK）
- **雙供應商支援（Bring Your Own Key）**：
  - **Google Gemini API**：支援動態查詢該 API Key 可用的 `gemini-*` 模型清單。
  - **OpenAI 相容 API**：可自訂 Base URL，相容 OpenAI、Groq、OpenRouter、本地 Ollama 等 `/chat/completions` 端點。
- **成本與體驗最佳化**：自動對重複歌詞（如副歌）去重不重複計費、每批 12 句漸進回寫進度，並提供單句級本機快取（可於設定頁一鍵清除）。
- **互動式雙層句內標註**：
  - 輸出漢字振假名（語意化 `<ruby>`）、繁體中文意譯、單字拆解（讀音、原形、詞性、JLPT 等級、釋義）與重點文法（含口語縮約與原句精準片段對應）。
  - 支援切換 **全部 / 只看文法 / 只看單字** 標註模式，以及全曲 **振假名**／**中文翻譯** 顯示開關。
  - Hover 單字即展開詞卡並可一鍵收藏；Hover 文法標籤即展開藍色文法筆記卡片。
- **曲目意境與日文語氣導讀**：全曲分析完成後自動生成氛圍標籤（Mood Tags）、主題與視角、日文語氣特色與關鍵意象詞。

### 4. 曲庫、單字本與雲端同步
- **曲庫管理**：支援歌名／歌手即時搜尋、YouTube 縮圖、背景分析進度、已解析與已打軸句數統計。
- **單字本與語境回跳**：支援關鍵字與 **JLPT 等級（N5–N1）** 篩選；點擊任一單字卡即可直接跳回原曲原句複習。
- **選用 Supabase 雲端同步**：設定 Supabase 後提供 Email 登入／註冊，自動合併與增量同步（800ms debounce）曲庫、解析結果、時間軸、單字本與顯示偏好；未設定時自動降級為純本機模式。
- **雙主題與響應式設計**：提供 **Daylight Sleeve（明亮主題）** 與 **Midnight Turntable（暗黑主題）** 切換，支援桌面側邊欄與行動版頂部導覽。

---

## 技術棧

| 類別 | 技術／服務 |
| :--- | :--- |
| 前端框架 | React 19、TypeScript 5.8、Vite 6 |
| 狀態管理 | Zustand 5（含 `persist` 本機持久化） |
| 樣式系統 | 原生 CSS + `oklch` Design Tokens（`tokens.css` / `base.css` / `app.css`） |
| 圖示 | Lucide React |
| 雲端認證與資料庫（選用） | `@supabase/supabase-js` v2（Supabase Auth + PostgreSQL） |
| 外部公開 API（免 Key） | YouTube IFrame Player API、YouTube oEmbed（`noembed.com` / `youtube.com/oembed`）、LRCLIB API |
| AI 分析（BYOK） | Google Gemini API、OpenAI 相容 Chat Completions API |

---

## 快速開始

### 環境需求
- Node.js 18 以上（建議使用 LTS 版本）
- npm 9 以上

### 1. 安裝依賴與啟動開發伺服器

```bash
npm install
npm run dev
```

啟動後於瀏覽器開啟終端機顯示的本地網址（預設 `http://localhost:5173`）。

### 2. 建置與預覽 Production 版本

```bash
# TypeScript 型別檢查 + Vite 正式建置
npm run build

# 本機預覽建置結果
npm run preview
```

### 3. 設定 AI API Key（BYOK）

1. 開啟應用後進入左側（或頂部）的 **設定** 頁面。
2. 選擇 **Google Gemini API** 或 **OpenAI 相容 API**，填入對應的 API Key 與模型名稱（Gemini 模式可點擊「查詢可用模型」直接挑選）。
3. 回到 **學習工作台**，匯入喜愛的日文歌並點擊 **LLM 分析歌詞** 即可開始使用。

> **隱私提醒**：所有 LLM API Key 僅保存於您本機瀏覽器的 `localStorage`，不會上傳至雲端資料庫。

---

## Supabase 雲端同步設定（選用）

若不需要跨裝置同步，可略過本節——專案在未設定環境變數時會自動以純本機模式運作。

### 1. 設定環境變數

複製 `.env.example` 為 `.env.local`，並填入您的 Supabase 專案資訊：

```bash
cp .env.example .env.local
```

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key_here
```

> 亦相容舊版環境變數名稱 `VITE_SUPABASE_ANON_KEY`。

### 2. 建立資料表與啟用 RLS

在 Supabase Dashboard 的 **SQL Editor** 執行以下 SQL，建立三張必要資料表並啟用 Row Level Security（RLS）：

```sql
-- 1. 使用者曲庫（含歌詞、AI 解析與意境導讀）
create table if not exists public.user_songs (
  user_id uuid not null references auth.users(id) on delete cascade,
  song_id text not null,
  title text not null,
  artist text not null,
  youtube_url text,
  youtube_video_id text,
  source_type text not null check (source_type in ('demo', 'custom')),
  lines jsonb not null default '[]'::jsonb,
  mood_guide jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, song_id)
);

-- 2. 使用者收藏單字本
create table if not exists public.user_vocab (
  user_id uuid not null references auth.users(id) on delete cascade,
  vocab_id text not null,
  surface text not null,
  reading text not null,
  base_form text not null,
  part_of_speech text not null,
  meaning_zh text not null,
  jlpt_level text,
  source_song_id text,
  source_line_id text,
  source_song_title text not null,
  source_line_text text not null,
  saved_at timestamptz not null default now(),
  primary key (user_id, vocab_id)
);

-- 3. 使用者介面偏好（主題、振假名與翻譯開關）
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme_mode text not null default 'light' check (theme_mode in ('light', 'dark')),
  show_ruby boolean not null default true,
  show_translation boolean not null default true,
  updated_at timestamptz not null default now()
);

-- 啟用 Row Level Security
alter table public.user_songs enable row level security;
alter table public.user_vocab enable row level security;
alter table public.user_preferences enable row level security;

-- user_songs RLS 政策
create policy "Users can manage own songs"
  on public.user_songs
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- user_vocab RLS 政策
create policy "Users can manage own vocab"
  on public.user_vocab
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- user_preferences RLS 政策
create policy "Users can manage own preferences"
  on public.user_preferences
  for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
```

> 若希望使用者註冊後無需點擊驗證信即可直接登入，可至 Supabase Dashboard → **Authentication → Providers → Email** 關閉 **Confirm email**。

---

## 專案目錄結構

```text
kashinote-jp/
├── public/
│   └── favicon.svg
├── src/
│   ├── components/
│   │   ├── common/              # 共用元件（登入／匯入彈窗、LRCLIB 搜尋、下拉選單、RubyText）
│   │   ├── library/             # 曲庫檢視（LibraryView）
│   │   ├── settings/            # 設定頁面（主題、BYOK LLM 設定、快取清理）
│   │   ├── study/               # 學習工作台（StudyWorkbench、AnalysisPanel、AnnotatedSentence、SongMoodCard）
│   │   └── vocab/               # 單字本檢視（VocabView）
│   ├── data/
│   │   └── demoSongs.ts         # 內建原創示範曲《朝露のホーム》
│   ├── hooks/
│   │   └── useYouTubePlayer.ts  # YouTube IFrame Player API 封裝
│   ├── lib/
│   │   └── supabase.ts          # Supabase Client 初始化
│   ├── services/
│   │   ├── cloudSyncService.ts  # 雲端同步與本機／雲端合併邏輯
│   │   ├── llmAnalysisService.ts# Gemini / OpenAI 逐句分析、意境導讀與本機快取
│   │   ├── lrclibService.ts     # LRCLIB 公開歌詞搜尋與片長排序
│   │   └── youtubeMetaService.ts# YouTube oEmbed 標題解析與隱藏播放器片長讀取
│   ├── store/
│   │   ├── useAuthStore.ts      # 認證狀態與 800ms Debounce 雲端同步訂閱
│   │   └── useLearningStore.ts  # 曲庫、單字本、顯示與 LLM 設定 Zustand Store
│   ├── styles/
│   │   ├── tokens.css           # 明亮／暗黑雙主題 Design Tokens
│   │   ├── base.css             # 基礎樣式與無障礙規則
│   │   └── app.css              # 全站元件與響應式樣式
│   ├── types/
│   │   └── song.ts              # 核心資料模型與型別定義
│   ├── utils/
│   │   ├── annotateSentence.ts  # 單字／文法字元級對齊與口語縮約匹配引擎
│   │   ├── lrcParser.ts         # LRC / SRT / 純文字歌詞解析與雜湊工具
│   │   └── youtube.ts           # YouTube 連結解析與時間格式化
│   ├── App.tsx
│   └── main.tsx
├── .env.example
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

---

## 操作與快捷鍵

| 場景 | 操作／快捷鍵 | 說明 |
| :--- | :--- | :--- |
| 手動打軸模式 | `Space` | 將目前 YouTube 播放時間寫入選取歌詞句，並自動移至下一句（焦點位於輸入框時不觸發） |
| 逐句分析區 | 單字 Hover / 點擊 | 顯示詞性、JLPT 等級、原形與中文釋義；點擊即可收藏／取消收藏至單字本 |
| 逐句分析區 | 文法標籤 Hover | 展開文法說明與原句對應例句 |
| 播放器 | 倍速按鈕 | 於 `1.0x` → `0.85x` → `0.75x` 之間循環切換 |
| 單字本 | 點擊單字卡 | 自動跳回學習工作台並定位至該單字的原始歌曲與該句歌詞 |

---

## 本機資料儲存與隱私

| `localStorage` Key | 用途說明 | 是否同步雲端 |
| :--- | :--- | :---: |
| `kashinote:store-v1` | 曲庫、單字本、主題、顯示選項與 BYOK LLM 設定 | 部分同步（`llmSettings` 與 API Key **絕不上傳**） |
| `kashinote:analysis-cache:line:<provider>:<model>:<hash>` | 單句級 AI 分析快取，避免重複消耗 Token | 否（僅留本機） |
| `sb-<project-ref>-auth-token` | Supabase Auth Session（僅啟用 Supabase 時產生） | 由 Supabase Auth 管理 |

---

## 開發指令一覽

| 指令 | 說明 |
| :--- | :--- |
| `npm run dev` | 啟動 Vite 開發伺服器（附帶 `--host`） |
| `npm run build` | 執行 `tsc -b` 型別檢查並建置 Production 檔案至 `dist/` |
| `npm run preview` | 本機預覽 `dist/` 正式建置產物 |
