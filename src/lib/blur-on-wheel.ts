import type { WheelEvent } from "react";

/**
 * Con el foco en un campo numérico, la rueda del mouse cambia el valor en vez
 * de scrollear: en un formulario o tabla larga eso altera números sin que se
 * note. Sacarle el foco hace que la rueda vuelva a scrollear la página.
 * Uso: <Input type="number" onWheel={blurOnWheel} />
 */
export function blurOnWheel(e: WheelEvent<HTMLInputElement>) {
  e.currentTarget.blur();
}
