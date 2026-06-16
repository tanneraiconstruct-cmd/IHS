import type { IndexedResult, DbBaselineActivity } from "@/lib/schedule/types";
import { isoDiffDays } from "@/components/schedule/Gantt/layout";

export interface ActivityVariance {
  /** current plannedStart − baseline planned_start, in calendar days (+ = slipped later). */
  startVarianceDays: number;
  /** current plannedFinish − baseline planned_finish, in calendar days. */
  finishVarianceDays: number;
  /** true when the activity has no comparable baseline row. */
  isNew: boolean;
}

/**
 * Compare each engine-computed activity against a baseline snapshot.
 * Keyed by activity id. Baseline rows for activities no longer in the
 * result are dropped; activities with no (dated) baseline row are flagged new.
 */
export function computeVariance(
  indexed: IndexedResult,
  baselineActivities: DbBaselineActivity[],
): Map<string, ActivityVariance> {
  const baseByActivity = new Map<string, DbBaselineActivity>();
  for (const b of baselineActivities) {
    baseByActivity.set(b.activity_id, b);
  }

  const out = new Map<string, ActivityVariance>();
  for (const [id, result] of indexed.byActivity) {
    const b = baseByActivity.get(id);
    if (!b || b.planned_start === null || b.planned_finish === null) {
      out.set(id, { startVarianceDays: 0, finishVarianceDays: 0, isNew: true });
      continue;
    }
    out.set(id, {
      startVarianceDays: isoDiffDays(b.planned_start, result.plannedStart),
      finishVarianceDays: isoDiffDays(b.planned_finish, result.plannedFinish),
      isNew: false,
    });
  }
  return out;
}
