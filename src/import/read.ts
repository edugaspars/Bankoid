import { pdfToRows, rowsToText } from './rows';
import { isCaixaStatement, isItauBill, isItauScreenshot, isItauStatement, parseCaixaStatement, parseItauBill, parseItauScreenshot, parseItauStatement } from './itau';
import { parseText } from './parse';
import type { Prepared } from './apply';
import { readXlsx } from './xlsx';
import { parseSchedule, type ParsedSchedule } from './schedule';

export type ReadResult =
  | { type: 'doc'; doc: Prepared['doc']; source: 'pdf' | 'imagem' }
  | { type: 'schedule'; schedule: ParsedSchedule; buf: Uint8Array }
  | { type: 'error'; message: string };

const BASE = import.meta.env.BASE_URL;

async function readPdf(buf: ArrayBuffer) {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf) }).promise;
  return pdfToRows(doc);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let ocrWorker: Promise<any> | null = null;
async function ocr(file: Blob, onProgress?: (p: number) => void): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  ocrWorker ??= createWorker('por', 1, {
    workerPath: `${BASE}ocr/worker.min.js`,
    corePath: `${BASE}ocr/`,
    langPath: `${BASE}ocr`,
    gzip: true,
    logger: (m: { status: string; progress: number }) => m.status === 'recognizing text' && onProgress?.(m.progress),
  });
  const w = await ocrWorker;
  const { data } = await w.recognize(file);
  return data.text as string;
}

export async function readFile(file: File, onProgress?: (p: number) => void): Promise<ReadResult> {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith('.xlsx')) {
      const buf = new Uint8Array(await file.arrayBuffer());
      const schedule = parseSchedule(readXlsx(buf));
      return schedule ? { type: 'schedule', schedule, buf } : { type: 'error', message: 'Não achei colunas de Data e Valor nessa planilha.' };
    }
    if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
      const rows = await readPdf(await file.arrayBuffer());
      if (!rows.length) return { type: 'error', message: 'Esse PDF não tem texto (parece uma foto). Tente mandar como print.' };
      if (isItauBill(rows)) return { type: 'doc', doc: parseItauBill(rows), source: 'pdf' };
      if (isItauStatement(rows)) return { type: 'doc', doc: parseItauStatement(rows), source: 'pdf' };
      if (isCaixaStatement(rows)) return { type: 'doc', doc: parseCaixaStatement(rows), source: 'pdf' };
      const doc = parseText(rowsToText(rows));
      if (!doc.lines.length) return { type: 'error', message: 'Não reconheci lançamentos nesse PDF.' };
      return { type: 'doc', doc, source: 'pdf' };
    }
    if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/.test(name)) {
      const text = await ocr(file, onProgress);
      const doc = isItauScreenshot(text) ? parseItauScreenshot(text) : parseText(text);
      if (!doc.lines.length) {
        const kind = isItauScreenshot(text) ? 'Achei a fatura do Itaú, mas nenhum lançamento' : text.trim().length < 20 ? 'Não achei texto na imagem' : 'Não reconheci como fatura do Itaú';
        return { type: 'error', message: `${kind}. Tente um print inteiro da tela da fatura, sem cortar.` };
      }
      return { type: 'doc', doc, source: 'imagem' };
    }
    return { type: 'error', message: 'Formato não suportado. Use PDF, imagem ou planilha .xlsx.' };
  } catch (e) {
    console.error(e);
    const why = e instanceof Error ? e.message : String(e);
    return { type: 'error', message: `Não consegui abrir esse arquivo. (${why.slice(0, 90)})` };
  }
}
