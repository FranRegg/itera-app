import { PageHeader } from "@/components/layout/page-header";
import { PriceListEditor } from "@/components/price-list/price-list-editor";
import { todayInArgentina } from "@/lib/dates";

export default function ListaPreciosPage() {
  const [y, m, d] = todayInArgentina().split("-");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Lista de precios"
        description="Subí la foto de la lista del proveedor: la IA lee los equipos, sugiere el precio según la competencia y arma las historias de Instagram."
      />
      <PriceListEditor today={`${d}/${m}/${y}`} />
    </div>
  );
}
