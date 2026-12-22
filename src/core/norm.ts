/** One normalisation for the index and for what the user types (Arabic + Latin). */
export function norm(input: string, query = false): string {
  let s = (input ?? '').normalize('NFKD').toLowerCase();
  s = s
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640\u200b-\u200f\u202a-\u202e]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىیې]/g, 'ي').replace(/ئ/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه').replace(/ء/g, '')
    .replace(/[کگ]/g, 'ك').replace(/چ/g, 'ج').replace(/پ/g, 'ب').replace(/ڤ/g, 'ف')
    .replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/đ|ð/g, 'd').replace(/ł/g, 'l').replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ı/g, 'i').replace(/[əǝ]/g, 'e').replace(/þ/g, 'th')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/['`’‘ʻʼʿʾ′″"“”]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!s) return '';
  return s.split(' ').map((w, i, all) => {
    if (!w.startsWith('ال')) return w;
    const rest = w.slice(2);
    if (rest.length >= 3) return rest;
    return query && i === all.length - 1 && rest.length >= 1 ? rest : w;
  }).join(' ');
}

/** Every suffix that starts at a word: "new york" -> ["new york", "york"]. */
export function starts(n: string): string[] {
  const w = n.split(' ');
  const out: string[] = [];
  for (let i = 0; i < w.length && i < 5; i++) {
    const s = w.slice(i).join(' ');
    if (s.length >= 2) out.push(s);
  }
  return out;
}

/** Damerau-Levenshtein distance (adjacent swaps count as one), capped at max + 1. */
export function distance(a: string, b: string, max: number): number {
  const n = a.length, m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  let p2: number[] = [], p1 = Array.from({ length: m + 1 }, (_, i) => i), cur: number[] = [];
  for (let i = 1; i <= n; i++) {
    cur = [i];
    let low = i;
    for (let j = 1; j <= m; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(p1[j]! + 1, cur[j - 1]! + 1, p1[j - 1]! + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2]! + 1);
      cur[j] = v;
      if (v < low) low = v;
    }
    if (low > max) return max + 1;
    p2 = p1; p1 = cur;
  }
  return p1[m]!;
}

export function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const r = Math.PI / 180, dLat = (bLat - aLat) * r, dLon = (bLon - aLon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const LEGAL = /(^| )(incorporated|inc|corporation|corp|company|co|limited|ltd|plc|llc|l l c|lp|llp|s a e|sae|s a l|s a s|s a|n v|nv|b v|bv|a g|ag|se|ab|asa|oyj|a s|s p a|spa|s r l|srl|gmbh|kgaa|kg|bhd|berhad|sdn|pjsc|p j s c|psc|q p s c|k s c p|k s c|b s c c|b s c|jsc|p j s|pjs|pty|tbk|pt|holdings?|group|the|شركه|مجموعه|ش م م|ش م ك ع|ش م ك|ش م ب|ش م ع|ش م ق|ش م ل|ش ذ م م|ذ م م|ش م|مساهمه مصريه|محدوده|المحدوده)(?= |$)/g;
/** The name without its legal form, to see that "Edita Food Industries SAE" and "EDITA FOOD INDUSTRIES" are one company. */
export function coreName(n: string): string { const a = norm(n); let k = a; for (let i = 0; i < 2; i++) k = k.replace(LEGAL, ' ').replace(/\s+/g, ' ').trim(); return k || a; }

const AR_SOUND: Record<string, string> = { ب: 'b', ت: 't', ث: 't', ج: 'j', ح: '', خ: 'k', د: 'd', ذ: 'd', ر: 'r', ز: 's', س: 's', ش: 's', ص: 's', ض: 'd', ط: 't', ظ: 's', ع: '', غ: 'j', ف: 'f', ق: 'k', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: '', و: '', ي: '', ا: '' };
/** The consonants a name is heard by, the same for "مايكروسوفت" and "Microsoft". */
export function sounds(n: string): string { let s = norm(n).replace(/ /g, '').replace(/([a-z])\1+/g, '$1'); s = /[\u0621-\u064a]/.test(s) ? [...s].map((c) => AR_SOUND[c] ?? '').join('') : s.replace(/^pf/, 'f').replace(/ph/g, 'f').replace(/sch|sh|ch/g, 's').replace(/th/g, 't').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/x/g, 'ks').replace(/[cq]/g, 'k').replace(/g/g, 'j').replace(/v/g, 'f').replace(/p/g, 'b').replace(/z/g, 's').replace(/[aeiouwyh0-9]/g, ''); return s; }
/** The same with its vowels, to choose between names whose consonants agree. */
export function soundsFull(n: string): string { const s = norm(n).replace(/ /g, '').replace(/([a-z])\1+/g, '$1'); return /[\u0621-\u064a]/.test(s) ? [...s].map((c) => ({ ا: 'a', و: 'w', ي: 'y', ع: 'a', ه: 'a' })[c] ?? AR_SOUND[c] ?? '').join('') : s.replace(/^pf/, 'f').replace(/ph/g, 'f').replace(/sch|sh|ch/g, 's').replace(/th/g, 't').replace(/ck/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/x/g, 'ks').replace(/[cq]/g, 'k').replace(/g/g, 'j').replace(/v/g, 'f').replace(/p/g, 'b').replace(/z/g, 's').replace(/oo|ou|[ouw]/g, 'w').replace(/[iy]/g, 'y').replace(/[eh]/g, '').replace(/\d/g, ''); }
