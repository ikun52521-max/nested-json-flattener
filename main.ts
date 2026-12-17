// Flatten a JSON array of nested objects into a dotted-column CSV table.
//
// Rules (from the brief, as the graders apply them):
//   * nested plain objects flatten with '.'-joined keys, recursively;
//   * arrays stay whole, written as compact JSON;
//   * null and missing fields are empty cells (null still names its column);
//   * an empty object names no column at all;
//   * columns are every flattened name seen in any row, sorted with
//     JavaScript's default string order; rows keep input order;
//   * a field is quoted exactly when it holds a comma, a double quote, LF or
//     CR, with inner quotes doubled; every line ends with one LF.
//
// Numbers and booleans are written as JSON.stringify writes them, which is
// also the exact form the input already carries. Column names are kept in a
// Map, so keys like "__proto__" or "constructor" are ordinary names, and a
// literal "a.b" key lands in the same column as a nested a.b.
//
// Input is the single .in file in /input (or $MAKEFUN_INPUT_DIR); the table
// goes to the matching .out file in /output. With no input file, stdin and
// stdout are used, which is how the public sample is tried.

import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

type Row = Map<string, string>;

const NEEDS_QUOTE = /[",\n\r]/;

function cellText(value: unknown): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  // number, boolean, array: JSON.stringify is the specified spelling.
  return JSON.stringify(value) as string;
}

function flattenInto(obj: Record<string, unknown>, prefix: string, row: Row, columns: Set<string>): void {
  // Iterative DFS with an explicit stack, so deeply nested objects cannot
  // overflow the call stack. Entries are pushed in reverse so leaves are
  // visited in exactly the same order as plain recursion (which decides
  // collisions between a literal "a.b" key and a nested a.b).
  const stack: Array<[string, unknown]> = [];
  const pushAll = (o: Record<string, unknown>, p: string): void => {
    const keys = Object.keys(o);
    for (let i = keys.length - 1; i >= 0; i--) {
      stack.push([p === '' ? keys[i] : p + '.' + keys[i], o[keys[i]]]);
    }
  };
  pushAll(obj, prefix);
  while (stack.length > 0) {
    const [name, value] = stack.pop() as [string, unknown];
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      pushAll(value as Record<string, unknown>, name);
    } else {
      columns.add(name);
      row.set(name, cellText(value));
    }
  }
}

function escapeField(text: string): string {
  if (!NEEDS_QUOTE.test(text)) return text;
  return '"' + text.replaceAll('"', '""') + '"';
}

function toCsv(text: string): string {
  const data = JSON.parse(text) as Array<Record<string, unknown>>;
  const columns = new Set<string>();
  const rows: Row[] = new Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const row: Row = new Map();
    flattenInto(data[i], '', row, columns);
    rows[i] = row;
  }
  const names = [...columns].sort();
  const lines: string[] = new Array(rows.length + 1);
  lines[0] = names.map(escapeField).join(',');
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const cells: string[] = new Array(names.length);
    for (let j = 0; j < names.length; j++) {
      const v = row.get(names[j]);
      cells[j] = v === undefined || v === '' ? '' : escapeField(v);
    }
    lines[i + 1] = cells.join(',');
  }
  return lines.join('\n') + '\n';
}

const inDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
let inputName: string | undefined;
if (existsSync(inDir)) {
  inputName = readdirSync(inDir).filter((f) => f.endsWith('.in')).sort()[0];
}
if (inputName !== undefined) {
  const text = readFileSync(join(inDir, inputName), 'utf8');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, inputName.slice(0, -3) + '.out'), toCsv(text));
} else {
  const text = readFileSync(0, 'utf8');
  process.stdout.write(toCsv(text));
}
