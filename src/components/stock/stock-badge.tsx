import { Badge } from "@/components/ui/badge";
import { stockLevel, type StockLevel } from "@/lib/stock-level";

const COLORS: Record<StockLevel, string> = {
  ok: "border-green-200 bg-green-50 text-green-700",
  warn: "border-amber-200 bg-amber-50 text-amber-700",
  low: "border-red-200 bg-red-50 text-red-700",
};

export function StockBadge({
  actual,
  minimo,
  unit,
}: {
  actual: number;
  minimo: number;
  unit: string;
}) {
  return (
    <Badge variant="outline" className={COLORS[stockLevel(actual, minimo)]}>
      {actual} {unit}
    </Badge>
  );
}
