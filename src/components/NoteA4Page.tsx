import React, { useCallback, useEffect, useRef } from 'react';
import { getStroke } from 'perfect-freehand';
import { Trash2 } from 'lucide-react';
import { InkPoint, InkStroke, NotePage, NoteToolMode, PaperStyle } from '../types';

interface NoteA4PageProps {
  noteTitle: string;
  page: NotePage;
  pageIndex: number;
  totalPages: number;
  paperStyle: PaperStyle;
  toolMode: NoteToolMode;
  inkColor: string;
  inkSize: number;
  palmReject: boolean;
  onTitleChange: (title: string) => void;
  onHtmlChange: (html: string) => void;
  onAddStroke: (stroke: InkStroke) => void;
  onEraseStrokeIds: (ids: string[]) => void;
  onDeletePage: () => void;
  onFocusPage: () => void;
}

function getSvgPathFromStroke(stroke: number[][]): string {
  if (!stroke.length) return '';
  const d = stroke.reduce< (string | number)[] >(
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
  height: number
) {
  if (stroke.points.length === 0) return;
  const scaled = stroke.points.map((pt) => [pt.x * width, pt.y * height, pt.p]);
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

function pointNearStroke(pt: InkPoint, stroke: InkStroke, hitRadiusNorm: number): boolean {
  const r2 = hitRadiusNorm * hitRadiusNorm;
  for (let i = 0; i < stroke.points.length; i++) {
    const dx = stroke.points[i].x - pt.x;
    const dy = stroke.points[i].y - pt.y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

export const NoteA4Page: React.FC<NoteA4PageProps> = ({
  noteTitle,
  page,
  pageIndex,
  totalPages,
  paperStyle,
  toolMode,
  inkColor,
  inkSize,
  palmReject,
  onTitleChange,
  onHtmlChange,
  onAddStroke,
  onEraseStrokeIds,
  onDeletePage,
  onFocusPage,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const editableRef = useRef<HTMLDivElement | null>(null);
  const strokesRef = useRef<InkStroke[]>(page.strokes);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const erasedIdsRef = useRef<Set<string>>(new Set());
  const isDrawingRef = useRef(false);

  strokesRef.current = page.strokes;

  // Populate contenteditable once per page id so typing cursor never jumps!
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

    for (const s of strokesRef.current) {
      if (erasedIdsRef.current.has(s.id)) continue;
      renderVectorStroke(ctx, s, w, h);
    }
    if (activeStrokeRef.current) {
      renderVectorStroke(ctx, activeStrokeRef.current, w, h);
    }
  }, []);

  useEffect(() => {
    redraw();
  }, [page.strokes, redraw]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => redraw());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [redraw]);

  const toNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    return { x, y, p };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (toolMode === 'type') return;
    // True software palm rejection: ignore finger/palm touches when Palm Reject is ON
    if (palmReject && e.pointerType === 'touch') return;
    // Only primary button (or stylus eraser side-button!)
    if (e.button !== 0 && e.button !== 5 && e.buttons !== 32) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onFocusPage();
    isDrawingRef.current = true;
    erasedIdsRef.current.clear();

    // S Pen / USI stylus side-button shortcut automatically activates eraser!
    const useEraser = toolMode === 'eraser' || e.button === 5 || e.buttons === 32;
    const pt = toNormPoint(e);

    if (useEraser) {
      for (const s of strokesRef.current) {
        if (pointNearStroke(pt, s, 0.032)) erasedIdsRef.current.add(s.id);
      }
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
    // Read ALL high-frequency coalesced stylus points between screen refreshes (120-240 Hz!)
    const native = e.nativeEvent as PointerEvent;
    const events = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native];
    const rect = e.currentTarget.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);

    if (useEraser) {
      let changed = false;
      for (const ev of events) {
        const pt: InkPoint = {
          x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / w)),
          y: Math.max(0, Math.min(1, (ev.clientY - rect.top) / h)),
          p: 0.5,
        };
        for (const s of strokesRef.current) {
          if (!erasedIdsRef.current.has(s.id) && pointNearStroke(pt, s, 0.032)) {
            erasedIdsRef.current.add(s.id);
            changed = true;
          }
        }
      }
      if (changed) redraw();
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;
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

    if (erasedIdsRef.current.size > 0) {
      const ids = Array.from(erasedIdsRef.current);
      erasedIdsRef.current.clear();
      onEraseStrokeIds(ids);
      return;
    }

    if (activeStrokeRef.current) {
      const done = activeStrokeRef.current;
      activeStrokeRef.current = null;
      if (done.points.length >= 1) onAddStroke(done);
    }
  };

  const isDrawingMode = toolMode !== 'type';
  const paperClass =
    paperStyle === 'lined'
      ? 'a4-paper-lined'
      : paperStyle === 'dotted'
      ? 'a4-paper-dotted'
      : paperStyle === 'grid'
      ? 'a4-paper-grid'
      : '';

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
            A4 · {pageIndex + 1}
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

      <div className="a4-body-wrap" ref={wrapRef}>
        <div
          ref={editableRef}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          data-placeholder={
            pageIndex === 0
              ? 'Start typing here, or switch Mode → Pen / Fountain to write with your stylus…'
              : 'Continue writing on this fresh A4 sheet…'
          }
          className={`a4-editable ${paperClass}`}
          onFocus={onFocusPage}
          onInput={(e) => onHtmlChange(e.currentTarget.innerHTML)}
        />
        <canvas
          ref={canvasRef}
          className="a4-ink-canvas"
          style={{
            pointerEvents: isDrawingMode ? 'auto' : 'none',
            touchAction: isDrawingMode ? 'none' : 'auto',
            cursor: toolMode === 'eraser' ? 'cell' : isDrawingMode ? 'crosshair' : 'default',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
        />
      </div>

      <div className="a4-sheet-foot">
        <span>Sakura Study · {page.strokes.length} stroke{page.strokes.length === 1 ? '' : 's'}</span>
        <span>Page {pageIndex + 1} of {totalPages}</span>
      </div>
    </div>
  );
};
