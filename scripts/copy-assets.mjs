// Copia os arquivos do leitor de imagem (OCR) para public/ocr, para o app nunca buscar nada em CDN.
import { cpSync, mkdirSync } from 'node:fs';
const out = 'public/ocr';
mkdirSync(out, { recursive: true });
cpSync('node_modules/tesseract.js/dist/worker.min.js', `${out}/worker.min.js`);
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
  cpSync(`node_modules/tesseract.js-core/${f}`, `${out}/${f}`);
}
cpSync('node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz', `${out}/por.traineddata.gz`);
console.log('OCR assets copied');
