"use client";

import { useState } from "react";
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
import { adjustStockAction } from "@/app/(app)/stock/actions";

export function AdjustStockDialog({ articleId }: { articleId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Ajustar stock</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajuste manual de stock</DialogTitle>
        </DialogHeader>
        <form
          action={async (formData) => {
            await adjustStockAction(articleId, formData);
            setOpen(false);
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="quantity_delta">
              Cantidad (positivo suma, negativo resta)
            </Label>
            <Input id="quantity_delta" name="quantity_delta" type="number" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="note">Motivo</Label>
            <Input id="note" name="note" placeholder="Conteo físico, rotura, pérdida..." required />
          </div>
          <Button type="submit" className="w-full">
            Aplicar ajuste
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
