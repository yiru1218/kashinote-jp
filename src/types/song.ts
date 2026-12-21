export interface LyricToken {
  surface: string;
  reading: string;
  baseForm: string;
  partOfSpeech: string;
  meaningZh: string;
  jlptLevel?: string;
}

export interface GrammarPoint {
  pattern: string;
  explanationZh: string;
  exampleInLine?: string;
}

export interface LyricSyllable {
  text: string;
  startTimeMs: number;
  endTimeMs: number;
}

export interface LyricLine {
  id: string;
  startTimeMs?: number;
  endTimeMs?: number;
  syllables?: LyricSyllable[];
  originalText: string;
  rubySegments?: RubySegment[];
  translationZh: string;
  tokens: LyricToken[];
  grammarPoints: GrammarPoint[];
  analyzed: boolean;
}

export interface RubySegment {
  text: string;
  reading?: string;
}

export interface SongMotif {
  term: string;
  meaningZh: string;
}

export interface SongMoodGuide {
  moodTags: string[];
  themeZh: string;
  toneStyleZh: string;
  keyMotifs: SongMotif[];
  generatedAt: string;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  youtubeUrl?: string;
  youtubeVideoId?: string;
  sourceType: "demo" | "custom";
  createdAt: string;
  updatedAt: string;
  lines: LyricLine[];
  syncOffsetMs?: number;
  moodGuide?: SongMoodGuide;
}

export interface SavedVocabItem {
  id: string;
  surface: string;
  reading: string;
  baseForm: string;
  partOfSpeech: string;
  meaningZh: string;
  jlptLevel?: string;
  sourceSongId?: string;
  sourceLineId?: string;
  sourceSongTitle: string;
  sourceLineText: string;
  savedAt: string;
}

export type LlmProvider = "gemini" | "openai";

export interface LlmSettings {
  provider: LlmProvider;
  geminiApiKey: string;
  geminiModel: string;
  openAiBaseUrl: string;
  openAiApiKey: string;
  openAiModel: string;
}

export interface DisplayOptions {
  showRuby: boolean;
  showTranslation: boolean;
}

export type AppView = "study" | "library" | "vocab" | "settings";

export type ThemeMode = "light" | "dark";
