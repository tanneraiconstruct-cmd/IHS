/** Mirrors the Postgres `project_status` enum. */
export type JobStatus =
  | "planning"
  | "active"
  | "on_hold"
  | "complete"
  | "archived";

export interface Job {
  id: string;
  name: string;
  client: string;
  /** ISO date, `yyyy-mm-dd`. */
  startDate: string;
  status: JobStatus;
}
