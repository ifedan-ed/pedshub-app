// Buffer capacity's numbers and fixed data, ported from the website's
// BufferCapacityWidget (BufferCapacityWidget.jsx, since deleted): the same
// BUFFER_PRESETS, PH_RANGE, fractionBase, bufferCapacity and
// maxBufferCapacity. Kept apart from the widget's drawing code (which imports
// react-native and react-native-svg, neither loadable under plain Node) so
// tests/widgets-buffer-capacity.test.cjs can import it directly.
export const BUFFER_PRESETS = [
  { key: "bicarb", label: "Bicarbonate 6.1", pKa: 6.1 },
  { key: "phosphate", label: "Phosphate 6.8", pKa: 6.8 },
  { key: "acetic", label: "Acetic acid 4.76", pKa: 4.76 },
];
export const PH_RANGE: [number, number] = [2, 12];

/** Fraction in the base (deprotonated) form: 1/(1 + 10^(pKa − pH)). */
export const fractionBase = (pH: number, pKa: number) => 1 / (1 + 10 ** (pKa - pH));

/** β = 2.303·C·Kₐ[H⁺]/(Kₐ + [H⁺])², in the units of C per pH unit. */
export function bufferCapacity(pH: number, pKa: number, C: number): number {
  const H = 10 ** -pH;
  const Ka = 10 ** -pKa;
  return Math.LN10 * C * Ka * H / (Ka + H) ** 2;
}

/** The largest β any pH gives: at pH = pKa, 2.303·C/4 ≈ 0.576·C. */
export const maxBufferCapacity = (C: number) => (Math.LN10 * C) / 4;
