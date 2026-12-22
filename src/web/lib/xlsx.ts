/** Small Excel reader and writer (one sheet, text and numbers). */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const col = (i: number): string => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
export type Cell = string | number | null | undefined;
export function writeXlsx(sheet: string, head: string[], rows: Cell[][], rtl: boolean): Uint8Array {
  const line = (r: Cell[], n: number, st: string) => `<row r="${n}">${r.map((v, i) => v == null || v === '' ? '' : typeof v === 'number' && Number.isFinite(v) ? `<c r="${col(i)}${n}"${st}><v>${v}</v></c>` : `<c r="${col(i)}${n}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(String(v).slice(0, 32000))}</t></is></c>`).join('')}</row>`;
  const width = head.map((h, i) => Math.min(60, Math.max(h.length + 2, ...rows.slice(0, 200).map((r) => String(r[i] ?? '').length + 1))));
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pr = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const f: Record<string, string> = {
    '[Content_Types].xml': `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${x}<Relationships xmlns="${pr}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${x}<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="${esc(sheet.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet1')}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${x}<Relationships xmlns="${pr}"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${x}<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${x}<worksheet xmlns="${ns}"><sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${width.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${line(head, 1, ' s="1"')}${rows.map((r, i) => line(r, i + 2, '')).join('')}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}
export function readXlsx(b: Uint8Array): string[][] {
  const z = unzipSync(b, { filter: (f) => f.originalSize < 80_000_000 }), xml = (n: string) => (z[n] ? new DOMParser().parseFromString(strFromU8(z[n]!), 'application/xml') : null), tag = (e: Document | Element, n: string) => [...e.getElementsByTagNameNS('*', n)];
  const wb = xml('xl/workbook.xml'); if (!wb) throw new Error('not a workbook');
  const rid = [...(tag(wb, 'sheet')[0]?.attributes ?? [])].find((a) => a.localName === 'id' && a.value.startsWith('rId'))?.value, rels = xml('xl/_rels/workbook.xml.rels');
  const target = rels && tag(rels, 'Relationship').find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target'), path = target ? (target.startsWith('/') ? target.slice(1) : 'xl/' + target) : 'xl/worksheets/sheet1.xml';
  const ss = xml('xl/sharedStrings.xml'), shared = ss ? tag(ss, 'si').map((s) => tag(s, 't').filter((t) => (t.parentNode as Element).localName !== 'rPh').map((t) => t.textContent).join('')) : [], sh = xml(path); if (!sh) throw new Error('no sheet');
  return tag(sh, 'row').map((r) => { const out: string[] = []; let next = 0; for (const c of tag(r, 'c')) { const ref = /^[A-Z]+/.exec(c.getAttribute('r') ?? '')?.[0]; const i = ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : next; next = i + 1; if (i > 200) continue; const t = c.getAttribute('t'), v = tag(c, 'v')[0]?.textContent ?? ''; out[i] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? tag(c, 't').map((x) => x.textContent).join('') : t === 'e' ? '' : v; } return Array.from(out, (x) => x ?? ''); });
}
export function readCsv(s: string): string[][] {
  s = s.replace(/^\ufeff/, ''); const head = s.slice(0, s.search(/[\r\n]|$/)), sep = [',', ';', '\t'].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const out: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]!; if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; } else if (c === '"' && cell === '') q = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x.trim())) out.push(row); row = []; } else cell += c; }
  row.push(cell); if (row.some((x) => x.trim())) out.push(row); return out;
}
