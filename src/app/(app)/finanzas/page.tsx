import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { listAccounts, listTransactions } from "@/lib/services/finance";
import { getTodayExchangeRate } from "@/lib/fx/get-rate";
import { todayInArgentina } from "@/lib/dates";
import { CATEGORIES, categoryLabel } from "@/lib/finance/categories";
import { formatMoney } from "@/lib/finance/format";
import { periodTotals } from "@/lib/finance/movements";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MovementDialog } from "@/components/finanzas/movement-dialog";
import { TransferDialog } from "@/components/finanzas/transfer-dialog";
import { DollarTradeDialog } from "@/components/finanzas/dollar-trade-dialog";
import { AdjustBalanceDialog } from "@/components/finanzas/adjust-balance-dialog";
import { DeleteTransactionButton } from "@/components/finanzas/delete-transaction-button";

const filterClass =
  "h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default async function FinanzasPage({
  searchParams,
}: {
  searchParams: Promise<{ cuenta?: string; categoria?: string; mes?: string }>;
}) {
  const { cuenta, categoria, mes } = await searchParams;
  const today = todayInArgentina();
  const month = mes || today.slice(0, 7);

  const [accounts, transactions, rate] = await Promise.all([
    listAccounts(),
    listTransactions({ accountId: cuenta || undefined, category: categoria || undefined, month }),
    getTodayExchangeRate(),
  ]);
  // "fallback" es un valor de emergencia, no una cotización real: mejor vacío.
  const hasRate = rate.source !== "fallback";
  const clientAccounts = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    currency: a.currency,
    balance: a.balance,
  }));
  const totals = periodTotals(transactions);

  return (
    <div className="space-y-6">
      <PageHeader title="Finanzas" />

      {accounts.length === 0 ? (
        <p className="text-sm text-destructive">
          No hay cuentas cargadas: falta aplicar la migración 0007_finanzas.sql.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {accounts.map((account) => (
            <Card key={account.id}>
              <CardContent className="pt-6">
                <div className="text-sm text-muted-foreground">{account.name}</div>
                <div className="text-2xl font-semibold">
                  {formatMoney(account.balance, account.currency)}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <MovementDialog accounts={clientAccounts} today={today} />
        <TransferDialog accounts={clientAccounts} today={today} />
        <DollarTradeDialog
          accounts={clientAccounts}
          today={today}
          rates={{
            buy: hasRate ? Number(rate.usd_ars_buy) : null,
            sell: hasRate ? Number(rate.usd_ars_sell) : null,
          }}
        />
        <AdjustBalanceDialog accounts={clientAccounts} today={today} />
      </div>

      <Card>
        <CardContent className="space-y-3 pt-6">
          <form className="flex flex-wrap gap-3" method="get">
            <select name="cuenta" defaultValue={cuenta ?? ""} className={filterClass}>
              <option value="">Todas las cuentas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select name="categoria" defaultValue={categoria ?? ""} className={filterClass}>
              <option value="">Todas las categorías</option>
              {CATEGORIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            <input type="month" name="mes" defaultValue={month} className={filterClass} />
            <Button type="submit" variant="secondary" size="sm">
              Filtrar
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">
            Pesos: ingresos {formatMoney(totals.ARS.in, "ARS")} · egresos{" "}
            {formatMoney(totals.ARS.out, "ARS")}
            {" — "}Dólares: ingresos {formatMoney(totals.USD.in, "USD")} · egresos{" "}
            {formatMoney(totals.USD.out, "USD")}
            {" (sin transferencias ni cambios de moneda)"}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Cuenta</TableHead>
                <TableHead>Detalle</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {transactions.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                    No hay movimientos en este período.
                  </TableCell>
                </TableRow>
              )}
              {transactions.map((t) => {
                const kind = t.transfer_group_id
                  ? "Transferencia / cambio de moneda"
                  : categoryLabel(t.category);
                return (
                  <TableRow key={t.id}>
                    <TableCell className="whitespace-nowrap text-sm">{formatDate(t.tx_date)}</TableCell>
                    <TableCell>{t.account?.name ?? "—"}</TableCell>
                    <TableCell>
                      <div className="font-medium">{t.description ?? kind ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {kind}
                        {t.job_id && (
                          <>
                            {" · "}
                            <Link href={`/trabajos/${t.job_id}`} className="hover:underline">
                              Ver trabajo
                            </Link>
                          </>
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      className={`text-right font-medium whitespace-nowrap ${
                        t.direction === "in" ? "text-emerald-600" : "text-destructive"
                      }`}
                    >
                      {t.direction === "in" ? "+" : "−"}
                      {formatMoney(t.amount, t.currency)}
                    </TableCell>
                    <TableCell className="text-right">
                      {!t.job_id && (
                        <DeleteTransactionButton id={t.id} isGroup={t.transfer_group_id !== null} />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
