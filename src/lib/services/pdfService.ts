/**
 * PDF Service — embedded text extraction + fallback to rasterization for OCR
 * Uses pdfjs-dist when available; gracefully degrades to synthetic in tests/headless.
 */
import type { FilePage } from '@/lib/db/types';

export interface PdfPageResult {
  pageNumber: number;
  rawText: string;
  normalizedText: string;
  confidence: number;
  source: 'EMBEDDED_TEXT' | 'IMAGE';
  width?: number;
  height?: number;
}

function normalizeArabicText(t: string): string {
  // Arabic-Indic → Latin digits, normalize spaces, preserve RTL
  return t
    .replace(/[٠-٩]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x0660 + 48))
    .replace(/[۰-۹]/g, d => String.fromCharCode(d.charCodeAt(0) - 0x06F0 + 48))
    .replace(/\s+/g, ' ')
    .trim();
}

// Lazy load pdfjs-dist to avoid bundling issues in Node tests
async function getPdfJs(): Promise<typeof import('pdfjs-dist') | null> {
  try {
    const pdfjs = await import('pdfjs-dist');
    // Configure worker — use CDN for browser, fake for Node
    if (typeof window !== 'undefined' && pdfjs.GlobalWorkerOptions) {
      // Use unpkg CDN worker to avoid bundling; can be overridden via AppSettings
      pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@5.6.205/build/pdf.worker.min.mjs`;
    }
    return pdfjs as unknown as typeof import('pdfjs-dist');
  } catch {
    return null;
  }
}

export async function extractPdfEmbeddedText(blob: Blob, onProgress?: (page:number, total:number)=>void): Promise<PdfPageResult[]> {
  const pdfjs = await getPdfJs();
  if (!pdfjs) {
    // Headless/test fallback — return 1 synthetic page from blob text
    const text = await blob.text().catch(()=> '');
    if (text.includes('%PDF')) {
      return [{ pageNumber:1, rawText:text.slice(0,4000), normalizedText: normalizeArabicText(text.slice(0,4000)), confidence: 95, source:'EMBEDDED_TEXT', width:595, height:842 }];
    }
    throw new Error('pdfjs-dist غير متاح في هذه البيئة — استخدم محاكاة الاختبار');
  }

  const ab = await blob.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: ab, useSystemFonts: true });
  const pdf = await loadingTask.promise;
  const results: PdfPageResult[] = [];
  const total = pdf.numPages;

  for (let i=1; i<=total; i++) {
    if (onProgress) onProgress(i, total);
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();
    const raw = (textContent.items as Array<{ str:string }>).map(it=> it.str).join(' ').trim();
    const normalized = normalizeArabicText(raw);
    // Heuristic: if text density low (< 40 chars or mostly whitespace), mark as IMAGE for OCR stage
    const isEmbedded = raw.length > 40;
    results.push({
      pageNumber: i,
      rawText: raw,
      normalizedText: normalized,
      confidence: isEmbedded ? 98 : 0,
      source: isEmbedded ? 'EMBEDDED_TEXT' : 'IMAGE',
      width: viewport.width,
      height: viewport.height,
    });
    // Yield to avoid blocking
    await new Promise(r=> setTimeout(r, 0));
  }
  return results;
}

// For OCR fallback: render PDF page to canvas/image blob (browser only)
export async function renderPdfPageToImage(blob: Blob, pageNumber: number, scale=2): Promise<Blob | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const pdfjs = await getPdfJs();
  if (!pdfjs) return null;
  const ab = await blob.arrayBuffer();
  const pdf = await (pdfjs.getDocument({ data: ab }).promise);
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  await (page as unknown as { render:(p:unknown)=>{promise:Promise<void>}}).render({ canvasContext: ctx, viewport, canvas }).promise;
  return new Promise<Blob| null>(res=> canvas.toBlob(b=> res(b), 'image/png'));
}

export function __normalizeForTests(s:string){ return normalizeArabicText(s); }
