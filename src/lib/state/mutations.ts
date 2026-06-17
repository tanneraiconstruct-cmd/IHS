import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { markInflight } from "@/lib/realtime/echo-set";
import type {
  BootstrapData, DbActivity, DbActivityConstraint, DbActivityHistory, DbDependency,
  DbLookahead, DbLookaheadTask, DbBaseline, DbBaselineActivity,
} from "@/lib/schedule/types";
import { runRecalc } from "./recalc";
import { buildBaselineActivityRows } from "./baseline-snapshot";
import { buildNewActivity } from "./create-activity";
import { applyOptimisticConstraint } from "./constraint-helpers";
import { useUiStore } from "./ui-store";
import { toast } from "./toasts";
import { isDevMock } from "@/lib/dev/mock-bootstrap";

const CONSTRAINT_SELECT = "id, project_id, activity_id, type, constraint_date";

const ACTIVITY_SELECT =
  "id, project_id, wbs_node_id, name, activity_type, original_duration, remaining_duration, " +
  "calendar_id, actual_start, actual_finish, percent_complete, responsible_company_id, " +
  "early_start, early_finish, late_start, late_finish, planned_start, planned_finish, " +
  "total_float, free_float, is_critical, version, deleted_at";

export function applyOptimisticActivityPatch(
  data: BootstrapData,
  id: string,
  patch: Partial<DbActivity>,
): BootstrapData {
  return {
    ...data,
    activities: data.activities.map((a) =>
      a.id === id ? { ...a, ...patch } : a,
    ),
  };
}

export function applyOptimisticDependencyPatch(
  data: BootstrapData,
  id: string,
  patch: Partial<DbDependency>,
): BootstrapData {
  return {
    ...data,
    dependencies: data.dependencies.map((d) =>
      d.id === id ? { ...d, ...patch } : d,
    ),
  };
}

export function applyOptimisticLookaheadPatch(
  data: BootstrapData,
  id: string,
  patch: Partial<DbLookahead>,
): BootstrapData {
  return {
    ...data,
    lookaheads: data.lookaheads.map((l) =>
      l.id === id ? { ...l, ...patch } : l,
    ),
  };
}

export function applyOptimisticLookaheadTaskPatch(
  data: BootstrapData,
  id: string,
  patch: Partial<DbLookaheadTask>,
): BootstrapData {
  return {
    ...data,
    lookaheadTasks: data.lookaheadTasks.map((t) =>
      t.id === id ? { ...t, ...patch } : t,
    ),
  };
}

export function softDeleteFromCache(
  data: BootstrapData,
  kind: "lookahead" | "lookaheadTask",
  id: string,
  deletedAt: string,
): BootstrapData {
  if (kind === "lookahead") {
    return {
      ...data,
      lookaheads: data.lookaheads.map((l) =>
        l.id === id ? { ...l, deleted_at: deletedAt } : l,
      ),
    };
  }
  return {
    ...data,
    lookaheadTasks: data.lookaheadTasks.map((t) =>
      t.id === id ? { ...t, deleted_at: deletedAt } : t,
    ),
  };
}

export type PersistResult<T> =
  | { ok: true; row: T }
  | { ok: false; kind: "conflict"; fresh: T }
  | { ok: false; kind: "error"; message: string };

interface PersistInput<T> {
  currentVersion: number;
  performUpdate: () => Promise<{ data: T | null; error: { message: string } | null }>;
  refetchRow: () => Promise<T>;
}

export async function persistVersioned<T>(input: PersistInput<T>): Promise<PersistResult<T>> {
  const first = await input.performUpdate();
  if (first.error) return { ok: false, kind: "error", message: first.error.message };
  if (first.data) return { ok: true, row: first.data };

  // Conflict: refetch and retry once.
  const fresh = await input.refetchRow();
  const second = await input.performUpdate();
  if (second.error) return { ok: false, kind: "error", message: second.error.message };
  if (second.data) return { ok: true, row: second.data };

  return { ok: false, kind: "conflict", fresh };
}

interface HistoryRowInput {
  projectId: string;
  entityType: string;
  entityId: string;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  sessionNote?: string;
}

async function insertHistoryRows(
  sb: SupabaseClient,
  rows: HistoryRowInput[],
  editSessionId: string | null,
  visibility: "internal" | "shared",
  userId: string,
): Promise<void> {
  if (rows.length === 0) return;
  const payload = rows.map<Omit<DbActivityHistory, "id" | "changed_at">>((r) => ({
    project_id: r.projectId,
    edit_session_id: editSessionId,
    entity_type: r.entityType,
    entity_id: r.entityId,
    field: r.field,
    old_value: r.oldValue,
    new_value: r.newValue,
    changed_by: userId,
    visibility,
    session_note: r.sessionNote ?? null,
  }));
  const { error } = await sb.from("activity_history").insert(payload);
  if (error) {
    toast.warn(`History insert failed: ${error.message}`);
  }
}

/**
 * Save activity fields with version check + retry + history + cascade-write of
 * any engine-shifted dates on other activities.
 */
export function useSaveActivity(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["saveActivity", projectId],
    mutationFn: async (vars: { id: string; patch: Partial<DbActivity> }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) throw new Error("No schedule cache");
      const current = data.activities.find((a) => a.id === vars.id);
      if (!current) throw new Error("Activity not in cache");

      const optimistic = applyOptimisticActivityPatch(data, vars.id, vars.patch);
      const prevIndexed = runRecalc(data);
      const nextIndexed = runRecalc(optimistic);

      qc.setQueryData(["schedule", projectId], optimistic);

      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");
      const sessionId = useUiStore.getState().editSessionId;

      const result = await persistVersioned<DbActivity>({
        currentVersion: current.version,
        performUpdate: async () => {
          const res = await sb
            .from("activities")
            .update({ ...vars.patch, version: current.version + 1 })
            .eq("id", vars.id)
            .eq("version", current.version)
            .select(ACTIVITY_SELECT)
            .maybeSingle();
          return { data: res.data as unknown as DbActivity | null, error: res.error };
        },
        refetchRow: async () => {
          const res = await sb
            .from("activities")
            .select(ACTIVITY_SELECT)
            .eq("id", vars.id)
            .single();
          if (res.error || !res.data) throw new Error(res.error?.message ?? "Refetch failed");
          return res.data as unknown as DbActivity;
        },
      });

      if (!result.ok) {
        // Per-row rollback — do NOT restore the full snapshot, which would clobber
        // realtime updates to sibling rows received during the mutation.
        const snapshotRow = current;
        if (result.kind === "conflict") {
          qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
            if (!cur) return cur;
            return {
              ...cur,
              activities: cur.activities.map((a) => a.id === vars.id ? result.fresh : a),
            };
          });
          toast.error("This activity was changed by someone else — your edit was discarded.");
        } else {
          qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
            if (!cur) return cur;
            return {
              ...cur,
              activities: cur.activities.map((a) => a.id === vars.id ? snapshotRow : a),
            };
          });
          toast.error(`Save failed: ${result.message}`);
        }
        return;
      }

      // Cascade: write any activities whose engine-computed dates changed.
      const cascadeUpdates: DbActivity[] = [];
      const historyRows: HistoryRowInput[] = [];

      for (const [, fieldName] of Object.entries(vars.patch).map(
        ([k]) => [k, k] as const,
      )) {
        const oldVal = (current as unknown as Record<string, unknown>)[fieldName] ?? null;
        const newVal = (vars.patch as unknown as Record<string, unknown>)[fieldName] ?? null;
        if (oldVal !== newVal) {
          historyRows.push({
            projectId,
            entityType: "activity",
            entityId: vars.id,
            field: fieldName,
            oldValue: oldVal === null ? null : String(oldVal),
            newValue: newVal === null ? null : String(newVal),
          });
        }
      }

      for (const a of optimistic.activities) {
        if (a.id === vars.id) continue;
        const prev = prevIndexed.byActivity.get(a.id);
        const next = nextIndexed.byActivity.get(a.id);
        if (!prev || !next) continue;
        if (prev.plannedStart !== next.plannedStart || prev.plannedFinish !== next.plannedFinish) {
          cascadeUpdates.push({
            ...a,
            planned_start: next.plannedStart,
            planned_finish: next.plannedFinish,
            early_start: next.earlyStart,
            early_finish: next.earlyFinish,
            late_start: next.lateStart,
            late_finish: next.lateFinish,
            total_float: next.totalFloat,
            free_float: next.freeFloat,
            is_critical: next.isCritical,
          });
          historyRows.push({
            projectId, entityType: "activity", entityId: a.id, field: "planned_start",
            oldValue: prev.plannedStart, newValue: next.plannedStart, sessionNote: "engine_cascade",
          });
          historyRows.push({
            projectId, entityType: "activity", entityId: a.id, field: "planned_finish",
            oldValue: prev.plannedFinish, newValue: next.plannedFinish, sessionNote: "engine_cascade",
          });
        }
      }

      // Cascade writes: per-row update that bumps version so realtime receivers accept the event.
      if (cascadeUpdates.length > 0) {
        const results = await Promise.all(
          cascadeUpdates.map((a) =>
            sb
              .from("activities")
              .update({
                planned_start: a.planned_start,
                planned_finish: a.planned_finish,
                early_start: a.early_start,
                early_finish: a.early_finish,
                late_start: a.late_start,
                late_finish: a.late_finish,
                total_float: a.total_float,
                free_float: a.free_float,
                is_critical: a.is_critical,
                version: a.version + 1,
              })
              .eq("id", a.id),
          ),
        );
        const cascadeErr = results.find((r) => r.error)?.error;
        if (cascadeErr) toast.warn(`Cascade write failed: ${cascadeErr.message}`);
      }

      // Replace the row in cache with the authoritative result.
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return {
          ...prev,
          activities: prev.activities.map((a) => (a.id === vars.id ? result.row : a)),
        };
      });

      // Write history rows last so a write failure doesn't roll back the save.
      const visibility = data.project.comment_visibility_default === "shared" ? "shared" : "internal";
      await insertHistoryRows(sb, historyRows, sessionId, visibility, user.id);
    },
  });
}

/**
 * Set, change, or clear a task's start date by upserting a soft SNET constraint.
 * date=null clears it (no-op constraint). Cascades engine-shifted dates + history,
 * mirroring useSaveActivity.
 */
export function useSetActivityStartDate(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["setStartDate", projectId],
    mutationFn: async (vars: { activityId: string; date: string | null }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) throw new Error("No schedule cache");
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");
      const sessionId = useUiStore.getState().editSessionId;

      const existing = data.constraints.find((c) => c.activity_id === vars.activityId);
      const constraintId = existing?.id ?? crypto.randomUUID();
      const oldDate = existing?.constraint_date ?? null;

      const optimistic = applyOptimisticConstraint(data, vars.activityId, vars.date, constraintId);
      const prevIndexed = runRecalc(data);
      const nextIndexed = runRecalc(optimistic);
      qc.setQueryData(["schedule", projectId], optimistic);

      const { data: inserted, error } = await sb
        .from("activity_constraints")
        .upsert(
          {
            project_id: projectId,
            activity_id: vars.activityId,
            type: "SNET",
            constraint_date: vars.date,
          },
          { onConflict: "activity_id" },
        )
        .select(CONSTRAINT_SELECT)
        .single();

      if (error || !inserted) {
        qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
          if (!cur) return cur;
          const constraints = existing
            ? cur.constraints.map((c) => (c.id === existing.id ? existing : c))
            : cur.constraints.filter((c) => c.activity_id !== vars.activityId);
          return { ...cur, constraints };
        });
        toast.error(`Set start date failed: ${error?.message ?? "unknown"}`);
        return;
      }

      const insertedConstraint = inserted as unknown as DbActivityConstraint;
      qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
        if (!cur) return cur;
        const has = cur.constraints.some((c) => c.id === insertedConstraint.id);
        const constraints = has
          ? cur.constraints.map((c) => (c.id === insertedConstraint.id ? insertedConstraint : c))
          : cur.constraints.map((c) => (c.activity_id === vars.activityId ? insertedConstraint : c));
        return { ...cur, constraints };
      });
      markInflight(insertedConstraint.id);

      const cascadeUpdates: DbActivity[] = [];
      const historyRows: HistoryRowInput[] = [];
      // Unlike useSaveActivity (which writes the edited activity directly and skips it
      // here), the constrained activity's own computed dates change from the constraint,
      // so it is intentionally INCLUDED in this cascade and persisted like any successor.
      for (const a of optimistic.activities) {
        const prev = prevIndexed.byActivity.get(a.id);
        const next = nextIndexed.byActivity.get(a.id);
        if (!prev || !next) continue;
        if (prev.plannedStart !== next.plannedStart || prev.plannedFinish !== next.plannedFinish) {
          cascadeUpdates.push({
            ...a,
            planned_start: next.plannedStart, planned_finish: next.plannedFinish,
            early_start: next.earlyStart, early_finish: next.earlyFinish,
            late_start: next.lateStart, late_finish: next.lateFinish,
            total_float: next.totalFloat, free_float: next.freeFloat, is_critical: next.isCritical,
          });
          historyRows.push({
            projectId, entityType: "activity", entityId: a.id, field: "planned_start",
            oldValue: prev.plannedStart, newValue: next.plannedStart, sessionNote: "engine_cascade",
          });
          historyRows.push({
            projectId, entityType: "activity", entityId: a.id, field: "planned_finish",
            oldValue: prev.plannedFinish, newValue: next.plannedFinish, sessionNote: "engine_cascade",
          });
        }
      }
      if (cascadeUpdates.length > 0) {
        const results = await Promise.all(
          cascadeUpdates.map((a) =>
            sb.from("activities").update({
              planned_start: a.planned_start, planned_finish: a.planned_finish,
              early_start: a.early_start, early_finish: a.early_finish,
              late_start: a.late_start, late_finish: a.late_finish,
              total_float: a.total_float, free_float: a.free_float, is_critical: a.is_critical,
              version: a.version + 1,
            }).eq("id", a.id),
          ),
        );
        const cascadeErr = results.find((r) => r.error)?.error;
        if (cascadeErr) toast.warn(`Cascade write failed: ${cascadeErr.message}`);
        qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
          if (!cur) return cur;
          const byId = new Map(cascadeUpdates.map((a) => [a.id, a]));
          return {
            ...cur,
            activities: cur.activities.map((a) =>
              byId.has(a.id) ? { ...byId.get(a.id)!, version: a.version + 1 } : a),
          };
        });
      }

      const cache = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      const visibility = cache?.project.comment_visibility_default === "shared" ? "shared" : "internal";
      historyRows.push({
        projectId, entityType: "activity", entityId: vars.activityId, field: "start_constraint",
        oldValue: oldDate, newValue: vars.date,
      });
      await insertHistoryRows(sb, historyRows, sessionId, visibility, user.id);
    },
  });
}

export function useInsertDependency(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["insertDependency", projectId],
    mutationFn: async (vars: { predecessorId: string; successorId: string; type: DbDependency["type"]; lag: number }) => {
      const sb = createSupabaseBrowserClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");

      const { data, error } = await sb
        .from("dependencies")
        .insert({
          project_id: projectId,
          predecessor_id: vars.predecessorId,
          successor_id: vars.successorId,
          type: vars.type,
          lag: vars.lag,
          is_active: true,
        })
        .select("id, project_id, predecessor_id, successor_id, type, lag, is_active, deleted_at")
        .single();

      if (error || !data) {
        toast.error(`Insert dependency failed: ${error?.message ?? "unknown"}`);
        return;
      }

      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return { ...prev, dependencies: [...prev.dependencies, data as unknown as DbDependency] };
      });
      markInflight(data.id);

      const sessionId = useUiStore.getState().editSessionId;
      const cache = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      const visibility = cache?.project.comment_visibility_default === "shared" ? "shared" : "internal";
      await insertHistoryRows(
        sb,
        [{
          projectId, entityType: "dependency", entityId: data.id, field: "created",
          oldValue: null, newValue: `${vars.predecessorId}→${vars.successorId} ${vars.type}+${vars.lag}`,
        }],
        sessionId,
        visibility,
        user.id,
      );
    },
  });
}

export function useCreateActivity(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["createActivity", projectId],
    mutationFn: async (vars: { wbsNodeId: string; name: string; duration: number }) => {
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) throw new Error("No schedule cache");

      const id = crypto.randomUUID();
      const newRow = buildNewActivity(data, {
        id,
        wbsNodeId: vars.wbsNodeId,
        name: vars.name,
        duration: vars.duration,
      });

      // Dev-mock preview has no auth session or backend; write the new row
      // straight into the local schedule cache so the task populates. The
      // history/RLS round-trip below only matters with a real backend, and
      // `isDevMock()` is false in production, so this branch is a no-op there.
      if (isDevMock()) {
        qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) =>
          prev ? { ...prev, activities: [...prev.activities, newRow] } : prev,
        );
        markInflight(newRow.id);
        return;
      }

      const sb = createSupabaseBrowserClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");

      const { data: inserted, error } = await sb
        .from("activities")
        .insert(newRow)
        .select(ACTIVITY_SELECT)
        .single();

      if (error || !inserted) {
        toast.error(`Add task failed: ${error?.message ?? "unknown"}`);
        return;
      }

      const insertedActivity = inserted as unknown as DbActivity;
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return { ...prev, activities: [...prev.activities, insertedActivity] };
      });
      markInflight(insertedActivity.id);

      const sessionId = useUiStore.getState().editSessionId;
      const cache = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      const visibility = cache?.project.comment_visibility_default === "shared" ? "shared" : "internal";
      await insertHistoryRows(
        sb,
        [{
          projectId, entityType: "activity", entityId: insertedActivity.id, field: "created",
          oldValue: null, newValue: vars.name,
        }],
        sessionId,
        visibility,
        user.id,
      );
    },
  });
}

export function useDeleteActivity(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["deleteActivity", projectId],
    mutationFn: async (id: string) => {
      const sb = createSupabaseBrowserClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");
      const now = new Date().toISOString();
      const { error } = await sb.from("activities").update({ deleted_at: now }).eq("id", id);
      if (error) {
        toast.error(`Delete failed: ${error.message}`);
        return;
      }
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return {
          ...prev,
          activities: prev.activities.map((a) =>
            a.id === id ? { ...a, deleted_at: now } : a,
          ),
        };
      });
      const sessionId = useUiStore.getState().editSessionId;
      const cache = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      const visibility = cache?.project.comment_visibility_default === "shared" ? "shared" : "internal";
      await insertHistoryRows(
        sb,
        [{ projectId, entityType: "activity", entityId: id, field: "deleted_at", oldValue: null, newValue: now }],
        sessionId, visibility, user.id,
      );
    },
  });
}

export function useToggleDependencyActive(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["toggleDep", projectId],
    mutationFn: async (id: string) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) return;
      const dep = data.dependencies.find((d) => d.id === id);
      if (!dep) return;
      const next = !dep.is_active;

      qc.setQueryData(["schedule", projectId],
        applyOptimisticDependencyPatch(data, id, { is_active: next }));

      const { error } = await sb.from("dependencies").update({ is_active: next }).eq("id", id);
      if (error) {
        qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
          if (!cur) return cur;
          return {
            ...cur,
            dependencies: cur.dependencies.map((d) => d.id === id ? dep : d),
          };
        });
        toast.error(`Toggle failed: ${error.message}`);
        return;
      }

      const { data: { user } } = await sb.auth.getUser();
      if (!user) return;
      const sessionId = useUiStore.getState().editSessionId;
      const visibility = data.project.comment_visibility_default === "shared" ? "shared" : "internal";
      await insertHistoryRows(
        sb,
        [{ projectId, entityType: "dependency", entityId: id, field: "is_active", oldValue: String(!next), newValue: String(next) }],
        sessionId, visibility, user.id,
      );
    },
  });
}

export function usePostComment(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["postComment", projectId],
    mutationFn: async (vars: {
      body: string;
      scope: "project" | "activity";
      targetActivityId: string | null;
      visibility: "internal" | "shared";
    }) => {
      const sb = createSupabaseBrowserClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");
      const { data, error } = await sb
        .from("comments")
        .insert({
          project_id: projectId,
          author_user_id: user.id,
          body: vars.body,
          scope: vars.scope,
          target_activity_id: vars.targetActivityId,
          visibility: vars.visibility,
        })
        .select("id, project_id, author_user_id, body, parent_comment_id, scope, target_activity_id, visibility, created_at, edited_at, deleted_at")
        .single();
      if (error || !data) {
        toast.error(`Comment failed: ${error?.message ?? "unknown"}`);
        return;
      }
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return { ...prev, comments: [data as never, ...prev.comments] };
      });
      markInflight(data.id);
    },
  });
}

export function useUpdateComment(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["updateComment", projectId],
    mutationFn: async (vars: { commentId: string; body: string }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      const prev = data?.comments.find((c) => c.id === vars.commentId);
      if (!data || !prev) {
        toast.error("Comment not in cache");
        return;
      }

      const editedAt = new Date().toISOString();

      // Optimistic patch.
      qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
        if (!cur) return cur;
        return {
          ...cur,
          comments: cur.comments.map((c) =>
            c.id === vars.commentId ? { ...c, body: vars.body, edited_at: editedAt } : c),
        };
      });
      markInflight(vars.commentId);

      const { data: updated, error } = await sb
        .from("comments")
        .update({ body: vars.body, edited_at: editedAt })
        .eq("id", vars.commentId)
        .select("id, project_id, author_user_id, body, parent_comment_id, scope, target_activity_id, visibility, created_at, edited_at, deleted_at")
        .single();

      if (error || !updated) {
        // Rollback.
        qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
          if (!cur) return cur;
          return {
            ...cur,
            comments: cur.comments.map((c) => c.id === vars.commentId ? prev : c),
          };
        });
        toast.error(`Comment edit failed: ${error?.message ?? "unknown"}`);
        return;
      }

      // Replace with authoritative row.
      qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
        if (!cur) return cur;
        return {
          ...cur,
          comments: cur.comments.map((c) => c.id === vars.commentId ? (updated as unknown as typeof c) : c),
        };
      });
    },
  });
}

export function useSoftDeleteComment(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["softDeleteComment", projectId],
    mutationFn: async (vars: { commentId: string }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      const prev = data?.comments.find((c) => c.id === vars.commentId);
      if (!data || !prev) {
        toast.error("Comment not in cache");
        return;
      }

      const deletedAt = new Date().toISOString();
      qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
        if (!cur) return cur;
        return {
          ...cur,
          comments: cur.comments.map((c) =>
            c.id === vars.commentId ? { ...c, deleted_at: deletedAt } : c),
        };
      });
      markInflight(vars.commentId);

      const { data: updated, error } = await sb
        .from("comments")
        .update({ deleted_at: deletedAt })
        .eq("id", vars.commentId)
        .select("id, project_id, author_user_id, body, parent_comment_id, scope, target_activity_id, visibility, created_at, edited_at, deleted_at")
        .single();

      if (error || !updated) {
        qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
          if (!cur) return cur;
          return { ...cur, comments: cur.comments.map((c) => c.id === vars.commentId ? prev : c) };
        });
        toast.error(`Comment delete failed: ${error?.message ?? "unknown"}`);
        return;
      }

      qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
        if (!cur) return cur;
        return {
          ...cur,
          comments: cur.comments.map((c) => c.id === vars.commentId ? (updated as unknown as typeof c) : c),
        };
      });
    },
  });
}

export function useSetSessionNote(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["setSessionNote", projectId],
    mutationFn: async (vars: { editSessionId: string; note: string }) => {
      const sb = createSupabaseBrowserClient();
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) return;

      const affected = data.history.filter(
        (h) => h.edit_session_id === vars.editSessionId && h.changed_by === user.id,
      );
      if (affected.length === 0) return;

      // Optimistic patch.
      const prevById = new Map(affected.map((h) => [h.id, h] as const));
      qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
        if (!cur) return cur;
        return {
          ...cur,
          history: cur.history.map((h) =>
            prevById.has(h.id) ? { ...h, session_note: vars.note } : h),
        };
      });

      // Mark every affected id as inflight BEFORE awaiting.
      for (const h of affected) markInflight(h.id);

      const { error } = await sb
        .from("activity_history")
        .update({ session_note: vars.note })
        .eq("edit_session_id", vars.editSessionId)
        .eq("changed_by", user.id);

      if (error) {
        qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
          if (!cur) return cur;
          return {
            ...cur,
            history: cur.history.map((h) => prevById.get(h.id) ?? h),
          };
        });
        toast.error(`Session note save failed: ${error.message}`);
      }
    },
  });
}

// --- Lookahead-level mutations ------------------------------------------

const LOOKAHEAD_SELECT =
  "id, project_id, name, window_start, window_end, type, source_mode, deleted_at";

export function useCreateLookahead(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["createLookahead", projectId],
    mutationFn: async (vars: {
      name: string;
      windowStart: string;
      windowEnd: string;
      type: string | null;
    }): Promise<{ lookaheadId: string; taskCount: number }> => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) throw new Error("No schedule cache");

      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");

      // 1. Insert the lookahead.
      const { data: lookaheadRow, error: insertErr } = await sb
        .from("lookaheads")
        .insert({
          project_id: projectId,
          name: vars.name,
          window_start: vars.windowStart,
          window_end: vars.windowEnd,
          type: vars.type,
          source_mode: "from_master",
          created_by: user.id,
        })
        .select(LOOKAHEAD_SELECT)
        .single();

      if (insertErr || !lookaheadRow) {
        toast.error(`Couldn't create lookahead: ${insertErr?.message ?? "unknown"}`);
        throw new Error(insertErr?.message ?? "Insert failed");
      }

      const newLookahead = lookaheadRow as unknown as DbLookahead;

      // Optimistically add the new lookahead to the cache.
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return { ...prev, lookaheads: [...prev.lookaheads, newLookahead] };
      });

      // 2. Compute masters in window and bulk-insert tasks.
      const { mastersInWindow } = await import("./auto-populate");
      const indexed = runRecalc(data);
      const masters = mastersInWindow(data, indexed, vars.windowStart, vars.windowEnd);

      if (masters.length === 0) {
        return { lookaheadId: newLookahead.id, taskCount: 0 };
      }

      const taskPayload = masters.map((a) => ({
        lookahead_id: newLookahead.id,
        master_activity_id: a.id,
        name: a.name,
        offset_start: 0,
        offset_finish: 0,
        responsible_company_id: a.responsible_company_id,
        status: "not_started",
        percent_complete: a.percent_complete,
      }));

      const { data: newTaskRows, error: taskErr } = await sb
        .from("lookahead_tasks")
        .insert(taskPayload)
        .select(
          "id, lookahead_id, master_activity_id, name, offset_start, offset_finish, " +
          "start_date, finish_date, crew, responsible_company_id, status, " +
          "percent_complete, constraints_cleared, readiness_notes, deleted_at",
        );

      if (taskErr) {
        toast.error("Lookahead created but no tasks loaded — use Re-populate.");
        return { lookaheadId: newLookahead.id, taskCount: 0 };
      }

      const newTasks = (newTaskRows ?? []) as unknown as DbLookaheadTask[];
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return { ...prev, lookaheadTasks: [...prev.lookaheadTasks, ...newTasks] };
      });

      return { lookaheadId: newLookahead.id, taskCount: newTasks.length };
    },
  });
}

export function useUpdateLookahead(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["updateLookahead", projectId],
    mutationFn: async (vars: {
      lookaheadId: string;
      patch: Partial<Pick<DbLookahead, "name" | "window_start" | "window_end" | "type">>;
    }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) return;

      qc.setQueryData(["schedule", projectId],
        applyOptimisticLookaheadPatch(data, vars.lookaheadId, vars.patch));

      const { error } = await sb
        .from("lookaheads")
        .update(vars.patch)
        .eq("id", vars.lookaheadId);

      if (error) {
        qc.setQueryData(["schedule", projectId], data);
        toast.error(`Couldn't save: ${error.message}`);
      }
    },
  });
}

export function useDeleteLookahead(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["deleteLookahead", projectId],
    mutationFn: async (vars: { lookaheadId: string }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) return;

      const now = new Date().toISOString();
      qc.setQueryData(["schedule", projectId],
        softDeleteFromCache(data, "lookahead", vars.lookaheadId, now));

      const { error } = await sb
        .from("lookaheads")
        .update({ deleted_at: now })
        .eq("id", vars.lookaheadId);

      if (error) {
        qc.setQueryData(["schedule", projectId], data);
        toast.error(`Couldn't delete: ${error.message}`);
      }
    },
  });
}

// --- Lookahead-task-level mutations -------------------------------------

const LOOKAHEAD_TASK_SELECT =
  "id, lookahead_id, master_activity_id, name, offset_start, offset_finish, " +
  "start_date, finish_date, crew, responsible_company_id, status, " +
  "percent_complete, constraints_cleared, readiness_notes, deleted_at";

export function useInsertLookaheadTask(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["insertLookaheadTask", projectId],
    mutationFn: async (vars: {
      lookaheadId: string;
      masterActivityId: string | null;
      name: string;
    }): Promise<DbLookaheadTask | null> => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) return null;

      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");

      // Build defaults based on master-linked vs detached.
      let payload: Partial<DbLookaheadTask> & { lookahead_id: string };
      if (vars.masterActivityId) {
        const master = data.activities.find((a) => a.id === vars.masterActivityId);
        payload = {
          lookahead_id: vars.lookaheadId,
          master_activity_id: vars.masterActivityId,
          name: vars.name || master?.name || "Untitled",
          offset_start: 0,
          offset_finish: 0,
          start_date: null,
          finish_date: null,
          crew: null,
          responsible_company_id: master?.responsible_company_id ?? null,
          status: "not_started",
          percent_complete: 0,
        };
      } else {
        // Detached: need the user's company for the RLS default.
        const { data: userRow } = await sb
          .from("users")
          .select("company_id")
          .eq("id", user.id)
          .single();
        const today = new Date().toISOString().slice(0, 10);
        payload = {
          lookahead_id: vars.lookaheadId,
          master_activity_id: null,
          name: vars.name || "New task",
          offset_start: null,
          offset_finish: null,
          start_date: today,
          finish_date: today,
          crew: null,
          responsible_company_id: (userRow as { company_id: string } | null)?.company_id ?? null,
          status: "not_started",
          percent_complete: 0,
        };
      }

      const { data: inserted, error } = await sb
        .from("lookahead_tasks")
        .insert(payload)
        .select(LOOKAHEAD_TASK_SELECT)
        .single();

      if (error || !inserted) {
        toast.error(`Couldn't add task: ${error?.message ?? "unknown"}`);
        return null;
      }

      const newTask = inserted as unknown as DbLookaheadTask;
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return { ...prev, lookaheadTasks: [...prev.lookaheadTasks, newTask] };
      });
      return newTask;
    },
  });
}

export function useUpdateLookaheadTask(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["updateLookaheadTask", projectId],
    mutationFn: async (vars: {
      taskId: string;
      patch: Partial<Pick<DbLookaheadTask,
        "name" | "master_activity_id" | "offset_start" | "offset_finish" |
        "start_date" | "finish_date" | "crew" | "responsible_company_id" |
        "status" | "percent_complete">>;
    }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) return;

      qc.setQueryData(["schedule", projectId],
        applyOptimisticLookaheadTaskPatch(data, vars.taskId, vars.patch));

      const { error } = await sb
        .from("lookahead_tasks")
        .update(vars.patch)
        .eq("id", vars.taskId);

      if (error) {
        qc.setQueryData(["schedule", projectId], data);
        toast.error(`Couldn't save: ${error.message}`);
      }
    },
  });
}

export function useDeleteLookaheadTask(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["deleteLookaheadTask", projectId],
    mutationFn: async (vars: { taskId: string }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) return;

      const now = new Date().toISOString();
      qc.setQueryData(["schedule", projectId],
        softDeleteFromCache(data, "lookaheadTask", vars.taskId, now));

      const { error } = await sb
        .from("lookahead_tasks")
        .update({ deleted_at: now })
        .eq("id", vars.taskId);

      if (error) {
        qc.setQueryData(["schedule", projectId], data);
        toast.error(`Couldn't delete: ${error.message}`);
      }
    },
  });
}

const BASELINE_SELECT = "id, project_id, name, created_by, created_at";
const BASELINE_ACTIVITY_SELECT =
  "id, baseline_id, activity_id, name, planned_start, planned_finish, " +
  "original_duration, percent_complete";

export function useCreateBaseline(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["createBaseline", projectId],
    mutationFn: async (vars: { name: string }): Promise<{ baselineId: string; activityCount: number }> => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) throw new Error("No schedule cache");

      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");

      // 1. Insert the baseline header.
      const { data: baselineRow, error: insertErr } = await sb
        .from("baselines")
        .insert({ project_id: projectId, name: vars.name, created_by: user.id })
        .select(BASELINE_SELECT)
        .single();

      if (insertErr || !baselineRow) {
        toast.error(`Couldn't save baseline: ${insertErr?.message ?? "unknown"}`);
        throw new Error(insertErr?.message ?? "Insert failed");
      }

      const newBaseline = baselineRow as unknown as DbBaseline;
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return { ...prev, baselines: [...prev.baselines, newBaseline] };
      });

      // 2. Snapshot every alive task/milestone at its current engine-computed dates.
      const indexed = runRecalc(data);
      const rows = buildBaselineActivityRows(newBaseline.id, data, indexed);

      if (rows.length === 0) {
        return { baselineId: newBaseline.id, activityCount: 0 };
      }

      const { data: snapRows, error: snapErr } = await sb
        .from("baseline_activities")
        .insert(rows)
        .select(BASELINE_ACTIVITY_SELECT);

      if (snapErr) {
        // Roll back the header so we don't leave an empty baseline behind.
        qc.setQueryData(["schedule", projectId], data);
        toast.error(`Couldn't snapshot activities: ${snapErr.message}`);
        throw new Error(snapErr.message);
      }

      const newRows = (snapRows ?? []) as unknown as DbBaselineActivity[];
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return { ...prev, baselineActivities: [...prev.baselineActivities, ...newRows] };
      });

      return { baselineId: newBaseline.id, activityCount: newRows.length };
    },
  });
}
