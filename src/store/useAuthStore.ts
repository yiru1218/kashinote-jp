import type { User } from "@supabase/supabase-js";
import { create } from "zustand";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import {
  deleteCloudSongs,
  deleteCloudVocabItems,
  fetchCloudSnapshot,
  mergeLocalAndCloudData,
  upsertCloudPreferences,
  upsertCloudSongs,
  upsertCloudVocabItems,
} from "../services/cloudSyncService";
import type { SavedVocabItem, Song } from "../types/song";
import { useLearningStore } from "./useLearningStore";

type SyncStatus = "idle" | "syncing" | "synced" | "error";

interface AuthActionResult {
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
let hydratedUserId: string | null = null;
let hydrateGeneration = 0;

// 序列化鎖：確保同一時間僅有一筆 flushPendingSync 執行
let inFlightFlushPromise: Promise<void> | null = null;
let needsFollowUpFlush = false;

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
  needsFollowUpFlush = false;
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

async function runFlushCycle(): Promise<void> {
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
    if (songIdsToDelete.length > 0) {
      tasks.push(deleteCloudSongs(userId, songIdsToDelete));
    }
    if (vocabToUpsert.length > 0) {
      tasks.push(upsertCloudVocabItems(userId, vocabToUpsert));
    }
    if (vocabIdsToDelete.length > 0) {
      tasks.push(deleteCloudVocabItems(userId, vocabIdsToDelete));
    }
    if (shouldSyncPrefs) {
      const { themeMode, displayOptions } = useLearningStore.getState();
      tasks.push(upsertCloudPreferences(userId, { themeMode, displayOptions }));
    }

    await Promise.all(tasks);

    if (activeSyncUserId === userId) {
      useAuthStore.setState({
        syncStatus: "synced",
        lastSyncedAt: new Date().toISOString(),
        syncError: null,
      });
    }
  } catch (error) {
    // 僅在仍是同一位使用者且佇列無更新的變更時回填，避免覆蓋較新修改或刪除
    if (activeSyncUserId === userId) {
      for (const song of songsToUpsert) {
        if (!pendingUpsertSongs.has(song.id) && !pendingDeleteSongIds.has(song.id)) {
          pendingUpsertSongs.set(song.id, song);
        }
      }
      for (const songId of songIdsToDelete) {
        if (!pendingUpsertSongs.has(songId)) {
          pendingDeleteSongIds.add(songId);
        }
      }
      for (const item of vocabToUpsert) {
        if (!pendingUpsertVocab.has(item.id) && !pendingDeleteVocabIds.has(item.id)) {
          pendingUpsertVocab.set(item.id, item);
        }
      }
      for (const vocabId of vocabIdsToDelete) {
        if (!pendingUpsertVocab.has(vocabId)) {
          pendingDeleteVocabIds.add(vocabId);
        }
      }
      if (shouldSyncPrefs) {
        pendingPreferencesDirty = true;
      }

      useAuthStore.setState({
        syncStatus: "error",
        syncError: error instanceof Error ? error.message : "雲端同步失敗，請稍後重試。",
      });
    }
  }
}

async function flushPendingSync(): Promise<void> {
  if (!activeSyncUserId) return;

  if (syncTimerId !== null) {
    window.clearTimeout(syncTimerId);
    syncTimerId = null;
  }

  if (inFlightFlushPromise) {
    needsFollowUpFlush = true;
    await inFlightFlushPromise;
    return;
  }

  inFlightFlushPromise = (async () => {
    try {
      do {
        needsFollowUpFlush = false;
        await runFlushCycle();
      } while (needsFollowUpFlush && activeSyncUserId);
    } finally {
      inFlightFlushPromise = null;
    }
  })();

  await inFlightFlushPromise;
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
  const currentGen = ++hydrateGeneration;
  hydratedUserId = userId;
  useAuthStore.setState({ syncStatus: "syncing", syncError: null });

  try {
    const cloudSnapshot = await fetchCloudSnapshot(userId);
    if (currentGen !== hydrateGeneration) return;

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

    if (currentGen !== hydrateGeneration) return;

    startStoreSyncSubscription(userId);
    useAuthStore.setState({
      syncStatus: "synced",
      lastSyncedAt: new Date().toISOString(),
      syncError: null,
    });
  } catch (error) {
    if (currentGen !== hydrateGeneration) return;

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
      const nextUserId = nextUser?.id ?? null;

      set({ user: nextUser, isAuthReady: true });

      if (nextUserId && nextUserId !== hydratedUserId) {
        void hydrateAndSyncUser(nextUserId);
      } else if (!nextUserId && hydratedUserId !== null) {
        hydrateGeneration += 1;
        hydratedUserId = null;
        stopStoreSyncSubscription();
        set({ syncStatus: "idle", lastSyncedAt: null, syncError: null });
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      handleSessionUser(session?.user ?? null);
    });

    return () => {
      isMounted = false;
      hydrateGeneration += 1;
      hydratedUserId = null;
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
        // 由 onAuthStateChange 統一觸發 handleSessionUser 與初次雲端同步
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
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { ok: false, message: formatAuthError(error.message) };
      }

      // 由 onAuthStateChange 統一觸發 handleSessionUser 與初次雲端同步
      return { ok: true, message: "登入成功，正在同步你的學習紀錄。" };
    } finally {
      set({ isAuthLoading: false });
    }
  },

  signOut: async () => {
    if (!supabase) return;
    await flushPendingSync();
    hydrateGeneration += 1;
    hydratedUserId = null;
    stopStoreSyncSubscription();
    await supabase.auth.signOut();

    // 登出後隔離前一位使用者的曲庫與單字，避免換帳號登入時誤合併上傳
    isHydratingFromCloud = true;
    try {
      useLearningStore.getState().resetUserData();
    } finally {
      isHydratingFromCloud = false;
    }

    set({
      user: null,
      syncStatus: "idle",
      lastSyncedAt: null,
      syncError: null,
    });
  },

  syncNow: async () => {
    const currentUser = get().user;
    if (!currentUser || !supabase) return;
    await flushPendingSync();
    await hydrateAndSyncUser(currentUser.id);
  },
}));
