// The session calculator's arithmetic: the website's calculate()
// (frontend/src/utils/calculator.js), so both give the same answer. Numbers,
// brackets, + − × ÷ and ^ only: no eval, names, calls or property access.
export function calculate(expression: string): number {
  const source = expression.replace(/\s/g, "").replaceAll("×", "*").replaceAll("÷", "/").replaceAll("−", "-");
  if (!source || source.length > 300) throw new Error("Enter an arithmetic expression (up to 300 characters).");
  const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+\-*/^]/g) || [];
  if (tokens.join("") !== source) throw new Error("Use numbers, parentheses and arithmetic operators only.");
  let index = 0;
  const precedence: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
  function parse(minimum = 0): number {
    const token = tokens[index++];
    let value: number;
    if (token === "+" || token === "-") value = (token === "-" ? -1 : 1) * parse(3);
    else if (token === "(") {
      value = parse();
      if (tokens[index++] !== ")") throw new Error("Check the parentheses.");
    } else {
      if (token === undefined || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) throw new Error("Expected a number.");
      value = Number(token);
    }
    while (precedence[tokens[index]] >= minimum) {
      const operator = tokens[index++];
      const right = parse(precedence[operator] + (operator === "^" ? 0 : 1));
      if (operator === "+") value += right;
      if (operator === "-") value -= right;
      if (operator === "*") value *= right;
      if (operator === "/") {
        if (right === 0) throw new Error("Cannot divide by zero.");
        value /= right;
      }
      if (operator === "^") value **= right;
      if (!Number.isFinite(value)) throw new Error("Result is outside the supported range.");
    }
    if (!Number.isFinite(value)) throw new Error("Result is outside the supported range.");
    return value;
  }
  const result = parse();
  if (index !== tokens.length) throw new Error("Check the expression.");
  return Object.is(result, -0) ? 0 : result;
}

/** A result as the website shows it (QuizTools.jsx): up to 12 significant
 * figures, no grouping, never in exponent form. */
export function showResult(value: number): string {
  return value.toLocaleString("en-US", { useGrouping: false, maximumSignificantDigits: 12 });
}
