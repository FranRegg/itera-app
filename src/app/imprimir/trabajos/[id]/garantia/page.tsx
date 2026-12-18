import { notFound } from "next/navigation";
import { getJob } from "@/lib/services/jobs";
import { PART_TYPE_LABELS, WARRANTY_DAYS, warrantyClauses, warrantyUntil } from "@/lib/jobs/warranty";
import { SHOP } from "@/lib/shop-info";
import { PrintButton } from "@/components/print/print-button";
import { DownloadPdfButton } from "@/components/print/download-pdf-button";
import { Field, formatDate, Section, Sheet, SheetHeader, Signature } from "@/components/print/sheet";

export const metadata = { title: "Garantía de reparación" };

function List({ items, mark, tone }: { items: string[]; mark: string; tone: string }) {
  return (
    <ul className="space-y-1">
      {items.map((t) => (
        <li key={t} className="flex gap-2">
          <span className={`font-bold ${tone}`}>{mark}</span>
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function GarantiaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) notFound();

  if (job.status !== "delivered") {
    return (
      <div className="mx-auto max-w-md rounded-lg bg-white p-6 text-center shadow">
        El trabajo N° {job.job_number} todavía no se entregó: la garantía se genera al marcarlo como entregado.
      </div>
    );
  }

  const device = [job.device_type, job.device_model].filter(Boolean).join(" ");
  const clauses = warrantyClauses(job.part_type);
  const deliveredAt = job.delivered_at ?? job.job_date;
  const until = warrantyUntil(job);

  return (
    <>
      <PrintButton>
        <DownloadPdfButton
          targetId="hoja-garantia"
          filename={`Garantía trabajo ${job.job_number}.pdf`}
          label="Descargar PDF de la garantía"
          marginMm={0}
        />
      </PrintButton>
      <Sheet id="hoja-garantia">
        <SheetHeader title="Garantía de reparación" number={job.job_number} date={formatDate(deliveredAt)} />

        <Section title="Cliente y equipo">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1">
            <Field label="Cliente" value={job.client_name} />
            <Field label="Teléfono" value={job.client_phone} />
            <Field label="Equipo" value={device} />
            <Field label="IMEI" value={job.imei} />
          </div>
        </Section>

        <Section title="Trabajo realizado">
          <p className="whitespace-pre-line">{job.description}</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-6">
            <Field label="Repuesto" value={job.part_type ? PART_TYPE_LABELS[job.part_type] : null} />
            <Field label="Fecha de entrega" value={formatDate(deliveredAt)} />
          </div>
        </Section>

        <div className="mt-4 rounded-lg border-2 border-sky-600 bg-sky-50 p-3 text-center">
          <div className="text-[15px] font-bold text-sky-800">Garantía válida hasta el {formatDate(until)}</div>
          <div className="text-slate-600">{WARRANTY_DAYS} días desde la entrega, sobre el trabajo realizado.</div>
        </div>

        <Section title="Qué cubre">
          <List items={clauses.covers} mark="✓" tone="text-emerald-600" />
        </Section>

        <Section title="Qué no cubre">
          <List items={clauses.excludes} mark="✗" tone="text-red-600" />
        </Section>

        <Section title="Condiciones">
          <List items={clauses.conditions} mark="•" tone="text-slate-500" />
        </Section>

        <div className="mt-4 flex gap-10">
          <Signature label="Firma del cliente" />
          <Signature label={`Por ${SHOP.name}`} />
        </div>

        <p className="mt-6 text-center text-[11px] text-slate-500">
          Consultas por WhatsApp {SHOP.whatsapp} · {SHOP.instagram} · {SHOP.web}
        </p>
      </Sheet>
    </>
  );
}
