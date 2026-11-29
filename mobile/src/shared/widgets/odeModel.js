/**
 * dy/dt = F(t, y), solved three ways for the Euler widget:
 *
 * - Euler's method, the one the reader watches: step by the tangent line,
 *   y(t + Δt) ≈ y(t) + F(t, y)·Δt — the linear approximation of Calculus 1,
 *   repeated. Its error at a fixed end time is proportional to Δt.
 * - Classical fourth-order Runge–Kutta, as a numerical reference when an
 *   equation has no closed form (Michaelis–Menten, or a typed F).
 * - The exact solution, where the preset has one.
 *
 * F comes from calculusModel's parser with the variables t and y — never
 * eval — so a typed equation is as safe as a typed f(x).
 */
import { parseExpression, evaluate } from './calculusModel.js'

/** A callable F(t, y) from typed text; throws ParseError like compile(). */
export function compileRate(text) {
  const ast = parseExpression(text, { variables: ['t', 'y'] })
  return (t, y) => evaluate(ast, { t, y })
}

// Beyond this the numbers mean nothing on the plot and soon overflow; the
// widget stops the polyline and says the steps blew up.
const BLOW_UP = 1e8

/**
 * Euler's method from (0, y0) to T in steps of dt (the last step shortened to
 * land exactly on T). Returns { points, blewUp, at }: `points` stop at the
 * last sane value if the steps diverge.
 */
export function eulerSolve(F, y0, T, dt) {
  const points = [[0, y0]]
  let t = 0
  let y = y0
  const steps = Math.ceil(T / dt - 1e-9)
  for (let i = 0; i < steps; i += 1) {
    const h = Math.min(dt, T - t)
    const slope = F(t, y)
    const next = y + h * slope
    t = i === steps - 1 ? T : t + h
    if (!Number.isFinite(next) || Math.abs(next) > BLOW_UP) return { points, blewUp: true, at: t }
    y = next
    points.push([t, y])
  }
  return { points, blewUp: false, at: null }
}

/** Classical RK4 on the same grid rules as eulerSolve. */
export function rk4Solve(F, y0, T, dt) {
  const points = [[0, y0]]
  let t = 0
  let y = y0
  const steps = Math.ceil(T / dt - 1e-9)
  for (let i = 0; i < steps; i += 1) {
    const h = Math.min(dt, T - t)
    const k1 = F(t, y)
    const k2 = F(t + h / 2, y + (h / 2) * k1)
    const k3 = F(t + h / 2, y + (h / 2) * k2)
    const k4 = F(t + h, y + h * k3)
    const next = y + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4)
    t = i === steps - 1 ? T : t + h
    if (!Number.isFinite(next) || Math.abs(next) > BLOW_UP) return { points, blewUp: true, at: t }
    y = next
    points.push([t, y])
  }
  return { points, blewUp: false, at: null }
}

const num = (v) => String(Number(v.toPrecision(4)))

/**
 * The preset equations. `expr(p)` writes F with the parameters filled in, so
 * the text box shows the very equation being solved; `exact(p, y0)` is the
 * closed-form solution where there is one.
 */
export const ODE_PRESETS = [
  {
    key: 'decay', label: 'Decay −k·y', y0: 10, T: 10,
    params: [{ key: 'k', label: 'k', min: 0.1, max: 3, step: 0.1, value: 0.5 }],
    expr: (p) => `-${num(p.k)}*y`,
    exact: (p, y0) => (t) => y0 * Math.exp(-p.k * t),
  },
  {
    key: 'inout', label: 'Input − output a − k·y', y0: 0, T: 12,
    params: [
      { key: 'a', label: 'a (input)', min: 0, max: 10, step: 0.5, value: 2 },
      { key: 'k', label: 'k', min: 0.1, max: 2, step: 0.05, value: 0.5 },
    ],
    expr: (p) => `${num(p.a)} - ${num(p.k)}*y`,
    // y = a/k + (y₀ − a/k)e^(−kt): the exponential approach to steady state.
    exact: (p, y0) => (t) => p.a / p.k + (y0 - p.a / p.k) * Math.exp(-p.k * t),
  },
  {
    key: 'logistic', label: 'Logistic r·y(1 − y/K)', y0: 0.5, T: 12,
    params: [
      { key: 'r', label: 'r', min: 0.1, max: 3, step: 0.1, value: 1 },
      { key: 'K', label: 'K', min: 1, max: 20, step: 0.5, value: 10 },
    ],
    expr: (p) => `${num(p.r)}*y*(1 - y/${num(p.K)})`,
    // y = K / (1 + ((K − y₀)/y₀)·e^(−rt)); y₀ = 0 stays at 0.
    exact: (p, y0) => (t) => (y0 === 0 ? 0 : p.K / (1 + ((p.K - y0) / y0) * Math.exp(-p.r * t))),
  },
  {
    key: 'mm', label: 'Michaelis–Menten', y0: 10, T: 10,
    params: [
      { key: 'Vmax', label: 'Vmax', min: 0.5, max: 5, step: 0.1, value: 2 },
      { key: 'Km', label: 'Km', min: 0.1, max: 10, step: 0.1, value: 2 },
    ],
    expr: (p) => `-${num(p.Vmax)}*y/(${num(p.Km)} + y)`,
    exact: null,
  },
  {
    key: 'ty', label: 't − y', y0: 1, T: 5,
    params: [],
    expr: () => 't - y',
    // Linear: y = t − 1 + (y₀ + 1)e^(−t).
    exact: (_p, y0) => (t) => t - 1 + (y0 + 1) * Math.exp(-t),
  },
]

export const defaultParams = (preset) => Object.fromEntries(preset.params.map((q) => [q.key, q.value]))
