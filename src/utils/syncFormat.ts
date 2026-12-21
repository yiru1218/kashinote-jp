/**
 * 格式化雲端同步狀態文字，供桌面側邊欄與行動頂部列共用
 */
export function formatSyncStatusLabel(
  syncStatus: "idle" | "syncing" | "synced" | "error",
  lastSyncedAt: string | null
): string {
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
}
