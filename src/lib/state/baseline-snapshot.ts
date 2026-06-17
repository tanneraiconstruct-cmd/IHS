import type { BootstrapData, IndexedResult, DbBaselineActivity } from "@/lib/schedule/types";

/**
 * Build the frozen per-activity rows for a new baseline. One row per alive
 * task/milestone, capturing engine-computed planned dates (falling back to the
 * cached planned_start/planned_finish when no engine result is available).
 * Pure so the snapshot is unit-testable independent of the mutation.
 */
export function buildBaselineActivityRows(
  baselineId: string,
  bootstrap: BootstrapData,
  indexed: IndexedResult,
): Omit<DbBaselineActivity, "id">[] {
  return bootstrap.activities
    .filter(
      (a) =>
        a.deleted_at === null &&
        (a.activity_type === "task" || a.activity_type === "milestone"),
    )
    .map((a) => {
      const r = indexed.byActivity.get(a.id);
      return {
        baseline_id: baselineId,
        activity_id: a.id,
        name: a.name,
        planned_start: r?.plannedStart ?? a.planned_start,
        planned_finish: r?.plannedFinish ?? a.planned_finish,
        original_duration: a.original_duration,
        percent_complete: a.percent_complete,
      };
    });
}
