"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { updateArticleAction } from "@/app/(app)/stock/actions";

export function EditArticleDialog({
  article,
  categories,
}: {
  article: {
    id: string;
    name: string;
    sku: string | null;
    category_id: string | null;
    stock_minimo: number;
  };
  categories: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // onSubmit en vez de action: si falla, React no resetea lo que se escribió.
  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    setError(null);
    startTransition(async () => {
      try {
        const result = await updateArticleAction(article.id, formData);
        if (result.error) setError(result.error);
        else setOpen(false);
      } catch (err) {
        console.error("[stock] no se pudo editar el artículo:", err);
        setError("No se pudieron guardar los cambios. Probá de nuevo.");
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setError(null);
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">Editar</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar artículo</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit_name">Nombre</Label>
            <Input id="edit_name" name="name" defaultValue={article.name} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit_sku">SKU (opcional)</Label>
            <Input id="edit_sku" name="sku" defaultValue={article.sku ?? ""} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit_category_id">Categoría</Label>
            <select
              id="edit_category_id"
              name="category_id"
              defaultValue={article.category_id ?? ""}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
            >
              <option value="">Sin categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              Si el precio sale del margen de la categoría, al cambiarla se recalcula.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit_stock_minimo">Stock mínimo (alerta)</Label>
            <Input
              id="edit_stock_minimo"
              name="stock_minimo"
              type="number"
              min={0}
              step="any"
              defaultValue={article.stock_minimo}
            />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Guardando..." : "Guardar cambios"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
