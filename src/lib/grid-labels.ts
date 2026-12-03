import type { Dict } from "./i18n";
import type { GridLabels } from "@/components/data-grid";

/** Words for the record table (components/data-grid.tsx) in the person's language. */
export function gridLabels(t: Dict): GridLabels {
  return {
    filter: t.gridFilter,
    sort: t.gridSort,
    sortDefault: t.gridSortDefault,
    asc: t.gridAsc,
    desc: t.gridDesc,
    columns: t.gridColumns,
    select: t.gridSelect,
    selectAll: t.gridSelectAll,
    selectRow: t.gridSelectRow,
    selected: t.gridSelected,
    clear: t.gridClear,
    export: t.gridExport,
    details: t.gridDetails,
    noMatch: t.gridNoMatch,
    showing: t.gridShowing,
    edit: t.edit,
    save: t.save,
    cancel: t.cancel,
    saved: t.saved,
    error: t.error,
    close: t.close,
    actions: t.gridActions,
  };
}
