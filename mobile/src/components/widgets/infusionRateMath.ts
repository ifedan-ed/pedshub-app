// Infusion rate's own display formatting, ported from the website's
// InfusionRateWidget (InfusionRateWidget.jsx, since deleted): the arithmetic
// itself (rateFromDose, doseFromRate, concentrationOf, clamp, PRESETS, WEIGHT,
// CUSTOM_CONC, RATE) is infusionRateModel.js, the one copy, which the website
// runs too (@/shared/widgets/infusionRateModel). Kept apart from the widget's
// drawing code (which imports react-native, not loadable under plain Node) so
// tests/widgets-infusion-rate.test.cjs can import it directly.
export function fmt(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return Number(value).toFixed(digits);
}
