/**
 * The expression language of the lab's slider models (lab/models.json,
 * "how_to_evaluate"): numbers, names, + - * /, brackets and the functions
 * exp, min, max and pow; a condition ("when", "valid_when") is one
 * comparison of two such expressions.
 *
 * Why a parser rather than hand-written TypeScript for each model: the
 * equations are data owned by the content workspace and checked there by
 * lab/build.py. Reading the same strings here means a model has one
 * definition, and the worked checks in the same file test this port against
 * build.py's own arithmetic. Nothing is ever passed to eval or Function.
 *
 * Python's arithmetic is followed where JavaScript's differs: dividing by
 * zero is an error (Python raises), not Infinity, and a result that is not a
 * finite number is an error rather than a NaN that would print as "NaN%".
 */

export type Env = Readonly<Record<string, number>>
export type NumberFn = (env: Env) => number
export type ConditionFn = (env: Env) => boolean

const FUNCTIONS: Readonly<Record<string, { arity: [number, number]; fn: (...a: number[]) => number }>> = {
  exp: { arity: [1, 1], fn: Math.exp },
  pow: { arity: [2, 2], fn: Math.pow },
  min: { arity: [1, Infinity], fn: Math.min },
  max: { arity: [1, Infinity], fn: Math.max },
}
const COMPARE: Readonly<Record<string, (a: number, b: number) => boolean>> = {
  '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b,
  '==': (a, b) => a === b, '!=': (a, b) => a !== b,
}

type Token = { kind: 'num'; value: number } | { kind: 'name'; value: string } | { kind: 'op'; value: string }

function tokenize(src: string): Token[] {
  const out: Token[] = []
  const re = /\s*(?:(\d+(?:\.\d*)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_]\w*)|(<=|>=|==|!=|[-+*/(),<>]))/y
  let i = 0
  while (i < src.length) {
    if (/^\s*$/.test(src.slice(i))) break
    re.lastIndex = i
    const m = re.exec(src)
    if (!m) throw new Error(`cannot read ${JSON.stringify(src.slice(i))} in ${JSON.stringify(src)}`)
    if (m[1] !== undefined) out.push({ kind: 'num', value: Number(m[1]) })
    else if (m[2] !== undefined) out.push({ kind: 'name', value: m[2] })
    else out.push({ kind: 'op', value: m[3] })
    i = re.lastIndex
  }
  return out
}

function finite(x: number, what: string): number {
  if (!Number.isFinite(x)) throw new Error(`${what} is not a finite number`)
  return x
}

/** Recursive descent over the tokens; each rule returns a closure over env. */
class Parser {
  private i = 0
  readonly names = new Set<string>()
  constructor(private readonly toks: Token[], private readonly src: string) {}

  private peek(): Token | undefined { return this.toks[this.i] }
  private isOp(v: string): boolean { const t = this.peek(); return !!t && t.kind === 'op' && t.value === v }
  private expect(v: string): void {
    if (!this.isOp(v)) throw new Error(`expected ${JSON.stringify(v)} in ${JSON.stringify(this.src)}`)
    this.i++
  }
  end(): void {
    if (this.i < this.toks.length) throw new Error(`unexpected ${JSON.stringify(this.toks[this.i].value)} in ${JSON.stringify(this.src)}`)
  }

  comparison(): { op: string | null; left: NumberFn; right: NumberFn | null } {
    const left = this.additive()
    const t = this.peek()
    if (t && t.kind === 'op' && t.value in COMPARE) {
      this.i++
      return { op: t.value, left, right: this.additive() }
    }
    return { op: null, left, right: null }
  }

  additive(): NumberFn {
    let left = this.term()
    while (this.isOp('+') || this.isOp('-')) {
      const op = (this.toks[this.i++] as { value: string }).value
      const a = left, b = this.term()
      left = op === '+' ? env => a(env) + b(env) : env => a(env) - b(env)
    }
    return left
  }

  term(): NumberFn {
    let left = this.unary()
    while (this.isOp('*') || this.isOp('/')) {
      const op = (this.toks[this.i++] as { value: string }).value
      const a = left, b = this.unary()
      const src = this.src
      left = op === '*' ? env => a(env) * b(env) : env => {
        const d = b(env)
        if (d === 0) throw new Error(`division by zero in ${JSON.stringify(src)}`)
        return a(env) / d
      }
    }
    return left
  }

  unary(): NumberFn {
    if (this.isOp('-')) { this.i++; const a = this.unary(); return env => -a(env) }
    if (this.isOp('+')) { this.i++; return this.unary() }
    return this.primary()
  }

  primary(): NumberFn {
    const t = this.peek()
    if (!t) throw new Error(`unexpected end of ${JSON.stringify(this.src)}`)
    this.i++
    if (t.kind === 'num') { const v = t.value; return () => v }
    if (t.kind === 'op') {
      if (t.value !== '(') throw new Error(`unexpected ${JSON.stringify(t.value)} in ${JSON.stringify(this.src)}`)
      const inner = this.additive()
      this.expect(')')
      return inner
    }
    const name = t.value
    if (this.isOp('(')) {
      const spec = FUNCTIONS[name]
      if (!spec) throw new Error(`unknown function ${name} in ${JSON.stringify(this.src)}`)
      this.i++
      const args: NumberFn[] = [this.additive()]
      while (this.isOp(',')) { this.i++; args.push(this.additive()) }
      this.expect(')')
      if (args.length < spec.arity[0] || args.length > spec.arity[1]) throw new Error(`${name} takes ${spec.arity[0]} argument(s) in ${JSON.stringify(this.src)}`)
      return env => spec.fn(...args.map(a => a(env)))
    }
    if (name in FUNCTIONS) throw new Error(`${name} is a function in ${JSON.stringify(this.src)}`)
    this.names.add(name)
    return env => {
      const v = env[name]
      if (typeof v !== 'number') throw new Error(`${name} is not defined`)
      return v
    }
  }
}

/** An expression and the names it reads. */
export interface Compiled<F> { fn: F; names: ReadonlySet<string> }

/** Compile an arithmetic expression; evaluating it throws on a non-finite result. */
export function compileExpr(src: string): Compiled<NumberFn> {
  const p = new Parser(tokenize(src), src)
  const c = p.comparison()
  p.end()
  if (c.op) throw new Error(`a comparison where a number is wanted: ${JSON.stringify(src)}`)
  const fn = c.left
  return { fn: env => finite(fn(env), JSON.stringify(src)), names: p.names }
}

/** Compile a condition: exactly one comparison. */
export function compileCondition(src: string): Compiled<ConditionFn> {
  const p = new Parser(tokenize(src), src)
  const c = p.comparison()
  p.end()
  if (!c.op || !c.right) throw new Error(`a condition needs a comparison: ${JSON.stringify(src)}`)
  const cmp = COMPARE[c.op], left = c.left, right = c.right
  return { fn: env => cmp(finite(left(env), src), finite(right(env), src)), names: p.names }
}
