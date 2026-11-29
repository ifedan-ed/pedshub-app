/**
 * The arithmetic behind a PICU infusion: a dose in micrograms per kilogram
 * per minute lives on the pump as a rate in millilitres per hour, and the two
 * are joined only by the drug's concentration and the child's weight.
 *
 *   rate (mL/h) = dose (mcg/kg/min) x weight (kg) x 60 (min/h) / concentration (mcg/mL)
 *
 * Inverting it gives the dose a running rate is actually delivering, which is
 * the number a nurse or resident checks a pump against.
 *
 * The default presets are fixed standard concentrations, which is how most
 * PICUs now mix these drugs: the same drug is always the same strength in the
 * bag, whatever the child weighs, so 1 mL/h means one thing on every pump.
 * Norepinephrine and epinephrine come in 4, 16, 32 and 64 mcg/mL tiers (the
 * stronger ones for a larger child or a higher dose, so the fluid volume stays
 * small); milrinone as the 200 mcg/mL premix and nicardipine as the
 * 0.1 mg/mL (100 mcg/mL) premix, both listed in the Harriet Lane Handbook
 * (22nd ed.), which also gives their pediatric ranges used below: milrinone
 * 0.25-0.75 mcg/kg/min (the slider runs to 1), nicardipine 0.5-1 to start,
 * up to 4-5 mcg/kg/min. The two premixed concentrations (dopamine 1.6 mg/mL,
 * dobutamine 1 mg/mL) are the lowest of the prediluted strengths the Harriet
 * Lane Handbook lists for each drug (p.1001 and p.999).
 *
 * The rule of 6 and 0.6 (Berkowitz's Pediatrics, p.557) is kept as a
 * historical preset because the article explains it: epinephrine,
 * norepinephrine and PGE1 mixed 0.6 mg/kg made up to 100 mL; dopamine,
 * dobutamine and lidocaine, 6 mg/kg made up to 100 mL. Mixed that way, 1 mL/h
 * always equals the same dose no matter what the child weighs — 0.1
 * mcg/kg/min for the 0.6 mix, 1 mcg/kg/min for the 6 mix — so `perKg` below
 * scales the concentration with the weight instead of fixing it. The method
 * is error-prone (every child gets a different bag), which is why it is no
 * longer the default.
 *
 * Each preset carries its own dose range, because the drugs live on scales
 * two orders of magnitude apart: a catecholamine at 0.01-2 mcg/kg/min, a
 * dopamine or dobutamine at 1-20.
 *
 * Left out on purpose: dexmedetomidine is dosed in mcg/kg/HOUR, not per
 * minute, and vasopressin in units/kg/min, not micrograms. Either one worked
 * through this per-minute, microgram sum would give a wrong rate (for
 * dexmedetomidine, 60 times too high), so neither is offered here, and the
 * Custom preset warns against using it for them. Milrinone IS a mcg/kg/min
 * drug and is offered as a preset.
 */

export function rateFromDose({ dose, weightKg, concentration }) {
  if (!(dose > 0) || !(weightKg > 0) || !(concentration > 0)) return null
  return (dose * weightKg * 60) / concentration
}

export function doseFromRate({ rate, weightKg, concentration }) {
  if (!(rate > 0) || !(weightKg > 0) || !(concentration > 0)) return null
  return (rate * concentration) / (60 * weightKg)
}

/** The concentration (mcg/mL) a preset gives at this weight: fixed, or scaled by it. */
export function concentrationOf(preset, weightKg) {
  if (preset.perKg) return preset.perKg * weightKg
  return preset.concentration
}

/** Clamp a number into [min, max]. */
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

const CATECHOLAMINE = { min: 0.01, max: 2, step: 0.01, start: 0.1 }
const DOPAMINE_RANGE = { min: 1, max: 20, step: 0.5, start: 5 }

// name, and either a fixed concentration (mcg/mL) or a per-kg multiplier
// that scales with the weight (the historical weight-based mixes); `dose` is
// the range the dose slider covers for that drug and the dose it starts at.
export const PRESETS = [
  { name: 'Norepi / epi 4 mcg/mL', perKg: null, concentration: 4, mix: 'standard', dose: CATECHOLAMINE },
  { name: 'Norepi / epi 16 mcg/mL', perKg: null, concentration: 16, mix: 'standard', dose: CATECHOLAMINE },
  { name: 'Norepi / epi 32 mcg/mL', perKg: null, concentration: 32, mix: 'standard', dose: CATECHOLAMINE },
  { name: 'Norepi / epi 64 mcg/mL', perKg: null, concentration: 64, mix: 'standard', dose: CATECHOLAMINE },
  { name: 'Milrinone 200 mcg/mL', perKg: null, concentration: 200, mix: 'premixed', dose: { min: 0.25, max: 1, step: 0.05, start: 0.5 } },
  { name: 'Nicardipine 100 mcg/mL', perKg: null, concentration: 100, mix: '0.1 mg/mL premixed', dose: { min: 0.5, max: 5, step: 0.1, start: 1 } },
  { name: 'Dopamine premixed', perKg: null, concentration: 1600, mix: '1.6 mg/mL', dose: DOPAMINE_RANGE },
  { name: 'Dobutamine premixed', perKg: null, concentration: 1000, mix: '1 mg/mL', dose: DOPAMINE_RANGE },
  { name: 'Epi / norepi / PGE1 — rule of 0.6 (historical)', perKg: 6, concentration: null, mix: '0.6 mg/kg in 100 mL', dose: CATECHOLAMINE, historical: true },
  { name: 'Dopamine / dobutamine — rule of 6 (historical)', perKg: 60, concentration: null, mix: '6 mg/kg in 100 mL', dose: DOPAMINE_RANGE, historical: true },
  { name: 'Custom', perKg: null, concentration: null, mix: null, dose: { min: 0.01, max: 20, step: 0.01, start: 0.1 } },
]

/** Limits for weight (kg), a custom concentration (mcg/mL) and a pump rate (mL/h). */
export const WEIGHT = { min: 0.4, max: 150, step: 0.1, sliderMax: 100 }
export const CUSTOM_CONC = { min: 0.1, max: 10000, step: 0.1, sliderMin: 1, sliderMax: 4000 }
export const RATE = { min: 0.1, max: 999, step: 0.1, sliderMax: 300 }
