/**
 * The maths behind the calculus widgets: a small, safe expression parser
 * (no eval, no Function — a hand-written recursive-descent parser over a
 * fixed grammar), symbolic differentiation over that same grammar, adaptive
 * Simpson integration, Riemann sums, and the first-order decay superposition
 * used by the dosing widget. Every widget calls into this module rather than
 * doing its own arithmetic, so the numbers agree with the tests below.
 *
 * Grammar: + - * / ^, unary minus, parentheses, the variable x (or, for
 * the Euler widget's dy/dt = F(t, y), the variables t and y — a caller opts
 * in with `{ variables: ['t', 'y'] }`), the constants pi and e, the functions
 * sin cos tan exp ln log sqrt abs, and implicit multiplication (2x, 2(x+1),
 * x sin(x), (x+1)(x-1)).
 *
 * Real odd roots: x^(1/3) is −2 at x = −8, as on paper, not NaN as
 * Math.pow has it (see realPow). A reader who types a cube root expects the
 * whole curve, and its derivative (1/3)x^(−2/3) is real for x < 0 as well.
 */

// ---- tokenizer -------------------------------------------------------

export class ParseError extends Error {
  constructor(message, pos) {
    super(message)
    this.name = 'ParseError'
    this.pos = pos
  }
}

const FUNCTION_NAMES = ['sqrt', 'sin', 'cos', 'tan', 'exp', 'log', 'abs', 'ln']
// Longest keyword first, so a letter run is matched greedily: "exp(x)" takes
// the whole word 'exp' before 'e' ever gets a chance to claim just one letter.
const KEYWORDS = [...FUNCTION_NAMES, 'pi', 'e', 'x'].sort((a, b) => b.length - a.length)

function tokenize(input) {
  const tokens = []
  const n = input.length
  let i = 0
  while (i < n) {
    const c = input[i]
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i += 1; continue }
    if ((c >= '0' && c <= '9') || c === '.') {
      let j = i
      let sawDigit = false
      let sawDot = false
      while (j < n && ((input[j] >= '0' && input[j] <= '9') || (input[j] === '.' && !sawDot))) {
        if (input[j] === '.') sawDot = true
        else sawDigit = true
        j += 1
      }
      if (!sawDigit) throw new ParseError(`Expected a digit near "${input.slice(i, j + 1) || c}"`, i)
      tokens.push({ type: 'num', value: Number(input.slice(i, j)), pos: i })
      i = j
      continue
    }
    if (/[a-zA-Z]/.test(c)) {
      const match = KEYWORDS.find(kw => input.startsWith(kw, i))
      if (match) {
        tokens.push({ type: 'ident', value: match, pos: i })
        i += match.length
      } else {
        tokens.push({ type: 'ident', value: c, pos: i })
        i += 1
      }
      continue
    }
    if ('+-*/^()'.includes(c)) {
      tokens.push({ type: c, pos: i })
      i += 1
      continue
    }
    throw new ParseError(`Can't use "${c}" in a function`, i)
  }
  tokens.push({ type: 'eof', pos: n })
  return tokens
}

// ---- recursive-descent parser -----------------------------------------
// addsub -> muldiv (('+'|'-') muldiv)*
// muldiv -> unary ( ('*'|'/') unary | <implicit> unary )*
// unary  -> ('-'|'+') unary | pow
// pow    -> primary ('^' unary)?              (right-associative)
// primary -> number | 'x' | 'pi' | 'e' | fn '(' addsub ')' | '(' addsub ')'

function describeToken(tok) {
  if (tok.type === 'eof') return 'the end of the expression'
  if (tok.type === 'num') return String(tok.value)
  if (tok.type === 'ident') return `"${tok.value}"`
  return `"${tok.type}"`
}

export function parseExpression(input, { variables = ['x'] } = {}) {
  const tokens = tokenize(String(input ?? ''))
  let pos = 0
  const peek = () => tokens[pos]
  const advance = () => tokens[pos++]
  const expect = (type) => {
    if (peek().type !== type) {
      throw new ParseError(`Expected "${type}" but found ${describeToken(peek())}`, peek().pos)
    }
    return advance()
  }
  const startsFactor = (tok) => tok.type === 'num' || tok.type === 'ident' || tok.type === '('

  function addsub() {
    let node = muldiv()
    while (peek().type === '+' || peek().type === '-') {
      const op = advance().type
      node = { type: 'bin', op, left: node, right: muldiv() }
    }
    return node
  }

  function muldiv() {
    let node = unary()
    for (;;) {
      const tok = peek()
      if (tok.type === '*' || tok.type === '/') {
        const op = advance().type
        node = { type: 'bin', op, left: node, right: unary() }
      } else if (startsFactor(tok)) {
        node = { type: 'bin', op: '*', left: node, right: unary() }
      } else break
    }
    return node
  }

  function unary() {
    if (peek().type === '-') { advance(); return { type: 'neg', arg: unary() } }
    if (peek().type === '+') { advance(); return unary() }
    return pow()
  }

  function pow() {
    const base = primary()
    if (peek().type === '^') {
      advance()
      return { type: 'pow', base, exp: unary() }
    }
    return base
  }

  function primary() {
    const tok = peek()
    if (tok.type === 'num') { advance(); return { type: 'num', value: tok.value } }
    if (tok.type === '(') {
      advance()
      const node = addsub()
      expect(')')
      return node
    }
    if (tok.type === 'ident') {
      advance()
      const name = tok.value
      if (variables.includes(name)) return name === 'x' ? { type: 'var' } : { type: 'var', name }
      if (name === 'pi') return { type: 'const', name: 'pi' }
      if (name === 'e') return { type: 'const', name: 'e' }
      if (FUNCTION_NAMES.includes(name)) {
        if (peek().type !== '(') {
          throw new ParseError(`"${name}" needs parentheses, like ${name}(x)`, peek().pos)
        }
        advance()
        const arg = addsub()
        expect(')')
        return { type: 'call', fn: name, arg }
      }
      throw new ParseError(`Don't know "${name}" — try ${variables.join(', ')}, pi, e, or sin cos tan exp ln log sqrt abs`, tok.pos)
    }
    throw new ParseError(`Expected a number, ${variables.map((v) => `"${v}"`).join(' or ')}, or a function, but found ${describeToken(tok)}`, tok.pos)
  }

  if (peek().type === 'eof') throw new ParseError('Type an expression, e.g. x^2', 0)
  const ast = addsub()
  if (peek().type !== 'eof') {
    throw new ParseError(`Unexpected ${describeToken(peek())} after the expression`, peek().pos)
  }
  return ast
}

// ---- evaluation ---------------------------------------------------------

/**
 * a^b over the reals. Math.pow gives NaN for a negative base and a
 * fractional exponent, but when the exponent is a fraction p/q with q odd
 * the real root exists: (−8)^(1/3) = −2, (−8)^(2/3) = 4. We recognise such
 * an exponent numerically (q up to 99; 1/3 as a float is 0.333…, and 3 × it
 * is 1 to within rounding) and take sign × |a|^b, the sign being negative
 * exactly when p is odd. An even q (x^(1/2) for x < 0) stays NaN: there is
 * no real square root of a negative number.
 */
export function realPow(a, b) {
  const plain = Math.pow(a, b)
  if (!(a < 0) || Number.isInteger(b) || !Number.isFinite(b)) return plain
  for (let q = 3; q < 100; q += 2) {
    const p = b * q
    const rounded = Math.round(p)
    if (Math.abs(p - rounded) < 1e-9 * Math.max(1, Math.abs(p))) {
      const magnitude = Math.pow(-a, b)
      return Math.abs(rounded) % 2 === 1 ? -magnitude : magnitude
    }
  }
  return plain
}

/**
 * The value of an AST at a point. `scope` is a number (the value of x) or,
 * for several variables, an object such as { t: 1, y: 2 }.
 */
export function evaluate(ast, scope) {
  const x = scope
  switch (ast.type) {
    case 'num': return ast.value
    case 'var': return typeof scope === 'number' ? scope : scope?.[ast.name || 'x']
    case 'const': return ast.name === 'pi' ? Math.PI : Math.E
    case 'neg': return -evaluate(ast.arg, x)
    case 'bin': {
      const l = evaluate(ast.left, x)
      const r = evaluate(ast.right, x)
      if (ast.op === '+') return l + r
      if (ast.op === '-') return l - r
      if (ast.op === '*') return l * r
      if (ast.op === '/') return l / r
      break
    }
    case 'pow': return realPow(evaluate(ast.base, x), evaluate(ast.exp, x))
    case 'call': {
      const v = evaluate(ast.arg, x)
      switch (ast.fn) {
        case 'sin': return Math.sin(v)
        case 'cos': return Math.cos(v)
        case 'tan': return Math.tan(v)
        case 'exp': return Math.exp(v)
        case 'ln': return Math.log(v)
        case 'log': return Math.log(v) / Math.LN10
        case 'sqrt': return Math.sqrt(v)
        case 'abs': return Math.abs(v)
        default: break
      }
      break
    }
    default: break
  }
  throw new Error(`Cannot evaluate node "${ast.type}"`)
}

function dependsOn(ast, name) {
  switch (ast.type) {
    case 'num': case 'const': return false
    case 'var': return (ast.name || 'x') === name
    case 'neg': return dependsOn(ast.arg, name)
    case 'bin': return dependsOn(ast.left, name) || dependsOn(ast.right, name)
    case 'pow': return dependsOn(ast.base, name) || dependsOn(ast.exp, name)
    case 'call': return dependsOn(ast.arg, name)
    default: return false
  }
}

// ---- symbolic differentiation -------------------------------------------

const num = (value) => ({ type: 'num', value })
const add = (a, b) => ({ type: 'bin', op: '+', left: a, right: b })
const sub = (a, b) => ({ type: 'bin', op: '-', left: a, right: b })
const mul = (a, b) => ({ type: 'bin', op: '*', left: a, right: b })
const div = (a, b) => ({ type: 'bin', op: '/', left: a, right: b })
const negate = (a) => ({ type: 'neg', arg: a })
const raise = (base, exp) => ({ type: 'pow', base, exp })
const call = (fn, arg) => ({ type: 'call', fn, arg })

/**
 * d/dx of an AST from parseExpression, as another AST of the same grammar.
 * `wrt` names the variable (x unless a caller says otherwise); any other
 * variable is held constant, as in a partial derivative.
 */
export function differentiate(ast, wrt = 'x') {
  const d = (node) => differentiate(node, wrt)
  switch (ast.type) {
    case 'num': case 'const': return num(0)
    case 'var': return num((ast.name || 'x') === wrt ? 1 : 0)
    case 'neg': return negate(d(ast.arg))
    case 'bin': {
      const { op, left, right } = ast
      const dl = d(left)
      const dr = d(right)
      if (op === '+') return add(dl, dr)
      if (op === '-') return sub(dl, dr)
      if (op === '*') return add(mul(dl, right), mul(left, dr))
      if (op === '/') {
        // The full quotient rule copies the denominator into every term, and
        // repeated differentiation (the Taylor widget's six orders) doubles
        // it each time; the two one-sided cases keep the tree small.
        if (!dependsOn(right, wrt)) return div(dl, right)
        if (!dependsOn(left, wrt)) return negate(div(mul(left, dr), raise(right, num(2))))
        return div(sub(mul(dl, right), mul(left, dr)), raise(right, num(2)))
      }
      break
    }
    case 'pow': {
      const { base, exp } = ast
      const baseHasX = dependsOn(base, wrt)
      const expHasX = dependsOn(exp, wrt)
      if (!expHasX) {
        // Power rule with the chain rule: n * base^(n-1) * base'.
        return mul(mul(exp, raise(base, sub(exp, num(1)))), d(base))
      }
      if (!baseHasX) {
        // base^exp = e^(exp * ln base): base^exp * ln(base) * exp'.
        return mul(raise(base, exp), mul(call('ln', base), d(exp)))
      }
      // Both depend on x: logarithmic differentiation, base^exp * (exp'*ln(base) + exp*base'/base).
      return mul(raise(base, exp), add(mul(d(exp), call('ln', base)), mul(exp, div(d(base), base))))
    }
    case 'call': {
      const u = ast.arg
      const du = d(u)
      switch (ast.fn) {
        case 'sin': return mul(call('cos', u), du)
        case 'cos': return negate(mul(call('sin', u), du))
        case 'tan': return div(du, raise(call('cos', u), num(2)))
        case 'exp': return mul(call('exp', u), du)
        case 'ln': return div(du, u)
        case 'log': return div(du, mul(u, num(Math.LN10)))
        // ½·u^(−½)·u′ rather than u′/(2√u): the same number, but as a power it
        // differentiates again by the power rule instead of the quotient rule,
        // so the sixth derivative is a handful of nodes, not thousands.
        case 'sqrt': return mul(mul(num(0.5), raise(u, num(-0.5))), du)
        case 'abs': return mul(du, div(u, call('abs', u)))
        default: break
      }
      break
    }
    default: break
  }
  throw new Error(`Cannot differentiate node "${ast.type}"`)
}

// ---- simplification ---------------------------------------------------------

/**
 * Constant folding and the identities 0·u = 0, 1·u = u, u + 0 = u, u^1 = u,
 * u^0 = 1. Not a computer-algebra system — just enough that differentiating
 * six times (the Taylor widget) gives a tree that stays small instead of
 * doubling at every product rule, and so evaluates quickly and exactly.
 */
export function simplify(ast) {
  switch (ast.type) {
    case 'num': case 'const': case 'var': return ast
    case 'neg': {
      const a = simplify(ast.arg)
      if (a.type === 'num') return num(-a.value)
      if (a.type === 'neg') return a.arg
      return negate(a)
    }
    case 'call': {
      const a = simplify(ast.arg)
      const folded = a.type === 'num' ? evaluate(call(ast.fn, a), 0) : NaN
      // Only a whole-number result is folded (sin 0 = 0, exp 0 = 1, ln 1 = 0),
      // so ln(2) stays readable as ln(2) rather than 0.6931….
      if (Number.isInteger(folded)) return num(folded)
      return call(ast.fn, a)
    }
    case 'pow': {
      const base = simplify(ast.base)
      const exp = simplify(ast.exp)
      if (exp.type === 'num' && exp.value === 0) return num(1)
      if (exp.type === 'num' && exp.value === 1) return base
      if (base.type === 'num' && base.value === 1) return num(1)
      if (base.type === 'num' && exp.type === 'num') {
        const v = realPow(base.value, exp.value)
        if (Number.isFinite(v)) return num(v)
      }
      // (u^p)^n = u^(p·n) for a whole number n (not in general: (x²)^½ = |x|).
      if (base.type === 'pow' && base.exp.type === 'num' && exp.type === 'num' && Number.isInteger(exp.value)) {
        return simplify(raise(base.base, num(base.exp.value * exp.value)))
      }
      return raise(base, exp)
    }
    case 'bin': {
      const l = simplify(ast.left)
      const r = simplify(ast.right)
      const ln = l.type === 'num' ? l.value : null
      const rn = r.type === 'num' ? r.value : null
      switch (ast.op) {
        case '+':
          if (ln === 0) return r
          if (rn === 0) return l
          if (ln !== null && rn !== null) return num(ln + rn)
          if (r.type === 'neg') return sub(l, r.arg)
          return add(l, r)
        case '-':
          if (rn === 0) return l
          if (ln === 0) return simplify(negate(r))
          if (ln !== null && rn !== null) return num(ln - rn)
          return sub(l, r)
        case '*':
          if (ln === 0 || rn === 0) return num(0)
          if (ln === 1) return r
          if (rn === 1) return l
          if (ln === -1) return simplify(negate(r))
          if (rn === -1) return simplify(negate(l))
          if (ln !== null && rn !== null) return num(ln * rn)
          // Gather numbers to the front: 2·(3·u) → 6·u.
          if (ln !== null && r.type === 'bin' && r.op === '*' && r.left.type === 'num') {
            return simplify(mul(num(ln * r.left.value), r.right))
          }
          if (rn !== null) return simplify(mul(r, l))
          if (l.type === 'neg') return simplify(negate(mul(l.arg, r)))
          if (r.type === 'neg') return simplify(negate(mul(l, r.arg)))
          return mul(l, r)
        case '/':
          if (ln === 0) return num(0)
          if (rn === 1) return l
          if (ln !== null && rn !== null && rn !== 0) return num(ln / rn)
          // c/u^n → c·u^(−n) (and c/x → c·x^(−1)): powers differentiate by the
          // power rule and stay small, where a quotient doubles every time.
          if (ln !== null && r.type === 'pow' && r.exp.type === 'num') {
            return simplify(mul(l, raise(r.base, num(-r.exp.value))))
          }
          if (ln !== null && r.type === 'var') return simplify(mul(l, raise(r, num(-1))))
          return div(l, r)
        default: return { ...ast, left: l, right: r }
      }
    }
    default: return ast
  }
}

/** How many nodes a tree has: a guard against a derivative that would explode. */
export function nodeCount(ast) {
  switch (ast.type) {
    case 'neg': return 1 + nodeCount(ast.arg)
    case 'call': return 1 + nodeCount(ast.arg)
    case 'bin': return 1 + nodeCount(ast.left) + nodeCount(ast.right)
    case 'pow': return 1 + nodeCount(ast.base) + nodeCount(ast.exp)
    default: return 1
  }
}

// ---- printing an expression back ------------------------------------------

function formatNumber(v) {
  if (Number.isInteger(v)) return String(v)
  return String(Number(v.toPrecision(6)))
}

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2 }

/**
 * An AST written back out the way the parser read it, with every implied
 * multiplication shown as "·" and brackets wherever a reader could have
 * guessed differently. `1/2x` is read as (1/2)·x, not 1/(2x); echoing that
 * back beside the input is cheaper than a reader's wrong graph.
 */
export function formatExpression(ast) {
  const prec = (node) => {
    if (node.type === 'bin') return PREC[node.op]
    if (node.type === 'neg') return 3
    if (node.type === 'pow') return 4
    if (node.type === 'num' && node.value < 0) return 3
    return 5
  }
  const wrap = (node, need) => (prec(node) < need ? `(${fmt(node)})` : fmt(node))
  function fmt(node) {
    switch (node.type) {
      case 'num': return node.value < 0 ? `−${formatNumber(-node.value)}` : formatNumber(node.value)
      case 'const': return node.name === 'pi' ? 'π' : 'e'
      case 'var': return node.name || 'x'
      case 'neg': return `−${wrap(node.arg, 3)}`
      case 'call': return `${node.fn}(${fmt(node.arg)})`
      case 'pow': return `${wrap(node.base, 5)}^${wrap(node.exp, 5)}`
      case 'bin': {
        const p = PREC[node.op]
        if (node.op === '+' || node.op === '-') {
          const sym = node.op === '+' ? ' + ' : ' − '
          return `${wrap(node.left, p)}${sym}${wrap(node.right, node.op === '-' ? p + 1 : p)}`
        }
        if (node.op === '*') {
          // A quotient beside a product is exactly where 1/2x misleads, so a
          // division inside a multiplication is always bracketed.
          const side = (c) => (c.type === 'bin' && c.op === '/' ? `(${fmt(c)})` : wrap(c, p))
          return `${side(node.left)}·${side(node.right)}`
        }
        return `${wrap(node.left, p)}/${wrap(node.right, p + 1)}`
      }
      default: return '?'
    }
  }
  return fmt(ast)
}

// ---- compiling, and derivatives at a point ------------------------------------

/**
 * Parses `input` and returns { ast, dast, fn, dfn }: fn and dfn evaluate the
 * function and its symbolic derivative at a number. Throws ParseError on bad
 * input — callers show `.message` inline rather than crashing the widget.
 * `d2fn` and `d3fn` (the second and third derivatives) are built on first
 * use, since most widgets never ask for them.
 */
export function compile(input) {
  const ast = parseExpression(input)
  const dast = simplify(differentiate(ast))
  let d2ast = null
  let d3ast = null
  const d2 = () => {
    if (!d2ast) d2ast = simplify(differentiate(dast))
    return d2ast
  }
  const d3 = () => {
    if (!d3ast) d3ast = simplify(differentiate(d2()))
    return d3ast
  }
  return {
    ast, dast,
    fn: (x) => evaluate(ast, x),
    dfn: (x) => evaluate(dast, x),
    d2fn: (x) => evaluate(d2(), x),
    d3fn: (x) => evaluate(d3(), x),
  }
}

/**
 * [f, f′, f″, …, f⁽ⁿ⁾] as ASTs, each the simplified derivative of the one
 * before. Throws if a tree grows past `maxNodes`, so a pathological typed
 * function fails with a message instead of freezing the page.
 */
export function derivativeChain(ast, order, { wrt = 'x', maxNodes = 200000 } = {}) {
  const chain = [simplify(ast)]
  for (let k = 1; k <= order; k += 1) {
    const next = simplify(differentiate(chain[k - 1], wrt))
    if (nodeCount(next) > maxNodes) throw new Error('That function gets too complicated to differentiate this many times')
    chain.push(next)
  }
  return chain
}

/**
 * The two one-sided difference quotients at x: from the left
 * [f(x) − f(x − h)]/h and from the right [f(x + h) − f(x)]/h. Where f is
 * smooth they agree; at a corner they don't (|x| at 0: −1 and +1); at a
 * vertical tangent they are both huge.
 */
export function oneSidedSlopes(fn, x, h = 1e-6) {
  const f0 = fn(x)
  return { left: (f0 - fn(x - h)) / h, right: (fn(x + h) - f0) / h }
}

/**
 * A central difference, guarded. [f(x+h) − f(x−h)]/2h is only an estimate of
 * f′(x) when f is defined and smooth across [x−h, x+h]; straddle a
 * singularity (1/x at x = 10⁻⁵ with h = 10⁻⁴) and it confidently returns a
 * number of the wrong sign and size. So: NaN whenever a value is not finite,
 * or when the two one-sided quotients disagree badly — a sign the interval
 * holds a pole, a jump or a corner rather than a slope.
 */
export function numericDerivative(fn, x, h = 1e-4) {
  const f0 = fn(x)
  const fp = fn(x + h)
  const fm = fn(x - h)
  if (![f0, fp, fm].every(Number.isFinite)) return NaN
  const left = (f0 - fm) / h
  const right = (fp - f0) / h
  const scale = Math.max(1, Math.abs(left), Math.abs(right))
  if (Math.abs(right - left) > 0.1 * scale) return NaN
  return (fp - fm) / (2 * h)
}

/**
 * f′(a), with a reason when there isn't one. The symbolic derivative is
 * exact wherever it is finite; where it is not (abs(x) at 0 gives 0/0,
 * x^(1/3) at 0 gives 1/0), the one-sided quotients say which kind of
 * "undefined" it is, so the reader sees "corner" or "vertical tangent"
 * instead of NaN or Infinity.
 *
 * The quotients are taken at two step sizes, 10⁻⁶ and 10⁻⁸. A slope that
 * keeps growing as the step shrinks (√x at 0: 10³ then 10⁴) is heading for a
 * vertical tangent; one that stays put but differs left to right (|x| at 0:
 * −1 and +1) is a corner.
 *
 * Returns { kind, value, left, right, label }: kind is 'ok', 'corner',
 * 'cusp', 'vertical' or 'undefined'; left/right are the one-sided slopes.
 */
export function classifyDerivative(fn, dfn, a) {
  const fa = fn(a)
  if (!Number.isFinite(fa)) {
    return { kind: 'undefined', value: NaN, left: NaN, right: NaN, label: 'undefined (f is not defined here)' }
  }
  const value = dfn(a)
  const { left, right } = oneSidedSlopes(fn, a, 1e-6)
  const fine = oneSidedSlopes(fn, a, 1e-8)
  const disagree = (l, r) => Math.abs(l - r) > 0.05 * Math.max(1, Math.abs(l), Math.abs(r))
  if (Number.isFinite(value) && !(Number.isFinite(left) && Number.isFinite(right) && disagree(left, right))) {
    return { kind: 'ok', value, left, right, label: null }
  }
  // Is each side heading off to infinity? (NaN: that side is off the domain.)
  const grows = (coarse, finer) => !Number.isNaN(finer)
    && (!Number.isFinite(finer) || (Math.abs(finer) > 3 * Math.abs(coarse) && Math.abs(finer) > 10))
  const growL = grows(left, fine.left)
  const growR = grows(right, fine.right)
  const offL = Number.isNaN(left)
  const offR = Number.isNaN(right)
  if ((growL || growR) && (growL || offL) && (growR || offR)) {
    if (growL && growR && Math.sign(fine.left) !== Math.sign(fine.right)) {
      return { kind: 'cusp', value: NaN, left, right, label: 'undefined (cusp: vertical tangent)' }
    }
    return { kind: 'vertical', value: NaN, left, right, label: 'undefined (vertical tangent)' }
  }
  if (Number.isFinite(left) && Number.isFinite(right)) {
    if (disagree(left, right)) return { kind: 'corner', value: NaN, left, right, label: 'undefined (corner)' }
    // The formula breaks down but the curve is smooth there (x^2/x at 0):
    // the one-sided quotients agree, and that is the slope.
    return { kind: 'ok', value: (left + right) / 2, left, right, label: null }
  }
  return { kind: 'undefined', value: NaN, left, right, label: 'undefined here' }
}

// ---- Taylor polynomials ---------------------------------------------------------

const factorial = (k) => { let f = 1; for (let i = 2; i <= k; i += 1) f *= i; return f }

/**
 * The Taylor coefficients cₖ = f⁽ᵏ⁾(a)/k! for k = 0 … order, from a chain of
 * symbolic derivatives (derivativeChain) evaluated at a. P(x) is then
 * Σ cₖ (x − a)ᵏ. A non-finite coefficient means f has no expansion about a
 * (ln x or √x at 0); callers check `ok`.
 */
export function taylorCoefficients(chain, a, order = chain.length - 1) {
  const coeffs = []
  for (let k = 0; k <= order; k += 1) coeffs.push(evaluate(chain[k], a) / factorial(k))
  return { coeffs, ok: coeffs.every(Number.isFinite) }
}

/** Σ cₖ (x − a)ᵏ over the first n + 1 coefficients (Horner's rule). */
export function taylorEval(coeffs, a, x, n = coeffs.length - 1) {
  const u = x - a
  let total = 0
  for (let k = n; k >= 0; k -= 1) total = total * u + coeffs[k]
  return total
}

// ---- can this be integrated as it stands? -----------------------------------

/**
 * Checks f on [a, b] before anyone integrates it. Adaptive Simpson, handed
 * 1/x on [−1, 1.1], never samples x = 0 exactly and returns a confident 5.31
 * for an integral that diverges; a reader believes the number. So we look
 * first: every sample finite, and no pole hiding between two samples.
 *
 * Two ways a pole hides: a sign change through a blow-up (1/x), found by
 * bisecting every sign change — a true root makes |f| tiny at the end, a
 * pole makes it enormous; and a spike without a sign change (1/x²), found by
 * zooming in on each tall local peak of |f|.
 *
 * Returns { ok: true } or { ok: false, reason: 'undefined' | 'unbounded', at }.
 * `at` is roughly where the trouble is, for the message.
 */
export function scanIntegrand(fn, a, b, { samples = 2000 } = {}) {
  const lo = Math.min(a, b)
  const hi = Math.max(a, b)
  const xs = []
  const ys = []
  for (let i = 0; i <= samples; i += 1) {
    const x = lo + ((hi - lo) * i) / samples
    const y = fn(x)
    if (Number.isNaN(y)) return { ok: false, reason: 'undefined', at: x }
    if (!Number.isFinite(y)) return { ok: false, reason: 'unbounded', at: x }
    xs.push(x)
    ys.push(y)
  }
  // "Enormous" is relative: a million times the largest value the plain
  // samples saw. A pole found by zooming in reaches 10¹⁵ and beyond; a root
  // shrinks toward 0; a jump (a step function) stays the size it was.
  const maxAbs = Math.max(...ys.map(Math.abs), 1e-300)
  const limit = 1e6 * maxAbs
  // Sign changes: a root, or a pole?
  for (let i = 0; i < samples; i += 1) {
    if (!(ys[i] * ys[i + 1] < 0)) continue
    let l = xs[i]
    let r = xs[i + 1]
    let fl = ys[i]
    for (let k = 0; k < 80; k += 1) {
      const m = (l + r) / 2
      if (m === l || m === r) break
      const fm = fn(m)
      if (!Number.isFinite(fm)) return { ok: false, reason: Number.isNaN(fm) ? 'undefined' : 'unbounded', at: m }
      if (Math.sign(fm) === Math.sign(fl)) { l = m; fl = fm } else r = m
    }
    const edge = Math.max(Math.abs(fn(l)), Math.abs(fn(r)))
    if (!(edge <= limit)) return { ok: false, reason: 'unbounded', at: (l + r) / 2 }
  }
  // Tall peaks of |f|: zoom in (ternary search) and see if they keep growing.
  const abs = ys.map(Math.abs)
  const sorted = [...abs].sort((p, q) => p - q)
  const median = sorted[Math.floor(sorted.length / 2)] || 0
  const peaks = []
  for (let i = 1; i < samples; i += 1) {
    if (abs[i] >= abs[i - 1] && abs[i] >= abs[i + 1] && abs[i] > 10 * median + 1e-12) peaks.push(i)
  }
  peaks.sort((p, q) => abs[q] - abs[p])
  for (const i of peaks.slice(0, 8)) {
    let l = xs[i - 1]
    let r = xs[i + 1]
    for (let k = 0; k < 100; k += 1) {
      const m1 = l + (r - l) / 3
      const m2 = r - (r - l) / 3
      const f1 = Math.abs(fn(m1))
      const f2 = Math.abs(fn(m2))
      if (!Number.isFinite(f1) || !Number.isFinite(f2)) return { ok: false, reason: 'unbounded', at: (m1 + m2) / 2 }
      if (f1 < f2) l = m1
      else r = m2
    }
    if (Math.abs(fn((l + r) / 2)) > limit) return { ok: false, reason: 'unbounded', at: (l + r) / 2 }
  }
  return { ok: true }
}

// ---- a small, fixed set of preset functions, shared by the widgets ------

// `range` is a default x-window that keeps each preset away from a
// singularity (1/x at 0, √x below 0) so a widget's sliders start somewhere
// safe. `window` is the wider stretch a reader may drag the Riemann widget's
// a and b across — for 1/x it runs through 0 on purpose, so the reader can
// walk an integral into a pole and watch the widget refuse to give a number.
export const PRESET_FUNCTIONS = [
  { key: 'x2', label: 'x²', expr: 'x^2', range: [-3, 3] },
  { key: 'x3', label: 'x³', expr: 'x^3', range: [-2, 2] },
  { key: 'sin', label: 'sin x', expr: 'sin(x)', range: [-6.3, 6.3] },
  { key: 'exp', label: 'eˣ', expr: 'exp(x)', range: [-2, 2] },
  { key: 'inv', label: '1/x', expr: '1/x', range: [0.3, 4], window: [-2, 4] },
  { key: 'sqrt', label: '√x', expr: 'sqrt(x)', range: [0, 6] },
  { key: 'abs', label: '|x|', expr: 'abs(x)', range: [-2, 2] },
]

// ---- Riemann sums ---------------------------------------------------------

const RIEMANN_METHODS = ['left', 'right', 'midpoint', 'trapezoid']

/**
 * n panels of a Riemann sum between a and b. Left/right/midpoint panels carry
 * a flat `height` sampled at `sampleX`; trapezoid panels carry the two edge
 * heights `y0`/`y1` a widget draws as a slanted top instead.
 */
export function riemannSum({ fn, a, b, n, method }) {
  if (!RIEMANN_METHODS.includes(method)) throw new Error(`Unknown Riemann method "${method}"`)
  const steps = Math.max(1, Math.round(n))
  const h = (b - a) / steps
  const panels = []
  let sum = 0
  for (let i = 0; i < steps; i += 1) {
    const x0 = a + i * h
    const x1 = x0 + h
    if (method === 'trapezoid') {
      const y0 = fn(x0)
      const y1 = fn(x1)
      sum += ((y0 + y1) / 2) * h
      panels.push({ x0, x1, y0, y1, method })
      continue
    }
    const sampleX = method === 'left' ? x0 : method === 'right' ? x1 : (x0 + x1) / 2
    const height = fn(sampleX)
    sum += height * h
    panels.push({ x0, x1, height, sampleX, method })
  }
  return { sum, panels, h, n: steps }
}

// ---- adaptive Simpson integration -----------------------------------------

function simpsonThird(fn, a, b, fa, fb, fc) {
  return ((b - a) / 6) * (fa + 4 * fc + fb)
}

function adaptiveSimpsonRec(fn, a, b, eps, whole, fa, fb, fc, depth) {
  const c = (a + b) / 2
  const d = (a + c) / 2
  const e = (c + b) / 2
  const fd = fn(d)
  const fe = fn(e)
  const left = simpsonThird(fn, a, c, fa, fc, fd)
  const right = simpsonThird(fn, c, b, fc, fb, fe)
  const sum = left + right
  // A NaN or infinite value never "converges", so without this the
  // recursion would split every interval to full depth: 2³⁰ calls.
  if (!Number.isFinite(sum)) return sum
  if (depth <= 0 || Math.abs(sum - whole) <= 15 * eps) return sum + (sum - whole) / 15
  return (
    adaptiveSimpsonRec(fn, a, c, eps / 2, left, fa, fc, fd, depth - 1) +
    adaptiveSimpsonRec(fn, c, b, eps / 2, right, fc, fb, fe, depth - 1)
  )
}

/**
 * The definite integral of fn from a to b, to a high default precision.
 * NaN (or ±Infinity) when fn is undefined or infinite at a sample — but a
 * finite answer is no proof of convergence: a pole between samples can hide
 * (1/x on [−1, 1.1] gives 5.31). Check with scanIntegrand first.
 */
export function adaptiveSimpson(fn, a, b, eps = 1e-10, maxDepth = 30) {
  if (a === b) return 0
  const flip = a > b
  const lo = flip ? b : a
  const hi = flip ? a : b
  const fa = fn(lo)
  const fb = fn(hi)
  const c = (lo + hi) / 2
  const fc = fn(c)
  const whole = simpsonThird(fn, lo, hi, fa, fb, fc)
  const result = adaptiveSimpsonRec(fn, lo, hi, eps, whole, fa, fb, fc, maxDepth)
  return flip ? -result : result
}

/** The area function A(x) = ∫[a,x] fn — the Fundamental Theorem's A. */
export function areaUnder(fn, a, x) {
  return adaptiveSimpson(fn, a, x)
}

// ---- exponential (first-order) decay, for the dosing widget --------------

export const kFromHalfLife = (halfLife) => Math.LN2 / halfLife
export const halfLifeFromK = (k) => Math.LN2 / k

/** The clock time of each dose, one dosing interval apart, starting at t = 0. */
export function doseTimes({ tau, numDoses }) {
  return Array.from({ length: Math.max(0, Math.round(numDoses)) }, (_, i) => i * tau)
}

/**
 * C(t): each dose already given contributes dose × e^(−k·(t − t_dose)).
 * `dose` here is the concentration bump one dose adds (mg/L) — C₀, not an
 * administered amount in mg — so no volume of distribution is needed; the
 * widget's slider is labelled accordingly.
 */
export function concentrationAt({ dose, k, tau, numDoses, t }) {
  return doseTimes({ tau, numDoses })
    .filter((tn) => tn <= t)
    .reduce((sum, tn) => sum + dose * Math.exp(-k * (t - tn)), 0)
}

/**
 * The area under C(t) from 0 to tEnd — the AUC. Each dose's own contribution
 * integrates in closed form to (dose/k) × (1 − e^(−k·(tEnd − t_dose))), so
 * this is exact, not a numerical estimate (though it agrees with one — see
 * the tests, which cross-check it against adaptiveSimpson).
 */
export function aucUpTo({ dose, k, tau, numDoses, tEnd }) {
  return doseTimes({ tau, numDoses })
    .filter((tn) => tn <= tEnd)
    .reduce((sum, tn) => sum + (dose / k) * (1 - Math.exp(-k * (tEnd - tn))), 0)
}
