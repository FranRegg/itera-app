import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { NewProductForm } from "@/components/prices/new-product-form";

export default function NuevoProductoPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Cargar producto nuevo"
        description="iPhone, iPad o MacBook nuevos. La IA arma los datos; vos revisás todo antes de crearlo en la web."
        actions={
          <Link href="/precios" className="text-sm text-muted-foreground hover:text-primary">
            ← Volver a Precios
          </Link>
        }
      />
      <NewProductForm />
    </div>
  );
}
