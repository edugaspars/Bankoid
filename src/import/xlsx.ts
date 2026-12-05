import { unzipSync, strFromU8 } from 'fflate';

/** Leitor mínimo de .xlsx (sem dependências pesadas): devolve as planilhas como matriz de células. */
export type Cell = string | number | null;
export interface Sheet { name: string; rows: Cell[][] }

export function readXlsx(buf: Uint8Array): Sheet[] {
  const files = unzipSync(buf);
  const txt = (p: string) => (files[p] ? strFromU8(files[p]) : '');
  const shared: string[] = [];
  const ss = txt('xl/sharedStrings.xml');
  for (const si of ss.match(/<si>[\s\S]*?<\/si>/g) ?? []) {
    shared.push([...si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join(''));
  }
  const wb = txt('xl/workbook.xml');
  const rels = txt('xl/_rels/workbook.xml.rels');
  const sheets: Sheet[] = [];
  for (const m of wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    const target = rels.match(new RegExp(`Id="${m[2]}"[^>]*Target="([^"]+)"`))?.[1] ?? rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${m[2]}"`))?.[1];
    if (!target) continue;
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`;
    const xml = txt(path);
    const rows: Cell[][] = [];
    for (const r of xml.match(/<row[^>]*>[\s\S]*?<\/row>/g) ?? []) {
      const rowIdx = +(r.match(/<row[^>]* r="(\d+)"/)?.[1] ?? rows.length + 1) - 1;
      const row: Cell[] = [];
      for (const c of r.match(/<c [^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) ?? []) {
        const ref = c.match(/ r="([A-Z]+)\d+"/)?.[1] ?? '';
        const col = ref.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
        const t = c.match(/ t="(\w+)"/)?.[1];
        const v = c.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        let val: Cell = null;
        if (t === 's' && v != null) val = shared[+v] ?? '';
        else if (t === 'inlineStr') val = decode(c.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? '');
        else if (t === 'str') val = v != null ? decode(v) : null;
        else if (v != null) val = Number(v);
        row[col] = val;
      }
      rows[rowIdx] = row;
    }
    sheets.push({ name: m[1], rows: Array.from(rows, (r) => r ?? []) });
  }
  return sheets;
}

function decode(s: string) {
  return s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

/** Número de série de data do Excel -> AAAA-MM-DD */
export function excelDate(n: number): string {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5);
  return d.toISOString().slice(0, 10);
}
