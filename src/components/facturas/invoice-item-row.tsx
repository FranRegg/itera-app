"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import { updateInvoiceItemAction } from "@/app/(app)/facturas/actions";
import type { Article, InvoiceItem } from "@/lib/supabase/types";

export function InvoiceItemRow({
  invoiceId,
  item,
  articles,
  disabled,
}: {
  invoiceId: string;
  item: InvoiceItem;
  articles: Pick<Article, "id" | "name">[];
  disabled: boolean;
}) {
  const [matchStatus, setMatchStatus] = useState(item.match_status);
  const [pending, setPending] = useState(false);

  return (
    <TableRow>
      <TableCell colSpan={5} className="p-0">
        <form
          action={async (formData) => {
            setPending(true);
            await updateInvoiceItemAction(invoiceId, item.id, formData);
            setPending(false);
          }}
          className="grid grid-cols-[2fr_1fr_1fr_2fr_auto] items-center gap-2 p-2"
        >
          <Input name="raw_description" defaultValue={item.raw_description} disabled={disabled} />
          <Input
            name="quantity"
            type="number"
            step="0.01"
            defaultValue={item.quantity}
            disabled={disabled}
          />
          <Input
            name="unit_price"
            type="number"
            step="0.01"
            defaultValue={item.unit_price}
            disabled={disabled}
          />
          <select
            name="match_status"
            value={matchStatus}
            onChange={(e) => setMatchStatus(e.target.value as InvoiceItem["match_status"])}
            disabled={disabled}
            className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
          >
            <option value="new">Crear artículo nuevo</option>
            <option value="linked">Vincular a existente</option>
            <option value="ignored">Ignorar</option>
          </select>
          {matchStatus === "linked" && (
            <select
              name="article_id"
              defaultValue={item.article_id ?? ""}
              disabled={disabled}
              className="col-span-4 h-9 rounded-md border border-input bg-transparent px-2 text-sm"
            >
              <option value="">Elegir artículo...</option>
              {articles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          {!disabled && (
            <Button type="submit" size="sm" variant="outline" disabled={pending}>
              Guardar
            </Button>
          )}
        </form>
      </TableCell>
    </TableRow>
  );
}
