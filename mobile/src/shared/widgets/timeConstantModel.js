/**
 * One lung unit, one breath, two time constants.
 *
 * The lung is a single balloon (compliance C) filled through one straw
 * (resistance R). Inspiration is pressure controlled: the airway is held
 * `drivingPressure` above PEEP for the inspiratory time, so the volume closes
 * on C × ΔP along an exponential with τ_I = R_I × C. Expiration is passive:
 * the airway returns to PEEP and the balloon empties on its own recoil along
 * an exponential with τ_E = R_E × C.
 *
 * Exact exponentials rather than a numerical step: the article states the
 * 63/86/95% figures, and the widget has to show those numbers, not something
 * near them.
 *
 * Units in, as a clinician reads them off a ventilator: C in mL/cm H2O,
 * R in cm H2O/L/s, rate in breaths/min, T_I in seconds. Volumes out in mL.
 */
export const DRIVING_PRESSURE = 15 // cm H2O above PEEP

export function breathModel({ C, Ri, Re, rate, Ti, drivingPressure = DRIVING_PRESSURE, breaths = 4,
  mode = 'pc', Vt = 150 }) {
  if (mode === 'vc') return volumeControlModel({ C, Ri, Re, rate, Ti, Vt, breaths })
  const cycle = 60 / rate
  // The inspiratory time can never eat the whole cycle: something has to be
  // left for the breath out, however short.
  const ti = Math.min(Ti, Math.max(0.1, cycle - 0.1))
  const te = cycle - ti
  const cL = C / 1000                       // L/cm H2O
  const tauI = Ri * cL                      // s
  const tauE = Re * cL                      // s
  const full = C * drivingPressure          // mL: the breath if time were unlimited
  const a = Math.exp(-ti / tauI)            // share of the gap still open when inspiration ends
  const b = Math.exp(-te / tauE)            // share of the breath still inside when expiration ends

  // After many breaths the start of each one settles where the last one
  // left off: V_ee = b × (full × (1 − a) + a × V_ee).
  const trapped = (b * full * (1 - a)) / (1 - a * b)
  const endInspiration = full + (trapped - full) * a
  const tidal = endInspiration - trapped

  // The first few breaths from an empty lung, so a reader watches gas stack
  // up breath by breath rather than being shown only where it ends.
  const points = []
  const steps = 60
  let v0 = 0
  let t0 = 0
  for (let n = 0; n < breaths; n += 1) {
    for (let k = 0; k <= steps; k += 1) {
      const t = (ti * k) / steps
      points.push({ t: t0 + t, v: full + (v0 - full) * Math.exp(-t / tauI), phase: 'in' })
    }
    const vEi = full + (v0 - full) * a
    for (let k = 1; k <= steps; k += 1) {
      const t = (te * k) / steps
      points.push({ t: t0 + ti + t, v: vEi * Math.exp(-t / tauE), phase: 'out' })
    }
    v0 = vEi * b
    t0 += cycle
  }

  return {
    mode: 'pc', ti, te, cycle, tauI, tauE, full, trapped, tidal, endInspiration, points,
    // The pressure the trapped gas leaves in the alveoli at end-expiration.
    autoPeep: trapped / C,             // cm H2O
    plateau: endInspiration / C,       // cm H2O above PEEP at end-inspiration
    inspiredShare: 1 - a,          // of the gap between start and C × ΔP
    expiredShare: 1 - b,           // of the gas above PEEP
    teInTauE: te / tauE,
    tiInTauI: ti / tauI,
  }
}

/**
 * Volume control: the set tidal volume goes in at a constant flow whatever the
 * lung already holds, so trapped gas does not shrink the breath, it raises the
 * pressure at the end of it. Expiration is the same passive exponential.
 *
 * After many breaths the end-expiratory volume settles where
 * V_ee = b × (V_ee + Vt), so V_ee = b × Vt ÷ (1 − b).
 */
export function volumeControlModel({ C, Ri, Re, rate, Ti, Vt, breaths = 4 }) {
  const cycle = 60 / rate
  const ti = Math.min(Ti, Math.max(0.1, cycle - 0.1))
  const te = cycle - ti
  const cL = C / 1000
  const tauI = Ri * cL
  const tauE = Re * cL
  const b = Math.exp(-te / tauE)
  const trapped = (b * Vt) / (1 - b)
  const endInspiration = trapped + Vt

  const points = []
  const steps = 60
  let v0 = 0
  let t0 = 0
  for (let n = 0; n < breaths; n += 1) {
    for (let k = 0; k <= steps; k += 1) {
      const t = (ti * k) / steps
      points.push({ t: t0 + t, v: v0 + (Vt * t) / ti, phase: 'in' })
    }
    const vEi = v0 + Vt
    for (let k = 1; k <= steps; k += 1) {
      const t = (te * k) / steps
      points.push({ t: t0 + ti + t, v: vEi * Math.exp(-t / tauE), phase: 'out' })
    }
    v0 = vEi * b
    t0 += cycle
  }

  return {
    mode: 'vc', ti, te, cycle, tauI, tauE, full: Vt, trapped, tidal: Vt, endInspiration, points,
    autoPeep: trapped / C,
    plateau: endInspiration / C,       // cm H2O above PEEP: rises as gas is trapped
    inspiredShare: 1,                  // the machine pushes the whole volume in
    expiredShare: 1 - b,
    teInTauE: te / tauE,
    tiInTauI: ti / tauI,
  }
}

/** Share of the way to the new volume after n time constants: 1 − e^(−n). */
export const shareAfter = (n) => 1 - Math.exp(-n)
