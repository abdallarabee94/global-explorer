/** Puts the loose pieces of a PDF page back into lines, right-to-left where the text is Arabic, one column after the other. */
export interface Piece { str: string; x: number; y: number; w: number; h: number }
const AR = /[\u0600-\u06ff\ufb50-\ufdff\ufe70-\ufeff]/g, LAT = /[A-Za-z]/g, DATE = /(19|20)\d{2}|present|now|الآن/i;
export const isRtl = (s: string) => (s.match(AR)?.length ?? 0) > (s.match(LAT)?.length ?? 0);
function rows(p: Piece[]): string[] {
  const l: Piece[][] = []; for (const q of [...p].sort((a, b) => b.y - a.y || a.x - b.x)) { const last = l.at(-1), ref = last?.[0]; if (ref && Math.abs(ref.y - q.y) <= Math.max(2, Math.min(ref.h, q.h) * 0.45)) last!.push(q); else l.push([q]); }
  let before: number | null = null; const out: string[] = []; for (const r of l) {
    const rtl = isRtl(r.map((x) => x.str).join(' ')), s = r.sort((a, b) => (rtl ? b.x + b.w - (a.x + a.w) : a.x - b.x)); let t = ''; for (const [i, q] of s.entries()) { if (i) { const o = s[i - 1]!, gap = rtl ? o.x - (q.x + q.w) : q.x - (o.x + o.w); t += gap > q.h * 2.2 ? '    ' : gap > q.h * 0.12 && !/\s$/.test(t) && !/^\s/.test(q.str) ? ' ' : ''; } t += q.str; }
    const y = r[0]!.y, h = Math.max(...r.map((x) => x.h)); if (before !== null && before - y > h * 2.4) out.push(''); before = y; if (t.trim()) out.push(t.trim()); }
  return out;
}
/** The x of an empty strip that splits the page into two columns of real text, or null. */
function gutter(p: Piece[], width: number): number | null {
  if (p.length < 24) return null; const n = 60, cross = Array.from({ length: n + 1 }, (_, i) => { const x = width * (0.22 + (0.56 * i) / n); return p.filter((q) => q.x < x - 2 && q.x + q.w > x + 2).length; }), low = Math.min(...cross); let best: { x: number; run: number } | null = null;
  if (low <= Math.max(5, p.length * 0.06)) for (let i = 0; i <= n; ) { let k = i; while (k <= n && cross[k] === low) k++; if (k > i && (!best || k - i > best.run)) best = { x: width * (0.22 + (0.56 * (i + k - 1)) / 2 / n), run: k - i }; i = Math.max(k, i + 1); }
  if (!best) return null; const side = (r: boolean) => p.filter((q) => (r ? q.x >= best!.x - 3 : q.x + q.w <= best!.x + 3)), a = side(false), b = side(true), solid = (s: Piece[]) => new Set(s.map((q) => Math.round(q.y / 3))).size >= 8 && s.filter((q) => DATE.test(q.str)).length < s.length * 0.3; return Math.min(a.length, b.length) >= p.length * 0.15 && solid(a) && solid(b) ? best.x : null;
}
export function pageLines(p: Piece[], width: number): string[] {
  const q = p.filter((x) => x.str.trim()), g = gutter(q, width); if (g === null) return rows(q);
  const ys = q.map((x) => x.y), high = Math.max(...ys), upper = high - (high - Math.min(...ys)) * 0.4, over = q.filter((x) => x.x < g - 3 && x.x + x.w > g + 3 && x.y > upper), line = over.length ? Math.min(...over.map((x) => x.y)) - 2 : Infinity, head = q.filter((x) => x.y >= line), body = q.filter((x) => x.y < line);
  const left = body.filter((x) => x.x + x.w / 2 < g), right = body.filter((x) => x.x + x.w / 2 >= g), rtl = isRtl(q.map((x) => x.str).join(' ')), wide = (s: Piece[]) => s.reduce((n, x) => n + x.str.length, 0);
  // the heading over both columns first, then the wider column, which holds the name and the work
  const [a, b] = rtl ? [right, left] : [left, right], first = wide(a) >= wide(b) * 0.6 ? a : b, second = first === a ? b : a; return [...rows(head), '', ...rows(first), '', ...rows(second)];
}

/** Many Arabic PDFs hand the joined letter "لا" back in the wrong order. These spellings cannot occur in a correct word, so only they are put right. */
export function fixArabic(t: string): string { if (!/[\u0621-\u064a]الء|ا[أإآ]ل|اال/.test(t)) return t; return t.replace(/ا([أإآ])ل/g, 'ال$1').replace(/لال(?=[\u0621-\u064a])/g, 'للا').replace(/اال/g, 'الا').replace(/الء(?![\u0621-\u064a])/g, 'لاء').replace(/([\u0621-\u064a]{3})الت(?![\u0621-\u064a])/g, '$1لات'); }
