import { Badge } from "@/components/ui/badge";
import { jobStatusLabel } from "@/lib/jobs/job-status";
import type { JobStatus } from "@/lib/supabase/types";

const COLORS: Record<JobStatus, string> = {
  in_progress: "border-amber-300 bg-amber-50 text-amber-800",
  ready: "border-sky-300 bg-sky-50 text-sky-800",
  delivered: "border-border bg-muted text-muted-foreground",
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <Badge variant="outline" className={COLORS[status]}>
      {jobStatusLabel(status)}
    </Badge>
  );
}
