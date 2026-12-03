import { cn } from "@/lib/utils";

const TONES = {
  blue: "border-l-blue-600",
  green: "border-l-green-600",
  amber: "border-l-amber-600",
  red: "border-l-red-600",
  slate: "border-l-slate-400",
} as const;

export type StatTone = keyof typeof TONES;

export function StatCard({
  label,
  value,
  tone = "slate",
}: {
  label: string;
  value: string;
  tone?: StatTone;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border-l-[3px] bg-card p-4 shadow-sm shadow-slate-900/5 ring-1 ring-slate-900/5",
        TONES[tone],
      )}
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
