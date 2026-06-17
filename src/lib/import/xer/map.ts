import type { XerDocument } from "./parse";

export interface ImportWbsNode {
  xerId: string;
  parentXerId: string | null;
  name: string;
}

export interface ImportActivity {
  xerId: string;
  wbsXerId: string | null;
  name: string;
  durationDays: number;
  activityType: "task" | "milestone";
}

export interface ImportDependency {
  predXerId: string;
  succXerId: string;
  type: "FS" | "SS" | "FF" | "SF";
  lagDays: number;
}

export interface ImportModel {
  wbsNodes: ImportWbsNode[];
  activities: ImportActivity[];
  dependencies: ImportDependency[];
}

const DEFAULT_HOURS_PER_DAY = 8;
const MILESTONE_TYPES = new Set(["TT_Mile", "TT_FinMile"]);
const PRED_TYPE_MAP: Record<string, ImportDependency["type"]> = {
  PR_FS: "FS", PR_SS: "SS", PR_FF: "FF", PR_SF: "SF",
};

function hoursToDays(raw: string | undefined, hoursPerDay: number): number {
  const hours = Number(raw ?? "0");
  if (!Number.isFinite(hours)) return 0;
  return Math.round(hours / hoursPerDay);
}

/** Map a parsed XER document into the normalized import model. Pure. */
export function mapXerToImport(
  doc: XerDocument,
  hoursPerDay: number = DEFAULT_HOURS_PER_DAY,
): ImportModel {
  const wbsRows = doc.tables.PROJWBS?.rows ?? [];
  const taskRows = doc.tables.TASK?.rows ?? [];
  const predRows = doc.tables.TASKPRED?.rows ?? [];

  const wbsNodes: ImportWbsNode[] = wbsRows.map((r) => ({
    xerId: r.wbs_id,
    parentXerId: r.parent_wbs_id ? r.parent_wbs_id : null,
    name: r.wbs_name,
  }));

  const activities: ImportActivity[] = taskRows.map((r) => ({
    xerId: r.task_id,
    wbsXerId: r.wbs_id ? r.wbs_id : null,
    name: r.task_name,
    durationDays: hoursToDays(r.target_drtn_hr_cnt, hoursPerDay),
    activityType: MILESTONE_TYPES.has(r.task_type) ? "milestone" : "task",
  }));

  const taskIds = new Set(activities.map((a) => a.xerId));
  const dependencies: ImportDependency[] = [];
  for (const r of predRows) {
    const type = PRED_TYPE_MAP[r.pred_type];
    if (!type) continue;
    if (!taskIds.has(r.pred_task_id) || !taskIds.has(r.task_id)) continue;
    dependencies.push({
      predXerId: r.pred_task_id,
      succXerId: r.task_id,
      type,
      lagDays: hoursToDays(r.lag_hr_cnt, hoursPerDay),
    });
  }

  return { wbsNodes, activities, dependencies };
}
