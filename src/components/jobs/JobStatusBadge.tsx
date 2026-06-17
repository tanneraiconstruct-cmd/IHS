import { clsx } from "clsx";
import type { JobStatus } from "@/lib/jobs/types";

const LABELS: Record<JobStatus, string> = {
  planning: "Planning",
  active: "Active",
  on_hold: "On hold",
  complete: "Complete",
  archived: "Archived",
};

const STYLES: Record<JobStatus, string> = {
  planning: "bg-sky-100 text-sky-700",
  active: "bg-emerald-100 text-emerald-700",
  on_hold: "bg-amber-100 text-amber-700",
  complete: "bg-slate-200 text-slate-600",
  archived: "bg-slate-100 text-slate-500",
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <span
      className={clsx(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
        STYLES[status],
      )}
    >
      {LABELS[status]}
    </span>
  );
}
