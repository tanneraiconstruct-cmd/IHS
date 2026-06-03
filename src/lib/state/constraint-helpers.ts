import type { BootstrapData, DbActivityConstraint } from "@/lib/schedule/types";

/**
 * Return a new BootstrapData with a SNET constraint for `activityId` upserted to
 * `date` (null = no-op constraint, i.e. cleared). If a constraint row already
 * exists for the activity, its id is preserved and only the date changes;
 * otherwise a new row is created with id `id`. Pure: input is not mutated.
 */
export function applyOptimisticConstraint(
  data: BootstrapData,
  activityId: string,
  date: string | null,
  id: string,
): BootstrapData {
  const existing = data.constraints.find((c) => c.activity_id === activityId);
  if (existing) {
    return {
      ...data,
      constraints: data.constraints.map((c) =>
        c.activity_id === activityId ? { ...c, type: "SNET", constraint_date: date } : c,
      ),
    };
  }
  const row: DbActivityConstraint = {
    id,
    project_id: data.project.id,
    activity_id: activityId,
    type: "SNET",
    constraint_date: date,
  };
  return { ...data, constraints: [...data.constraints, row] };
}
