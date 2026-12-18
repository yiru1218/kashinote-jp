import type { User } from "@supabase/supabase-js";
import { create } from "zustand";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import {
  deleteCloudSong,
  deleteCloudVocabItem,
  fetchCloudSnapshot,
  mergeLocalAndCloudData,
  upsertCloudPreferences,
  upsertCloudSongs,
  upsertCloudVocabItems,
} from "../services/cloudSyncService";
import type { SavedVocabItem, Song } from "../types/song";
import { useLearningStore } from "./useLearningStore";

export type SyncStatus = "idle" | "syncing" | "synced" | "error";

export interface AuthActionResult {
  ok: boolean;
  message?: string;
  needsEmailConfirmation?: boolean;
}

interface AuthState {
  user: User | null;
  isAuthReady: boolean;
  isAuthLoading: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;

  initAuth: () => () => void;
  signUpWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  signInWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
}

const SYNC_DEBOUNCE_MS = 800;

let isHydratingFromCloud = false;
let syncTimerId: number | null = null;
let unsubscribeStoreListener: (() => void) | null = null;
let activeSyncUserId: string | null = null;

// 待同步批次佇列
const pendingUpsertSongs = new Map<string, Song>();
const pendingDeleteSongIds = new Set<string>();
const pendingUpsertVocab = new Map<string, SavedVocabItem>();
const pendingDeleteVocabIds = new Set<string>();
let pendingPreferencesDirty = false;

function clearPendingQueues(): void {
  pendingUpsertSongs.clear();
  pendingDeleteSongIds.clear();
  pendingUpsertVocab.clear();
  pendingDeleteVocabIds.clear();
  pendingPreferencesDirty = false;
  if (syncTimerId !== null) {
    window.clearTimeout(syncTimerId);
    syncTimerId = null;
  }
}

function formatAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Email 或密碼不正確，請重新確認。";
  }
  if (lower.includes("email not confirmed")) {
    return "此帳號尚未驗證 Email。請到信箱收信，或在 Supabase 後台關閉 Confirm email。";
  }
  if (lower.includes("user already registered")) {
    return "此 Email 已經註冊過，請直接切換至「登入」。";
  }
  if (lower.includes("password should be at least")) {
    return "密碼長度至少需要 6 個字元。";
  }
  if (lower.includes("rate limit")) {
    return "操作次數過於頻繁，請稍候再試。";
  }
  return message;
}

async function flushPendingSync(): Promise<void> {
  const userId = activeSyncUserId;
  if (!userId) return;

  const songsToUpsert = Array.from(pendingUpsertSongs.values());
  const songIdsToDelete = Array.from(pendingDeleteSongIds.values());
  const vocabToUpsert = Array.from(pendingUpsertVocab.values());
  const vocabIdsToDelete = Array.from(pendingDeleteVocabIds.values());
  const shouldSyncPrefs = pendingPreferencesDirty;

  if (
    songsToUpsert.length === 0 &&
    songIdsToDelete.length === 0 &&
    vocabToUpsert.length === 0 &&
    vocabIdsToDelete.length === 0 &&
    !shouldSyncPrefs
  ) {
    return;
  }

  pendingUpsertSongs.clear();
  pendingDeleteSongIds.clear();
  pendingUpsertVocab.clear();
  pendingDeleteVocabIds.clear();
  pendingPreferencesDirty = false;

  useAuthStore.setState({ syncStatus: "syncing", syncError: null });

  try {
    const tasks: Array<Promise<void>> = [];

    if (songsToUpsert.length > 0) {
      tasks.push(upsertCloudSongs(userId, songsToUpsert));
    }
    for (const songId of songIdsToDelete) {
      tasks.push(deleteCloudSong(userId, songId));
    }
    if (vocabToUpsert.length > 0) {
      tasks.push(upsertCloudVocabItems(userId, vocabToUpsert));
    }
    for (const vocabId of vocabIdsToDelete) {
      tasks.push(deleteCloudVocabItem(userId, vocabId));
    }
    if (shouldSyncPrefs) {
      const { themeMode, displayOptions } = useLearningStore.getState();
      tasks.push(upsertCloudPreferences(userId, { themeMode, displayOptions }));
    }

    await Promise.all(tasks);

    useAuthStore.setState({
      syncStatus: "synced",
      lastSyncedAt: new Date().toISOString(),
      syncError: null,
    });
  } catch (error) {
    // 同步失敗時放回佇列，方便後續手動或下次變動重試
    for (const song of songsToUpsert) pendingUpsertSongs.set(song.id, song);
    for (const songId of songIdsToDelete) pendingDeleteSongIds.add(songId);
    for (const item of vocabToUpsert) pendingUpsertVocab.set(item.id, item);
    for (const vocabId of vocabIdsToDelete) pendingDeleteVocabIds.add(vocabId);
    if (shouldSyncPrefs) pendingPreferencesDirty = true;

    useAuthStore.setState({
      syncStatus: "error",
      syncError: error instanceof Error ? error.message : "雲端同步失敗，請稍後重試。",
    });
  }
}

function schedulePendingSync(): void {
  if (!activeSyncUserId) return;
  if (syncTimerId !== null) {
    window.clearTimeout(syncTimerId);
  }
  syncTimerId = window.setTimeout(() => {
    syncTimerId = null;
    void flushPendingSync();
  }, SYNC_DEBOUNCE_MS);
}

function startStoreSyncSubscription(userId: string): void {
  stopStoreSyncSubscription();
  activeSyncUserId = userId;

  unsubscribeStoreListener = useLearningStore.subscribe((nextState, prevState) => {
    if (isHydratingFromCloud || !activeSyncUserId) return;

    let hasChanges = false;

    // 1. 比對歌曲新增、更新、刪除
    if (nextState.songs !== prevState.songs) {
      const prevMap = new Map(prevState.songs.map((song) => [song.id, song]));
      const nextMap = new Map(nextState.songs.map((song) => [song.id, song]));

      for (const nextSong of nextState.songs) {
        const prevSong = prevMap.get(nextSong.id);
        if (!prevSong || prevSong !== nextSong) {
          pendingDeleteSongIds.delete(nextSong.id);
          pendingUpsertSongs.set(nextSong.id, nextSong);
          hasChanges = true;
        }
      }

      for (const prevSong of prevState.songs) {
        if (!nextMap.has(prevSong.id)) {
          pendingUpsertSongs.delete(prevSong.id);
          pendingDeleteSongIds.add(prevSong.id);
          hasChanges = true;
        }
      }
    }

    // 2. 比對單字庫新增、更新、刪除
    if (nextState.savedVocab !== prevState.savedVocab) {
      const prevMap = new Map(prevState.savedVocab.map((item) => [item.id, item]));
      const nextMap = new Map(nextState.savedVocab.map((item) => [item.id, item]));

      for (const nextItem of nextState.savedVocab) {
        const prevItem = prevMap.get(nextItem.id);
        if (!prevItem || prevItem !== nextItem) {
          pendingDeleteVocabIds.delete(nextItem.id);
          pendingUpsertVocab.set(nextItem.id, nextItem);
          hasChanges = true;
        }
      }

      for (const prevItem of prevState.savedVocab) {
        if (!nextMap.has(prevItem.id)) {
          pendingUpsertVocab.delete(prevItem.id);
          pendingDeleteVocabIds.add(prevItem.id);
          hasChanges = true;
        }
      }
    }

    // 3. 比對個人偏好設定（API Key 不進雲端）
    if (
      nextState.themeMode !== prevState.themeMode ||
      nextState.displayOptions !== prevState.displayOptions
    ) {
      pendingPreferencesDirty = true;
      hasChanges = true;
    }

    if (hasChanges) {
      schedulePendingSync();
    }
  });
}

function stopStoreSyncSubscription(): void {
  if (unsubscribeStoreListener) {
    unsubscribeStoreListener();
    unsubscribeStoreListener = null;
  }
  activeSyncUserId = null;
  clearPendingQueues();
}

async function hydrateAndSyncUser(userId: string): Promise<void> {
  useAuthStore.setState({ syncStatus: "syncing", syncError: null });

  try {
    const cloudSnapshot = await fetchCloudSnapshot(userId);
    const localState = useLearningStore.getState();

    const merged = mergeLocalAndCloudData(
      {
        songs: localState.songs,
        savedVocab: localState.savedVocab,
        preferences: {
          themeMode: localState.themeMode,
          displayOptions: localState.displayOptions,
        },
      },
      cloudSnapshot
    );

    isHydratingFromCloud = true;
    try {
      localState.hydrateFromCloud({
        songs: merged.mergedSongs,
        savedVocab: merged.mergedVocab,
        themeMode: merged.mergedPreferences.themeMode,
        displayOptions: merged.mergedPreferences.displayOptions,
      });
    } finally {
      isHydratingFromCloud = false;
    }

    const uploadTasks: Array<Promise<void>> = [];
    if (merged.songsToUpload.length > 0) {
      uploadTasks.push(upsertCloudSongs(userId, merged.songsToUpload));
    }
    if (merged.vocabToUpload.length > 0) {
      uploadTasks.push(upsertCloudVocabItems(userId, merged.vocabToUpload));
    }
    if (merged.shouldUploadPreferences) {
      uploadTasks.push(upsertCloudPreferences(userId, merged.mergedPreferences));
    }

    if (uploadTasks.length > 0) {
      await Promise.all(uploadTasks);
    }

    startStoreSyncSubscription(userId);
    useAuthStore.setState({
      syncStatus: "synced",
      lastSyncedAt: new Date().toISOString(),
      syncError: null,
    });
  } catch (error) {
    startStoreSyncSubscription(userId);
    useAuthStore.setState({
      syncStatus: "error",
      syncError: error instanceof Error ? error.message : "初次雲端同步失敗。",
    });
  }
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  user: null,
  isAuthReady: !isSupabaseConfigured,
  isAuthLoading: false,
  syncStatus: "idle",
  lastSyncedAt: null,
  syncError: null,

  initAuth: () => {
    if (!supabase) {
      set({ isAuthReady: true });
      return () => {};
    }

    let isMounted = true;

    const handleSessionUser = (nextUser: User | null) => {
      if (!isMounted) return;
      const prevUserId = get().user?.id ?? null;
      const nextUserId = nextUser?.id ?? null;

      set({ user: nextUser, isAuthReady: true });

      if (nextUserId && nextUserId !== prevUserId) {
        void hydrateAndSyncUser(nextUserId);
      } else if (!nextUserId && prevUserId) {
        stopStoreSyncSubscription();
        set({ syncStatus: "idle", lastSyncedAt: null, syncError: null });
      }
    };

    void supabase.auth.getSession().then(({ data }) => {
      handleSessionUser(data.session?.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      handleSessionUser(session?.user ?? null);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      stopStoreSyncSubscription();
    };
  },

  signUpWithEmail: async (email, password) => {
    if (!supabase) {
      return { ok: false, message: "尚未設定 Supabase 連線資訊。" };
    }

    set({ isAuthLoading: true });
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });

      if (error) {
        return { ok: false, message: formatAuthError(error.message) };
      }

      if (data.session?.user) {
        set({ user: data.session.user });
        return { ok: true, message: "註冊成功，已自動登入並開始同步資料。" };
      }

      // 若 Supabase 後台尚未關閉 Confirm email，session 會為 null
      return {
        ok: true,
        needsEmailConfirmation: true,
        message:
          "帳號已建立！請到信箱完成驗證，或在 Supabase Dashboard → Authentication → Providers → Email 關閉 Confirm email 即可註冊完直接登入。",
      };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  signInWithEmail: async (email, password) => {
    if (!supabase) {
      return { ok: false, message: "尚未設定 Supabase 連線資訊。" };
    }

    set({ isAuthLoading: true });
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { ok: false, message: formatAuthError(error.message) };
      }

      if (data.session?.user) {
        set({ user: data.session.user });
      }

      return { ok: true, message: "登入成功，正在同步你的學習紀錄。" };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  signOut: async () => {
    if (!supabase) return;
    await flushPendingSync();
    stopStoreSyncSubscription();
    await supabase.auth.signOut();
    set({
      user: null,
      syncStatus: "idle",
      lastSyncedAt: null,
      syncError: null,
    });
  },

  syncNow: async () => {
    const userId = get().user?.id;
    if (!userId) return;
    await flushPendingSync();
    await hydrateAndSyncUser(userId);
  },
}));
