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
import { renderPdfPageOnDemand } from '../utils/pdfTools';

export interface LassoTransform {
  cx: number;
  cy: number;
  dx: number;
  dy: number;
  scale: number;
  angle: number; // radians
}

interface NoteA4PageProps {
  noteId?: string;
  noteTitle: string;
  page: NotePage;
  pageIndex: number;
  totalPages: number;
  paperStyle: PaperStyle;
  darkPaper?: boolean;
  hasPdfBlob?: boolean;
  isActiveWindow?: boolean;
  toolMode: NoteToolMode;
  shapeKind: ShapeKind;
  inkColor: string;
  inkSize: number;
  palmReject: boolean;
  onTitleChange: (title: string) => void;
  onHtmlChange: (pageId: string, html: string) => void;
  onAddStroke: (pageId: string, stroke: InkStroke) => void;
  onAddShape: (pageId: string, shape: NoteShape) => void;
  onEraseItems: (pageId: string, strokeIds: string[], shapeIds: string[]) => void;
  onTransformItems: (
    pageId: string,
    strokeIds: string[],
    shapeIds: string[],
    transform: LassoTransform
  ) => void;
  onUpdateSticker: (pageId: string, stickerId: string, x: number, y: number, scale?: number) => void;
  onDeleteSticker: (pageId: string, stickerId: string) => void;
  onBeginStickerEdit?: () => void;
  onEndStickerEdit?: () => void;
  onDeletePage: (pageId: string) => void;
  onFocusPage: (pageId: string) => void;
  onAutoEnableStylusOnly?: () => void;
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

function transformPoint(
  x: number,
  y: number,
  tf: LassoTransform
): { x: number; y: number } {
  const vx = (x - tf.cx) * tf.scale;
  const vy = (y - tf.cy) * tf.scale;
  const cos = Math.cos(tf.angle);
  const sin = Math.sin(tf.angle);
  return {
    x: tf.cx + (vx * cos - vy * sin) + tf.dx,
    y: tf.cy + (vx * sin + vy * cos) + tf.dy,
  };
}

function resolveDisplayColor(color: string, darkPaper: boolean, isHighlighter: boolean): string {
  if (isHighlighter && color === '#4A3540') return '#FFE57F';
  if (darkPaper && color === '#4A3540') return '#F9EEF2';
  return color;
}

// Cache compiled Path2Ds per stroke + viewport size so perfect-freehand only runs ONCE per stroke!
const strokePathCache = new WeakMap<InkStroke, { key: string; path: Path2D }>();

function buildStrokePath(stroke: InkStroke, width: number, height: number): Path2D | null {
  const isFountain = stroke.tool === 'fountain';
  const isHighlighter = stroke.tool === 'highlighter';

  // Only Fountain Pen uses tilt/pressure variation; normal Pen & Highlighter stay crisp and
  // uniform at the exact stroke size selected (never auto-bolding when holding a stylus at an angle!).
  let tiltBoost = 1;
  if (isFountain) {
    let avgTilt = 0;
    let hasTilt = false;
    for (const pt of stroke.points) {
      if (typeof pt.t === 'number' && pt.t > 0.12) {
        avgTilt += pt.t;
        hasTilt = true;
      }
    }
    if (hasTilt) tiltBoost = 1 + Math.min(0.45, (avgTilt / stroke.points.length) * 0.55);
  }

  const scaled = stroke.points.map((pt) => {
    const pressure = isFountain ? (pt.t ? Math.min(1, pt.p + pt.t * 0.15) : pt.p) : 0.5;
    return [pt.x * width, pt.y * height, pressure];
  });

  const baseSize = isHighlighter
    ? Math.max(14, stroke.size * 3.8)
    : isFountain
    ? stroke.size * 1.15 * tiltBoost
    : stroke.size;

  const outline = getStroke(scaled, {
    size: baseSize,
    thinning: isFountain ? 0.45 : 0,
    smoothing: 0.58,
    streamline: isFountain ? 0.45 : 0.55,
    simulatePressure: false,
  });

  if (!outline.length) return null;
  return new Path2D(getSvgPathFromStroke(outline));
}

function renderVectorStroke(
  ctx: CanvasRenderingContext2D,
  stroke: InkStroke,
  width: number,
  height: number,
  darkPaper: boolean,
  tf?: LassoTransform,
  useCache = true,
  predictedPoints?: InkPoint[]
) {
  if (stroke.points.length === 0) return;
  const isHighlighter = stroke.tool === 'highlighter';

  let path: Path2D | null = null;
  if (!tf && useCache && (!predictedPoints || predictedPoints.length === 0)) {
    const key = `${width}x${height}`;
    const cached = strokePathCache.get(stroke);
    if (cached && cached.key === key) {
      path = cached.path;
    } else {
      path = buildStrokePath(stroke, width, height);
      if (path) strokePathCache.set(stroke, { key, path });
    }
  } else {
    const sourcePoints = predictedPoints && predictedPoints.length > 0
      ? [...stroke.points, ...predictedPoints]
      : stroke.points;

    const isFountain = stroke.tool === 'fountain';
    let tiltBoost = 1;
    if (isFountain) {
      let avgTilt = 0;
      let hasTilt = false;
      for (const pt of sourcePoints) {
        if (typeof pt.t === 'number' && pt.t > 0.12) {
          avgTilt += pt.t;
          hasTilt = true;
        }
      }
      if (hasTilt) tiltBoost = 1 + Math.min(0.45, (avgTilt / sourcePoints.length) * 0.55);
    }

    const scaled = sourcePoints.map((pt) => {
      const p2 = tf ? transformPoint(pt.x, pt.y, tf) : pt;
      const pressure = isFountain ? (pt.t ? Math.min(1, pt.p + pt.t * 0.15) : pt.p) : 0.5;
      return [p2.x * width, p2.y * height, pressure];
    });

    const baseSize = isHighlighter
      ? Math.max(14, stroke.size * 3.8)
      : isFountain
      ? stroke.size * 1.15 * tiltBoost
      : stroke.size;

    const outline = getStroke(scaled, {
      size: baseSize * (tf ? tf.scale : 1),
      thinning: isFountain ? 0.45 : 0,
      smoothing: 0.58,
      streamline: isFountain ? 0.45 : 0.55,
      simulatePressure: false,
    });

    if (!outline.length) return;
    path = new Path2D(getSvgPathFromStroke(outline));
  }

  if (!path) return;
  ctx.save();
  ctx.globalAlpha = isHighlighter ? (darkPaper ? 0.34 : 0.28) : 1;
  ctx.fillStyle = resolveDisplayColor(stroke.color, darkPaper, isHighlighter);
  ctx.fill(path);
  ctx.restore();
}

function renderVectorShape(
  ctx: CanvasRenderingContext2D,
  shape: NoteShape,
  width: number,
  height: number,
  darkPaper: boolean,
  tf?: LassoTransform
) {
  const p1 = tf ? transformPoint(shape.x1, shape.y1, tf) : { x: shape.x1, y: shape.y1 };
  const p2 = tf ? transformPoint(shape.x2, shape.y2, tf) : { x: shape.x2, y: shape.y2 };
  const x1 = p1.x * width;
  const y1 = p1.y * height;
  const x2 = p2.x * width;
  const y2 = p2.y * height;

  ctx.save();
  ctx.strokeStyle = resolveDisplayColor(shape.color, darkPaper, false);
  ctx.lineWidth = Math.max(2, shape.size * (tf ? tf.scale : 1));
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
    return Math.hypot(pt.x - (sh.x1 + t * vx), pt.y - (sh.y1 + t * vy)) <= tol;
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

function computeTiltNorm(ev: PointerEvent): number {
  if (ev.pointerType !== 'pen') return 0;
  const mag = Math.hypot(ev.tiltX || 0, ev.tiltY || 0);
  return Math.max(0, Math.min(1, mag / 60));
}

const NoteA4PageComponent: React.FC<NoteA4PageProps> = ({
  noteId,
  noteTitle,
  page,
  pageIndex,
  totalPages,
  paperStyle,
  darkPaper = false,
  hasPdfBlob = false,
  isActiveWindow = true,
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
  onTransformItems,
  onUpdateSticker,
  onDeleteSticker,
  onBeginStickerEdit,
  onEndStickerEdit,
  onDeletePage,
  onFocusPage,
  onAutoEnableStylusOnly,
  onToast,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const dryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wetCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const editableRef = useRef<HTMLDivElement | null>(null);

  const strokesRef = useRef<InkStroke[]>(page.strokes);
  const shapesRef = useRef<NoteShape[]>(page.shapes || []);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const predictedPtsRef = useRef<InkPoint[]>([]);
  const previewShapeRef = useRef<NoteShape | null>(null);
  const erasedStrokesRef = useRef<Set<string>>(new Set());
  const erasedShapesRef = useRef<Set<string>>(new Set());

  const lassoRef = useRef<LassoBox | null>(null);
  const lassoPreviewRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const lassoActionRef = useRef<'none' | 'move' | 'resize' | 'rotate'>('none');
  const lassoStartRef = useRef<{ pt: InkPoint; dist: number; angle: number } | null>(null);
  const lassoTfRef = useRef<LassoTransform>({ cx: 0.5, cy: 0.5, dx: 0, dy: 0, scale: 1, angle: 0 });
  const isDrawingRef = useRef(false);
  const dryRafRef = useRef<number | null>(null);
  const wetRafRef = useRef<number | null>(null);
  const sizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 1, h: 1, dpr: 1 });

  const [activeStickerId, setActiveStickerId] = useState<string | null>(null);
  const [lazyPdfUrl, setLazyPdfUrl] = useState<string | null>(null);
  const [lazyPdfAspect, setLazyPdfAspect] = useState<number | undefined>(page.bgAspect);

  const isPdfPage = Boolean(page.bgImage || (hasPdfBlob && page.pdfPageNum));
  const resolvedBgSrc = page.bgImage || (isActiveWindow ? lazyPdfUrl : null);
  const resolvedAspect = lazyPdfAspect || page.bgAspect;

  // On-demand PDF rendering: ONLY renders when page is near the viewport!
  useEffect(() => {
    if (!hasPdfBlob || !noteId || !page.pdfPageNum || !isActiveWindow) {
      setLazyPdfUrl(null);
      return;
    }
    let cancelled = false;
    void renderPdfPageOnDemand(noteId, page.pdfPageNum).then((res) => {
      if (cancelled || !res) return;
      setLazyPdfUrl(res.url);
      if (res.aspect > 0) setLazyPdfAspect(res.aspect);
    });
    return () => {
      cancelled = true;
    };
  }, [hasPdfBlob, noteId, page.pdfPageNum, isActiveWindow]);
  const stickerDragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    scale: number;
  } | null>(null);
  const stickerResizeRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origScale: number;
    x: number;
    y: number;
    parentEl: HTMLElement;
  } | null>(null);

  strokesRef.current = page.strokes;
  shapesRef.current = page.shapes || [];

  const syncCanvasSizes = useCallback(() => {
    const wrap = wrapRef.current;
    const dry = dryCanvasRef.current;
    const wet = wetCanvasRef.current;
    if (!wrap || !dry || !wet) return null;

    const w = Math.max(1, Math.round(wrap.clientWidth));
    const h = Math.max(1, Math.round(wrap.clientHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);

    if (dry.width !== pw || dry.height !== ph) {
      dry.width = pw;
      dry.height = ph;
    }
    if (wet.width !== pw || wet.height !== ph) {
      wet.width = pw;
      wet.height = ph;
    }
    sizeRef.current = { w, h, dpr };
    return sizeRef.current;
  }, []);

  /** Dry layer: renders committed strokes & shapes using cached Path2Ds (rarely runs!) */
  const redrawDry = useCallback(() => {
    const canvas = dryCanvasRef.current;
    const sz = syncCanvasSizes();
    if (!canvas || !sz) return;
    const { w, h, dpr } = sz;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const activeLasso = lassoRef.current;
    const tf = lassoTfRef.current;
    const isTransforming = Boolean(activeLasso && lassoActionRef.current !== 'none');
    const lassoStrokeSet = activeLasso && isTransforming ? new Set(activeLasso.strokeIds) : null;
    const lassoShapeSet = activeLasso && isTransforming ? new Set(activeLasso.shapeIds) : null;

    for (const sh of shapesRef.current) {
      if (erasedShapesRef.current.has(sh.id)) continue;
      renderVectorShape(
        ctx,
        sh,
        w,
        h,
        darkPaper,
        lassoShapeSet?.has(sh.id) ? tf : undefined
      );
    }

    for (const s of strokesRef.current) {
      if (erasedStrokesRef.current.has(s.id)) continue;
      const itemTf = lassoStrokeSet?.has(s.id) ? tf : undefined;
      renderVectorStroke(ctx, s, w, h, darkPaper, itemTf, !itemTf);
    }
  }, [darkPaper, syncCanvasSizes]);

  /** Wet layer: ONLY clears & redraws the single active stroke / preview shape / lasso box! */
  const redrawWet = useCallback(() => {
    const canvas = wetCanvasRef.current;
    if (!canvas) return;
    if (sizeRef.current.w <= 1 || sizeRef.current.h <= 1) {
      const sz = syncCanvasSizes();
      if (!sz) return;
    }

    const ctx = canvas.getContext('2d', { desynchronized: true }) || canvas.getContext('2d');
    if (!ctx) return;
    const cw = sizeRef.current.w;
    const ch = sizeRef.current.h;
    ctx.setTransform(sizeRef.current.dpr, 0, 0, sizeRef.current.dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    if (previewShapeRef.current) {
      renderVectorShape(ctx, previewShapeRef.current, cw, ch, darkPaper);
    }
    if (activeStrokeRef.current) {
      renderVectorStroke(
        ctx,
        activeStrokeRef.current,
        cw,
        ch,
        darkPaper,
        undefined,
        false,
        predictedPtsRef.current
      );
    }

    const activeLasso = lassoRef.current;
    const tf = lassoTfRef.current;
    if (lassoPreviewRef.current) {
      const p = lassoPreviewRef.current;
      ctx.save();
      ctx.fillStyle = 'rgba(167, 139, 250, 0.1)';
      ctx.strokeStyle = '#9F85E8';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(p.x1 * cw, p.y1 * ch, (p.x2 - p.x1) * cw, (p.y2 - p.y1) * ch);
      ctx.strokeRect(p.x1 * cw, p.y1 * ch, (p.x2 - p.x1) * cw, (p.y2 - p.y1) * ch);
      ctx.restore();
    } else if (activeLasso) {
      const cx = ((activeLasso.x1 + activeLasso.x2) / 2 + tf.dx) * cw;
      const cy = ((activeLasso.y1 + activeLasso.y2) / 2 + tf.dy) * ch;
      const bw = Math.abs(activeLasso.x2 - activeLasso.x1) * cw * tf.scale;
      const bh = Math.abs(activeLasso.y2 - activeLasso.y1) * ch * tf.scale;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tf.angle);

      ctx.fillStyle = 'rgba(167, 139, 250, 0.08)';
      ctx.strokeStyle = '#9F85E8';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 4]);
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
      ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.moveTo(0, -bh / 2);
      ctx.lineTo(0, -bh / 2 - 22);
      ctx.strokeStyle = '#9F85E8';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, -bh / 2 - 24, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#7B5FC9';
      ctx.stroke();

      ctx.fillStyle = '#FF8FAB';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.fillRect(bw / 2 - 7, bh / 2 - 7, 14, 14);
      ctx.strokeRect(bw / 2 - 7, bh / 2 - 7, 14, 14);

      ctx.restore();
    }
  }, [darkPaper, syncCanvasSizes]);

  const scheduleDryRedraw = useCallback(() => {
    if (dryRafRef.current !== null) return;
    dryRafRef.current = requestAnimationFrame(() => {
      dryRafRef.current = null;
      redrawDry();
    });
  }, [redrawDry]);

  const scheduleWetRedraw = useCallback(() => {
    if (wetRafRef.current !== null) return;
    wetRafRef.current = requestAnimationFrame(() => {
      wetRafRef.current = null;
      redrawWet();
    });
  }, [redrawWet]);

  useEffect(() => {
    return () => {
      if (dryRafRef.current !== null) cancelAnimationFrame(dryRafRef.current);
      if (wetRafRef.current !== null) cancelAnimationFrame(wetRafRef.current);
    };
  }, []);

  useEffect(() => {
    if (toolMode !== 'lasso') {
      lassoRef.current = null;
      lassoPreviewRef.current = null;
      lassoActionRef.current = 'none';
      lassoTfRef.current = { cx: 0.5, cy: 0.5, dx: 0, dy: 0, scale: 1, angle: 0 };
      redrawDry();
      redrawWet();
    }
  }, [toolMode, redrawDry, redrawWet]);

  useEffect(() => {
    if (editableRef.current && editableRef.current.innerHTML !== page.html) {
      editableRef.current.innerHTML = page.html;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  useEffect(() => {
    if (!isActiveWindow) return;
    redrawDry();
  }, [page.strokes, page.shapes, darkPaper, isActiveWindow, redrawDry]);

  useEffect(() => {
    if (!isActiveWindow) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      scheduleDryRedraw();
      scheduleWetRedraw();
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [isActiveWindow, scheduleDryRedraw, scheduleWetRedraw]);

  const toNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const native = e.nativeEvent as PointerEvent;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
      p: e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5,
      t: computeTiltNorm(native),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (toolMode === 'type') return;
    // Stylus-Only mode: completely ignore finger/palm touches so 1 finger scrolls & 2 fingers pinch-zoom!
    if (palmReject && e.pointerType === 'touch') return;
    // Auto-enable Stylus-Only mode the first time a real stylus touches the page!
    if (!palmReject && e.pointerType === 'pen' && onAutoEnableStylusOnly) {
      onAutoEnableStylusOnly();
    }
    if (e.button !== 0 && e.button !== 5 && e.buttons !== 32) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onFocusPage(page.id);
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
      scheduleDryRedraw();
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
      scheduleWetRedraw();
      return;
    }

    if (toolMode === 'lasso') {
      const box = lassoRef.current;
      const wrap = wrapRef.current;
      if (box && wrap) {
        const rect = wrap.getBoundingClientRect();
        const cx = (box.x1 + box.x2) / 2;
        const cy = (box.y1 + box.y2) / 2;
        const px = pt.x * rect.width;
        const py = pt.y * rect.height;

        const rotHx = cx * rect.width;
        const rotHy = box.y1 * rect.height - 24;
        if (Math.hypot(px - rotHx, py - rotHy) <= 18) {
          lassoActionRef.current = 'rotate';
          lassoTfRef.current = { cx, cy, dx: 0, dy: 0, scale: 1, angle: 0 };
          lassoStartRef.current = { pt, dist: 1, angle: Math.atan2(pt.y - cy, pt.x - cx) };
          return;
        }

        const resHx = box.x2 * rect.width;
        const resHy = box.y2 * rect.height;
        if (Math.hypot(px - resHx, py - resHy) <= 18) {
          lassoActionRef.current = 'resize';
          lassoTfRef.current = { cx, cy, dx: 0, dy: 0, scale: 1, angle: 0 };
          lassoStartRef.current = { pt, dist: Math.max(0.02, Math.hypot(pt.x - cx, pt.y - cy)), angle: 0 };
          return;
        }

        if (pt.x >= box.x1 && pt.x <= box.x2 && pt.y >= box.y1 && pt.y <= box.y2) {
          lassoActionRef.current = 'move';
          lassoTfRef.current = { cx, cy, dx: 0, dy: 0, scale: 1, angle: 0 };
          lassoStartRef.current = { pt, dist: 1, angle: 0 };
          return;
        }
      }

      lassoRef.current = null;
      lassoActionRef.current = 'none';
      lassoStartRef.current = null;
      lassoPreviewRef.current = { x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y };
      scheduleWetRedraw();
      return;
    }

    predictedPtsRef.current = [];
    activeStrokeRef.current = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: toolMode,
      color: inkColor,
      size: inkSize,
      points: [pt],
    };
    scheduleWetRedraw();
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
      if (changed) scheduleDryRedraw();
      return;
    }

    if (toolMode === 'shape' && previewShapeRef.current) {
      previewShapeRef.current.x2 = pt.x;
      previewShapeRef.current.y2 = pt.y;
      scheduleWetRedraw();
      return;
    }

    if (toolMode === 'lasso') {
      const start = lassoStartRef.current;
      const action = lassoActionRef.current;
      const box = lassoRef.current;
      if (box && start && action !== 'none') {
        const tf = lassoTfRef.current;
        if (action === 'move') {
          lassoTfRef.current = { ...tf, dx: pt.x - start.pt.x, dy: pt.y - start.pt.y };
        } else if (action === 'resize') {
          const curDist = Math.max(0.02, Math.hypot(pt.x - tf.cx, pt.y - tf.cy));
          lassoTfRef.current = { ...tf, scale: Math.max(0.35, Math.min(3.0, curDist / start.dist)) };
        } else if (action === 'rotate') {
          const curAngle = Math.atan2(pt.y - tf.cy, pt.x - tf.cx);
          lassoTfRef.current = { ...tf, angle: curAngle - start.angle };
        }
        scheduleDryRedraw();
      } else if (lassoPreviewRef.current) {
        lassoPreviewRef.current.x2 = pt.x;
        lassoPreviewRef.current.y2 = pt.y;
      }
      scheduleWetRedraw();
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;
    const native = e.nativeEvent as PointerEvent & { getPredictedEvents?: () => PointerEvent[] };
    const events = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native];
    const rect = e.currentTarget.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    for (const ev of events) {
      active.points.push({
        x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / w)),
        y: Math.max(0, Math.min(1, (ev.clientY - rect.top) / h)),
        p: ev.pointerType === 'pen' && ev.pressure > 0 ? ev.pressure : 0.5,
        t: computeTiltNorm(ev),
      });
    }
    // Use Pointer Events Level 3 predicted events on supported browsers for snappier wet ink!
    if (typeof native.getPredictedEvents === 'function') {
      const pred = native.getPredictedEvents();
      predictedPtsRef.current = pred.slice(0, 3).map((ev) => ({
        x: Math.max(0, Math.min(1, (ev.clientX - rect.left) / w)),
        y: Math.max(0, Math.min(1, (ev.clientY - rect.top) / h)),
        p: ev.pointerType === 'pen' && ev.pressure > 0 ? ev.pressure : 0.5,
        t: computeTiltNorm(ev),
      }));
    } else {
      predictedPtsRef.current = [];
    }
    scheduleWetRedraw();
  };

  const finishPointer = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    if (erasedStrokesRef.current.size > 0 || erasedShapesRef.current.size > 0) {
      const sIds = Array.from(erasedStrokesRef.current);
      const shIds = Array.from(erasedShapesRef.current);
      erasedStrokesRef.current.clear();
      erasedShapesRef.current.clear();
      onEraseItems(page.id, sIds, shIds);
      return;
    }

    if (previewShapeRef.current) {
      const done = previewShapeRef.current;
      previewShapeRef.current = null;
      redrawWet();
      if (Math.hypot(done.x2 - done.x1, done.y2 - done.y1) > 0.01) {
        onAddShape(page.id, done);
      }
      return;
    }

    if (toolMode === 'lasso') {
      const action = lassoActionRef.current;
      const box = lassoRef.current;
      if (box && action !== 'none') {
        const tf = lassoTfRef.current;
        lassoActionRef.current = 'none';
        lassoStartRef.current = null;
        lassoTfRef.current = { cx: 0.5, cy: 0.5, dx: 0, dy: 0, scale: 1, angle: 0 };

        const changed =
          Math.abs(tf.dx) > 0.003 ||
          Math.abs(tf.dy) > 0.003 ||
          Math.abs(tf.scale - 1) > 0.02 ||
          Math.abs(tf.angle) > 0.02;

        if (changed) {
          const halfW = ((box.x2 - box.x1) / 2) * tf.scale;
          const halfH = ((box.y2 - box.y1) / 2) * tf.scale;
          const ncx = tf.cx + tf.dx;
          const ncy = tf.cy + tf.dy;
          lassoRef.current = {
            ...box,
            x1: ncx - halfW,
            y1: ncy - halfH,
            x2: ncx + halfW,
            y2: ncy + halfH,
          };
          onTransformItems(page.id, box.strokeIds, box.shapeIds, tf);
        } else {
          redrawDry();
        }
        redrawWet();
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
          onToast(`Selected ${strokeIds.length + shapeIds.length} item(s) — move, resize corner, or rotate top handle!`);
        } else {
          lassoRef.current = null;
        }
        redrawWet();
      }
      return;
    }

    if (activeStrokeRef.current) {
      const done = activeStrokeRef.current;
      activeStrokeRef.current = null;
      predictedPtsRef.current = [];
      redrawWet();
      if (done.points.length >= 1) onAddStroke(page.id, done);
    }
  };

  // Selecting a sticker automatically switches temporarily into Type mode so moving/resizing
  // works cleanly even if you were in Pen/Eraser/Highlighter mode, then restores your mode when done!
  const handleStickerDown = (e: React.PointerEvent<HTMLDivElement>, st: NoteSticker) => {
    e.stopPropagation();
    e.preventDefault();
    onBeginStickerEdit?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveStickerId(st.id);
    stickerDragRef.current = {
      id: st.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: st.x,
      origY: st.y,
      scale: st.scale ?? 1,
    };
  };

  const handleStickerMove = (e: React.PointerEvent<HTMLDivElement>, st: NoteSticker) => {
    const drag = stickerDragRef.current;
    const wrap = wrapRef.current;
    if (!drag || drag.id !== st.id || !wrap) return;
    e.stopPropagation();
    const rect = wrap.getBoundingClientRect();
    const nx = Math.max(0.01, Math.min(0.92, drag.origX + (e.clientX - drag.startX) / Math.max(1, rect.width)));
    const ny = Math.max(0.01, Math.min(0.92, drag.origY + (e.clientY - drag.startY) / Math.max(1, rect.height)));
    e.currentTarget.style.left = `${nx * 100}%`;
    e.currentTarget.style.top = `${ny * 100}%`;
    e.currentTarget.dataset.nx = String(nx);
    e.currentTarget.dataset.ny = String(ny);
  };

  const handleStickerUp = (e: React.PointerEvent<HTMLDivElement>, st: NoteSticker) => {
    const drag = stickerDragRef.current;
    if (!drag || drag.id !== st.id) return;
    stickerDragRef.current = null;
    const nx = Number(e.currentTarget.dataset.nx);
    const ny = Number(e.currentTarget.dataset.ny);
    if (!Number.isNaN(nx) && !Number.isNaN(ny)) {
      onUpdateSticker(page.id, st.id, nx, ny, drag.scale);
    }
    onEndStickerEdit?.();
  };

  const handleStickerResizeDown = (e: React.PointerEvent<HTMLButtonElement>, st: NoteSticker) => {
    e.stopPropagation();
    e.preventDefault();
    onBeginStickerEdit?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    const parentEl = e.currentTarget.parentElement as HTMLElement;
    stickerResizeRef.current = {
      id: st.id,
      startX: e.clientX,
      startY: e.clientY,
      origScale: st.scale ?? 1,
      x: st.x,
      y: st.y,
      parentEl,
    };
  };

  const handleStickerResizeMove = (e: React.PointerEvent<HTMLButtonElement>, st: NoteSticker) => {
    const rz = stickerResizeRef.current;
    if (!rz || rz.id !== st.id) return;
    e.stopPropagation();
    const delta = (e.clientX - rz.startX + (e.clientY - rz.startY)) * 0.012;
    const nextScale = Math.max(0.5, Math.min(3.6, Math.round((rz.origScale + delta) * 20) / 20));
    rz.parentEl.style.fontSize = `${2.1 * nextScale}rem`;
    e.currentTarget.dataset.scale = String(nextScale);
  };

  const handleStickerResizeUp = (e: React.PointerEvent<HTMLButtonElement>, st: NoteSticker) => {
    const rz = stickerResizeRef.current;
    if (!rz || rz.id !== st.id) return;
    stickerResizeRef.current = null;
    const nextScale = Number(e.currentTarget.dataset.scale);
    if (!Number.isNaN(nextScale) && nextScale >= 0.5) {
      onUpdateSticker(page.id, st.id, rz.x, rz.y, nextScale);
    }
    onEndStickerEdit?.();
  };

  const isDrawingMode = toolMode !== 'type';
  const paperClass = isPdfPage
    ? ''
    : paperStyle === 'lined'
    ? 'a4-paper-lined'
    : paperStyle === 'dotted'
    ? 'a4-paper-dotted'
    : paperStyle === 'grid'
    ? 'a4-paper-grid'
    : '';

  const totalMarks = page.strokes.length + (page.shapes?.length || 0);

  // Lightweight virtualized placeholder when page is far offscreen (saves ~24 MB GPU RAM per page!)
  if (!isActiveWindow) {
    return (
      <div
        className={`a4-sheet ${darkPaper && !isPdfPage ? 'dark-paper' : ''}`}
        data-page-idx={pageIndex}
        data-page-id={page.id}
      >
        <div
          style={{
            width: '100%',
            aspectRatio: String(resolvedAspect || 0.707),
            display: 'grid',
            placeItems: 'center',
            color: 'var(--cocoa-light)',
            fontSize: '0.82rem',
            fontWeight: 700,
            background: darkPaper && !isPdfPage ? '#2B212A' : '#FFFCFD',
          }}
        >
          <span>
            {isPdfPage ? '📄 PDF' : 'A4'} Page {pageIndex + 1} of {totalPages}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`a4-sheet ${darkPaper && !isPdfPage ? 'dark-paper' : ''}`}
      data-page-idx={pageIndex}
      data-page-id={page.id}
    >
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
            <div style={{ fontSize: '0.84rem', fontWeight: 700, opacity: 0.78 }}>
              {noteTitle.trim() || 'Untitled Note'} — Page {pageIndex + 1}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span className="badge" style={{ fontSize: '0.66rem' }}>
            {isPdfPage ? 'PDF' : darkPaper ? '🌙 A4' : 'A4'} · {pageIndex + 1}
          </span>
          {totalPages > 1 && (
            <button
              type="button"
              className="icon-btn danger"
              style={{ width: 28, height: 28, borderRadius: 10 }}
              onClick={() => onDeletePage(page.id)}
              title={`Delete page ${pageIndex + 1}`}
              aria-label={`Delete page ${pageIndex + 1}`}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>

      <div
        className={`a4-body-wrap ${isPdfPage ? 'pdf-body' : ''}`}
        data-a4-body={page.id}
        ref={wrapRef}
        style={isPdfPage ? { aspectRatio: String(resolvedAspect || 0.707) } : undefined}
        onClick={() => setActiveStickerId(null)}
      >
        {resolvedBgSrc ? (
          <img
            src={resolvedBgSrc}
            alt={`PDF page ${pageIndex + 1}`}
            draggable={false}
            onLoad={() => {
              scheduleDryRedraw();
              scheduleWetRedraw();
            }}
            style={{
              display: 'block',
              width: '100%',
              height: 'auto',
              pointerEvents: 'none',
              userSelect: 'none',
              position: 'relative',
              zIndex: 0,
              background: '#FFFFFF',
            }}
          />
        ) : isPdfPage ? (
          <div
            style={{
              width: '100%',
              height: '100%',
              minHeight: 280,
              display: 'grid',
              placeItems: 'center',
              color: 'var(--cocoa-light)',
              fontSize: '0.8rem',
              fontWeight: 700,
              background: '#FFFCFD',
            }}
          >
            Rendering page {pageIndex + 1}…
          </div>
        ) : null}

        <div
          ref={editableRef}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          data-placeholder={
            isPdfPage
              ? ''
              : pageIndex === 0
              ? 'Start typing here, or switch Mode → Pen / Fountain / Shape to draw…'
              : 'Continue writing on this fresh A4 sheet…'
          }
          className={`a4-editable ${paperClass}`}
          style={
            isPdfPage
              ? { position: 'absolute', inset: 0, zIndex: 1, background: 'transparent' }
              : { position: 'relative', zIndex: 1 }
          }
          onFocus={() => onFocusPage(page.id)}
          onInput={(e) => onHtmlChange(page.id, e.currentTarget.innerHTML)}
        />

        {/* Static Dry Ink Layer (cached Path2Ds — never re-tessellates on pen move!) */}
        <canvas
          ref={dryCanvasRef}
          className="a4-ink-canvas"
          style={{ pointerEvents: 'none', zIndex: 3 }}
        />

        {/* Low-Latency Live Wet Ink Layer (ONLY renders the active stroke/shape/lasso!) */}
        <canvas
          ref={wetCanvasRef}
          className="a4-ink-canvas"
          style={{
            zIndex: 4,
            pointerEvents: isDrawingMode ? 'auto' : 'none',
            // Crucial! When Stylus-Only (palmReject) is ON, let fingers scroll & pinch-zoom natively!
            touchAction: isDrawingMode ? (palmReject ? 'pan-x pan-y pinch-zoom' : 'none') : 'auto',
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

        {(page.stickers || []).map((st) => {
          const stkScale = st.scale ?? 1;
          return (
            <div
              key={st.id}
              data-sticker-id={st.id}
              style={{
                position: 'absolute',
                left: `${st.x * 100}%`,
                top: `${st.y * 100}%`,
                fontSize: `${2.1 * stkScale}rem`,
                lineHeight: 1,
                cursor: 'grab',
                touchAction: 'none',
                userSelect: 'none',
                zIndex: activeStickerId === st.id ? 9 : 8,
                padding: 4,
                borderRadius: 12,
                border: activeStickerId === st.id ? '1.5px dashed var(--sakura)' : '1.5px solid transparent',
                background: activeStickerId === st.id ? 'rgba(255,255,255,0.28)' : 'transparent',
              }}
              onClick={(e) => {
                e.stopPropagation();
                setActiveStickerId(st.id);
              }}
              onPointerDown={(e) => handleStickerDown(e, st)}
              onPointerMove={(e) => handleStickerMove(e, st)}
              onPointerUp={(e) => handleStickerUp(e, st)}
              onPointerCancel={(e) => handleStickerUp(e, st)}
            >
              <span>{st.emoji}</span>
              {activeStickerId === st.id && (
                <>
                  <button
                    type="button"
                    aria-label="Delete sticker"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSticker(page.id, st.id);
                      setActiveStickerId(null);
                    }}
                    style={{
                      position: 'absolute',
                      top: -9,
                      right: -9,
                      width: 20,
                      height: 20,
                      borderRadius: '50%',
                      border: '1.5px solid #FFFFFF',
                      background: '#FF7AA2',
                      color: '#FFFFFF',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: 'pointer',
                      padding: 0,
                      boxShadow: '0 2px 6px rgba(74,53,64,0.25)',
                    }}
                  >
                    <X size={11} strokeWidth={3} />
                  </button>
                  <button
                    type="button"
                    aria-label="Resize sticker"
                    title="Drag to resize sticker"
                    onPointerDown={(e) => handleStickerResizeDown(e, st)}
                    onPointerMove={(e) => handleStickerResizeMove(e, st)}
                    onPointerUp={(e) => handleStickerResizeUp(e, st)}
                    onPointerCancel={(e) => handleStickerResizeUp(e, st)}
                    style={{
                      position: 'absolute',
                      bottom: -8,
                      right: -8,
                      width: 18,
                      height: 18,
                      borderRadius: 5,
                      border: '2px solid #FFFFFF',
                      background: '#9F85E8',
                      cursor: 'nwse-resize',
                      touchAction: 'none',
                      padding: 0,
                      boxShadow: '0 2px 6px rgba(74,53,64,0.25)',
                    }}
                  />
                </>
              )}
            </div>
          );
        })}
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

export const NoteA4Page = React.memo(NoteA4PageComponent);
