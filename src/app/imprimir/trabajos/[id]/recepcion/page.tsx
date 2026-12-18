import { notFound } from "next/navigation";
import { getJob } from "@/lib/services/jobs";
import { intakeLines, normalizeIntake } from "@/lib/jobs/intake";
import { formatMoney } from "@/lib/finance/format";
import { SHOP } from "@/lib/shop-info";
import { PrintButton } from "@/components/print/print-button";
import { DownloadPdfButton } from "@/components/print/download-pdf-button";
import { Field, formatDate, Section, Sheet, SheetHeader, Signature } from "@/components/print/sheet";

export const metadata = { title: "Recepción de equipo" };

export default async function RecepcionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) notFound();

  const device = [job.device_type, job.device_model].filter(Boolean).join(" ");
  const lines = intakeLines(normalizeIntake(job.intake));
  const deposit =
    Number(job.deposit_amount) > 0 && job.deposit_currency
      ? formatMoney(Number(job.deposit_amount), job.deposit_currency)
      : null;
  const budget = job.agreed_price !== null ? formatMoney(Number(job.agreed_price), job.agreed_price_currency ?? "ARS") : null;

  return (
    <>
      <PrintButton>
        <DownloadPdfButton targetId="comprobante-cliente" filename={`Comprobante trabajo ${job.job_number}.pdf`} />
      </PrintButton>
      <Sheet>
        <SheetHeader title="Recepción de equipo" number={job.job_number} date={formatDate(job.job_date)} />

        <Section title="Cliente y equipo">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1">
            <Field label="Cliente" value={job.client_name} />
            <Field label="Teléfono" value={job.client_phone} />
            <Field label="Equipo" value={device} />
            <Field label="IMEI" value={job.imei} />
          </div>
        </Section>

        <Section title="Falla informada / trabajo a realizar">
          <p className="min-h-10 whitespace-pre-line">{job.description}</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-6">
            <Field label="Presupuesto" value={budget} />
            <Field label="Seña" value={deposit} />
          </div>
        </Section>

        <Section title="Estado del equipo al recibirlo">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1">
            {lines.map((l) => (
              <Field key={l.label} label={l.label} value={l.value} />
            ))}
          </div>
        </Section>

        {job.notes && (
          <Section title="Notas">
            <p className="whitespace-pre-line">{job.notes}</p>
          </Section>
        )}

        <p className="mt-5 text-[11px] text-slate-600">
          El cliente declara que deja el equipo en el estado descripto. {SHOP.name} no se responsabiliza por la pérdida
          de datos: se recomienda hacer una copia de seguridad antes de la reparación.
        </p>

        <div className="mt-2 flex gap-10">
          <Signature label="Firma del cliente" />
          <Signature label="Aclaración" />
        </div>

        <div className="mt-8 flex items-center gap-2 text-[10px] text-slate-400">
          <span>✂</span>
          <div className="flex-1 border-t border-dashed border-slate-400" />
        </div>

        <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-300 p-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt={SHOP.name} className="h-12 w-12 object-contain" />
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-sky-700">Comprobante para el cliente</div>
              <div className="text-[14px] font-bold">Trabajo N° {job.job_number}</div>
              <div className="text-slate-600">
                {formatDate(job.job_date)} · {device || "Equipo"}
              </div>
            </div>
          </div>
          <div className="text-right text-[11px] text-slate-600">
            <div>Presentá este comprobante para retirar tu equipo.</div>
            <div>Consultas por WhatsApp: {SHOP.whatsapp}</div>
            <div>
              {SHOP.instagram} · {SHOP.web}
            </div>
          </div>
        </div>
      </Sheet>

      {/* Versión vertical del comprobante, solo para el PDF (fuera de pantalla). */}
      <div aria-hidden className="no-print pointer-events-none fixed top-0 -left-[10000px]">
        <div
          id="comprobante-cliente"
          className="w-[300px] rounded-xl border border-slate-300 bg-white px-6 py-8 text-center text-[13px] leading-snug text-slate-900"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt={SHOP.name} className="mx-auto h-24 w-24 object-contain" />
          <div className="mt-3 text-[11px] font-bold uppercase tracking-wide text-sky-700">Comprobante para el cliente</div>
          <div className="mt-1 text-[22px] font-bold">Trabajo N° {job.job_number}</div>
          <div className="mt-1 text-slate-600">{formatDate(job.job_date)}</div>
          <div className="mt-0.5 font-medium">{device || "Equipo"}</div>
          <div className="my-4 border-t border-dashed border-slate-300" />
          <div className="space-y-1 text-[12px] text-slate-600">
            <div className="font-medium text-slate-800">Presentá este comprobante para retirar tu equipo.</div>
            <div>Consultas por WhatsApp: {SHOP.whatsapp}</div>
            <div>{SHOP.instagram}</div>
            <div>{SHOP.web}</div>
          </div>
        </div>
      </div>
    </>
  );
}
