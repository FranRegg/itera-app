import "./print.css";

/** Hojas para imprimir: sin el menú de la app. */
export default function ImprimirLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-slate-100 py-6 text-slate-900 print:bg-white print:py-0">{children}</div>;
}
