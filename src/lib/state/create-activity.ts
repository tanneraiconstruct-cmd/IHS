import type { BootstrapData, DbActivity } from "@/lib/schedule/types";
import { runRecalc } from "./recalc";

export interface NewActivityParams {
  id: string;
  wbsNodeId: string;
  name: string;
  duration: number;
}

/**
 * Build a new task activity row, with engine-computed dates filled in by running
 * the client recalc engine over the current schedule plus the new row. Pure: no
 * I/O, no cache access. The caller persists the returned row.
 */
export function buildNewActivity(
  bootstrap: BootstrapData,
  params: NewActivityParams,
): DbActivity {
  const base: DbActivity = {
    id: params.id,
    project_id: bootstrap.project.id,
    wbs_node_id: params.wbsNodeId,
    name: params.name,
    activity_type: "task",
    original_duration: params.duration,
    remaining_duration: params.duration,
    calendar_id: bootstrap.project.default_calendar_id,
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
  };

  const candidate: BootstrapData = {
    ...bootstrap,
    activities: [...bootstrap.activities, base],
  };
  const indexed = runRecalc(candidate);
  const r = indexed.byActivity.get(base.id);
  if (!r) {
    console.error(`buildNewActivity: recalc did not return a result for new activity ${base.id}; persisting row with null dates`);
    return base;
  }

  return {
    ...base,
    early_start: r.earlyStart,
    early_finish: r.earlyFinish,
    late_start: r.lateStart,
    late_finish: r.lateFinish,
    planned_start: r.plannedStart,
    planned_finish: r.plannedFinish,
    total_float: r.totalFloat,
    free_float: r.freeFloat,
    is_critical: r.isCritical,
  };
}
