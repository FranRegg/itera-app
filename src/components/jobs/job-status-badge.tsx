import { Badge } from "@/components/ui/badge";
import { jobStatusLabel } from "@/lib/jobs/job-status";
import type { JobStatus } from "@/lib/supabase/types";

const COLORS: Record<JobStatus, string> = {
  in_progress: "border-blue-200 bg-blue-50 text-blue-700",
  ready: "border-green-200 bg-green-50 text-green-700",
  delivered: "border-slate-200 bg-slate-50 text-slate-600",
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <Badge variant="outline" className={COLORS[status]}>
      {jobStatusLabel(status)}
    </Badge>
  );
}
