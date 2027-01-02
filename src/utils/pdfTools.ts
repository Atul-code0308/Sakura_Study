import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { jsPDF } from 'jspdf';
import { getStroke } from 'perfect-freehand';
import { InkStroke, NotePage, NoteShape, StudyNote } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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
 * Imports any local PDF file into an annotatable Sakura Study note.
 * Renders offline using bundled pdfjs-dist worker (no internet required!).
 */
export async function importPdfAsNote(file: File, folder = 'PDF Slides'): Promise<StudyNote> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const now = Date.now();
  const pages: NotePage[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const pdfPage = await pdf.getPage(pageNum);
    const baseVp = pdfPage.getViewport({ scale: 1 });
    // Target crisp ~1400px width regardless of PDF internal point size (keeps slides & textbooks sharp + fast!)
    const targetScale = Math.max(1.0, Math.min(2.2, 1400 / Math.max(1, baseVp.width)));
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
    const bgImage = canvas.toDataURL('image/jpeg', 0.84);
    const bgAspect = viewport.width / Math.max(1, viewport.height);
    pages.push({
      id: `pg-${now}-${pageNum}`,
      html: '',
      strokes: [],
      shapes: [],
      stickers: [],
      bgImage,
      bgAspect,
    });
  }

  const cleanTitle = file.name.replace(/\.pdf$/i, '') || 'Imported PDF';
  return {
    id: `pdf-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    folder,
    color: 'sky',
    paper: 'plain',
    pinned: false,
    isPdf: true,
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

  for (let i = 0; i < note.pages.length; i++) {
    const page = note.pages[i];
    const img = page.bgImage ? await loadImage(page.bgImage) : null;
    const isLandscape = img ? img.width > img.height * 1.05 : false;
    const pageW = img ? (isLandscape ? 1600 : 1240) : 1240;
    const pageH = img ? Math.round(pageW / Math.max(0.25, img.width / Math.max(1, img.height))) : 1754;
    const orientation: 'portrait' | 'landscape' = isLandscape ? 'landscape' : 'portrait';
    const pdfFormat: [number, number] = img ? [pageW * 0.5, pageH * 0.5] : [595.28, 841.89];

    if (!pdf) {
      pdf = new jsPDF({ orientation, unit: 'pt', format: pdfFormat });
    } else {
      pdf.addPage(pdfFormat, orientation);
    }

    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = note.darkPaper && !page.bgImage ? '#2B212A' : '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);

    // Draw imported PDF slide background edge-to-edge OR paper lines/dots/grid
    if (img) {
      ctx.drawImage(img, 0, 0, pageW, pageH);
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
    if (!page.bgImage) {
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

    const imgData = canvas.toDataURL('image/jpeg', 0.88);
    pdf.addImage(imgData, 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight());
  }

  if (!pdf) return;
  const safeName = (note.title.trim() || 'sakura-note').replace(/[^a-z0-9-_ ]/gi, '').replace(/\s+/g, '-');
  pdf.save(`${safeName || 'sakura-note'}.pdf`);
}
