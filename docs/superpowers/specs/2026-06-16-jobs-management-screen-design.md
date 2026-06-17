# Jobs Management Screen — Design

**Date:** 2026-06-16
**Branch:** feat/simplify-ui
**Status:** Approved

## Goal

A home screen that lists all jobs (filtered to "open" by default) and lets the
user add new jobs. Data is locally persisted (localStorage) so the screen works
in the current dev-mock preview with no backend, while keeping a store interface
that a real Supabase implementation can drop into later.

## Background

- "Jobs" = projects. The `projects` table has `name, number, client, address,
  status, planned_start, planned_finish, project_start, ...`.
- `status` is the `project_status` enum: `planning | active | on_hold |
  complete | archived`. "Open" = `planning | active | on_hold`.
- The app is currently single-project: `/` redirects to one hardcoded project id
  (`70000000-0000-0000-0000-000000000000`). There is no list screen.
- The hosted Supabase backend is gone (NXDOMAIN). This branch previews the UI via
  a dev-mock layer (`NEXT_PUBLIC_DEV_MOCK=1`) with hand-built data.

## Decisions (from brainstorming)

- **Data backing:** Local persistence (mock / localStorage). Usable today; swap to
  Supabase later.
- **Entry point:** The jobs list becomes the new home page (`/`). Clicking a job
  opens its schedule at `/projects/[id]`.
- **Add-job fields:** Minimal — Name (required), Client, Start date. Status
  defaults to `planning`.

## Architecture

### Data layer — `src/lib/jobs/`

- `types.ts` — `Job = { id: string; name: string; client: string; startDate:
  string; status: ProjectStatus }`. `ProjectStatus` mirrors the enum.
- `store.ts` — localStorage-backed (key `ihs.jobs`):
  - `SEED_JOBS` — default list including the existing hardcoded mock project (id
    `70000000-…`) so clicking it opens the working mock schedule.
  - `listJobs(): Job[]` — reads localStorage; seeds with `SEED_JOBS` on first load
    (empty/missing key).
  - `addJob(input: { name; client; startDate }): Job` — generates a UUID, sets
    `status: 'planning'`, persists, returns the new job.
  - `OPEN_STATUSES` + `isOpen(job)` helper for filtering.
- Browser-only (guards `typeof window`). Structured so a Supabase-backed impl can
  replace `store.ts` without touching the UI.

### Routing

- `src/app/page.tsx`: replace the redirect with the jobs list (renders
  `<JobsScreen />`).
- Rows link to `/projects/[id]`. The existing project page is unchanged; in
  dev-mock it renders the mock schedule regardless of id, so new jobs open a
  usable schedule for preview.

### UI — `src/components/jobs/`

- `JobsScreen` (client component — localStorage is browser-only): header with
  title, "Add Job" button, and an "Open only / Show all" toggle; renders the list.
- `JobsList` — rows/cards showing **Name · Client · Status badge · Start date**,
  each clickable to open `/projects/[id]`.
- `AddJobDialog` — minimal form: Name (required), Client, Start date. On submit:
  `addJob(...)`, close dialog, refresh list.
- Matches existing Tailwind/styling conventions (e.g. `Toolbar.tsx`).

### Hydration

The list is client-rendered. Initial render uses `SEED_JOBS`; an effect then loads
localStorage. This avoids an SSR/localStorage hydration mismatch.

## Testing

- Store unit tests: `addJob` persists; seed-on-empty; `isOpen` / open-filter logic.
- Component test for `AddJobDialog`: submitting adds a job to the list.

## Out of scope

- Editing / deleting jobs.
- Job number / address fields.
- Supabase wiring (interface left ready; no implementation now).
