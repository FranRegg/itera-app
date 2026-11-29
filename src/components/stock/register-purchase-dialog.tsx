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
import { registerPurchaseAction } from "@/app/(app)/stock/actions";

export function RegisterPurchaseDialog({ articleId }: { articleId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">Registrar compra</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Registrar compra</DialogTitle>
        </DialogHeader>
        <form
          action={async (formData) => {
            await registerPurchaseAction(articleId, formData);
            setOpen(false);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="quantity">Cantidad</Label>
              <Input id="quantity" name="quantity" type="number" min={1} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="unit_price">Precio unitario</Label>
              <Input id="unit_price" name="unit_price" type="number" min={0} step="0.01" required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="currency">Moneda</Label>
              <select
                id="currency"
                name="currency"
                defaultValue="ARS"
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="movement_date">Fecha</Label>
              <Input
                id="movement_date"
                name="movement_date"
                type="date"
                defaultValue={new Date().toISOString().slice(0, 10)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="note">Nota (proveedor, factura, etc)</Label>
            <Input id="note" name="note" />
          </div>
          <Button type="submit" className="w-full">
            Confirmar compra
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
