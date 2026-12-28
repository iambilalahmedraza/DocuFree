import type { Matrix } from "./spreadsheet";

export function columnLabel(index: number) {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
function address(value: string) {
  const match = /^\$?([A-Z]+)\$?([1-9]\d*)$/i.exec(value);
  if (!match) throw new Error("#REF!");
  const c =
    [...match[1].toUpperCase()].reduce(
      (n, ch) => n * 26 + ch.charCodeAt(0) - 64,
      0,
    ) - 1;
  const r = Number(match[2]) - 1;
  if (r >= 500 || c >= 50) throw new Error("#REF!");
  return [r, c];
}

// Deliberately small expression parser. Never evaluates JavaScript or calls external services.
export function calculateCell(
  matrix: Matrix,
  row: number,
  col: number,
  stack = new Set<string>(),
  budget = { remaining: 50000 },
  cache?: Map<string, string>,
): string {
  const raw = matrix[row]?.[col] || "";
  if (!raw.startsWith("=")) return raw;
  if (--budget.remaining < 0) return "#LIMIT!";
  const key = `${row}:${col}`;
  if (cache?.has(key)) return cache.get(key)!;
  if (stack.has(key) || stack.size >= 100) return "#CYCLE!";
  const next = new Set(stack).add(key);
  try {
    const input = raw.slice(1).toUpperCase().replace(/\s/g, "");
    const tokens =
      input.match(/\$?[A-Z]+\$?\d+|[A-Z]+|\d*\.\d+|\d+\.?\d*|[()+*/,:-]/g) ||
      [];
    if (tokens.join("") !== input || !tokens.length || tokens.length > 500)
      throw new Error("#UNSUPPORTED!");
    let pos = 0;
    const take = () => tokens[pos++];
    const expect = (char: string) => {
      if (take() !== char) throw new Error("#ERROR!");
    };
    function numberAt(ref: string) {
      const [r, c] = address(ref);
      const result = calculateCell(matrix, r, c, next, budget, cache);
      if (result.startsWith("#")) throw new Error(result);
      if (!result.trim()) return null;
      const number = Number(result);
      return Number.isFinite(number) ? number : null;
    }
    function atom(): number {
      const token = take();
      if (!token) throw new Error("#ERROR!");
      if (token === "-" || token === "+")
        return (token === "-" ? -1 : 1) * atom();
      if (token === "(") {
        const n = expr();
        expect(")");
        return n;
      }
      if (/^\d|^\./.test(token)) return Number(token);
      if (/^\$?[A-Z]+\$?\d+$/.test(token)) return numberAt(token) ?? 0;
      if (["SUM", "AVERAGE", "MIN", "MAX", "COUNT"].includes(token)) {
        expect("(");
        const values: number[] = [];
        do {
          if (pos > 0 && tokens[pos] === ",") pos++;
          const start = tokens[pos];
          if (
            /^\$?[A-Z]+\$?\d+$/.test(start || "") &&
            tokens[pos + 1] === ":"
          ) {
            pos += 2;
            const [r1, c1] = address(start),
              [r2, c2] = address(take());
            for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++)
              for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
                const n = numberAt(`${columnLabel(c)}${r + 1}`);
                if (n !== null) values.push(n);
              }
          } else if (
            /^\$?[A-Z]+\$?\d+$/.test(start || "") &&
            [",", ")"].includes(tokens[pos + 1])
          ) {
            pos++;
            const n = numberAt(start);
            if (n !== null) values.push(n);
          } else values.push(expr());
        } while (tokens[pos] === ",");
        expect(")");
        const total = values.reduce((sum, n) => sum + n, 0);
        if (token === "SUM") return total;
        if (token === "COUNT") return values.length;
        if (token === "AVERAGE") {
          if (!values.length) throw new Error("#DIV/0!");
          return total / values.length;
        }
        if (token === "MIN") return values.length ? Math.min(...values) : 0;
        return values.length ? Math.max(...values) : 0;
      }
      throw new Error("#UNSUPPORTED!");
    }
    function term(): number {
      let n = atom();
      while (tokens[pos] === "*" || tokens[pos] === "/") {
        const op = take(),
          right = atom();
        if (op === "/" && right === 0) throw new Error("#DIV/0!");
        n = op === "*" ? n * right : n / right;
      }
      return n;
    }
    function expr(): number {
      let n = term();
      while (tokens[pos] === "+" || tokens[pos] === "-") {
        const op = take(),
          right = term();
        n = op === "+" ? n + right : n - right;
      }
      return n;
    }
    const n = expr();
    if (pos !== tokens.length || !Number.isFinite(n))
      throw new Error("#ERROR!");
    const result = String(Number(n.toPrecision(12)));
    cache?.set(key, result);
    return result;
  } catch (error) {
    return error instanceof Error && error.message.startsWith("#")
      ? error.message
      : "#ERROR!";
  }
}

// Shared work budget and successful-result memoization keep large formula grids bounded.
export function calculateSheet(matrix: Matrix) {
  const cache = new Map<string, string>(),
    budget = { remaining: 500000 };
  return matrix.map((row, r) =>
    row.map((_, c) => calculateCell(matrix, r, c, new Set(), budget, cache)),
  );
}
