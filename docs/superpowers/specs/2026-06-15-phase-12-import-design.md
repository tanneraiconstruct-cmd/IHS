# Phase 12 — Schedule Import (Primavera P6 .XER) Design Spec

> **Status:** Approved scope (user opted into full Phases 9–12).
> **Scope:** Phase 12 / Section 0 "Import/sync". **Date:** 2026-06-15 · **Branch:** `feat/add-task-ui`.

## 1. Scope decision: XER yes, MPP not in pure TS

- **Primavera P6 `.XER`** is a tab-delimited **text** format (`%T`/`%F`/`%R` records). Fully parseable in pure TypeScript — **this phase implements it.**
- **MS Project `.MPP`** is a binary OLE2 compound document. There is no viable pure-TS/browser parser (the standard tool, MPXJ, is Java). **Out of scope.** The realistic path for MS Project data is exporting to **MSPDI XML** (`.xml`) from Project, which a future phase can add with a second mapper feeding the same import model. Documented, not built.

## 2. What import does (v1)

Parse a `.xer` file in the browser and **append** its WBS, activities, and
relationships into the **currently open project**, then refetch. No new project
creation, no merge/dedup against existing rows in v1 (clearly noted in the UI).
Matches the established client-CRUD-under-RLS posture (no server action, no RPC,
no migration). Gated by RLS: only `edit_schedule`-capable users can insert.

## 3. Architecture — three pure layers + a thin writer + UI

### 3.1 Parser — `src/lib/import/xer/parse.ts` (pure)
```ts
export interface XerTable { fields: string[]; rows: Record<string, string>[]; }
export interface XerDocument { tables: Record<string, XerTable>; }
export function parseXer(text: string): XerDocument
```
XER record grammar: line-oriented, tab-delimited. `%T <name>` starts a table,
`%F f1\tf2…` defines its fields, each `%R v1\tv2…` is a row (zipped to fields),
`%E` ends the file. The `ERMHDR` first line is ignored. Unknown record types are
skipped. Robust to trailing tabs and `\r\n`.

### 3.2 Mapper — `src/lib/import/xer/map.ts` (pure)
```ts
export interface ImportModel {
  wbsNodes: { xerId: string; parentXerId: string | null; name: string }[];
  activities: { xerId: string; wbsXerId: string | null; name: string;
                durationDays: number; activityType: "task" | "milestone" }[];
  dependencies: { predXerId: string; succXerId: string;
                  type: "FS"|"SS"|"FF"|"SF"; lagDays: number }[];
}
export function mapXerToImport(doc: XerDocument, hoursPerDay?: number): ImportModel
```
- **WBS** from `PROJWBS`: `wbs_id`, `parent_wbs_id`, `wbs_name`.
- **Activities** from `TASK`: `task_id`, `wbs_id`, `task_name`, duration =
  `round(target_drtn_hr_cnt / hoursPerDay)` (default 8h/day), type = `milestone`
  when `task_type` is `TT_Mile`/`TT_FinMile` else `task`.
- **Dependencies** from `TASKPRED`: `pred_task_id`, `task_id` (successor),
  `pred_type` (`PR_FS`→FS, `PR_SS`→SS, `PR_FF`→FF, `PR_SF`→SF), lag =
  `round(lag_hr_cnt / hoursPerDay)`. Rows referencing unknown tasks are dropped.

### 3.3 Row builder — `src/lib/import/build-rows.ts` (pure)
```ts
export function buildImportRows(
  projectId: string, defaultCalendarId: string, model: ImportModel,
  newId: () => string,
): { wbsRows: DbWbsNode[]; activityRows: DbActivity[]; dependencyRows: DbDependency[] }
```
Allocates a fresh UUID per WBS node and activity (via injected `newId` for test
determinism), remaps `xerId`→UUID and `parentXerId`→UUID, links activities to
their WBS UUID + the project's default calendar, and builds dependency rows from
the activity id map (dropping deps whose endpoints didn't map). Engine-computed
date fields are left null — the client recalc fills them on next render. WBS rows
are returned **parent-before-child** so inserts satisfy the self-FK.

### 3.4 Writer — `src/lib/import/import-schedule.ts` (thin I/O)
`importSchedule(projectId, defaultCalendarId, model, supabase)` inserts
`wbs_nodes`, then `activities`, then `dependencies` (FK order), returning counts.
Surfaces RLS/insert errors as a thrown error the UI toasts.

### 3.5 UI — `src/components/schedule/ImportControl.tsx`
A toolbar button "Import .xer" → hidden file input. On file select: read text,
`parseXer` → `mapXerToImport` → show a confirm dialog with counts
("12 activities, 3 WBS nodes, 9 relationships — append to this project?"). On
confirm: `buildImportRows` + `importSchedule`, then invalidate the schedule query
to refetch. Errors toast. Shown only when `canEdit` (reuses Phase 11 gate).

## 4. Testing
| File | Coverage |
|---|---|
| `parse.test.ts` | multi-table doc; field/row zipping; ERMHDR & unknown records ignored; CRLF + trailing tabs; empty file. |
| `map.test.ts` | TASK→activities (hour→day duration, milestone detection), PROJWBS→wbs (parent links), TASKPRED→deps (all four PR_ types, lag conversion, unknown-task drop). |
| `build-rows.test.ts` | id remapping stable via injected newId; parent-before-child ordering; calendar/project wired; deps with unmapped endpoints dropped. |

The writer (`import-schedule.ts`) and `ImportControl` are thin I/O/UI over the
tested pure core; a manual smoke (load a sample `.xer`, confirm, see bars) is the
acceptance check, mirroring the Phase 9 manual-smoke step.

## 5. Out of scope (v2)
MPP binary parsing; MSPDI XML import; calendars/resources/constraints/actuals
import (durations + logic + WBS only in v1); dedup/merge into an existing
schedule; new-project-on-import; transactional all-or-nothing insert (best-effort
ordered inserts in v1).
