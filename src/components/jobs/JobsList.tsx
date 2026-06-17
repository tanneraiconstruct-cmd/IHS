import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { Job } from "@/lib/jobs/types";
import { JobStatusBadge } from "./JobStatusBadge";

export function JobsList({ jobs }: { jobs: Job[] }) {
  if (jobs.length === 0) {
    return (
      <p className="rounded-lg border border-slate-200 bg-white py-12 text-center text-sm text-slate-500">
        No jobs to show.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
      {jobs.map((job) => (
        <li key={job.id}>
          <Link
            href={`/projects/${job.id}`}
            className="flex items-center justify-between gap-4 px-4 py-3 transition hover:bg-slate-50"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{job.name}</p>
              <p className="truncate text-xs text-slate-500">{job.client}</p>
            </div>
            <div className="flex shrink-0 items-center gap-4">
              <span className="text-xs text-slate-500">{job.startDate}</span>
              <JobStatusBadge status={job.status} />
              <ChevronRight size={16} className="text-slate-300" />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
