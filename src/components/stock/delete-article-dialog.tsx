"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deactivateArticleAction } from "@/app/(app)/stock/actions";

export function DeleteArticleDialog({
  articleId,
  articleName,
  publishedOnline,
}: {
  articleId: string;
  articleName: string;
  publishedOnline: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function handleDelete() {
    setError(null);
    startTransition(async () => {
      try {
        await deactivateArticleAction(articleId);
        router.push("/stock");
      } catch (err) {
        console.error("[stock] no se pudo borrar el artículo:", err);
        setError("No se pudo borrar el artículo. Probá de nuevo.");
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button variant="destructive">Borrar</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Borrar &quot;{articleName}&quot;?</AlertDialogTitle>
          <AlertDialogDescription>
            Deja de aparecer en Stock y en las sugerencias de facturas. Su historial de compras y
            movimientos se conserva.
            {publishedOnline &&
              " Ojo: está publicado en la tienda online y va a seguir ahí; despublicalo desde WooCommerce."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <Button variant="destructive" onClick={handleDelete} disabled={pending}>
            {pending ? "Borrando..." : "Sí, borrar"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
