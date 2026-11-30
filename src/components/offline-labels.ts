import type { Dict } from "@/lib/i18n";

/** The words the offline-orders badge needs (so the whole dictionary is not sent to the browser). */
export type OfflineLabels = Pick<
  Dict,
  | "offlineWaiting"
  | "offlineStuck"
  | "offlineTitle"
  | "offlineHint"
  | "offlineSendNow"
  | "offlineRetry"
  | "offlineRemove"
  | "offlineRemoveConfirm"
  | "offlineTaken"
>;

export const offlineLabels = (t: Dict): OfflineLabels => ({
  offlineWaiting: t.offlineWaiting,
  offlineStuck: t.offlineStuck,
  offlineTitle: t.offlineTitle,
  offlineHint: t.offlineHint,
  offlineSendNow: t.offlineSendNow,
  offlineRetry: t.offlineRetry,
  offlineRemove: t.offlineRemove,
  offlineRemoveConfirm: t.offlineRemoveConfirm,
  offlineTaken: t.offlineTaken,
});
