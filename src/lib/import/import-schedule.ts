import type { SupabaseClient } from "@supabase/supabase-js";
import type { ImportModel } from "./xer/map";
import { buildImportRows, type ImportRows } from "./build-rows";

/**
 * Persist an import model into a project: insert WBS nodes, then activities,
 * then dependencies (FK order), under the caller's RLS. Returns the rows that
 * were built so the caller can patch the client cache. Throws on the first
 * insert error (best-effort; not transactional in v1 — see the Phase 12 spec).
 */
export async function importSchedule(
  projectId: string,
  defaultCalendarId: string,
  model: ImportModel,
  supabase: SupabaseClient,
): Promise<ImportRows> {
  const rows = buildImportRows(projectId, defaultCalendarId, model, () => crypto.randomUUID());

  if (rows.wbsRows.length) {
    const { error } = await supabase.from("wbs_nodes").insert(rows.wbsRows);
    if (error) throw new Error(`WBS import failed: ${error.message}`);
  }
  if (rows.activityRows.length) {
    const { error } = await supabase.from("activities").insert(rows.activityRows);
    if (error) throw new Error(`Activity import failed: ${error.message}`);
  }
  if (rows.dependencyRows.length) {
    const { error } = await supabase.from("dependencies").insert(rows.dependencyRows);
    if (error) throw new Error(`Dependency import failed: ${error.message}`);
  }

  return rows;
}
