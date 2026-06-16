import type { DbActivity, DbDependency, DbWbsNode } from "@/lib/schedule/types";
import type { ImportModel } from "./xer/map";

export interface ImportRows {
  wbsRows: DbWbsNode[];
  activityRows: DbActivity[];
  dependencyRows: DbDependency[];
}

/** Order WBS rows so every parent precedes its children (satisfies the self-FK). */
function parentBeforeChild(rows: DbWbsNode[]): DbWbsNode[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const emitted = new Set<string>();
  const out: DbWbsNode[] = [];
  const visit = (row: DbWbsNode) => {
    if (emitted.has(row.id)) return;
    if (row.parent_id && byId.has(row.parent_id)) visit(byId.get(row.parent_id)!);
    emitted.add(row.id);
    out.push(row);
  };
  for (const r of rows) visit(r);
  return out;
}

/**
 * Convert a normalized import model into insertable DB rows, allocating fresh
 * ids via the injected `newId` (so tests are deterministic). Engine-computed
 * date fields are left null — the client recalc fills them on next render.
 * Pure: no I/O.
 */
export function buildImportRows(
  projectId: string,
  defaultCalendarId: string,
  model: ImportModel,
  newId: () => string,
): ImportRows {
  const wbsIdMap = new Map<string, string>();
  for (const w of model.wbsNodes) wbsIdMap.set(w.xerId, newId());

  const activityIdMap = new Map<string, string>();
  for (const a of model.activities) activityIdMap.set(a.xerId, newId());

  const wbsRows: DbWbsNode[] = model.wbsNodes.map((w, i) => ({
    id: wbsIdMap.get(w.xerId)!,
    project_id: projectId,
    parent_id: w.parentXerId ? wbsIdMap.get(w.parentXerId) ?? null : null,
    name: w.name,
    sort_order: i,
    deleted_at: null,
  }));

  const activityRows: DbActivity[] = model.activities.map((a) => ({
    id: activityIdMap.get(a.xerId)!,
    project_id: projectId,
    wbs_node_id: a.wbsXerId ? wbsIdMap.get(a.wbsXerId) ?? null : null,
    name: a.name,
    activity_type: a.activityType,
    original_duration: a.durationDays,
    remaining_duration: a.durationDays,
    calendar_id: defaultCalendarId,
    actual_start: null,
    actual_finish: null,
    percent_complete: 0,
    responsible_company_id: null,
    early_start: null,
    early_finish: null,
    late_start: null,
    late_finish: null,
    planned_start: null,
    planned_finish: null,
    total_float: null,
    free_float: null,
    is_critical: false,
    version: 1,
    deleted_at: null,
  }));

  const dependencyRows: DbDependency[] = [];
  for (const d of model.dependencies) {
    const predecessor_id = activityIdMap.get(d.predXerId);
    const successor_id = activityIdMap.get(d.succXerId);
    if (!predecessor_id || !successor_id) continue;
    dependencyRows.push({
      id: newId(),
      project_id: projectId,
      predecessor_id,
      successor_id,
      type: d.type,
      lag: d.lagDays,
      is_active: true,
      deleted_at: null,
    });
  }

  return { wbsRows: parentBeforeChild(wbsRows), activityRows, dependencyRows };
}
