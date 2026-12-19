import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PDFDocumentProxy = pdfjsLib.PDFDocumentProxy;
export type TextItem = {
  str: string;
  dir: string;
  width: number;
  height: number;
  transform: number[];
  fontName: string;
  hasEOL: boolean;
};

export async function loadPdfDocument(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  // Always clone the buffer so PDF.js worker transfer doesn't detach caller's copy
  const copy = data.slice(0);
  const task = pdfjsLib.getDocument({
    data: new Uint8Array(copy),
    useSystemFonts: true,
    isEvalSupported: false,
  });
  return task.promise;
}

/** Sample average dominant edge hue from the left side of the rendered cover for spine realism */
function sampleSpineColor(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext('2d');
  if (!ctx) return '#3a3028';
  try {
    const sampleWidth = Math.max(1, Math.min(8, Math.floor(canvas.width * 0.04)));
    const sampleHeight = Math.max(1, Math.floor(canvas.height * 0.7));
    const { data } = ctx.getImageData(0, Math.floor(canvas.height * 0.15), sampleWidth, sampleHeight);
    let r = 0, g = 0, b = 0, count = 0;
    for (let i = 0; i < data.length; i += 16) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      count++;
    }
    if (count === 0) return '#3a3028';
    const factor = 0.78;
    r = Math.round((r / count) * factor);
    g = Math.round((g / count) * factor);
    b = Math.round((b / count) * factor);
    return `rgb(${r}, ${g}, ${b})`;
  } catch {
    return '#3a3028';
  }
}

export interface ExtractedBookInfo {
  coverDataUrl: string;
  coverBlob: Blob;
  pageCount: number;
  aspectRatio: number;
  title: string;
  author: string;
  spineHue: string;
}

function cleanFileNameToTitle(fileName: string): string {
  return fileName
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality = 0.86): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Could not encode cover image as JPEG.'));
        },
        'image/jpeg',
        quality
      );
    } else {
      try {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const [, base64] = dataUrl.split(',');
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        resolve(new Blob([bytes], { type: 'image/jpeg' }));
      } catch (e) {
        reject(e);
      }
    }
  });
}

function paintFallbackCover(canvas: HTMLCanvasElement, title: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#382a20';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#c8a56e';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, w - 48, h - 48);
  ctx.fillStyle = '#f5ede0';
  ctx.font = '600 28px Georgia, serif';
  ctx.textAlign = 'center';
  const words = title.split(/\s+/).slice(0, 6);
  let y = h * 0.42;
  for (let i = 0; i < words.length; i += 2) {
    ctx.fillText(words.slice(i, i + 2).join(' '), w / 2, y);
    y += 38;
  }
}

export async function extractBookInfo(data: ArrayBuffer, fileName: string): Promise<ExtractedBookInfo> {
  const fallbackTitle = cleanFileNameToTitle(fileName) || 'Untitled Book';
  const doc = await loadPdfDocument(data);
  const canvas = document.createElement('canvas');

  try {
    const pageCount = Math.max(1, doc.numPages);
    const page1 = await doc.getPage(1);
    const baseViewport = page1.getViewport({ scale: 1 });
    const aspectRatio = Math.max(0.55, Math.min(1.05, baseViewport.width / baseViewport.height));

    // Render crisp cover thumbnail (~540px wide, capped for iOS memory safety)
    const targetWidth = 540;
    const scale = targetWidth / Math.max(1, baseViewport.width);
    const viewport = page1.getViewport({ scale });

    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));

    let title = '';
    let author = '';
    try {
      const meta = await doc.getMetadata();
      const info = meta.info as Record<string, unknown> | undefined;
      if (
        info &&
        typeof info.Title === 'string' &&
        info.Title.trim() &&
        info.Title.trim().toLowerCase() !== 'untitled'
      ) {
        title = info.Title.trim();
      }
      if (info && typeof info.Author === 'string' && info.Author.trim()) {
        author = info.Author.trim();
      }
    } catch {
      // ignore metadata read errors
    }

    const finalTitle = title || fallbackTitle;

    try {
      const ctx = canvas.getContext('2d', { alpha: false });
      if (ctx) {
        ctx.fillStyle = '#faf6ee';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page1.render({ canvasContext: ctx, viewport }).promise;
      }
    } catch (renderErr) {
      console.warn('Page 1 cover render failed, using fallback cover:', renderErr);
      paintFallbackCover(canvas, finalTitle);
    } finally {
      page1.cleanup();
    }

    const spineHue = sampleSpineColor(canvas);
    const coverDataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const coverBlob = await canvasToJpegBlob(canvas, 0.86);

    return {
      coverDataUrl,
      coverBlob,
      pageCount,
      aspectRatio,
      title: finalTitle,
      author: author || 'Uploaded PDF',
      spineHue,
    };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    await doc.cleanup();
    await doc.destroy();
  }
}

export async function getPagePlainText(doc: PDFDocumentProxy, pageNumber: number): Promise<string> {
  if (pageNumber < 1 || pageNumber > doc.numPages) return '';
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();

  let text = '';
  let lastY: number | null = null;
  for (const item of content.items) {
    if (!('str' in item)) continue;
    const y = item.transform[5];
    if (lastY !== null && Math.abs(y - lastY) > 6) {
      text += '\n';
    } else if (text.length > 0 && !text.endsWith(' ') && !text.endsWith('\n') && item.str && !item.str.startsWith(' ')) {
      text += ' ';
    }
    text += item.str;
    lastY = y;
    if (item.hasEOL) {
      text += '\n';
    }
  }

  page.cleanup();
  return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
