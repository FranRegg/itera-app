import { describe, expect, it } from "vitest";
import { EMPTY_INTAKE, intakeLines, isIntakeEmpty, normalizeIntake } from "./intake";

describe("normalizeIntake", () => {
  it("descarta valores desconocidos y completa defaults", () => {
    const i = normalizeIntake({
      powersOn: true,
      screen: "destrozada",
      body: "dented",
      failing: ["face_id", "volar", "carga", "carga"],
      accessories: ["funda", "nave"],
      otherAccessories: "  lápiz  ",
      codeInformed: "si",
    });
    expect(i).toEqual({
      ...EMPTY_INTAKE,
      powersOn: true,
      body: "dented",
      failing: ["face_id", "carga"],
      accessories: ["funda"],
      otherAccessories: "lápiz",
    });
  });
  it("basura → vacío", () => {
    expect(normalizeIntake(null)).toEqual(EMPTY_INTAKE);
    expect(isIntakeEmpty(normalizeIntake("x"))).toBe(true);
  });
  it("recorta textos largos", () => {
    expect(normalizeIntake({ conditionNotes: "a".repeat(500) }).conditionNotes).toHaveLength(300);
  });
});

describe("intakeLines", () => {
  it("arma las líneas legibles", () => {
    const lines = intakeLines(
      normalizeIntake({
        powersOn: false,
        screen: "scratched",
        failing: ["face_id", "carga"],
        accessories: ["cargador", "funda"],
        otherAccessories: "lápiz",
        conditionNotes: "Esquina golpeada",
        codeInformed: true,
      }),
    );
    expect(lines).toEqual([
      { label: "Enciende", value: "No" },
      { label: "Pantalla", value: "Rayada" },
      { label: "No funciona", value: "Face ID / Touch ID, Carga" },
      { label: "Accesorios", value: "Cargador, Funda, lápiz" },
      { label: "Observaciones", value: "Esquina golpeada" },
      { label: "Informó código", value: "Sí" },
    ]);
  });
  it("vacío: solo indica que no informó código", () => {
    expect(intakeLines(EMPTY_INTAKE)).toEqual([{ label: "Informó código", value: "No" }]);
  });
});
