import { SHOP } from "@/lib/shop-info";

/** Hoja A4 en pantalla (en papel ocupa la página). */
export function Sheet({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <div id={id} className="sheet mx-auto w-[210mm] min-h-[297mm] bg-white p-[12mm] text-[12px] leading-snug shadow-lg">
      {children}
    </div>
  );
}

export function SheetHeader({ title, number, date }: { title: string; number: number; date: string }) {
  return (
    <header className="flex items-center justify-between border-b-2 border-sky-600 pb-3">
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt={SHOP.name} className="h-16 w-16 object-contain" />
        <div className="space-y-0.5 text-[11px] text-slate-600">
          <div>WhatsApp: {SHOP.whatsapp}</div>
          <div>Instagram: {SHOP.instagram}</div>
          <div>{SHOP.web}</div>
        </div>
      </div>
      <div className="text-right">
        <div className="text-[15px] font-bold uppercase tracking-wide text-sky-700">{title}</div>
        <div className="text-[13px] font-semibold">Trabajo N° {number}</div>
        <div className="text-slate-600">{date}</div>
      </div>
    </header>
  );
}

export function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-1.5">
      <span className="shrink-0 text-slate-500">{label}:</span>
      <span className="font-medium">{value || "—"}</span>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4">
      <h2 className="mb-1.5 border-b border-slate-200 pb-0.5 text-[12px] font-bold uppercase tracking-wide text-slate-700">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Signature({ label }: { label: string }) {
  return (
    <div className="flex-1 pt-10">
      <div className="border-t border-slate-400 pt-1 text-center text-[11px] text-slate-600">{label}</div>
    </div>
  );
}

export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}
