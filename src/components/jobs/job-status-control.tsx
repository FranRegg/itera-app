"use client";

import type { Pending } from "@/lib/jobs/job-status";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { JOB_STATUSES, jobStatusLabel } from "@/lib/jobs/job-status";
import { setJobStatusAction } from "@/app/(app)/trabajos/actions";
import { formatMoney } from "@/lib/finance/format";
import type { JobStatus } from "@/lib/supabase/types";

/** Botones para pasar el trabajo a otro estado; avisa si se entrega con saldo pendiente. */
export function JobStatusControl({
  jobId,
  status,
  pending,
}: {
  jobId: string;
  status: JobStatus;
  pending: Pending | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();

  function change(next: JobStatus) {
    startTransition(async () => {
      setError(null);
      const result = await setJobStatusAction(jobId, next);
      if (result.errors.length > 0) setError(result.errors[0]);
      setConfirming(false);
    });
  }

  function request(next: JobStatus) {
    if (next === "delivered" && pending !== null && pending.amount > 0) setConfirming(true);
    else change(next);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {JOB_STATUSES.filter((s) => s !== status).map((s) => (
          <Button key={s} variant="outline" size="sm" disabled={saving} onClick={() => request(s)}>
            Pasar a {jobStatusLabel(s)}
          </Button>
        ))}
      </div>
      {confirming && pending !== null && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          <span>Falta cobrar {formatMoney(pending.amount, pending.currency)}. ¿Marcarlo como entregado igual?</span>
          <Button size="sm" disabled={saving} onClick={() => change("delivered")}>
            Sí, entregar
          </Button>
          <Button size="sm" variant="ghost" disabled={saving} onClick={() => setConfirming(false)}>
            No
          </Button>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
