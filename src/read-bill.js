import { extractFields, pdfTextRows } from './extraction.js';

export const maxFileBytes = 10 * 1024 * 1024;
const maxPages = 4;
const originAssets = new URL('vendor/', document.baseURI);

function canvasFor(width, height, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  return canvas;
}

async function fileKind(file) {
  if (!file.size || file.size > maxFileBytes) throw new Error('Choose a nonempty file up to 10 MB.');
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if ([37, 80, 68, 70, 45].every((value, i) => bytes[i] === value)) return 'pdf';
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) return 'image';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image';
  throw new Error('Choose a PDF, JPG or PNG file.');
}

async function imageCanvas(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('The image could not be opened. Try a fresh photo or enter it manually.');
  }
  try {
    const canvas = canvasFor(bitmap.width, bitmap.height, Math.min(1, 2100 / Math.max(bitmap.width, bitmap.height)));
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

export async function readBill(file, onProgress, signal) {
  const kind = await fileKind(file);
  const pages = [];
  let worker;
  let pdfTask;
  try {
    const ocr = async (canvas, page) => {
      try {
        signal.throwIfAborted();
        if (!worker) {
          onProgress('Loading the local OCR model…');
          const { createWorker } = await import('tesseract.js');
          signal.throwIfAborted();
          worker = await createWorker('eng', 1, {
            workerPath: new URL('ocr/worker.min.js', originAssets).href,
            corePath: new URL('ocr/core/', originAssets).href,
            langPath: new URL('ocr', originAssets).href,
            workerBlobURL: false,
            cacheMethod: 'none',
          });
        }
        signal.throwIfAborted();
        onProgress('Reading page ' + page + ' with OCR…');
        const { data } = await worker.recognize(canvas);
        signal.throwIfAborted();
        pages.push({ page, method: 'ocr', lines: data.text.split(/\r?\n/) });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    };

    if (kind === 'image') {
      await ocr(await imageCanvas(file), 1);
    } else {
      onProgress('Reading PDF text…');
      const [pdf, { default: workerUrl }] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      signal.throwIfAborted();
      pdf.GlobalWorkerOptions.workerSrc = workerUrl;
      const data = new Uint8Array(await file.arrayBuffer());
      pdfTask = pdf.getDocument({
        data,
        cMapUrl: new URL('pdf/cmaps/', originAssets).href,
        standardFontDataUrl: new URL('pdf/standard_fonts/', originAssets).href,
        wasmUrl: new URL('pdf/wasm/', originAssets).href,
        iccUrl: new URL('pdf/iccs/', originAssets).href,
        maxImageSize: 32_000_000,
      });
      const doc = await pdfTask.promise;
      if (doc.numPages > maxPages) throw new Error('Choose a PDF with four pages or fewer.');
      for (let page = 1; page <= doc.numPages; page++) {
        signal.throwIfAborted();
        const pdfPage = await doc.getPage(page);
        const content = await pdfPage.getTextContent();
        const lines = pdfTextRows(content.items);
        if (lines.join('').replace(/[^\p{L}\d]/gu, '').length >= 40) {
          pages.push({ page, method: 'pdf-text', lines });
        } else {
          const view = pdfPage.getViewport({ scale: 1 });
          const scale = Math.min(3, 2000 / Math.max(view.width, view.height));
          const viewport = pdfPage.getViewport({ scale });
          const canvas = canvasFor(viewport.width, viewport.height, 1);
          await pdfPage.render({ canvas, viewport }).promise;
          await ocr(canvas, page);
        }
        pdfPage.cleanup();
      }
    }
    signal.throwIfAborted();
    return extractFields(pages);
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('This PDF is password protected. Use an unlocked copy or enter values manually.');
    if (error.name === 'InvalidPDFException') throw new Error('This PDF could not be read. Try another copy or enter values manually.');
    throw error;
  } finally {
    await Promise.all([worker?.terminate(), pdfTask?.destroy()]);
  }
}
