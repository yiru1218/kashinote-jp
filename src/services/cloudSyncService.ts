import { supabase } from "../lib/supabase";
import type {
  DisplayOptions,
  LyricLine,
  SavedVocabItem,
  Song,
  SongMoodGuide,
  ThemeMode,
} from "../types/song";

interface DbSongRow {
  user_id: string;
  song_id: string;
  title: string;
  artist: string;
  youtube_url: string | null;
  youtube_video_id: string | null;
  source_type: "demo" | "custom";
  lines: LyricLine[];
  mood_guide: SongMoodGuide | null;
  created_at: string;
  updated_at: string;
}

interface DbVocabRow {
  user_id: string;
  vocab_id: string;
  surface: string;
  reading: string;
  base_form: string;
  part_of_speech: string;
  meaning_zh: string;
  jlpt_level: string | null;
  source_song_id: string | null;
  source_line_id: string | null;
  source_song_title: string;
  source_line_text: string;
  saved_at: string;
}

interface DbPreferencesRow {
  user_id: string;
  theme_mode: ThemeMode;
  show_ruby: boolean;
  show_translation: boolean;
  updated_at?: string;
}

export interface CloudPreferences {
  themeMode: ThemeMode;
  displayOptions: DisplayOptions;
}

export interface CloudSnapshot {
  songs: Song[];
  savedVocab: SavedVocabItem[];
  preferences: CloudPreferences | null;
}

export interface MergeResult {
  mergedSongs: Song[];
  mergedVocab: SavedVocabItem[];
  mergedPreferences: CloudPreferences;
  songsToUpload: Song[];
  vocabToUpload: SavedVocabItem[];
  shouldUploadPreferences: boolean;
}

function mapRowToSong(row: DbSongRow): Song {
  return {
    id: row.song_id,
    title: row.title,
    artist: row.artist,
    youtubeUrl: row.youtube_url ?? undefined,
    youtubeVideoId: row.youtube_video_id ?? undefined,
    sourceType: row.source_type,
    lines: Array.isArray(row.lines) ? row.lines : [],
    moodGuide: row.mood_guide ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSongToRow(userId: string, song: Song): DbSongRow {
  return {
    user_id: userId,
    song_id: song.id,
    title: song.title,
    artist: song.artist,
    youtube_url: song.youtubeUrl ?? null,
    youtube_video_id: song.youtubeVideoId ?? null,
    source_type: song.sourceType,
    lines: song.lines,
    mood_guide: song.moodGuide ?? null,
    created_at: song.createdAt,
    updated_at: song.updatedAt,
  };
}

function mapRowToVocab(row: DbVocabRow): SavedVocabItem {
  return {
    id: row.vocab_id,
    surface: row.surface,
    reading: row.reading,
    baseForm: row.base_form,
    partOfSpeech: row.part_of_speech,
    meaningZh: row.meaning_zh,
    jlptLevel: row.jlpt_level ?? undefined,
    sourceSongId: row.source_song_id ?? undefined,
    sourceLineId: row.source_line_id ?? undefined,
    sourceSongTitle: row.source_song_title,
    sourceLineText: row.source_line_text,
    savedAt: row.saved_at,
  };
}

function mapVocabToRow(userId: string, item: SavedVocabItem): DbVocabRow {
  return {
    user_id: userId,
    vocab_id: item.id,
    surface: item.surface,
    reading: item.reading,
    base_form: item.baseForm,
    part_of_speech: item.partOfSpeech,
    meaning_zh: item.meaningZh,
    jlpt_level: item.jlptLevel ?? null,
    source_song_id: item.sourceSongId ?? null,
    source_line_id: item.sourceLineId ?? null,
    source_song_title: item.sourceSongTitle,
    source_line_text: item.sourceLineText,
    saved_at: item.savedAt,
  };
}

function parseTimestamp(iso: string | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function mergeLocalAndCloudData(
  local: {
    songs: Song[];
    savedVocab: SavedVocabItem[];
    preferences: CloudPreferences;
  },
  cloud: CloudSnapshot
): MergeResult {
  // 1. 合併歌曲（相同 id 時以 updatedAt 較新者為準）
  const cloudSongMap = new Map(cloud.songs.map((song) => [song.id, song]));
  const mergedSongMap = new Map<string, Song>();
  const songsToUpload: Song[] = [];

  for (const cloudSong of cloud.songs) {
    mergedSongMap.set(cloudSong.id, cloudSong);
  }

  for (const localSong of local.songs) {
    const cloudSong = cloudSongMap.get(localSong.id);
    if (!cloudSong) {
      mergedSongMap.set(localSong.id, localSong);
      // 只有使用者自訂歌曲，或已編輯/分析過的歌曲才主動上傳，避免空白帳號重複寫入預設範例
      if (localSong.sourceType === "custom" || cloud.songs.length === 0) {
        songsToUpload.push(localSong);
      }
      continue;
    }

    const localTime = parseTimestamp(localSong.updatedAt);
    const cloudTime = parseTimestamp(cloudSong.updatedAt);
    if (localTime > cloudTime) {
      mergedSongMap.set(localSong.id, localSong);
      songsToUpload.push(localSong);
    } else if (cloudSong.syncOffsetMs === undefined && localSong.syncOffsetMs !== undefined) {
      mergedSongMap.set(localSong.id, {
        ...cloudSong,
        syncOffsetMs: localSong.syncOffsetMs,
      });
    }
  }

  const mergedSongs = Array.from(mergedSongMap.values()).sort(
    (a, b) => parseTimestamp(b.updatedAt) - parseTimestamp(a.updatedAt)
  );

  // 2. 合併收藏單字（以 vocab.id 取聯集）
  const cloudVocabMap = new Map(cloud.savedVocab.map((item) => [item.id, item]));
  const mergedVocabMap = new Map<string, SavedVocabItem>();
  const vocabToUpload: SavedVocabItem[] = [];

  for (const cloudItem of cloud.savedVocab) {
    mergedVocabMap.set(cloudItem.id, cloudItem);
  }

  for (const localItem of local.savedVocab) {
    if (!cloudVocabMap.has(localItem.id)) {
      mergedVocabMap.set(localItem.id, localItem);
      vocabToUpload.push(localItem);
    }
  }

  const mergedVocab = Array.from(mergedVocabMap.values()).sort(
    (a, b) => parseTimestamp(b.savedAt) - parseTimestamp(a.savedAt)
  );

  // 3. 合併偏好設定（雲端已有則以雲端為主，否則上傳本機設定）
  const mergedPreferences = cloud.preferences ?? local.preferences;
  const shouldUploadPreferences = cloud.preferences === null;

  return {
    mergedSongs,
    mergedVocab,
    mergedPreferences,
    songsToUpload,
    vocabToUpload,
    shouldUploadPreferences,
  };
}

export async function fetchCloudSnapshot(userId: string): Promise<CloudSnapshot> {
  if (!supabase) {
    throw new Error("Supabase 尚未設定。");
  }

  const [songsRes, vocabRes, prefsRes] = await Promise.all([
    supabase
      .from("user_songs")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false }),
    supabase
      .from("user_vocab")
      .select("*")
      .eq("user_id", userId)
      .order("saved_at", { ascending: false }),
    supabase
      .from("user_preferences")
      .select("user_id, theme_mode, show_ruby, show_translation")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (songsRes.error) throw songsRes.error;
  if (vocabRes.error) throw vocabRes.error;
  if (prefsRes.error) throw prefsRes.error;

  const songs = ((songsRes.data ?? []) as DbSongRow[]).map(mapRowToSong);
  const savedVocab = ((vocabRes.data ?? []) as DbVocabRow[]).map(mapRowToVocab);
  const prefsRow = prefsRes.data as DbPreferencesRow | null;
  const preferences: CloudPreferences | null = prefsRow
    ? {
        themeMode: prefsRow.theme_mode,
        displayOptions: {
          showRuby: prefsRow.show_ruby,
          showTranslation: prefsRow.show_translation,
        },
      }
    : null;

  return { songs, savedVocab, preferences };
}

export async function upsertCloudSongs(userId: string, songs: Song[]): Promise<void> {
  if (!supabase || songs.length === 0) return;
  const rows = songs.map((song) => mapSongToRow(userId, song));
  const { error } = await supabase
    .from("user_songs")
    .upsert(rows, { onConflict: "user_id,song_id" });
  if (error) throw error;
}

export async function upsertCloudSong(userId: string, song: Song): Promise<void> {
  await upsertCloudSongs(userId, [song]);
}

export async function deleteCloudSong(userId: string, songId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from("user_songs")
    .delete()
    .eq("user_id", userId)
    .eq("song_id", songId);
  if (error) throw error;
}

export async function upsertCloudVocabItems(
  userId: string,
  items: SavedVocabItem[]
): Promise<void> {
  if (!supabase || items.length === 0) return;
  const rows = items.map((item) => mapVocabToRow(userId, item));
  const { error } = await supabase
    .from("user_vocab")
    .upsert(rows, { onConflict: "user_id,vocab_id" });
  if (error) throw error;
}

export async function upsertCloudVocabItem(
  userId: string,
  item: SavedVocabItem
): Promise<void> {
  await upsertCloudVocabItems(userId, [item]);
}

export async function deleteCloudVocabItem(userId: string, vocabId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from("user_vocab")
    .delete()
    .eq("user_id", userId)
    .eq("vocab_id", vocabId);
  if (error) throw error;
}

export async function upsertCloudPreferences(
  userId: string,
  preferences: CloudPreferences
): Promise<void> {
  if (!supabase) return;
  const row: DbPreferencesRow = {
    user_id: userId,
    theme_mode: preferences.themeMode,
    show_ruby: preferences.displayOptions.showRuby,
    show_translation: preferences.displayOptions.showTranslation,
  };
  const { error } = await supabase
    .from("user_preferences")
    .upsert(row, { onConflict: "user_id" });
  if (error) throw error;
}
