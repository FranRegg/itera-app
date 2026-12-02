import { listRecommendations } from "@/lib/services/recommendations";
import { isStale } from "@/lib/recommendations/stale";
import { RecommendationGenerator } from "@/components/recommendations/recommendation-generator";
import { RecommendationView } from "@/components/recommendations/recommendation-view";

const dateTime = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

export default async function RecomendacionesPage() {
  const recommendations = await listRecommendations();
  const [latest, ...previous] = recommendations;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Recomendaciones de compra</h1>
          <p className="text-sm text-muted-foreground">
            {latest
              ? `Generada el ${dateTime.format(new Date(latest.generated_at))}`
              : "Todavía no hay recomendaciones."}
          </p>
        </div>
        <RecommendationGenerator autoStart={isStale(latest?.generated_at ?? null)} />
      </div>

      {latest && <RecommendationView result={latest.output} />}

      {previous.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Anteriores</h2>
          {previous.map((rec) => (
            <details key={rec.id} className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                {dateTime.format(new Date(rec.generated_at))}
              </summary>
              <div className="mt-4">
                <RecommendationView result={rec.output} />
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
