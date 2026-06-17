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
  planning: "bg-blue-100 text-blue-800",
  active: "bg-green-100 text-green-800",
  on_hold: "bg-amber-100 text-amber-800",
  complete: "bg-gray-200 text-gray-700",
  archived: "bg-gray-200 text-gray-500",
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
