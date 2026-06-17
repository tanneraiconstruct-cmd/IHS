import Link from "next/link";
import type { Job } from "@/lib/jobs/types";
import { JobStatusBadge } from "./JobStatusBadge";

export function JobsList({ jobs }: { jobs: Job[] }) {
  if (jobs.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-gray-500">
        No jobs to show.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
      {jobs.map((job) => (
        <li key={job.id}>
          <Link
            href={`/projects/${job.id}`}
            className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50"
          >
            <div className="min-w-0">
              <p className="truncate font-medium text-gray-900">{job.name}</p>
              <p className="truncate text-sm text-gray-500">{job.client}</p>
            </div>
            <div className="flex shrink-0 items-center gap-4">
              <span className="text-sm text-gray-500">{job.startDate}</span>
              <JobStatusBadge status={job.status} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
