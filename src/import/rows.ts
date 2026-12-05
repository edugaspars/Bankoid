/** Linha de texto de um PDF, com a posição horizontal de cada pedaço (para separar colunas). */
export interface Item { x: number; s: string }
export interface Row { page: number; y: number; items: Item[] }

/** Remove espaços e acentos e põe em minúsculas, para achar marcadores mesmo com o texto "quebrado" do PDF */
export function compact(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '');
}

export const rowText = (r: Row) => r.items.map((i) => i.s).join(' ');

/** Extrai linhas de um PDF já aberto pelo pdf.js (funciona no navegador e nos testes). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function pdfToRows(doc: any): Promise<Row[]> {
  const out: Row[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const map = new Map<number, Item[]>();
    for (const it of tc.items as { str: string; transform: number[] }[]) {
      if (!it.str || !it.str.trim()) continue;
      const y = Math.round(it.transform[5] / 2) * 2;
      const l = map.get(y) ?? [];
      l.push({ x: it.transform[4], s: it.str.trim() });
      map.set(y, l);
    }
    for (const y of [...map.keys()].sort((a, b) => b - a)) out.push({ page: p, y, items: map.get(y)!.sort((a, b) => a.x - b.x) });
  }
  return out;
}

export function rowsToText(rows: Row[]): string {
  return rows.map(rowText).join('\n');
}
