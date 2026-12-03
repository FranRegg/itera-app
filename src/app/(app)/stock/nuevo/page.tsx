import { listCategories } from "@/lib/services/stock";
import { createArticleAction } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function NuevoArticuloPage() {
  const categories = await listCategories();

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader>
          <CardTitle>Nuevo artículo</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={createArticleAction} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" name="name" required placeholder="Batería autoprogramable iPhone 12" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="sku">SKU (opcional)</Label>
                <Input id="sku" name="sku" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="quantity">Cantidad comprada</Label>
                <Input id="quantity" name="quantity" type="number" min={0} step={1} defaultValue={0} />
              </div>
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-4">
              <div className="space-y-2">
                <Label htmlFor="unit_price">Precio de compra (por unidad)</Label>
                <Input id="unit_price" name="unit_price" inputMode="decimal" placeholder="Ej: 20 o 2707,50" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="currency">Moneda</Label>
                <select
                  id="currency"
                  name="currency"
                  defaultValue="ARS"
                  className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
                >
                  <option value="ARS">ARS</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Si cargás cantidad, se registra la compra: suma al stock y queda como último costo.
            </p>
            <div className="space-y-2">
              <Label htmlFor="category_id">Categoría</Label>
              <select
                id="category_id"
                name="category_id"
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="">Sin categoría</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="stock_minimo">Stock mínimo (alerta)</Label>
              <Input id="stock_minimo" name="stock_minimo" type="number" min={0} defaultValue={0} />
            </div>
            <Button type="submit" className="w-full">
              Crear artículo
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
