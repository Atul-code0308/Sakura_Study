import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getStroke } from 'perfect-freehand';
import { Trash2, X } from 'lucide-react';
import {
  InkPoint,
  InkStroke,
  NotePage,
  NoteShape,
  NoteSticker,
  NoteToolMode,
  PaperStyle,
  ShapeKind,
} from '../types';

interface NoteA4PageProps {
  noteTitle: string;
  page: NotePage;
  pageIndex: number;
  totalPages: number;
  paperStyle: PaperStyle;
  toolMode: NoteToolMode;
  shapeKind: ShapeKind;
  inkColor: string;
  inkSize: number;
  palmReject: boolean;
  onTitleChange: (title: string) => void;
  onHtmlChange: (html: string) => void;
  onAddStroke: (stroke: InkStroke) => void;
  onAddShape: (shape: NoteShape) => void;
  onEraseItems: (strokeIds: string[], shapeIds: string[]) => void;
  onMoveItems: (
    strokeIds: string[],
    shapeIds: string[],
    dx: number,
    dy: number
  ) => void;
  onUpdateSticker: (stickerId: string, x: number, y: number) => void;
  onDeleteSticker: (stickerId: string) => void;
  onDeletePage: () => void;
  onFocusPage: () => void;
  onToast: (msg: string) => void;
}

interface LassoBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  strokeIds: string[];
  shapeIds: string[];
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

function renderVectorStroke(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  width: number,
  height: number,
  offsetX = 0,
  offsetY = 0
) {
  if (stroke.points.length === 0) return;
  const scaled = stroke.points.map((pt) => [
    (pt.x + offsetX) * width,
    (pt.y + offsetY) * height,
    pt.p,
  ]);
  const isFountain = stroke.tool === 'fountain';
  const isHighlighter = stroke.tool === 'highlighter';

  const outline = getStroke(scaled, {
    size: isHighlighter ? Math.max(14, stroke.size * 3.8) : isFountain ? stroke.size * 1.4 : stroke.size,
    thinning: isHighlighter ? 0 : isFountain ? 0.72 : 0.45,
    smoothing: 0.62,
    streamline: isFountain ? 0.45 : 0.58,
    simulatePressure: !stroke.points.some((pt) => pt.p !== 0.5),
  });

  if (!outline.length) return;
  const path = new Path2D(getSvgPathFromStroke(outline));
  ctx.save();
  ctx.globalAlpha = isHighlighter ? 0.28 : 1;
  ctx.fillStyle = isHighlighter && stroke.color === '#4A3540' ? '#FFE57F' : stroke.color;
  ctx.fill(path);
  ctx.restore();
}

function renderVectorShape(
  ctx: CanvasRenderingContext2D,
  shape: NoteShape,
  width: number,
  height: number,
  offsetX = 0,
  offsetY = 0
) {
  const x1 = (shape.x1 + offsetX) * width;
  const y1 = (shape.y1 + offsetY) * height;
  const x2 = (shape.x2 + offsetX) * width;
  const y2 = (shape.y2 + offsetY) * height;
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.lineWidth = Math.max(2, shape.size);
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

function pointNearStroke(pt: InkPoint, stroke: InkStroke, hitRadiusNorm: number): boolean {
  const r2 = hitRadiusNorm * hitRadiusNorm;
  for (let i = 0; i < stroke.points.length; i++) {
    const dx = stroke.points[i].x - pt.x;
    const dy = stroke.points[i].y - pt.y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

function pointNearShape(pt: InkPoint, sh: NoteShape, tol = 0.03): boolean {
  const minX = Math.min(sh.x1, sh.x2) - tol;
  const maxX = Math.max(sh.x1, sh.x2) + tol;
  const minY = Math.min(sh.y1, sh.y2) - tol;
  const maxY = Math.max(sh.y1, sh.y2) + tol;
  if (pt.x < minX || pt.x > maxX || pt.y < minY || pt.y > maxY) return false;
  if (sh.kind === 'line') {
    const vx = sh.x2 - sh.x1;
    const vy = sh.y2 - sh.y1;
    const len2 = vx * vx + vy * vy || 1e-6;
    const t = Math.max(0, Math.min(1, ((pt.x - sh.x1) * vx + (pt.y - sh.y1) * vy) / len2));
    const projX = sh.x1 + t * vx;
    const projY = sh.y1 + t * vy;
    return Math.hypot(pt.x - projX, pt.y - projY) <= tol;
  }
  return true;
}

function strokeInsideBox(stroke: InkStroke, minX: number, minY: number, maxX: number, maxY: number): boolean {
  return stroke.points.some((p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY);
}

function shapeInsideBox(sh: NoteShape, minX: number, minY: number, maxX: number, maxY: number): boolean {
  const cx = (sh.x1 + sh.x2) / 2;
  const cy = (sh.y1 + sh.y2) / 2;
  return cx >= minX && cx <= maxX && cy >= minY && cy <= maxY;
}

export const NoteA4Page: React.FC<NoteA4PageProps> = ({
  noteTitle,
  page,
  pageIndex,
  totalPages,
  paperStyle,
  toolMode,
  shapeKind,
  inkColor,
  inkSize,
  palmReject,
  onTitleChange,
  onHtmlChange,
  onAddStroke,
  onAddShape,
  onEraseItems,
  onMoveItems,
  onUpdateSticker,
  onDeleteSticker,
  onDeletePage,
  onFocusPage,
  onToast,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const editableRef = useRef<HTMLDivElement | null>(null);

  const strokesRef = useRef<InkStroke[]>(page.strokes);
  const shapesRef = useRef<NoteShape[]>(page.shapes || []);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const previewShapeRef = useRef<NoteShape | null>(null);
  const erasedStrokesRef = useRef<Set<string>>(new Set());
  const erasedShapesRef = useRef<Set<string>>(new Set());

  const lassoRef = useRef<LassoBox | null>(null);
  const lassoPreviewRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const lassoDragStartRef = useRef<InkPoint | null>(null);
  const lassoDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const isDrawingRef = useRef(false);

  const [activeStickerId, setActiveStickerId] = useState<string | null>(null);
  const stickerDragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  strokesRef.current = page.strokes;
  shapesRef.current = page.shapes || [];

  // Clear lasso when switching away from lasso mode
  useEffect(() => {
    if (toolMode !== 'lasso') {
      lassoRef.current = null;
      lassoPreviewRef.current = null;
      lassoDeltaRef.current = { dx: 0, dy: 0 };
      redraw();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolMode]);

  useEffect(() => {
    if (editableRef.current && editableRef.current.innerHTML !== page.html) {
      editableRef.current.innerHTML = page.html;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const ctx = canvas.getContext('2d', { desynchronized: true }) || canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const activeLasso = lassoRef.current;
    const delta = lassoDeltaRef.current;
    const lassoStrokeSet = activeLasso ? new Set(activeLasso.strokeIds) : null;
    const lassoShapeSet = activeLasso ? new Set(activeLasso.shapeIds) : null;

    for (const sh of shapesRef.current) {
      if (erasedShapesRef.current.has(sh.id)) continue;
      const ox = lassoShapeSet?.has(sh.id) ? delta.dx : 0;
      const oy = lassoShapeSet?.has(sh.id) ? delta.dy : 0;
      renderVectorShape(ctx, sh, w, h, ox, oy);
    }

    for (const s of strokesRef.current) {
      if (erasedStrokesRef.current.has(s.id)) continue;
      const ox = lassoStrokeSet?.has(s.id) ? delta.dx : 0;
      const oy = lassoStrokeSet?.has(s.id) ? delta.dy : 0;
      renderVectorStroke(ctx, s, w, h, ox, oy);
    }

    if (previewShapeRef.current) {
      renderVectorShape(ctx, previewShapeRef.current, w, h);
    }
    if (activeStrokeRef.current) {
      renderVectorStroke(ctx, activeStrokeRef.current, w, h);
    }

    // Draw lasso box overlay
    const box = lassoPreviewRef.current || activeLasso;
    if (box) {
      ctx.save();
      const bx = (box.x1 + (activeLasso && !lassoPreviewRef.current ? delta.dx : 0)) * w;
      const by = (box.y1 + (activeLasso && !lassoPreviewRef.current ? delta.dy : 0)) * h;
      const bw = (box.x2 - box.x1) * w;
      const bh = (box.y2 - box.y1) * h;
      ctx.fillStyle = 'rgba(123, 95, 201, 0.08)';
      ctx.strokeStyle = '#7B5FC9';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.restore();
    }
  }, []);

  useEffect(() => {
    redraw();
  }, [page.strokes, page.shapes, redraw]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => redraw());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [redraw]);

  const toNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
      p: e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (toolMode === 'type') return;
    if (palmReject && e.pointerType === 'touch') return;
    if (e.button !== 0 && e.button !== 5 && e.buttons !== 32) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onFocusPage();
    setActiveStickerId(null);
    isDrawingRef.current = true;
    erasedStrokesRef.current.clear();
    erasedShapesRef.current.clear();

    const useEraser = toolMode === 'eraser' || e.button === 5 || e.buttons === 32;
    const pt = toNormPoint(e);

    if (useEraser) {
      for (const s of strokesRef.current) {
        if (pointNearStroke(pt, s, 0.032)) erasedStrokesRef.current.add(s.id);
      }
      for (const sh of shapesRef.current) {
        if (pointNearShape(pt, sh, 0.032)) erasedShapesRef.current.add(sh.id);
      }
      redraw();
      return;
    }

    if (toolMode === 'shape') {
      previewShapeRef.current = {
        id: `sh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: shapeKind,
        color: inkColor,
        size: inkSize,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
      };
      redraw();
      return;
    }

    if (toolMode === 'lasso') {
      const box = lassoRef.current;
      if (
        box &&
        pt.x >= Math.min(box.x1, box.x2) &&
        pt.x <= Math.max(box.x1, box.x2) &&
        pt.y >= Math.min(box.y1, box.y2) &&
        pt.y <= Math.max(box.y1, box.y2)
      ) {
        lassoDragStartRef.current = pt;
        lassoDeltaRef.current = { dx: 0, dy: 0 };
        return;
      }
      lassoRef.current = null;
      lassoDragStartRef.current = null;
      lassoPreviewRef.current = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      redraw();
      return;
    }

    activeStrokeRef.current = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: toolMode,
      color: inkColor,
      size: inkSize,
      points: [pt],
    };
    redraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    if (palmReject && e.pointerType === 'touch') return;
    e.preventDefault();

    const useEraser = toolMode === 'eraser' || e.button === 5 || e.buttons === 32;
    const pt = toNormPoint(e);

    if (useEraser) {
      let changed = false;
      for (const s of strokesRef.current) {
        if (!erasedStrokesRef.current.has(s.id) && pointNearStroke(pt, s, 0.032)) {
          erasedStrokesRef.current.add(s.id);
          changed = true;
        }
      }
      for (const sh of shapesRef.current) {
        if (!erasedShapesRef.current.has(sh.id) && pointNearShape(pt, sh, 0.032)) {
          erasedShapesRef.current.add(sh.id);
          changed = true;
        }
      }
      if (changed) redraw();
      return;
    }

    if (toolMode === 'shape' && previewShapeRef.current) {
      previewShapeRef.current.x2 = pt.x;
      previewShapeRef.current.y2 = pt.y;
      redraw();
      return;
    }

    if (toolMode === 'lasso') {
      if (lassoDragStartRef.current && lassoRef.current) {
        lassoDeltaRef.current = {
          dx: pt.x - lassoDragStartRef.current.x,
          dy: pt.y - lassoDragStartRef.current.y,
        };
      } else if (lassoPreviewRef.current) {
        lassoPreviewRef.current.x2 = pt.x;
        lassoPreviewRef.current.y2 = pt.y;
      }
      redraw();
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;
    const native = e.nativeEvent as PointerEvent;
    const events = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native];
    const rect = e.currentTarget.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    for (const ev of events) {
      active.points.push({
        x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / w)),
        y: Math.max(0, Math.min(1, (ev.clientY - rect.top) / h)),
        p: ev.pointerType === 'pen' && ev.pressure > 0 ? ev.pressure : 0.5,
      });
    }
    redraw();
  };

  const finishPointer = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    if (erasedStrokesRef.current.size > 0 || erasedShapesRef.current.size > 0) {
      const sIds = Array.from(erasedStrokesRef.current);
      const shIds = Array.from(erasedShapesRef.current);
      erasedStrokesRef.current.clear();
      erasedShapesRef.current.clear();
      onEraseItems(sIds, shIds);
      return;
    }

    if (previewShapeRef.current) {
      const done = previewShapeRef.current;
      previewShapeRef.current = null;
      if (Math.hypot(done.x2 - done.x1, done.y2 - done.y1) > 0.01) {
        onAddShape(done);
      } else {
        redraw();
      }
      return;
    }

    if (toolMode === 'lasso') {
      if (lassoDragStartRef.current && lassoRef.current) {
        const { dx, dy } = lassoDeltaRef.current;
        const box = lassoRef.current;
        lassoDragStartRef.current = null;
        lassoDeltaRef.current = { dx: 0, dy: 0 };
        if (Math.hypot(dx, dy) > 0.004) {
          lassoRef.current = {
            ...box,
            x1: box.x1 + dx,
            y1: box.y1 + dy,
            x2: box.x2 + dx,
            y2: box.y2 + dy,
          };
          onMoveItems(box.strokeIds, box.shapeIds, dx, dy);
        }
        redraw();
        return;
      }

      if (lassoPreviewRef.current) {
        const p = lassoPreviewRef.current;
        lassoPreviewRef.current = null;
        const minX = Math.min(p.x1, p.x2);
        const maxX = Math.max(p.x1, p.x2);
        const minY = Math.min(p.y1, p.y2);
        const maxY = Math.max(p.y1, p.y2);
        const strokeIds = strokesRef.current
          .filter((s) => strokeInsideBox(s, minX, minY, maxX, maxY))
          .map((s) => s.id);
        const shapeIds = shapesRef.current
          .filter((sh) => shapeInsideBox(sh, minX, minY, maxX, maxY))
          .map((sh) => sh.id);

        if (strokeIds.length + shapeIds.length > 0) {
          lassoRef.current = { x1: minX, y1: minY, x2: maxX, y2: maxY, strokeIds, shapeIds };
          onToast(`Selected ${strokeIds.length + shapeIds.length} item(s) — drag inside box to move!`);
        } else {
          lassoRef.current = null;
        }
        redraw();
      }
      return;
    }

    if (activeStrokeRef.current) {
      const done = activeStrokeRef.current;
      activeStrokeRef.current = null;
      if (done.points.length >= 1) onAddStroke(done);
    }
  };

  // Draggable cute stickers
  const handleStickerDown = (e: React.PointerEvent<HTMLDivElement>, st: NoteSticker) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveStickerId(st.id);
    stickerDragRef.current = {
      id: st.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: st.x,
      origY: st.y,
    };
  };

  const handleStickerMove = (e: React.PointerEvent<HTMLDivElement>, st: NoteSticker) => {
    const drag = stickerDragRef.current;
    const wrap = wrapRef.current;
    if (!drag || drag.id !== st.id || !wrap) return;
    e.stopPropagation();
    const rect = wrap.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.92, drag.origX + (e.clientX - drag.startX) / Math.max(1, rect.width)));
    const ny = Math.max(0.02, Math.min(0.92, drag.origY + (e.clientY - drag.startY) / Math.max(1, rect.height)));
    e.currentTarget.style.left = `${nx * 100}%`;
    e.currentTarget.style.top = `${ny * 100}%`;
    e.currentTarget.dataset.nx = String(nx);
    e.currentTarget.dataset.ny = String(ny);
  };

  const handleStickerUp = (e: React.PointerEvent<HTMLDivElement>, st: NoteSticker) => {
    if (!stickerDragRef.current || stickerDragRef.current.id !== st.id) return;
    stickerDragRef.current = null;
    const nx = Number(e.currentTarget.dataset.nx);
    const ny = Number(e.currentTarget.dataset.ny);
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) {
      onUpdateSticker(st.id, nx, ny);
    }
  };

  const isDrawingMode = toolMode !== 'type';
  const paperClass =
    page.bgImage
      ? ''
      : paperStyle === 'lined'
      ? 'a4-paper-lined'
      : paperStyle === 'dotted'
      ? 'a4-paper-dotted'
      : paperStyle === 'grid'
      ? 'a4-paper-grid'
      : '';

  const totalMarks = page.strokes.length + (page.shapes?.length || 0);

  return (
    <div className="a4-sheet">
      <div className="a4-sheet-head">
        <div style={{ flex: 1, minWidth: 0 }}>
          {pageIndex === 0 ? (
            <input
              type="text"
              className="a4-title-input"
              placeholder="Untitled A4 Note..."
              value={noteTitle}
              onChange={(e) => onTitleChange(e.target.value)}
            />
          ) : (
            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--cocoa-muted)' }}>
              {noteTitle.trim() || 'Untitled Note'} — Page {pageIndex + 1}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span className="badge" style={{ fontSize: '0.66rem' }}>
            {page.bgImage ? 'PDF' : 'A4'} · {pageIndex + 1}
          </span>
          {totalPages > 1 && (
            <button
              type="button"
              className="icon-btn danger"
              style={{ width: 28, height: 28, borderRadius: 10 }}
              onClick={onDeletePage}
              title={`Delete page ${pageIndex + 1}`}
              aria-label={`Delete page ${pageIndex + 1}`}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="a4-body-wrap" ref={wrapRef} onClick={() => setActiveStickerId(null)}>
        {page.bgImage && (
          <img
            src={page.bgImage}
            alt={`PDF page ${pageIndex + 1}`}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              pointerEvents: 'none',
              userSelect: 'none',
              zIndex: 0,
              background: '#FFFFFF',
            }}
          />
        )}

        <div
          ref={editableRef}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          data-placeholder={
            page.bgImage
              ? ''
              : pageIndex === 0
              ? 'Start typing here, or switch Mode → Pen / Fountain / Shape to draw…'
              : 'Continue writing on this fresh A4 sheet…'
          }
          className={`a4-editable ${paperClass}`}
          style={{ position: 'relative', zIndex: 1, background: page.bgImage ? 'transparent' : undefined }}
          onFocus={onFocusPage}
          onInput={(e) => onHtmlChange(e.currentTarget.innerHTML)}
        />

        <canvas
          ref={canvasRef}
          className="a4-ink-canvas"
          style={{
            pointerEvents: isDrawingMode ? 'auto' : 'none',
            touchAction: isDrawingMode ? 'none' : 'auto',
            cursor:
              toolMode === 'eraser'
                ? 'cell'
                : toolMode === 'lasso'
                ? 'move'
                : isDrawingMode
                ? 'crosshair'
                : 'default',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
        />

        {/* Cute Draggable Stickers Layer */}
        {(page.stickers || []).map((st) => (
          <div
            key={st.id}
            style={{
              position: 'absolute',
              left: `${st.x * 100}%`,
              top: `${st.y * 100}%`,
              fontSize: '2.1rem',
              lineHeight: 1,
              cursor: 'grab',
              touchAction: 'none',
              userSelect: 'none',
              zIndex: 8,
              padding: 3,
              borderRadius: 12,
              border: activeStickerId === st.id ? '1.5px dashed var(--sakura)' : '1.5px solid transparent',
            }}
            onClick={(e) => {
              e.stopPropagation();
              setActiveStickerId(st.id);
            }}
            onPointerDown={(e) => handleStickerDown(e, st)}
            onPointerMove={(e) => handleStickerMove(e, st)}
            onPointerUp={(e) => handleStickerUp(e, st)}
          >
            <span>{st.emoji}</span>
            {activeStickerId === st.id && (
              <button
                type="button"
                aria-label="Delete sticker"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSticker(st.id);
                  setActiveStickerId(null);
                }}
                style={{
                  position: 'absolute',
                  top: -8,
                  right: -8,
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  border: 'none',
                  background: '#FF7AA2',
                  color: '#FFFFFF',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <X size={11} strokeWidth={3} />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="a4-sheet-foot">
        <span>
          Sakura Study · {totalMarks} mark{totalMarks === 1 ? '' : 's'}
          {(page.stickers?.length || 0) > 0 ? ` · ${page.stickers?.length} sticker${page.stickers?.length === 1 ? '' : 's'}` : ''}
        </span>
        <span>Page {pageIndex + 1} of {totalPages}</span>
      </div>
    </div>
  );
};
