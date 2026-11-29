/**
 * One-compartment pharmacokinetics for the dosing widget: repeated IV
 * boluses, a constant IV infusion (which may be stopped), and oral doses
 * absorbed first-order (the Bateman function). All three obey
 *
 *   dC/dt = (input)/V − k·C,
 *
 * and all three are linear, so repeated doses simply add (superposition).
 * Every closed form here — steady-state peak and trough, the accumulation
 * factor, t_max, the AUCs — is checked in pkModel.test.js against a
 * numerical calculation of the same thing, not merely restated.
 *
 * Units as a clinician reads them: dose in mg, V in L, time in hours,
 * concentration in mg/L, clearance CL = k·V in L/h.
 */
import { adaptiveSimpson } from './calculusModel.js'

export const kFromHalfLife = (halfLife) => Math.LN2 / halfLife
export const halfLifeFromK = (k) => Math.LN2 / k

/** 1/(1 − e^(−kτ)): how many times one dose's peak the steady-state peak is. */
export const accumulationFactor = (k, tau) => 1 / (1 - Math.exp(-k * tau))

/** Share of the eventual steady state reached after dosing for time t: 1 − e^(−kt). */
export const fractionOfSteadyState = (k, t) => (t <= 0 ? 0 : 1 - Math.exp(-k * t))

/** The clock times of `count` doses, τ apart from t = 0. */
export function doseTimes(tau, count) {
  return Array.from({ length: Math.max(0, Math.round(count)) }, (_, i) => i * tau)
}

// ---- oral absorption ----------------------------------------------------------

// When kₐ and k are this close, the Bateman formula's (kₐ − k) in the
// denominator is cancelling two nearly equal exponentials: use the limit.
const SAME_RATE = 1e-7

/**
 * The Bateman function: C(t) after one oral dose,
 *   F·D·kₐ / (V(kₐ − k)) · (e^(−kt) − e^(−kₐt)),
 * and, when kₐ = k, its limit F·D·k·t·e^(−kt) / V.
 */
export function batemanAt({ dose, V, k, ka, F = 1, t }) {
  if (t <= 0) return 0
  if (Math.abs(ka - k) <= SAME_RATE * Math.max(k, ka)) return ((F * dose) / V) * k * t * Math.exp(-k * t)
  return ((F * dose * ka) / (V * (ka - k))) * (Math.exp(-k * t) - Math.exp(-ka * t))
}

/**
 * Time of the peak after one oral dose, from C′(t) = 0:
 * t_max = ln(kₐ/k)/(kₐ − k), or 1/k in the kₐ = k limit.
 */
export function timeOfPeak(k, ka) {
  if (Math.abs(ka - k) <= SAME_RATE * Math.max(k, ka)) return 1 / k
  return Math.log(ka / k) / (ka - k)
}

// ---- the concentration curve ----------------------------------------------------

/**
 * The loading dose, given in place of the first dose when `loading` is on.
 * Bolus and oral: maintenance dose × R (= Css,max × V for a bolus), which
 * starts the level at its steady-state peak. Infusion: a bolus of Css × V
 * at t = 0 alongside the infusion, which holds the level at Css throughout.
 */
export function loadingDose(p) {
  if (p.mode === 'infusion') return steadyState(p).avg * p.V
  return p.dose * accumulationFactor(p.k, p.tau)
}

/**
 * C(t) for parameters p:
 *   { mode: 'bolus' | 'infusion' | 'oral', V, k,
 *     dose, tau, count (bolus/oral), ka, F (oral),
 *     rate, infusionHours (infusion), loading (boolean) }.
 * For a bolus the level jumps at a dose time and the dose counts from that
 * instant (t ≥ tᵢ).
 */
export function concentrationAt(p, t) {
  const { mode, V, k } = p
  if (mode === 'infusion') {
    const T = p.infusionHours
    const css = p.rate / (k * V)
    const during = css * (1 - Math.exp(-k * Math.min(t, T)))
    const after = t > T ? Math.exp(-k * (t - T)) : 1
    const bolus = p.loading ? (loadingDose(p) / V) * Math.exp(-k * t) : 0
    return t < 0 ? 0 : during * after + bolus
  }
  const times = doseTimes(p.tau, p.count)
  const first = p.loading ? loadingDose(p) : p.dose
  let total = 0
  for (let i = 0; i < times.length; i += 1) {
    const ti = times[i]
    if (ti > t) break
    const amount = i === 0 ? first : p.dose
    total += mode === 'oral'
      ? batemanAt({ dose: amount, V, k, ka: p.ka, F: p.F, t: t - ti })
      : (amount / V) * Math.exp(-k * (t - ti))
  }
  return total
}

// ---- steady state ------------------------------------------------------------

/**
 * The steady-state level at time s into a dosing interval (0 ≤ s < τ), as
 * the sum of the infinite geometric series of past doses:
 *   bolus: (D/V)·e^(−ks) / (1 − e^(−kτ));
 *   oral:  F·D·kₐ/(V(kₐ − k)) · [e^(−ks)/(1 − e^(−kτ)) − e^(−kₐs)/(1 − e^(−kₐτ))].
 */
export function steadyStateAt(p, s) {
  const { V, k, tau, dose } = p
  if (p.mode === 'oral') {
    let ka = p.ka
    // The same removable 0/0 as the Bateman function; nudging kₐ by one part
    // in a million changes the answer by about as much, far below display.
    if (Math.abs(ka - k) <= 1e-6 * k) ka = k * (1 + 1e-6)
    const coef = ((p.F ?? 1) * dose * ka) / (V * (ka - k))
    return coef * (Math.exp(-k * s) / (1 - Math.exp(-k * tau)) - Math.exp(-ka * s) / (1 - Math.exp(-ka * tau)))
  }
  return ((dose / V) * Math.exp(-k * s)) / (1 - Math.exp(-k * tau))
}

/**
 * Steady-state peak, trough and average.
 * Bolus: Css,max = (D/V)/(1 − e^(−kτ)), Css,min = Css,max·e^(−kτ),
 * Css,avg = D/(CL·τ). Oral: the same average (times F); the peak and trough
 * found on the closed-form steady-state curve. Infusion: Css = R₀/CL for all three.
 */
export function steadyState(p) {
  const CL = p.k * p.V
  if (p.mode === 'infusion') {
    const css = p.rate / CL
    return { max: css, min: css, avg: css }
  }
  // F is the fraction absorbed; an IV dose is all absorbed (F = 1).
  const F = p.mode === 'oral' ? (p.F ?? 1) : 1
  const avg = (F * p.dose) / (CL * p.tau)
  if (p.mode === 'oral') {
    let max = -Infinity
    let min = Infinity
    const steps = 400
    for (let i = 0; i <= steps; i += 1) {
      const c = steadyStateAt(p, (p.tau * i) / steps)
      if (c > max) max = c
      if (c < min) min = c
    }
    return { max, min, avg }
  }
  const max = (p.dose / p.V) / (1 - Math.exp(-p.k * p.tau))
  return { max, min: max * Math.exp(-p.k * p.tau), avg }
}

// ---- areas under the curve -------------------------------------------------------

/** AUC of one dose from 0 to ∞: F·D/CL — Dost's "law of corresponding areas". */
export const singleDoseAuc = (p) => ((p.mode === 'oral' ? (p.F ?? 1) : 1) * p.dose) / (p.k * p.V)

/**
 * AUC over one dosing interval at steady state, found by integrating the
 * steady-state curve numerically — deliberately *not* by quoting F·D/CL, so
 * that the two agreeing is something the reader discovers.
 */
export function steadyIntervalAuc(p) {
  return adaptiveSimpson((s) => steadyStateAt(p, s), 0, p.tau, 1e-10)
}

/**
 * AUC of the actual curve from t0 to t1. A bolus curve jumps at each dose,
 * so the integral is taken piece by piece between dose times, never across
 * a jump (Simpson's rule assumes a smooth integrand).
 */
export function aucBetween(p, t0, t1) {
  const breaks = p.mode === 'infusion'
    ? [p.infusionHours]
    : doseTimes(p.tau, p.count)
  const near = (u, v) => Math.abs(u - v) < 1e-9 * Math.max(1, Math.abs(v))
  const cuts = [t0, ...breaks.filter((b) => b > t0 && b < t1 && !near(b, t0) && !near(b, t1)), t1]
  let total = 0
  for (let i = 0; i < cuts.length - 1; i += 1) {
    // Inside (cutᵢ, cutᵢ₊₁) the curve is smooth; nudge the right end off a
    // dose given exactly there, so that dose's jump is not counted as part
    // of this piece (it belongs to the next one).
    const lo = cuts[i]
    const hi = cuts[i + 1] - (p.mode !== 'infusion' && breaks.some((b) => near(b, cuts[i + 1])) ? 1e-10 * Math.max(1, cuts[i + 1]) : 0)
    total += adaptiveSimpson((t) => concentrationAt(p, t), lo, hi, 1e-9)
  }
  return total
}

// ---- k from two measured levels -----------------------------------------------------

/**
 * Two levels on the straight falling line of a semi-log plot give
 * k = ln(C₁/C₂)/(t₂ − t₁), t½ = ln 2/k, and back-extrapolated C₀ = C₁·e^(k·t₁).
 * Returns { k, halfLife, c0 } or { error } when the levels can't give one.
 */
export function kFromTwoLevels(c1, t1, c2, t2) {
  if (![c1, t1, c2, t2].every(Number.isFinite)) return { error: 'Type a number in all four boxes.' }
  if (c1 <= 0 || c2 <= 0) return { error: 'Levels must be above zero: a logarithm needs a positive number.' }
  if (t2 <= t1) return { error: 'The second level must be taken after the first.' }
  if (c2 >= c1) return { error: 'The second level must be lower than the first for the drug to be falling.' }
  const k = Math.log(c1 / c2) / (t2 - t1)
  return { k, halfLife: Math.LN2 / k, c0: c1 * Math.exp(k * t1) }
}

// ---- sampling for a plot --------------------------------------------------------------

/**
 * [t, C] points for drawing, up to tEnd: several per dosing interval, plus
 * the level just before each dose so a bolus's jump is drawn as a vertical
 * rise from the trough rather than a slanted line through it.
 */
export function curveSamples(p, tEnd, maxPoints = 1600) {
  const events = p.mode === 'infusion'
    ? [0, p.infusionHours, tEnd].filter((t) => t <= tEnd)
    : [...doseTimes(p.tau, p.count).filter((t) => t < tEnd), tEnd]
  const cuts = [...new Set(events)].sort((a, b) => a - b)
  const per = Math.max(6, Math.min(60, Math.floor(maxPoints / Math.max(1, cuts.length - 1))))
  const pts = []
  for (let i = 0; i < cuts.length - 1; i += 1) {
    const lo = cuts[i]
    const hi = cuts[i + 1]
    for (let j = 0; j < per; j += 1) {
      const t = lo + ((hi - lo) * j) / per
      pts.push([t, concentrationAt(p, t)])
    }
    // Just before the next event: the trough, drawn before the jump.
    const before = hi - Math.min(1e-6, (hi - lo) * 1e-6)
    pts.push([before, concentrationAt(p, before)])
  }
  pts.push([tEnd, concentrationAt(p, tEnd)])
  return pts
}
