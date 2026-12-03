"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ACCESSORIES,
  BODY_OPTIONS,
  CAMERA_OPTIONS,
  FUNCTIONS,
  SCREEN_OPTIONS,
} from "@/lib/jobs/intake";
import { PART_TYPE_LABELS } from "@/lib/jobs/warranty";
import type { JobSheetForm } from "@/lib/jobs/job-sheet";
import type { JobIntake, PartType } from "@/lib/supabase/types";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

const DEVICE_TYPES = ["iPhone", "iPad", "MacBook", "Samsung", "Motorola", "Xiaomi", "Otro"];


function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4" />
      {label}
    </label>
  );
}

/** Equipo, estado al recibirlo, accesorios, código y repuesto (para las hojas del trabajo). */
export function JobSheetFields({
  value,
  onChange,
  showWarranty,
}: {
  value: JobSheetForm;
  onChange: (v: JobSheetForm) => void;
  /** Editar un trabajo entregado: permite corregir la fecha de garantía. */
  showWarranty: boolean;
}) {
  const [showCode, setShowCode] = useState(false);
  const set = (patch: Partial<JobSheetForm>) => onChange({ ...value, ...patch });
  const setIntake = (patch: Partial<JobIntake>) => set({ intake: { ...value.intake, ...patch } });
  const toggle = (list: string[], item: string, on: boolean) =>
    on ? [...list.filter((x) => x !== item), item] : list.filter((x) => x !== item);
  const i = value.intake;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Equipo y recepción</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="client_phone">Teléfono del cliente</Label>
            <Input id="client_phone" inputMode="tel" value={value.clientPhone} onChange={(e) => set({ clientPhone: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="device_type">Equipo</Label>
            <Input
              id="device_type"
              list="device-types"
              value={value.deviceType}
              onChange={(e) => set({ deviceType: e.target.value })}
              placeholder="iPhone"
            />
            <datalist id="device-types">
              {DEVICE_TYPES.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
          <div className="space-y-2">
            <Label htmlFor="device_model">Modelo</Label>
            <Input id="device_model" value={value.deviceModel} onChange={(e) => set({ deviceModel: e.target.value })} placeholder="13 Pro" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="imei">IMEI</Label>
            <Input id="imei" inputMode="numeric" value={value.imei} onChange={(e) => set({ imei: e.target.value })} placeholder="15 números" />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="powers_on">Enciende</Label>
            <select
              id="powers_on"
              className={selectClass}
              value={i.powersOn === null ? "" : i.powersOn ? "si" : "no"}
              onChange={(e) => setIntake({ powersOn: e.target.value === "" ? null : e.target.value === "si" })}
            >
              <option value="">Sin revisar</option>
              <option value="si">Sí</option>
              <option value="no">No</option>
            </select>
          </div>
          {(
            [
              ["screen", "Pantalla", SCREEN_OPTIONS],
              ["body", "Carcasa", BODY_OPTIONS],
              ["cameras", "Cámaras", CAMERA_OPTIONS],
            ] as const
          ).map(([key, label, options]) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={`intake_${key}`}>{label}</Label>
              <select
                id={`intake_${key}`}
                className={selectClass}
                value={i[key] ?? ""}
                onChange={(e) => setIntake({ [key]: e.target.value || null } as Partial<JobIntake>)}
              >
                <option value="">Sin revisar</option>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>

        <div className="space-y-2">
          <Label>No funciona al recibirlo</Label>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {FUNCTIONS.map((f) => (
              <Check
                key={f.value}
                label={f.label}
                checked={i.failing.includes(f.value)}
                onChange={(on) => setIntake({ failing: toggle(i.failing, f.value, on) })}
              />
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Accesorios que deja</Label>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {ACCESSORIES.map((a) => (
              <Check
                key={a.value}
                label={a.label}
                checked={i.accessories.includes(a.value)}
                onChange={(on) => setIntake({ accessories: toggle(i.accessories, a.value, on) })}
              />
            ))}
            <Input
              value={i.otherAccessories}
              onChange={(e) => setIntake({ otherAccessories: e.target.value })}
              placeholder="Otros"
              className="h-8 w-48"
              aria-label="Otros accesorios"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="condition_notes">Observaciones del estado</Label>
          <Input
            id="condition_notes"
            value={i.conditionNotes}
            onChange={(e) => setIntake({ conditionNotes: e.target.value })}
            placeholder="Ej. esquina superior golpeada, marco rayado"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2 sm:col-span-2">
            <Check
              label="El cliente informó el código de desbloqueo"
              checked={i.codeInformed}
              onChange={(on) => {
                setIntake({ codeInformed: on });
                if (!on) set({ intake: { ...i, codeInformed: false }, unlockCode: "" });
              }}
            />
            {i.codeInformed && (
              <div className="flex items-center gap-2">
                <Input
                  type={showCode ? "text" : "password"}
                  autoComplete="off"
                  value={value.unlockCode}
                  onChange={(e) => set({ unlockCode: e.target.value })}
                  placeholder="Código (no se imprime)"
                  className="w-56"
                  aria-label="Código de desbloqueo"
                />
                <button
                  type="button"
                  onClick={() => setShowCode((v) => !v)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={showCode ? "Ocultar código" : "Mostrar código"}
                >
                  {showCode ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            )}
            <p className="text-xs text-muted-foreground">Nunca se imprime y se borra al marcar el trabajo como entregado.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="part_type">Repuesto</Label>
            <select
              id="part_type"
              className={selectClass}
              value={value.partType ?? ""}
              onChange={(e) => set({ partType: (e.target.value || null) as PartType | null })}
            >
              <option value="">Sin indicar</option>
              {(Object.keys(PART_TYPE_LABELS) as PartType[]).map((p) => (
                <option key={p} value={p}>
                  {PART_TYPE_LABELS[p]}
                </option>
              ))}
            </select>
          </div>
          {showWarranty && (
            <div className="space-y-2">
              <Label htmlFor="warranty_until">Garantía hasta</Label>
              <Input
                id="warranty_until"
                type="date"
                value={value.warrantyUntil ?? ""}
                onChange={(e) => set({ warrantyUntil: e.target.value })}
              />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
