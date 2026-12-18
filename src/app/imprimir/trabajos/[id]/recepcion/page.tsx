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

  // Lo que ve el cliente en su comprobante: solo los datos cargados.
  const couponFields = [
    { label: "Cliente", value: job.client_name },
    { label: "Equipo", value: device },
    { label: "IMEI", value: job.imei },
    { label: "Trabajo a realizar", value: job.description, wide: true },
    { label: "Presupuesto", value: budget },
    { label: "Seña", value: deposit },
  ].filter((f): f is { label: string; value: string; wide?: boolean } => Boolean(f.value));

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

        <div className="mt-3 rounded-lg border border-slate-300 p-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt={SHOP.name} className="h-12 w-12 object-contain" />
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-sky-700">Comprobante para el cliente</div>
                <div className="text-[14px] font-bold">Trabajo N° {job.job_number}</div>
                <div className="text-slate-600">Recibido el {formatDate(job.job_date)}</div>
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
          <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 border-t border-slate-200 pt-2">
            {couponFields.map((f) => (
              <div key={f.label} className={f.wide ? "col-span-2" : undefined}>
                <Field label={f.label} value={<span className="line-clamp-2 whitespace-pre-line">{f.value}</span>} />
              </div>
            ))}
          </div>
        </div>
      </Sheet>

      {/* Versión vertical del comprobante, solo para el PDF (fuera de pantalla). */}
      <div aria-hidden className="no-print pointer-events-none fixed top-0 -left-[10000px]">
        <div
          id="comprobante-cliente"
          className="w-[320px] rounded-xl border border-slate-300 bg-white px-6 py-7 text-[13px] leading-snug text-slate-900"
        >
          <div className="text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt={SHOP.name} className="mx-auto h-20 w-20 object-contain" />
            <div className="mt-2 text-[11px] font-bold uppercase tracking-wide text-sky-700">Comprobante para el cliente</div>
            <div className="mt-1 text-[22px] font-bold">Trabajo N° {job.job_number}</div>
            <div className="text-slate-600">Recibido el {formatDate(job.job_date)}</div>
          </div>
          <div className="mt-4 space-y-2 rounded-lg bg-slate-50 p-3">
            {couponFields.map((f) => (
              <div key={f.label}>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{f.label}</div>
                <div className="whitespace-pre-line font-medium">{f.value}</div>
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-1 text-center text-[12px] text-slate-600">
            <div className="font-medium text-slate-800">Presentá este comprobante para retirar tu equipo.</div>
            <div>Consultas por WhatsApp: {SHOP.whatsapp}</div>
            <div>
              {SHOP.instagram} · {SHOP.web}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
