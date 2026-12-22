export type Any = Record<string, any>; const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b), idOf = (x: any): string | null => (x && typeof x === 'object' ? (x.id != null ? `${x.kind ?? ''}${x.id}` : null) : typeof x === 'string' || typeof x === 'number' ? String(x) : null);
/** Two devices changed the data since they last agreed: takes the changes of both, and this device's where both touched the same thing. */
export function merge(was: Any, mine: Any, theirs: Any): Any {
  const out: Any = {}; for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const a = was[k], b = mine[k], c = theirs[k]; if (same(b, a)) out[k] = c; else if (same(c, a) || !Array.isArray(b) || !Array.isArray(c) || [...b, ...c].some((x) => idOf(x) === null)) out[k] = b;
    else { const base0 = new Map((Array.isArray(a) ? a : []).map((x: any) => [idOf(x)!, x])), m = new Map(b.map((x) => [idOf(x)!, x])), h = new Map(c.map((x) => [idOf(x)!, x])); out[k] = [...b.filter((x) => { const i = idOf(x)!; return h.has(i) || !base0.has(i) || !same(x, base0.get(i)); }).map((x) => { const i = idOf(x)!; return h.has(i) && same(x, base0.get(i)) ? h.get(i) : x; }), ...c.filter((x) => { const i = idOf(x)!; return !m.has(i) && (!base0.has(i) || !same(x, base0.get(i))); })]; }
  } return out;
}
