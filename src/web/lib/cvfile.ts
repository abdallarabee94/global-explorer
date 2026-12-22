/** Reads the text of a CV file on the device, and writes a CV as a Word file. Nothing is uploaded. */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { LEVEL_NAME, type CvData } from '../../core/cv.ts';
import { fixArabic, isRtl, pageLines, type Piece } from '../../core/pdflines.ts';

export type CvKind = 'pdf' | 'docx' | 'txt';
export const CV_MAX = 8 * 1024 * 1024;
const unesc = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[e.toLowerCase()] ?? (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : m));
export function docxText(b: Uint8Array): string {
  let z: Record<string, Uint8Array>; try { z = unzipSync(b, { filter: (f) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(f.name) && f.originalSize < 30e6 }); } catch { throw new Error('cvBad'); } if (!z['word/document.xml']) throw new Error('cvBad');
  const read = (x: string) => x.replace(/<mc:Fallback[\s\S]*?<\/mc:Fallback>/g, '').replace(/<w:del\b[\s\S]*?<\/w:del>/g, '').split(/<\/w:p>/).map((p) => { const t = p.replace(/<w:(tab|ptab)\b[^>]*\/>/g, '\t').replace(/<w:(br|cr)\b[^>]*\/>/g, '\n'), s = [...t.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|(\t|\n)/g)].map((m) => (m[2] !== undefined ? (m[2] === '\t' ? '    ' : '\n') : unesc(m[1]!))).join(''); return (/<w:numPr>/.test(p) && s.trim() ? '• ' : '') + s; }).join('\n');
  const heads = Object.keys(z).filter((k) => /header/.test(k)).map((k) => read(strFromU8(z[k]!))); return [...new Set(heads.map((h) => h.trim()).filter(Boolean)), read(strFromU8(z['word/document.xml']!))].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
export async function pdfText(b: Uint8Array): Promise<string> {
  const [pdf, url] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]); pdf.GlobalWorkerOptions.workerSrc = url.default;
  let doc; try { doc = await pdf.getDocument({ data: b.slice(), verbosity: 0 }).promise; } catch (e: any) { throw new Error(e?.name === 'PasswordException' ? 'cvLocked' : 'cvBad'); }
  const out: string[] = []; try { for (let i = 1; i <= Math.min(20, doc.numPages); i++) { const p = await doc.getPage(i), v = p.getViewport({ scale: 1 }), c = await p.getTextContent(); out.push(...pageLines((c.items as any[]).filter((x) => typeof x.str === 'string').map((x): Piece => ({ str: x.str, x: x.transform[4], y: x.transform[5], w: x.width, h: Math.abs(x.height || x.transform[3]) || 10 })), v.width), ''); } } finally { await doc.loadingTask.destroy(); } return fixArabic(out.join('\n').replace(/\n{3,}/g, '\n\n').trim());
}
export async function readCv(name: string, b: Uint8Array): Promise<{ kind: CvKind; text: string }> {
  if (b.length > CV_MAX) throw new Error('cvBig'); const pdf = strFromU8(b.subarray(0, 1024), true).includes('%PDF-'), zip = b[0] === 0x50 && b[1] === 0x4b; let kind: CvKind, text: string;
  if (pdf) { kind = 'pdf'; text = await pdfText(b); } else if (zip) { kind = 'docx'; text = docxText(b); } else if (/\.docx?$|\.rtf$|\.odt$|\.pages$/i.test(name) || b.subarray(0, 4000).includes(0) && !(b[0] === 0xff || b[0] === 0xfe)) throw new Error('cvType');
  else { kind = 'txt'; text = b[0] === 0xff && b[1] === 0xfe ? new TextDecoder('utf-16le').decode(b) : (() => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1256').decode(b); } })(); }
  if (text.replace(/\s/g, '').length < 60) throw new Error(kind === 'pdf' ? 'cvScan' : 'cvEmpty'); return { kind, text: text.replace(/^\ufeff/, '').slice(0, 200_000) };
}

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export const cvHeads = (ar: boolean) => (ar ? { s: 'الملخص', k: 'المهارات', j: 'الخبرات العملية', e: 'التعليم', c: 'الشهادات والدورات', l: 'اللغات', now: 'حتى الآن' } : { s: 'Summary', k: 'Skills', j: 'Work Experience', e: 'Education', c: 'Certifications', l: 'Languages', now: 'Present' });
/** One column, plain headings, no tables or pictures, so that recruiters' systems can read it. */
export function writeDocx(d: CvData, ar: boolean, langName: (c: string) => string): Uint8Array {
  const H = cvHeads(ar), out: string[] = [], run = (s: string, o: { b?: boolean; z?: number; c?: string } = {}) => { const r = isRtl(s); return `<w:r><w:rPr>${o.b ? '<w:b/><w:bCs/>' : ''}${o.c ? `<w:color w:val="${o.c}"/>` : ''}${o.z ? `<w:sz w:val="${o.z}"/><w:szCs w:val="${o.z}"/>` : ''}${r ? '<w:rtl/>' : ''}</w:rPr><w:t xml:space="preserve">${esc(s)}</w:t></w:r>`; };
  const p = (s: string, o: { b?: boolean; z?: number; c?: string; head?: boolean; dot?: boolean; after?: number } = {}) => { const bidi = o.head ? ar : isRtl(s) || (ar && !/[A-Za-z]/.test(s)); out.push(`<w:p><w:pPr>${o.head ? '<w:keepNext/>' : ''}${o.dot ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}${o.head ? '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="7A8A8C"/></w:pBdr>' : ''}${bidi ? '<w:bidi/>' : ''}<w:spacing w:before="${o.head ? 200 : 0}" w:after="${o.after ?? 60}"/></w:pPr>${run(s, o)}</w:p>`); }, head = (s: string) => p(s, { b: true, z: 24, head: true, after: 80 });
  if (d.name) p(d.name, { b: true, z: 36, after: 20 }); if (d.headline) p(d.headline, { z: 24, c: '3A4A4D' }); const c = [d.email, d.phone, d.place, ...d.links].filter(Boolean).join('  |  '); if (c) p(c, { z: 19 });
  if (d.summary) { head(H.s); p(d.summary); } if (d.skills.length) { head(H.k); p(d.skills.join(ar ? '، ' : ', ')); }
  if (d.jobs.length) { head(H.j); for (const j of d.jobs) { p([j.title, j.company, j.place].filter(Boolean).join(' | '), { b: true, after: 0 }); if (j.from) p(`${j.from} - ${j.to || H.now}`, { z: 19, c: '5A6A6D' }); for (const l of j.lines) p(l, { dot: true, after: 20 }); } }
  if (d.education.length) { head(H.e); for (const e of d.education) p([e.title, e.school, e.year].filter(Boolean).join(' | ')); } if (d.certs.length) { head(H.c); for (const x of d.certs) p(x, { dot: true, after: 20 }); } if (d.langs.length) { head(H.l); p(d.langs.map((x) => langName(x.code) + (x.level ? ` (${LEVEL_NAME[x.level]?.[ar ? 0 : 1] ?? x.level})` : '')).join(ar ? '، ' : ', ')); }
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pr = 'http://schemas.openxmlformats.org/package/2006/relationships', ct = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const f: Record<string, string> = {
    '[Content_Types].xml': `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${ct}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${ct}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${ct}.numbering+xml"/></Types>`,
    '_rels/.rels': `${x}<Relationships xmlns="${pr}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${x}<Relationships xmlns="${pr}"><Relationship Id="rId1" Type="${rel}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${rel}/numbering" Target="numbering.xml"/></Relationships>`,
    'word/styles.xml': `${x}<w:styles ${w}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/><w:sz w:val="21"/><w:szCs w:val="21"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
    'word/numbering.xml': `${x}<w:numbering ${w}><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    'word/document.xml': `${x}<w:document ${w}><w:body>${out.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:right="1000" w:bottom="900" w:left="1000" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  }; return zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}
