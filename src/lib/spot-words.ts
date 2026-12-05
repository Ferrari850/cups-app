/**
 * Words for a QR spot: a table ("Table 5", pay at the counter) or the drive-thru ("Drive-thru 1",
 * pay at the window). Shared by the customer menu, the POS and the QR page.
 */
import type { Dict } from "./i18n";

export const isDrive = (kind: string | null | undefined) => kind === "drive_thru";

/** "Table 5" or "Drive-thru 1". */
export const spotName = (t: Dict, kind: string | null | undefined, label: string) => (isDrive(kind) ? t.tdSpot : t.tqTable).replace("{n}", label);

/** The customer menu's words for a drive-thru spot: the car and the window instead of the table and the counter. */
export function forSpot(t: Dict, kind: string | null | undefined): Dict {
  if (!isDrive(kind)) return t;
  return {
    ...t,
    tqTable: t.tdSpot,
    tmIntro: t.tdIntro,
    tmPayNow: t.tdPayNow,
    tmStepSent: t.tdStepSent,
    tmStepPaid: t.tdStepPaid,
    tmPayCounter: t.tdPayCounter,
    tmPayCounterHint: t.tdPayCounterHint,
    tmPayCounterInstead: t.tdPayCounterInstead,
    tmPayWaiting: t.tdPayWaiting,
    tmPayFailed: t.tdPayFailed,
    tmErrPay: t.tdErrPay,
    tmPaidProblem: t.tdPaidProblem,
    tmReady: t.tdReady,
    tmClosed: t.tdClosed,
    tmErrBusy: t.tdErrBusy,
    tmDeclined: t.tdDeclined,
    tmRefunded: t.tdRefunded,
  };
}
