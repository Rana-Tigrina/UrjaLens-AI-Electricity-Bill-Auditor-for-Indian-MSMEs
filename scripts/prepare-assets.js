import { cp, mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const vendor = 'public/vendor';
await mkdir(join(vendor, 'ocr', 'core'), { recursive: true });
await mkdir(join(vendor, 'pdf'), { recursive: true });
const core = 'node_modules/tesseract.js-core';
const pdf = 'node_modules/pdfjs-dist';
const worker = 'node_modules/tesseract.js/dist';
const files = (await readdir(core)).filter(file => /-lstm\.(?:wasm|wasm\.js)$/.test(file));
await Promise.all([
  ...files.map(file => cp(join(core, file), join(vendor, 'ocr', 'core', file))),
  cp(join(core, 'LICENSE'), join(vendor, 'ocr', 'LICENSE')),
  ...['worker.min.js', 'worker.min.js.LICENSE.txt'].map(file => cp(join(worker, file), join(vendor, 'ocr', file))),
  cp('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', join(vendor, 'ocr', 'eng.traineddata.gz')),
  ...['cmaps', 'standard_fonts', 'wasm', 'iccs', 'LICENSE'].map(file => cp(join(pdf, file), join(vendor, 'pdf', file), { recursive: true })),
]);
