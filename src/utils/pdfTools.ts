import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { jsPDF } from 'jspdf';
import { getStroke } from 'perfect-freehand';
import { InkStroke, NotePage, NoteShape, StudyNote } from '../types';
import { getNotePagesData, getPdfBlob, savePdfBlob } from './notesDb';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

// Cached open PDFDocumentProxy instances & tiny LRU cache for rendered page Blob URLs
const openPdfDocs = new Map<string, Promise<pdfjsLib.PDFDocumentProxy | null>>();
const renderedPageCache = new Map<string, string>(); // key = `${noteId}::${pageNum}` -> object URL
const inflightRenders = new Map<string, Promise<{ url: string; aspect: number } | null>>();
const MAX_CACHED_PAGES = 14;

function touchCache(key: string, url: string) {
  if (renderedPageCache.has(key)) {
    renderedPageCache.delete(key);
  }
  renderedPageCache.set(key, url);
  while (renderedPageCache.size > MAX_CACHED_PAGES) {
    const oldestKey = renderedPageCache.keys().next().value;
    if (!oldestKey) break;
    const oldestUrl = renderedPageCache.get(oldestKey);
    renderedPageCache.delete(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
  }
}

async function getOrOpenPdfDoc(noteId: string): Promise<pdfjsLib.PDFDocumentProxy | null> {
  const existing = openPdfDocs.get(noteId);
  if (existing) return existing;

  const task = (async () => {
    const raw = await getPdfBlob(noteId);
    if (!raw) return null;
    // Pass a sliced copy so pdf.js worker transfer never detaches the stored buffer
    return await pdfjsLib.getDocument({ data: raw.slice(0) }).promise;
  })().catch(() => {
    openPdfDocs.delete(noteId);
    return null;
  });

  openPdfDocs.set(noteId, task);
  return task;
}

/**
 * Renders a single PDF page on demand into a memory-light Blob Object URL.
 * Automatically evicts oldest pages via LRU so 300-1,000+ page textbooks stay cool & fast!
 */
export async function renderPdfPageOnDemand(
  noteId: string,
  pageNum: number
): Promise<{ url: string; aspect: number } | null> {
  const key = `${noteId}::${pageNum}`;
  const cachedUrl = renderedPageCache.get(key);
  if (cachedUrl) {
    touchCache(key, cachedUrl);
    return { url: cachedUrl, aspect: 0 };
  }

  const inflight = inflightRenders.get(key);
  if (inflight) return inflight;

  const promise = (async () => {
    const doc = await getOrOpenPdfDoc(noteId);
    if (!doc || pageNum < 1 || pageNum > doc.numPages) return null;
    const pdfPage = await doc.getPage(pageNum);
    const baseVp = pdfPage.getViewport({ scale: 1 });
    const targetScale = Math.max(1.0, Math.min(2.0, 1320 / Math.max(1, baseVp.width)));
    const viewport = pdfPage.getViewport({ scale: targetScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await pdfPage.render({ canvasContext: ctx, viewport, canvas }).promise;
    }

    const aspect = viewport.width / Math.max(1, viewport.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82)
    );
    // Free canvas backing store immediately
    canvas.width = 0;
    canvas.height = 0;

    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    touchCache(key, url);
    return { url, aspect };
  })()
    .catch(() => null)
    .finally(() => {
      inflightRenders.delete(key);
    });

  inflightRenders.set(key, promise);
  return promise;
}

/** Releases cached PDFDocumentProxy & rendered page URLs when exiting a PDF note. */
export function releasePdfCache(noteId?: string) {
  const keysToDrop: string[] = [];
  for (const [k, url] of renderedPageCache.entries()) {
    if (!noteId || k.startsWith(`${noteId}::`)) {
      URL.revokeObjectURL(url);
      keysToDrop.push(k);
    }
  }
  keysToDrop.forEach((k) => renderedPageCache.delete(k));

  if (noteId) {
    const docPromise = openPdfDocs.get(noteId);
    openPdfDocs.delete(noteId);
    if (docPromise) {
      void docPromise.then((doc) => doc?.cleanup?.()).catch(() => {});
    }
  } else {
    openPdfDocs.forEach((p) => {
      void p.then((doc) => doc?.cleanup?.()).catch(() => {});
    });
    openPdfDocs.clear();
  }
}

function getSvgPathFromStroke(stroke: number[][]): string {
  if (!stroke.length) return '';
  const d = stroke.reduce<(string | number)[]>(
    (acc, [x0, y0], i, arr) => {
      const [x1, y1] = arr[(i + 1) % arr.length];
      acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
      return acc;
    },
    ['M', ...stroke[0], 'Q']
  );
  d.push('Z');
  return d.join(' ');
}

function drawStrokeToCanvas(ctx: CanvasRenderingContext2D, stroke: InkStroke, w: number, h: number) {
  if (!stroke.points.length) return;
  const scaled = stroke.points.map((pt) => [pt.x * w, pt.y * h, pt.p]);
  const isFountain = stroke.tool === 'fountain';
  const isHighlighter = stroke.tool === 'highlighter';
  const outline = getStroke(scaled, {
    size: isHighlighter ? Math.max(20, stroke.size * 5.2) : isFountain ? stroke.size * 2 : stroke.size * 1.45,
    thinning: isHighlighter ? 0 : isFountain ? 0.72 : 0.45,
    smoothing: 0.62,
    streamline: isFountain ? 0.45 : 0.58,
    simulatePressure: !stroke.points.some((pt) => pt.p !== 0.5),
  });
  if (!outline.length) return;
  ctx.save();
  ctx.globalAlpha = isHighlighter ? 0.28 : 1;
  ctx.fillStyle = isHighlighter && stroke.color === '#4A3540' ? '#FFE57F' : stroke.color;
  ctx.fill(new Path2D(getSvgPathFromStroke(outline)));
  ctx.restore();
}

function drawShapeToCanvas(ctx: CanvasRenderingContext2D, shape: NoteShape, w: number, h: number) {
  const x1 = shape.x1 * w;
  const y1 = shape.y1 * h;
  const x2 = shape.x2 * w;
  const y2 = shape.y2 * h;
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.lineWidth = Math.max(2, shape.size * 1.4);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (shape.kind === 'line') {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  } else if (shape.kind === 'rect') {
    ctx.rect(x1, y1, x2 - x1, y2 - y1);
  } else {
    const rx = (x2 - x1) / 2;
    const ry = (y2 - y1) / 2;
    ctx.ellipse(x1 + rx, y1 + ry, Math.abs(rx), Math.abs(ry), 0, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Imports any local PDF file (even 300-1,000+ page textbooks!) in <1 second:
 * saves the raw PDF binary once inside IndexedDB `pdf_blobs` (~10x smaller than JPEGs!)
 * and creates lightweight page shells rendered on-demand via LRU cache.
 */
export async function importPdfAsNote(file: File, folder = 'PDF Slides'): Promise<StudyNote> {
  const arrayBuffer = await file.arrayBuffer();
  const now = Date.now();
  const noteId = `pdf-${now}-${Math.random().toString(36).slice(2, 6)}`;

  // Open only to read page count & aspect ratios (zero upfront JPEG rendering!)
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
  const numPages = pdf.numPages;

  // Read exact aspect ratio for every page up to 60 pages; for huge books sample page 1
  // and refine individual page aspect ratios automatically when each page renders!
  const firstPage = await pdf.getPage(1);
  const firstVp = firstPage.getViewport({ scale: 1 });
  const defaultAspect = firstVp.width / Math.max(1, firstVp.height);

  const pages: NotePage[] = [];
  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    let aspect = defaultAspect;
    if (pageNum > 1 && numPages <= 60) {
      const p = await pdf.getPage(pageNum);
      const vp = p.getViewport({ scale: 1 });
      aspect = vp.width / Math.max(1, vp.height);
    }
    pages.push({
      id: `pg-${now}-${pageNum}`,
      html: '',
      strokes: [],
      shapes: [],
      stickers: [],
      pdfPageNum: pageNum,
      bgAspect: aspect,
    });
  }

  // Persist raw PDF binary once in IndexedDB (~10x smaller storage!)
  await savePdfBlob(noteId, arrayBuffer);
  openPdfDocs.set(noteId, Promise.resolve(pdf));

  const cleanTitle = file.name.replace(/\.pdf$/i, '') || 'Imported PDF';
  return {
    id: noteId,
    title: cleanTitle,
    folder,
    color: 'sky',
    paper: 'plain',
    pinned: false,
    isPdf: true,
    hasPdfBlob: true,
    pdfPageCount: numPages,
    memos: [],
    pages,
    createdAt: now,
    updatedAt: now,
  };
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
  const paragraphs = text.split(/\n+/);
  let cursorY = y;
  for (const para of paragraphs) {
    const words = para.split(/\s+/);
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, cursorY);
        line = word;
        cursorY += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, cursorY);
      cursorY += lineHeight;
    }
    cursorY += lineHeight * 0.25;
  }
}

/**
 * Exports all A4 pages of a note (PDF slides + paper style + typed text + vector ink + shapes + stickers)
 * into a crisp downloadable A4 PDF file.
 */
export async function exportNoteToPdf(note: StudyNote): Promise<void> {
  let pdf: jsPDF | null = null;
  const pageDataMap = note.hasPdfBlob ? await getNotePagesData(note.id) : null;
  const rawDoc = note.hasPdfBlob ? await getOrOpenPdfDoc(note.id) : null;

  for (let i = 0; i < note.pages.length; i++) {
    const shell = note.pages[i];
    const saved = pageDataMap?.[shell.id];
    const page: NotePage = saved
      ? { ...shell, html: saved.html, strokes: saved.strokes, shapes: saved.shapes, stickers: saved.stickers }
      : shell;

    let img: HTMLImageElement | null = null;
    let tempCanvas: HTMLCanvasElement | null = null;

    if (page.bgImage) {
      img = await loadImage(page.bgImage);
    } else if (rawDoc && page.pdfPageNum) {
      const pdfPage = await rawDoc.getPage(page.pdfPageNum);
      const baseVp = pdfPage.getViewport({ scale: 1 });
      const targetScale = Math.max(1.0, Math.min(1.8, 1280 / Math.max(1, baseVp.width)));
      const vp = pdfPage.getViewport({ scale: targetScale });
      tempCanvas = document.createElement('canvas');
      tempCanvas.width = Math.round(vp.width);
      tempCanvas.height = Math.round(vp.height);
      const tCtx = tempCanvas.getContext('2d');
      if (tCtx) {
        tCtx.fillStyle = '#FFFFFF';
        tCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
        await pdfPage.render({ canvasContext: tCtx, viewport: vp, canvas: tempCanvas }).promise;
      }
    }

    const srcW = img ? img.width : tempCanvas ? tempCanvas.width : 0;
    const srcH = img ? img.height : tempCanvas ? tempCanvas.height : 0;
    const hasBg = srcW > 0 && srcH > 0;
    const isLandscape = hasBg ? srcW > srcH * 1.05 : false;
    const pageW = hasBg ? (isLandscape ? 1440 : 1200) : 1240;
    const pageH = hasBg ? Math.round(pageW / Math.max(0.25, srcW / Math.max(1, srcH))) : 1754;
    const orientation: 'portrait' | 'landscape' = isLandscape ? 'landscape' : 'portrait';
    const pdfFormat: [number, number] = hasBg ? [pageW * 0.5, pageH * 0.5] : [595.28, 841.89];

    if (!pdf) {
      pdf = new jsPDF({ orientation, unit: 'pt', format: pdfFormat });
    } else {
      pdf.addPage(pdfFormat, orientation);
    }

    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = note.darkPaper && !hasBg ? '#2B212A' : '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);

    // Draw imported PDF slide background edge-to-edge OR paper lines/dots/grid
    if (img) {
      ctx.drawImage(img, 0, 0, pageW, pageH);
    } else if (tempCanvas) {
      ctx.drawImage(tempCanvas, 0, 0, pageW, pageH);
      tempCanvas.width = 0;
      tempCanvas.height = 0;
    } else if (note.paper === 'lined') {
      ctx.strokeStyle = 'rgba(224, 97, 132, 0.22)';
      ctx.lineWidth = 1.5;
      for (let y = 180; y < pageH - 80; y += 52) {
        ctx.beginPath();
        ctx.moveTo(90, y);
        ctx.lineTo(pageW - 70, y);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 143, 171, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(90, 140);
      ctx.lineTo(90, pageH - 60);
      ctx.stroke();
    } else if (note.paper === 'dotted') {
      ctx.fillStyle = 'rgba(123, 95, 201, 0.28)';
      for (let y = 160; y < pageH - 60; y += 34) {
        for (let x = 70; x < pageW - 60; x += 34) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (note.paper === 'grid') {
      ctx.strokeStyle = 'rgba(224, 97, 132, 0.14)';
      ctx.lineWidth = 1.2;
      for (let y = 140; y < pageH - 60; y += 40) {
        ctx.beginPath();
        ctx.moveTo(60, y);
        ctx.lineTo(pageW - 60, y);
        ctx.stroke();
      }
      for (let x = 60; x < pageW - 60; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 140);
        ctx.lineTo(x, pageH - 60);
        ctx.stroke();
      }
    }

    // Header title
    if (!hasBg) {
      ctx.fillStyle = note.darkPaper ? '#F9EEF2' : '#4A3540';
      ctx.font = 'bold 42px sans-serif';
      const head = i === 0 ? note.title.trim() || 'Untitled Note' : `${note.title.trim() || 'Untitled Note'} — Page ${i + 1}`;
      ctx.fillText(head, 110, 105);
      ctx.strokeStyle = note.darkPaper ? '#463544' : '#FFD1DF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(60, 130);
      ctx.lineTo(pageW - 60, 130);
      ctx.stroke();
    }

    // Plain extracted text content
    const plain = page.html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim();
    if (plain) {
      ctx.fillStyle = note.darkPaper ? '#F9EEF2' : '#4A3540';
      ctx.font = '26px sans-serif';
      wrapText(ctx, plain, 110, 185, pageW - 200, 44);
    }

    // Vector shapes & handwriting ink
    for (const sh of page.shapes || []) drawShapeToCanvas(ctx, sh, pageW, pageH);
    for (const st of page.strokes || []) drawStrokeToCanvas(ctx, st, pageW, pageH);

    // Stickers (respect user-resized scale!)
    for (const stk of page.stickers || []) {
      const stkPx = Math.round(64 * (stk.scale ?? 1));
      ctx.font = `${stkPx}px serif`;
      ctx.fillText(stk.emoji, stk.x * pageW, stk.y * pageH + Math.round(stkPx * 0.72));
    }

    // Page footer
    ctx.fillStyle = '#AE92A0';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`Sakura Study · Page ${i + 1} of ${note.pages.length}`, 70, pageH - 36);

    const imgData = canvas.toDataURL('image/jpeg', 0.82);
    pdf.addImage(imgData, 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight());
    canvas.width = 0;
    canvas.height = 0;
  }

  if (!pdf) return;
  const safeName = (note.title.trim() || 'sakura-note').replace(/[^a-z0-9-_ ]/gi, '').replace(/\s+/g, '-');
  pdf.save(`${safeName || 'sakura-note'}.pdf`);
}
