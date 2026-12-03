import { describe, expect, it } from "vitest";
import { EMPTY_SHEET, validateJobSheet } from "./job-sheet";

describe("validateJobSheet", () => {
  it("vacío es válido y guarda nulls", () => {
    const r = validateJobSheet(EMPTY_SHEET);
    expect(r).toEqual({
      ok: true,
      sheet: {
        client_phone: null,
        device_type: null,
        device_model: null,
        imei: null,
        part_type: null,
        intake: null,
        unlock_code: null,
      },
    });
  });
  it("normaliza datos y recepción", () => {
    const r = validateJobSheet({
      ...EMPTY_SHEET,
      clientPhone: " 341 555-1234 ",
      deviceType: "iPhone",
      deviceModel: "13 Pro",
      imei: "35 123456 789012 3",
      partType: "alternative",
      intake: { powersOn: true, failing: ["carga"], codeInformed: true },
      unlockCode: " 1234 ",
    });
    expect(r.ok && r.sheet).toMatchObject({
      client_phone: "341 555-1234",
      device_type: "iPhone",
      device_model: "13 Pro",
      imei: "351234567890123",
      part_type: "alternative",
      intake: { powersOn: true, failing: ["carga"], codeInformed: true },
      unlock_code: "1234",
    });
  });
  it("IMEI tiene que tener 15 números", () => {
    expect(validateJobSheet({ ...EMPTY_SHEET, imei: "1234" })).toEqual({
      ok: false,
      errors: ["El IMEI tiene 15 números."],
    });
  });
  it("repuesto inválido → null; garantía manual solo si es fecha", () => {
    const r = validateJobSheet({ ...EMPTY_SHEET, partType: "trucho" as never, warrantyUntil: "2027-02-01" });
    expect(r.ok && r.sheet.part_type).toBeNull();
    expect(r.ok && r.sheet.warranty_until).toBe("2027-02-01");
    expect(validateJobSheet({ ...EMPTY_SHEET, warrantyUntil: "mañana" }).ok).toBe(false);
  });
  it("el código solo se guarda si informó el código", () => {
    const r = validateJobSheet({ ...EMPTY_SHEET, unlockCode: "1234", intake: { codeInformed: false } });
    expect(r.ok && r.sheet.unlock_code).toBeNull();
  });
});
