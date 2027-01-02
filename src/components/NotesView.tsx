import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  Eraser,
  FilePlus2,
  FileUp,
  Highlighter,
  Lasso,
  Mic,
  Minus,
  PenTool,
  Pin,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  InkStroke,
  NoteShape,
  NoteSticker,
  NoteToolMode,
  NoteVoiceMemo,
  PASTEL_PALETTE,
  PaperStyle,
  PastelColor,
  ShapeKind,
  StudyNote,
  TimetableBlock,
} from '../types';
import {
  createBlankNote,
  exportNotesToJson,
  extractExcerpt,
  getAllNotes,
  getNotePagesData,
  importNotesFromFile,
  putNote,
  putPageData,
  removeNote,
} from '../utils/notesDb';
import { exportNoteToPdf, importPdfAsNote, releasePdfCache } from '../utils/pdfTools';
import {
  isAndroidNativeRuntime,
  NativeEraserPayload,
  NativeInk,
  NativeInkRectArgs,
  NativeStrokePayload,
} from '../utils/nativeInk';
import { LassoTransform, NoteA4Page } from './NoteA4Page';

interface NotesViewProps {
  timetable: TimetableBlock[];
  onToast: (msg: string) => void;
}

const INK_COLORS = [
  { hex: '#4A3540', label: 'Cocoa' },
  { hex: '#E06184', label: 'Sakura' },
  { hex: '#7B5FC9', label: 'Lavender' },
  { hex: '#24588A', label: 'Ocean' },
  { hex: '#2D8A6B', label: 'Mint' },
  { hex: '#F4C44E', label: 'Butter' },
];

const STICKERS = ['🌸', '🐼', '⭐', '🎀', '💡', '✅', '❤️', '✨'];
const DEFAULT_FOLDERS = ['General', 'Study', 'Lecture', 'Homework', 'Exam Prep', 'PDF Slides'];

interface UndoEntry {
  pageId: string;
  prevStrokes: InkStroke[];
  prevShapes: NoteShape[];
}

function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const NotesViewComponent: React.FC<NotesViewProps> = ({ timetable, onToast }) => {
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [importingPdf, setImportingPdf] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Clean single-row category dropdown toolbar state
  const [openDropdown, setOpenDropdown] = useState<null | 'mode' | 'ink' | 'text' | 'page' | 'stickers'>(null);
  const [dockExpanded, setDockExpanded] = useState(true);
  const [toolMode, setToolMode] = useState<NoteToolMode>('type');
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect');
  const [inkColor, setInkColor] = useState('#4A3540');
  const [inkSize, setInkSize] = useState(3.5);
  const [palmReject, setPalmReject] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sakura_stylus_only') === '1';
    } catch {
      return false;
    }
  });
  const [nativeInkAvailable, setNativeInkAvailable] = useState(false);
  const [nativeInkEnabled, setNativeInkEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sakura_native_ink') !== '0';
    } catch {
      return true;
    }
  });
  const [aiPopoverOpen, setAiPopoverOpen] = useState(false);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const savedToolBeforeStickerRef = useRef<NoteToolMode | null>(null);
  const lastEraseAtRef = useRef(0);
  const [zoom, setZoom] = useState(1);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [visiblePageIdx, setVisiblePageIdx] = useState(0);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpInput, setJumpInput] = useState('1');
  const zoomRef = useRef(1);
  const liveZoomRef = useRef(1);
  const pinchRef = useRef<{
    dist: number;
    startZoom: number;
    contentX: number;
    contentY: number;
    curMidX: number;
    curMidY: number;
  } | null>(null);
  const pinchRafRef = useRef<number | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const spacerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const naturalSizeRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const activeNoteRef = useRef<StudyNote | null>(null);
  const nativePageIdRef = useRef<string | null>(null);
  const nativeRafRef = useRef<number | null>(null);
  const updateStylusOnlyRef = useRef<(next: boolean) => void>(() => {});
  const onToastRef = useRef(onToast);

  zoomRef.current = zoom;
  onToastRef.current = onToast;

  const updateStylusOnly = (next: boolean) => {
    setPalmReject(next);
    try {
      localStorage.setItem('sakura_stylus_only', next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  };
  updateStylusOnlyRef.current = updateStylusOnly;

  const toggleNativeInk = () => {
    const next = !nativeInkEnabled;
    setNativeInkEnabled(next);
    try {
      localStorage.setItem('sakura_native_ink', next ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    onToast(
      next
        ? '⚡ Native Jetpack Ink ON — ultra-low latency (~1-5ms)!'
        : 'Web Canvas Ink ON — fallback mode'
    );
  };

  // Voice memo recording & playback
  const [isRecording, setIsRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [playingMemoId, setPlayingMemoId] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recSecRef = useRef(0);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const pendingNoteRef = useRef<StudyNote | null>(null);
  const pageSaveTimerRef = useRef<number | null>(null);
  const pendingPagesRef = useRef<Map<string, { noteId: string; page: StudyNote['pages'][number] }>>(new Map());
  const undoStackRef = useRef<UndoEntry[]>([]);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (pendingNoteRef.current) {
      const toSave = pendingNoteRef.current;
      pendingNoteRef.current = null;
      void putNote(toSave);
    }
    if (pageSaveTimerRef.current) {
      window.clearTimeout(pageSaveTimerRef.current);
      pageSaveTimerRef.current = null;
    }
    if (pendingPagesRef.current.size > 0) {
      const items = Array.from(pendingPagesRef.current.values());
      pendingPagesRef.current.clear();
      for (const item of items) {
        void putPageData(item.noteId, item.page);
      }
    }
  }, []);

  const schedulePageSave = useCallback((noteId: string, page: StudyNote['pages'][number]) => {
    pendingPagesRef.current.set(`${noteId}::${page.id}`, { noteId, page });
    if (pageSaveTimerRef.current) window.clearTimeout(pageSaveTimerRef.current);
    pageSaveTimerRef.current = window.setTimeout(() => {
      pageSaveTimerRef.current = null;
      const items = Array.from(pendingPagesRef.current.values());
      pendingPagesRef.current.clear();
      for (const item of items) {
        void putPageData(item.noteId, item.page);
      }
    }, 260);
  }, []);

  useEffect(() => {
    void getAllNotes().then((list) => {
      setNotes(list);
      setLoaded(true);
    });
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushPendingSave();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      flushPendingSave();
      releasePdfCache();
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      audioPlayerRef.current?.pause();
    };
  }, [flushPendingSave]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const persistNote = useCallback((updated: StudyNote, immediate = false, resort = false, changedPageId?: string) => {
    activeNoteRef.current = updated;
    setNotes((prev) => {
      const mapped = prev.map((n) => (n.id === updated.id ? updated : n));
      if (!resort) return mapped;
      return mapped.sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : b.updatedAt - a.updatedAt));
    });

    // Fast path for huge raw-PDF books: save ONLY the single modified page (~2 KB instead of 150 MB!)
    if (updated.hasPdfBlob && changedPageId && !immediate) {
      const pg = updated.pages.find((p) => p.id === changedPageId);
      if (pg) {
        schedulePageSave(updated.id, pg);
        return;
      }
    }

    if (immediate) {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      pendingNoteRef.current = null;
      void putNote(updated);
      if (updated.hasPdfBlob && changedPageId) {
        const pg = updated.pages.find((p) => p.id === changedPageId);
        if (pg) void putPageData(updated.id, pg);
      }
      return;
    }
    pendingNoteRef.current = updated;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      if (pendingNoteRef.current) {
        const toSave = pendingNoteRef.current;
        pendingNoteRef.current = null;
        void putNote(toSave);
      }
    }, 350);
  }, [schedulePageSave]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );
  activeNoteRef.current = activeNote;

  // Probe Level 2 Native Android Ink plugin once on mount & listen for AI popover events
  useEffect(() => {
    const onAiToggle = (ev: Event) => {
      const detail = (ev as CustomEvent<{ open: boolean }>).detail;
      setAiPopoverOpen(Boolean(detail?.open));
    };
    window.addEventListener('sakura-ai-popover', onAiToggle);

    if (isAndroidNativeRuntime()) {
      NativeInk.isAvailable()
        .then((res) => setNativeInkAvailable(Boolean(res?.available)))
        .catch(() => setNativeInkAvailable(false));
    }

    return () => {
      window.removeEventListener('sakura-ai-popover', onAiToggle);
      if (isAndroidNativeRuntime()) {
        void NativeInk.hide().catch(() => {});
      }
    };
  }, []);

  // Subscribe to finished native strokes, stylus detection, and side-button eraser events
  useEffect(() => {
    if (!nativeInkAvailable) return;
    const handles: Array<{ remove: () => Promise<void> }> = [];

    const commitStroke = (payload: NativeStrokePayload) => {
      const current = activeNoteRef.current;
      if (!current) {
        void NativeInk.ackStroke({ strokeId: payload.id }).catch(() => {});
        return;
      }
      const targetPage = current.pages.find((p) => p.id === payload.pageId);
      if (!targetPage) {
        void NativeInk.ackStroke({ strokeId: payload.id }).catch(() => {});
        return;
      }
      const stroke: InkStroke = {
        id: payload.id,
        tool: payload.tool,
        color: payload.color,
        size: payload.size,
        points: payload.points,
      };
      // Keep undo history in ref only during drawing (avoids extra full-tree React re-render per stroke!)
      undoStackRef.current = [
        ...undoStackRef.current.slice(-29),
        { pageId: payload.pageId, prevStrokes: targetPage.strokes, prevShapes: targetPage.shapes || [] },
      ];
      const updated: StudyNote = {
        ...current,
        pages: current.pages.map((p) =>
          p.id === payload.pageId ? { ...p, strokes: [...p.strokes, stroke] } : p
        ),
        updatedAt: Date.now(),
      };
      // Debounce IndexedDB writes — for large PDFs writes ONLY this ~2 KB page!
      persistNote(updated, false, false, payload.pageId);

      // Zero-blink wet -> dry handoff: wait 2 animation frames after React paints dry stroke
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          void NativeInk.ackStroke({ strokeId: payload.id }).catch(() => {});
        });
      });
    };

    const handleEraser = (payload: NativeEraserPayload) => {
      if (payload.phase === 'end') return;
      const now = performance.now();
      if (now - lastEraseAtRef.current < 65) return;
      lastEraseAtRef.current = now;
      const current = activeNoteRef.current;
      if (!current) return;
      const page = current.pages.find((p) => p.id === payload.pageId);
      if (!page) return;
      const r2 = 0.032 * 0.032;
      const hitStrokeIds = page.strokes
        .filter((s) => s.points.some((pt) => {
          const dx = pt.x - payload.x;
          const dy = pt.y - payload.y;
          return dx * dx + dy * dy <= r2;
        }))
        .map((s) => s.id);
      const hitShapeIds = (page.shapes || [])
        .filter((sh) =>
          payload.x >= Math.min(sh.x1, sh.x2) - 0.032 &&
          payload.x <= Math.max(sh.x1, sh.x2) + 0.032 &&
          payload.y >= Math.min(sh.y1, sh.y2) - 0.032 &&
          payload.y <= Math.max(sh.y1, sh.y2) + 0.032
        )
        .map((sh) => sh.id);
      if (hitStrokeIds.length === 0 && hitShapeIds.length === 0) return;
      const stSet = new Set(hitStrokeIds);
      const shSet = new Set(hitShapeIds);
      const updated: StudyNote = {
        ...current,
        pages: current.pages.map((p) =>
          p.id === payload.pageId
            ? {
                ...p,
                strokes: p.strokes.filter((s) => !stSet.has(s.id)),
                shapes: (p.shapes || []).filter((sh) => !shSet.has(sh.id)),
              }
            : p
        ),
        updatedAt: Date.now(),
      };
      // Debounce IndexedDB write while dragging the S Pen eraser!
      persistNote(updated, false, false, payload.pageId);
    };

    void Promise.all([
      NativeInk.addListener('strokeFinished', commitStroke),
      NativeInk.addListener('eraserEvent', handleEraser),
      NativeInk.addListener('stylusDetected', () => {
        updateStylusOnlyRef.current(true);
        onToastRef.current('⚡ Stylus detected! Native Stylus-Only active — fingers scroll & zoom.');
      }),
    ]).then((list) => {
      list.forEach((h) => handles.push(h));
    });

    return () => {
      handles.forEach((h) => void h.remove().catch(() => {}));
    };
  }, [nativeInkAvailable]);

  // Toggle full-screen class on body so the global floating AI button aligns cleanly in the corner
  useEffect(() => {
    const isOpen = Boolean(activeNoteId);
    document.body.classList.toggle('note-fs-open', isOpen);
    return () => {
      document.body.classList.remove('note-fs-open');
    };
  }, [activeNoteId]);

  const stickerSyncKey = useMemo(() => {
    if (!activeNote) return '';
    return activeNote.pages
      .map((p) => (p.stickers || []).map((st) => `${st.id}:${st.x.toFixed(2)},${st.y.toFixed(2)},${(st.scale ?? 1).toFixed(2)}`).join(';'))
      .join('|');
  }, [activeNote]);

  // Synchronize native Jetpack Ink overlay geometry with the visible active A4 page
  const isNativeDrawingTool =
    toolMode === 'pen' || toolMode === 'fountain' || toolMode === 'highlighter';
  const shouldUseNativeInk =
    Boolean(activeNote) &&
    nativeInkAvailable &&
    nativeInkEnabled &&
    isNativeDrawingTool &&
    openDropdown === null &&
    !aiPopoverOpen;

  useEffect(() => {
    if (!nativeInkAvailable) return;
    if (!shouldUseNativeInk || !activeNote) {
      nativePageIdRef.current = null;
      void NativeInk.hide().catch(() => {});
      return;
    }

    const computeRects = (): { pageId: string; rect: NativeInkRectArgs } | null => {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>('[data-a4-body]'));
      if (candidates.length === 0) return null;

      const contentEl = document.querySelector<HTMLElement>('.note-fs-scroll');
      const contentRect = contentEl
        ? contentEl.getBoundingClientRect()
        : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
      const dockRect = toolbarRef.current?.getBoundingClientRect();
      const vpRect = viewportRef.current?.getBoundingClientRect();

      const minClipLeft = Math.max(contentRect.left, vpRect ? vpRect.left : 0);
      const minClipTop = contentRect.top;
      const rightEdgeLimit = dockRect ? dockRect.left - 4 : contentRect.right;
      const maxClipRight = Math.min(contentRect.right, rightEdgeLimit, vpRect ? vpRect.right : window.innerWidth);
      const maxClipBottom = contentRect.bottom;

      let best: { el: HTMLElement; pageId: string; visibleH: number; pageRect: DOMRect; clip: [number, number, number, number] } | null = null;
      for (const el of candidates) {
        const pid = el.dataset.a4Body || '';
        const pr = el.getBoundingClientRect();
        const cl = Math.max(minClipLeft, pr.left);
        const ct = Math.max(minClipTop, pr.top);
        const cr = Math.min(maxClipRight, pr.right);
        const cb = Math.min(maxClipBottom, pr.bottom);
        const vh = Math.max(0, cb - ct);
        if (!best || vh > best.visibleH) {
          best = { el, pageId: pid, visibleH: vh, pageRect: pr, clip: [cl, ct, Math.max(0, cr - cl), vh] };
        }
      }
      if (!best || best.clip[2] < 8 || best.clip[3] < 8) return null;

      const pageObj = activeNoteRef.current?.pages.find((p) => p.id === best.pageId);
      const stickers = (pageObj?.stickers || []).map((st) => {
        const pxSize = 36 * (st.scale ?? 1);
        return {
          id: st.id,
          x: st.x,
          y: st.y,
          w: pxSize / Math.max(1, best.pageRect.width),
          h: pxSize / Math.max(1, best.pageRect.height),
        };
      });

      return {
        pageId: best.pageId,
        rect: {
          pageLeft: best.pageRect.left,
          pageTop: best.pageRect.top,
          pageWidth: best.pageRect.width,
          pageHeight: best.pageRect.height,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          clipLeft: best.clip[0],
          clipTop: best.clip[1],
          clipWidth: best.clip[2],
          clipHeight: best.clip[3],
          visible: true,
          stickers,
        },
      };
    };

    const displayColor =
      toolMode === 'highlighter' && inkColor === '#4A3540'
        ? '#FFE57F'
        : activeNote.darkPaper && inkColor === '#4A3540'
        ? '#F9EEF2'
        : inkColor;

    const pushConfigure = () => {
      const info = computeRects();
      if (!info) {
        void NativeInk.hide().catch(() => {});
        return;
      }
      nativePageIdRef.current = info.pageId;
      void NativeInk.configure({
        enabled: true,
        pageId: info.pageId,
        tool: toolMode as 'pen' | 'fountain' | 'highlighter',
        color: inkColor,
        displayColor,
        size: inkSize,
        stylusOnly: palmReject,
        ...info.rect,
      }).catch(() => {});
    };

    const pushRectUpdate = () => {
      if (nativeRafRef.current !== null) return;
      nativeRafRef.current = requestAnimationFrame(() => {
        nativeRafRef.current = null;
        const info = computeRects();
        if (!info) {
          void NativeInk.updateRect({
            pageLeft: 0, pageTop: 0, pageWidth: 1, pageHeight: 1,
            viewportWidth: window.innerWidth, viewportHeight: window.innerHeight,
            clipLeft: 0, clipTop: 0, clipWidth: 0, clipHeight: 0, visible: false,
          }).catch(() => {});
          return;
        }
        if (nativePageIdRef.current !== info.pageId) {
          pushConfigure();
        } else {
          void NativeInk.updateRect(info.rect).catch(() => {});
        }
      });
    };

    pushConfigure();

    const contentEl = document.querySelector<HTMLElement>('.note-fs-scroll');
    const vpEl = viewportRef.current;
    contentEl?.addEventListener('scroll', pushRectUpdate, { passive: true });
    vpEl?.addEventListener('scroll', pushRectUpdate, { passive: true });
    window.addEventListener('resize', pushRectUpdate, { passive: true });

    return () => {
      contentEl?.removeEventListener('scroll', pushRectUpdate);
      vpEl?.removeEventListener('scroll', pushRectUpdate);
      window.removeEventListener('resize', pushRectUpdate);
      if (nativeRafRef.current !== null) {
        cancelAnimationFrame(nativeRafRef.current);
        nativeRafRef.current = null;
      }
    };
  }, [
    nativeInkAvailable,
    shouldUseNativeInk,
    activeNote?.id,
    activeNote?.darkPaper,
    activeNote?.pages.length,
    toolMode,
    inkColor,
    inkSize,
    palmReject,
    zoom,
    dockExpanded,
    stickerSyncKey,
  ]);

  const folders = useMemo(() => {
    const set = new Set<string>(['All', ...DEFAULT_FOLDERS]);
    notes.forEach((n) => set.add(n.folder));
    return Array.from(set);
  }, [notes]);

  const timetableSubjects = useMemo(() => {
    const set = new Set<string>();
    timetable.forEach((b) => set.add(b.subject));
    return Array.from(set);
  }, [timetable]);

  const visibleNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (folderFilter !== 'All' && n.folder !== folderFilter) return false;
      if (!q) return true;
      const body = n.pages.map((p) => p.html.replace(/<[^>]*>/g, ' ')).join(' ').toLowerCase();
      return (
        n.title.toLowerCase().includes(q) ||
        n.folder.toLowerCase().includes(q) ||
        (n.linkedSubject || '').toLowerCase().includes(q) ||
        body.includes(q)
      );
    });
  }, [notes, folderFilter, search]);

  const pushUndo = (pageId: string) => {
    const target = activeNote?.pages.find((p) => p.id === pageId);
    if (!target) return;
    undoStackRef.current = [
      ...undoStackRef.current.slice(-29),
      { pageId, prevStrokes: target.strokes, prevShapes: target.shapes || [] },
    ];
  };

  const handleCreateNote = async () => {
    const folder = folderFilter === 'All' ? 'General' : folderFilter;
    const fresh = createBlankNote(folder);
    await putNote(fresh);
    setNotes((prev) => [fresh, ...prev]);
    setActiveNoteId(fresh.id);
    setActivePageId(fresh.pages[0].id);
    undoStackRef.current = [];
    setToolMode('type');
    setOpenDropdown(null);
    onToast('Created a fresh unlimited A4 note 🌸');
  };

  const handleImportPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportingPdf(true);
    onToast('Importing PDF pages offline…');
    try {
      const pdfNote = await importPdfAsNote(file, 'PDF Slides');
      await putNote(pdfNote);
      setNotes((prev) => [pdfNote, ...prev]);
      setActiveNoteId(pdfNote.id);
      setActivePageId(pdfNote.pages[0]?.id || null);
      setVisiblePageIdx(0);
      setJumpOpen(false);
      undoStackRef.current = [];
      setZoom(1);
      setToolMode('type');
      onToast(`Opened ${pdfNote.pages.length} PDF page${pdfNote.pages.length === 1 ? '' : 's'} instantly — swipe to scroll or tap page pill to jump!`);
    } catch {
      onToast('Could not open that PDF file');
    } finally {
      setImportingPdf(false);
    }
  };

  const handleExportPdf = async () => {
    if (!activeNote || exportingPdf) return;
    setExportingPdf(true);
    setOpenDropdown(null);
    onToast('Generating printable A4 PDF…');
    try {
      await exportNoteToPdf(activeNote);
      onToast('Exported note as PDF ✓');
    } catch {
      onToast('Could not export PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleOpenNote = async (note: StudyNote) => {
    setVisiblePageIdx(0);
    setJumpOpen(false);
    undoStackRef.current = [];
    setZoom(1);
    setToolMode('type');
    setOpenDropdown(null);

    if (note.hasPdfBlob) {
      const savedMap = await getNotePagesData(note.id);
      const hydrated: StudyNote = {
        ...note,
        pages: note.pages.map((p) => {
          const saved = savedMap[p.id];
          return saved
            ? { ...p, html: saved.html, strokes: saved.strokes, shapes: saved.shapes, stickers: saved.stickers }
            : p;
        }),
      };
      setNotes((prev) => prev.map((n) => (n.id === note.id ? hydrated : n)));
    }

    setActiveNoteId(note.id);
    setActivePageId(note.pages[0]?.id || null);
  };

  const handleDeleteNote = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await removeNote(id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (activeNoteId === id) setActiveNoteId(null);
    onToast('Note deleted');
  };

  const handleTogglePin = (note: StudyNote, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated: StudyNote = { ...note, pinned: !note.pinned, updatedAt: Date.now() };
    persistNote(updated, true);
    onToast(updated.pinned ? 'Pinned note to top ★' : 'Unpinned note');
  };

  const handleAddPage = () => {
    if (!activeNote) return;
    const newPage = {
      id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      html: '',
      strokes: [],
      shapes: [],
      stickers: [],
    };
    const updated: StudyNote = {
      ...activeNote,
      pages: [...activeNote.pages, newPage],
      updatedAt: Date.now(),
    };
    persistNote(updated, true);
    setActivePageId(newPage.id);
    onToast(`Added A4 Page ${updated.pages.length} — no page limit!`);
  };

  const handleDeletePage = (pageId: string) => {
    if (!activeNote || activeNote.pages.length <= 1) return;
    const updated: StudyNote = {
      ...activeNote,
      pages: activeNote.pages.filter((p) => p.id !== pageId),
      updatedAt: Date.now(),
    };
    persistNote(updated, true);
    undoStackRef.current = undoStackRef.current.filter((u) => u.pageId !== pageId);
    onToast('Removed A4 page');
  };

  const pushUndoForRef = useCallback((pageId: string) => {
    const current = activeNoteRef.current;
    const target = current?.pages.find((p) => p.id === pageId);
    if (!target) return;
    undoStackRef.current = [
      ...undoStackRef.current.slice(-29),
      { pageId, prevStrokes: target.strokes, prevShapes: target.shapes || [] },
    ];
  }, []);

  const handleFocusPage = useCallback((pageId: string) => {
    setActivePageId(pageId);
  }, []);

  const handleTitleChange = useCallback(
    (title: string) => {
      const current = activeNoteRef.current;
      if (!current) return;
      persistNote({ ...current, title, updatedAt: Date.now() }, false, false);
    },
    [persistNote]
  );

  const handleHtmlChange = useCallback(
    (pageId: string, html: string) => {
      const current = activeNoteRef.current;
      if (!current) return;
      persistNote(
        {
          ...current,
          pages: current.pages.map((p) => (p.id === pageId ? { ...p, html } : p)),
          updatedAt: Date.now(),
        },
        false,
        false,
        pageId
      );
    },
    [persistNote]
  );

  const handleAddStroke = useCallback(
    (pageId: string, stroke: InkStroke) => {
      const current = activeNoteRef.current;
      if (!current) return;
      pushUndoForRef(pageId);
      persistNote(
        {
          ...current,
          pages: current.pages.map((p) =>
            p.id === pageId ? { ...p, strokes: [...p.strokes, stroke] } : p
          ),
          updatedAt: Date.now(),
        },
        false,
        false,
        pageId
      );
    },
    [persistNote, pushUndoForRef]
  );

  const handleAddShape = useCallback(
    (pageId: string, shape: NoteShape) => {
      const current = activeNoteRef.current;
      if (!current) return;
      pushUndoForRef(pageId);
      persistNote(
        {
          ...current,
          pages: current.pages.map((p) =>
            p.id === pageId ? { ...p, shapes: [...(p.shapes || []), shape] } : p
          ),
          updatedAt: Date.now(),
        },
        false,
        false,
        pageId
      );
    },
    [persistNote, pushUndoForRef]
  );

  const handleEraseItems = useCallback(
    (pageId: string, strokeIds: string[], shapeIds: string[]) => {
      const current = activeNoteRef.current;
      if (!current || (strokeIds.length === 0 && shapeIds.length === 0)) return;
      pushUndoForRef(pageId);
      const stSet = new Set(strokeIds);
      const shSet = new Set(shapeIds);
      persistNote(
        {
          ...current,
          pages: current.pages.map((p) =>
            p.id === pageId
              ? {
                  ...p,
                  strokes: p.strokes.filter((s) => !stSet.has(s.id)),
                  shapes: (p.shapes || []).filter((sh) => !shSet.has(sh.id)),
                }
              : p
          ),
          updatedAt: Date.now(),
        },
        false,
        false,
        pageId
      );
    },
    [persistNote, pushUndoForRef]
  );

  const handleTransformItems = useCallback(
    (pageId: string, strokeIds: string[], shapeIds: string[], tf: LassoTransform) => {
      const current = activeNoteRef.current;
      if (!current) return;
      pushUndoForRef(pageId);
      const stSet = new Set(strokeIds);
      const shSet = new Set(shapeIds);
      const cos = Math.cos(tf.angle);
      const sin = Math.sin(tf.angle);
      const applyPt = (x: number, y: number) => {
        const vx = (x - tf.cx) * tf.scale;
        const vy = (y - tf.cy) * tf.scale;
        return {
          x: tf.cx + (vx * cos - vy * sin) + tf.dx,
          y: tf.cy + (vx * sin + vy * cos) + tf.dy,
        };
      };

      persistNote(
        {
          ...current,
          pages: current.pages.map((p) => {
            if (p.id !== pageId) return p;
            return {
              ...p,
              strokes: p.strokes.map((s) =>
                stSet.has(s.id)
                  ? {
                      ...s,
                      size: Math.max(1.5, Math.min(24, s.size * tf.scale)),
                      points: s.points.map((pt) => {
                        const next = applyPt(pt.x, pt.y);
                        return { ...pt, x: next.x, y: next.y };
                      }),
                    }
                  : s
              ),
              shapes: (p.shapes || []).map((sh) => {
                if (!shSet.has(sh.id)) return sh;
                const p1 = applyPt(sh.x1, sh.y1);
                const p2 = applyPt(sh.x2, sh.y2);
                return {
                  ...sh,
                  size: Math.max(1.5, Math.min(24, sh.size * tf.scale)),
                  x1: p1.x,
                  y1: p1.y,
                  x2: p2.x,
                  y2: p2.y,
                };
              }),
            };
          }),
          updatedAt: Date.now(),
        },
        false,
        false,
        pageId
      );
    },
    [persistNote, pushUndoForRef]
  );

  const handleDeletePageStable = useCallback(
    (pageId: string) => {
      const current = activeNoteRef.current;
      if (!current || current.pages.length <= 1) return;
      const updated: StudyNote = {
        ...current,
        pages: current.pages.filter((p) => p.id !== pageId),
        updatedAt: Date.now(),
      };
      persistNote(updated, true);
      undoStackRef.current = undoStackRef.current.filter((u) => u.pageId !== pageId);
      onToastRef.current('Removed A4 page');
    },
    [persistNote]
  );

  const handleAutoEnableStylusOnlyStable = useCallback(() => {
    updateStylusOnlyRef.current(true);
    onToastRef.current('Stylus detected! Only stylus draws — fingers scroll & zoom.');
  }, []);

  // Virtualization observer: keeps ONLY visible page ± 2 mounted in GPU RAM for 200-1,000+ page PDFs!
  useEffect(() => {
    if (!activeNoteId || !activeNote || activeNote.pages.length <= 8) return;
    const scrollEl = document.querySelector<HTMLElement>('.note-fs-scroll');
    const stage = stageRef.current;
    if (!scrollEl || !stage) return;

    const io = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const raw = (entry.target as HTMLElement).dataset.pageIdx;
            const num = raw !== undefined ? Number(raw) : -1;
            if (num >= 0) {
              bestIdx = num;
              bestRatio = entry.intersectionRatio;
            }
          }
        }
        if (bestIdx >= 0) setVisiblePageIdx(bestIdx);
      },
      { root: scrollEl, rootMargin: '200px 0px', threshold: [0.05, 0.25, 0.5] }
    );

    const nodes = stage.querySelectorAll<HTMLElement>('[data-page-idx]');
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [activeNoteId, activeNote?.pages.length]);

  const jumpToPage = useCallback((targetPage1Based: number) => {
    const current = activeNoteRef.current;
    if (!current) return;
    const clamped = Math.max(1, Math.min(current.pages.length, Math.round(targetPage1Based)));
    const idx = clamped - 1;
    setVisiblePageIdx(idx);
    setJumpInput(String(clamped));
    setJumpOpen(false);
    requestAnimationFrame(() => {
      const targetEl = stageRef.current?.querySelector<HTMLElement>(`[data-page-idx="${idx}"]`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  // Track untransformed stage size (offsetWidth/offsetHeight ignore CSS transform: scale)
  // so the zoom spacer box always gives 1:1 horizontal & vertical scrollbars!
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !activeNoteId) return;
    const syncSize = () => {
      const w = stage.offsetWidth;
      const h = stage.offsetHeight;
      if (w > 0 && h > 0) {
        naturalSizeRef.current = { w, h };
        setStageSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [activeNoteId, activeNote?.pages.length]);

  // Helper to apply zoom while keeping a screen focal point (clientX, clientY) locked
  // directly over the exact same page coordinate (contentX, contentY).
  const applyZoomAtPoint = useCallback(
    (z: number, contentX: number, contentY: number, targetClientX: number, targetClientY: number) => {
      const stage = stageRef.current;
      const spacer = spacerRef.current;
      const vp = viewportRef.current;
      const scrollEl = document.querySelector<HTMLElement>('.note-fs-scroll');
      const nat = naturalSizeRef.current;

      if (stage) {
        stage.style.width = z !== 1 && nat.w > 0 ? `${nat.w}px` : '100%';
        stage.style.transformOrigin = 'top left';
        stage.style.transform = z !== 1 ? `scale(${z})` : 'none';
      }
      if (spacer && nat.w > 0 && nat.h > 0) {
        spacer.style.width = z !== 1 ? `${Math.round(nat.w * z)}px` : '100%';
        spacer.style.height = z !== 1 ? `${Math.round(nat.h * z)}px` : 'auto';
      }

      if (stage && vp && scrollEl) {
        const rect = stage.getBoundingClientRect();
        const landedX = rect.left + contentX * z;
        const landedY = rect.top + contentY * z;
        vp.scrollLeft += landedX - targetClientX;
        scrollEl.scrollTop += landedY - targetClientY;
      }
    },
    []
  );

  // Zoom button helper: anchors at the center of the visible screen so tapping +/- stays on the same spot!
  const setZoomCentered = useCallback(
    (nextZoom: number) => {
      const clamped = Math.max(0.75, Math.min(2.5, Math.round(nextZoom * 20) / 20));
      const stage = stageRef.current;
      const vp = viewportRef.current;
      const scrollEl = document.querySelector<HTMLElement>('.note-fs-scroll');
      if (!stage || !vp || !scrollEl) {
        setZoom(clamped);
        return;
      }
      const vpRect = vp.getBoundingClientRect();
      const sRect = scrollEl.getBoundingClientRect();
      const midX = vpRect.left + vpRect.width / 2;
      const midY = sRect.top + sRect.height / 2;
      const stRect = stage.getBoundingClientRect();
      const curZ = zoomRef.current;
      const contentX = (midX - stRect.left) / Math.max(0.01, curZ);
      const contentY = (midY - stRect.top) / Math.max(0.01, curZ);

      applyZoomAtPoint(clamped, contentX, contentY, midX, midY);
      liveZoomRef.current = clamped;
      setZoom(clamped);
    },
    [applyZoomAtPoint]
  );

  // Two-finger focal-point GPU pinch-zoom (plus simultaneous 2-finger pan):
  // locks the exact page point between your two fingers inside rAF with zero React re-renders!
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const stage = stageRef.current;
        if (!stage) return;
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dx = t0.clientX - t1.clientX;
        const dy = t0.clientY - t1.clientY;
        const midX = (t0.clientX + t1.clientX) / 2;
        const midY = (t0.clientY + t1.clientY) / 2;
        const stRect = stage.getBoundingClientRect();
        const startZ = zoomRef.current;
        pinchRef.current = {
          dist: Math.hypot(dx, dy),
          startZoom: startZ,
          contentX: (midX - stRect.left) / Math.max(0.01, startZ),
          contentY: (midY - stRect.top) / Math.max(0.01, startZ),
          curMidX: midX,
          curMidY: midY,
        };
        liveZoomRef.current = startZ;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const p = pinchRef.current;
      if (e.touches.length === 2 && p && p.dist > 10) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dx = t0.clientX - t1.clientX;
        const dy = t0.clientY - t1.clientY;
        const ratio = Math.hypot(dx, dy) / p.dist;
        p.curMidX = (t0.clientX + t1.clientX) / 2;
        p.curMidY = (t0.clientY + t1.clientY) / 2;
        liveZoomRef.current = Math.max(0.75, Math.min(2.5, p.startZoom * ratio));

        if (pinchRafRef.current === null) {
          pinchRafRef.current = requestAnimationFrame(() => {
            pinchRafRef.current = null;
            const active = pinchRef.current;
            if (!active) return;
            applyZoomAtPoint(
              liveZoomRef.current,
              active.contentX,
              active.contentY,
              active.curMidX,
              active.curMidY
            );
          });
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const active = pinchRef.current;
      if (active && e.touches.length < 2) {
        if (pinchRafRef.current !== null) {
          cancelAnimationFrame(pinchRafRef.current);
          pinchRafRef.current = null;
        }
        const finalZoom = Math.round(liveZoomRef.current * 20) / 20;
        applyZoomAtPoint(
          finalZoom,
          active.contentX,
          active.contentY,
          active.curMidX,
          active.curMidY
        );
        pinchRef.current = null;
        setZoom(finalZoom);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      if (pinchRafRef.current !== null) {
        cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
    };
  }, [activeNoteId, applyZoomAtPoint]);

  const handleAddSticker = (emoji: string) => {
    if (!activeNote) return;
    const targetId = activePageId || activeNote.pages[0]?.id;
    const sticker: NoteSticker = {
      id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      emoji,
      x: 0.25 + Math.random() * 0.4,
      y: 0.2 + Math.random() * 0.35,
    };
    persistNote(
      {
        ...activeNote,
        pages: activeNote.pages.map((p) =>
          p.id === targetId ? { ...p, stickers: [...(p.stickers || []), sticker] } : p
        ),
        updatedAt: Date.now(),
      },
      true,
      false,
      targetId
    );
    setOpenDropdown(null);
    onToast(`Stamped ${emoji} — drag it anywhere on the page!`);
  };

  const handleUpdateSticker = useCallback(
    (pageId: string, stickerId: string, x: number, y: number, scale?: number) => {
      const current = activeNoteRef.current;
      if (!current) return;
      persistNote(
        {
          ...current,
          pages: current.pages.map((p) =>
            p.id === pageId
              ? {
                  ...p,
                  stickers: (p.stickers || []).map((st) =>
                    st.id === stickerId
                      ? { ...st, x, y, scale: scale ?? st.scale }
                      : st
                  ),
                }
              : p
          ),
          updatedAt: Date.now(),
        },
        false,
        false,
        pageId
      );
    },
    [persistNote]
  );

  // Auto-switch into Type mode when grabbing/resizing a sticker, then restore the previous tool!
  const handleBeginStickerEdit = useCallback(() => {
    setToolMode((cur) => {
      if (cur !== 'type' && savedToolBeforeStickerRef.current === null) {
        savedToolBeforeStickerRef.current = cur;
      }
      return 'type';
    });
  }, []);

  const handleEndStickerEdit = useCallback(() => {
    const prev = savedToolBeforeStickerRef.current;
    if (prev) {
      savedToolBeforeStickerRef.current = null;
      setToolMode(prev);
    }
  }, []);

  const handleDeleteSticker = useCallback(
    (pageId: string, stickerId: string) => {
      const current = activeNoteRef.current;
      if (!current) return;
      persistNote(
        {
          ...current,
          pages: current.pages.map((p) =>
            p.id === pageId
              ? { ...p, stickers: (p.stickers || []).filter((st) => st.id !== stickerId) }
              : p
          ),
          updatedAt: Date.now(),
        },
        false,
        false,
        pageId
      );
      onToastRef.current('Removed sticker');
    },
    [persistNote]
  );

  const handleUndoInk = () => {
    const stack = undoStackRef.current;
    if (!activeNote || stack.length === 0) {
      onToast('Nothing to undo');
      return;
    }
    const last = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    persistNote(
      {
        ...activeNote,
        pages: activeNote.pages.map((p) =>
          p.id === last.pageId
            ? { ...p, strokes: last.prevStrokes, shapes: last.prevShapes }
            : p
        ),
        updatedAt: Date.now(),
      },
      false,
      false,
      last.pageId
    );
  };

  const handleClearActivePageInk = () => {
    if (!activeNote) return;
    const targetId = activePageId || activeNote.pages[0]?.id;
    const targetPage = activeNote.pages.find((p) => p.id === targetId);
    if (!targetPage || (targetPage.strokes.length === 0 && (targetPage.shapes?.length || 0) === 0)) {
      onToast('No ink or shapes on this page');
      return;
    }
    pushUndo(targetPage.id);
    persistNote(
      {
        ...activeNote,
        pages: activeNote.pages.map((p) =>
          p.id === targetId ? { ...p, strokes: [], shapes: [] } : p
        ),
        updatedAt: Date.now(),
      },
      true,
      false,
      targetId
    );
    onToast('Cleared ink & shapes on current page');
  };

  // Voice Memo Recording
  const handleToggleRecording = async () => {
    setOpenDropdown(null);
    if (isRecording) {
      recorderRef.current?.stop();
      setIsRecording(false);
      if (recTimerRef.current) {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onToast('Voice recording is not supported on this device');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recChunksRef.current = [];
      recSecRef.current = 0;
      setRecSec(0);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          if (typeof reader.result !== 'string' || !activeNote) return;
          const memos = activeNote.memos || [];
          const newMemo: NoteVoiceMemo = {
            id: `memo-${Date.now()}`,
            label: `Voice Memo #${memos.length + 1}`,
            durationSec: Math.max(1, recSecRef.current),
            dataUrl: reader.result,
            createdAt: Date.now(),
          };
          persistNote({ ...activeNote, memos: [...memos, newMemo], updatedAt: Date.now() }, true);
          onToast(`Saved ${newMemo.label} (${formatSec(newMemo.durationSec)}) 🎙️`);
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      recorderRef.current = recorder;
      setIsRecording(true);
      onToast('Recording voice memo… tap Stop when done');
      recTimerRef.current = window.setInterval(() => {
        recSecRef.current += 1;
        setRecSec(recSecRef.current);
      }, 1000);
    } catch {
      onToast('Microphone permission denied');
    }
  };

  const handlePlayMemo = (memo: NoteVoiceMemo) => {
    if (playingMemoId === memo.id) {
      audioPlayerRef.current?.pause();
      setPlayingMemoId(null);
      return;
    }
    audioPlayerRef.current?.pause();
    const audio = new Audio(memo.dataUrl);
    audioPlayerRef.current = audio;
    setPlayingMemoId(memo.id);
    audio.onended = () => setPlayingMemoId(null);
    audio.play().catch(() => {
      setPlayingMemoId(null);
      onToast('Could not play memo');
    });
  };

  const handleDeleteMemo = (memoId: string) => {
    if (!activeNote) return;
    if (playingMemoId === memoId) {
      audioPlayerRef.current?.pause();
      setPlayingMemoId(null);
    }
    persistNote(
      { ...activeNote, memos: (activeNote.memos || []).filter((m) => m.id !== memoId), updatedAt: Date.now() },
      true
    );
    onToast('Deleted voice memo');
  };

  const handleFormatText = (cmd: string, value?: string) => {
    if (toolMode !== 'type') setToolMode('type');
    document.execCommand(cmd, false, value);
    setOpenDropdown(null);
  };

  const handleExportJson = () => {
    if (notes.length === 0) {
      onToast('No notes to back up yet!');
      return;
    }
    exportNotesToJson(notes);
    onToast(`Exported ${notes.length} note${notes.length === 1 ? '' : 's'} to JSON backup ✓`);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const count = await importNotesFromFile(file);
      const list = await getAllNotes();
      setNotes(list);
      onToast(`Restored ${count} note${count === 1 ? '' : 's'} from backup ✓`);
    } catch {
      onToast('Could not read that backup file');
    }
  };

  const modeLabels: Record<NoteToolMode, string> = {
    type: 'Type',
    pen: 'Pen',
    fountain: 'Fountain',
    highlighter: 'Highlight',
    shape: shapeKind === 'line' ? 'Line' : shapeKind === 'rect' ? 'Rect' : 'Circle',
    lasso: 'Lasso',
    eraser: 'Eraser',
  };

  // === OPENED FULL-SCREEN PAPER / PDF DESK WITH FLOATING SIDE CONTROLS ===
  if (activeNote) {
    return (
      <div className={`note-fs-shell ${activeNote.darkPaper && !activeNote.isPdf ? 'dark-desk' : ''}`}>
        {/* 1. Single full-screen vertical scroll container giving ~95% of the screen to paper */}
        <div className="note-fs-scroll">
          {/* Attached Voice Memos (only shown when recording or memos exist) */}
          {(isRecording || (activeNote.memos && activeNote.memos.length > 0)) && (
            <div className="note-fs-memos">
              {isRecording && (
                <button
                  type="button"
                  className="btn-primary"
                  style={{ padding: '6px 11px', fontSize: '0.72rem' }}
                  onClick={() => void handleToggleRecording()}
                >
                  <span className="live-dot" style={{ background: '#FFFFFF' }} /> Stop Rec ({formatSec(recSec)})
                </button>
              )}
              {(activeNote.memos || []).map((memo) => (
                <div
                  key={memo.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 9px',
                    borderRadius: 999,
                    background: 'var(--lavender-soft)',
                    border: '1.5px solid var(--lavender)',
                    color: 'var(--lavender-deep)',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handlePlayMemo(memo)}
                    style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'inherit', fontWeight: 700, padding: 0 }}
                  >
                    <Play size={11} /> {playingMemoId === memo.id ? 'Pause' : memo.label} · {formatSec(memo.durationSec)}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteMemo(memo.id)}
                    aria-label="Delete voice memo"
                    style={{ border: 'none', background: 'transparent', color: '#B03558', cursor: 'pointer', padding: 0, display: 'grid', placeItems: 'center' }}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Full-screen Zoom & Pan Paper Stage */}
          <div ref={viewportRef} className="a4-zoom-viewport">
            <div
              ref={spacerRef}
              className="a4-zoom-spacer"
              style={{
                width: zoom !== 1 && stageSize.w > 0 ? `${Math.round(stageSize.w * zoom)}px` : '100%',
                height: zoom !== 1 && stageSize.h > 0 ? `${Math.round(stageSize.h * zoom)}px` : 'auto',
              }}
            >
              <div
                ref={stageRef}
                className="a4-zoom-stage"
                style={{
                  width: zoom !== 1 && stageSize.w > 0 ? `${stageSize.w}px` : '100%',
                  transform: zoom !== 1 ? `scale(${zoom})` : 'none',
                  transformOrigin: 'top left',
                }}
              >
                {activeNote.pages.map((page, idx) => {
                  const shouldMount =
                    activeNote.pages.length <= 8 || Math.abs(idx - visiblePageIdx) <= 2;
                  return (
                    <NoteA4Page
                      key={page.id}
                      noteId={activeNote.id}
                      noteTitle={activeNote.title}
                      page={page}
                      pageIndex={idx}
                      totalPages={activeNote.pages.length}
                      paperStyle={activeNote.paper}
                      darkPaper={activeNote.darkPaper}
                      hasPdfBlob={activeNote.hasPdfBlob}
                      isActiveWindow={shouldMount}
                      toolMode={toolMode}
                      shapeKind={shapeKind}
                      inkColor={inkColor}
                      inkSize={inkSize}
                      palmReject={palmReject}
                      onFocusPage={handleFocusPage}
                      onTitleChange={handleTitleChange}
                      onHtmlChange={handleHtmlChange}
                      onAddStroke={handleAddStroke}
                      onAddShape={handleAddShape}
                      onEraseItems={handleEraseItems}
                      onTransformItems={handleTransformItems}
                      onUpdateSticker={handleUpdateSticker}
                      onDeleteSticker={handleDeleteSticker}
                      onBeginStickerEdit={handleBeginStickerEdit}
                      onEndStickerEdit={handleEndStickerEdit}
                      onDeletePage={handleDeletePageStable}
                      onAutoEnableStylusOnly={handleAutoEnableStylusOnlyStable}
                      onToast={onToast}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
            <button
              type="button"
              className="btn-soft"
              style={{
                borderStyle: 'dashed',
                borderColor: 'var(--sakura)',
                color: 'var(--sakura-deep)',
                background: 'rgba(255,255,255,0.88)',
                padding: '7px 14px',
                fontSize: '0.76rem',
              }}
              onClick={handleAddPage}
            >
              <FilePlus2 size={14} /> Add Another Page
            </button>
          </div>
        </div>

        {/* 2. Minimal Top-Left Floating Back Pill + Tappable Jump-to-Page Chip */}
        <div className="note-fs-topleft">
          <button
            type="button"
            className="note-fs-fab"
            onClick={() => {
              flushPendingSave();
              if (activeNoteId) releasePdfCache(activeNoteId);
              if (isRecording) void handleToggleRecording();
              audioPlayerRef.current?.pause();
              setPlayingMemoId(null);
              setOpenDropdown(null);
              setJumpOpen(false);
              setActiveNoteId(null);
            }}
            title="Back to Notes Library"
            aria-label="Back to Notes Library"
          >
            <ArrowLeft size={16} />
          </button>
          <button
            type="button"
            className="note-fs-chip"
            style={{ pointerEvents: 'auto', cursor: 'pointer', fontFamily: 'inherit' }}
            onClick={() => {
              setJumpInput(String(visiblePageIdx + 1));
              setJumpOpen((v) => !v);
            }}
            title="Tap to jump straight to any page"
          >
            {activeNote.isPdf ? 'PDF' : activeNote.folder} · {visiblePageIdx + 1} / {activeNote.pages.length}
          </button>
          {jumpOpen && (
            <div
              style={{
                pointerEvents: 'auto',
                position: 'fixed',
                top: 'max(52px, calc(env(safe-area-inset-top) + 46px))',
                left: 'max(10px, env(safe-area-inset-left))',
                background: '#FFFFFF',
                border: '1.5px solid var(--border-soft)',
                borderRadius: 18,
                padding: 10,
                boxShadow: '0 14px 32px -10px rgba(74,53,64,0.28)',
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
                minWidth: 196,
                zIndex: 60,
              }}
            >
              <div className="muted" style={{ fontSize: '0.69rem' }}>
                Jump to page (1–{activeNote.pages.length})
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = Number(jumpInput);
                  if (!Number.isNaN(num)) jumpToPage(num);
                }}
                style={{ display: 'flex', gap: 5 }}
              >
                <input
                  type="number"
                  min={1}
                  max={activeNote.pages.length}
                  value={jumpInput}
                  onChange={(e) => setJumpInput(e.target.value)}
                  className="input"
                  style={{ padding: '5px 8px', fontSize: '0.8rem', width: 78 }}
                />
                <button type="submit" className="btn-primary" style={{ padding: '5px 11px', fontSize: '0.74rem' }}>
                  Go
                </button>
              </form>
              <div style={{ display: 'flex', gap: 4 }}>
                <button type="button" className="btn-soft" style={{ flex: 1, padding: '4px', fontSize: '0.67rem' }} onClick={() => jumpToPage(1)}>First</button>
                <button type="button" className="btn-soft" style={{ flex: 1, padding: '4px', fontSize: '0.67rem' }} onClick={() => jumpToPage(visiblePageIdx + 1 - 10)}>−10</button>
                <button type="button" className="btn-soft" style={{ flex: 1, padding: '4px', fontSize: '0.67rem' }} onClick={() => jumpToPage(visiblePageIdx + 1 + 10)}>+10</button>
                <button type="button" className="btn-soft" style={{ flex: 1, padding: '4px', fontSize: '0.67rem' }} onClick={() => jumpToPage(activeNote.pages.length)}>Last</button>
              </div>
            </div>
          )}
        </div>

        {/* 3. Minimal Bottom-Left Floating Zoom Pill */}
        <div className="note-fs-zoom" aria-label="Page zoom controls">
          <button
            type="button"
            onClick={() => setZoomCentered(zoom - 0.25)}
            aria-label="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            className="zoom-val"
            onClick={() => setZoomCentered(1)}
            title="Reset zoom to 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoomCentered(zoom + 0.25)}
            aria-label="Zoom in"
          >
            +
          </button>
        </div>

        {/* 4. Collapsible Right-Side Vertical Floating Tool Dock */}
        <div className="note-fs-dock" ref={toolbarRef}>
          <button
            type="button"
            className="note-dock-btn subtle"
            onClick={() => {
              setOpenDropdown(null);
              setDockExpanded((v) => !v);
            }}
            title={dockExpanded ? 'Hide tools' : 'Show tools'}
            aria-label={dockExpanded ? 'Hide tools' : 'Show tools'}
          >
            {dockExpanded ? <ChevronRight size={15} /> : <ChevronLeft size={16} />}
          </button>

          {dockExpanded && (
            <>
              {/* Mode Button */}
              <button
                type="button"
                className={`note-dock-btn ${toolMode !== 'type' ? 'active' : ''}`}
                onClick={() => setOpenDropdown((v) => (v === 'mode' ? null : 'mode'))}
                title={`Mode: ${modeLabels[toolMode]}`}
                aria-label={`Mode: ${modeLabels[toolMode]}`}
              >
                {toolMode === 'type' && <Type size={16} />}
                {(toolMode === 'pen' || toolMode === 'fountain') && <PenTool size={16} />}
                {toolMode === 'highlighter' && <Highlighter size={16} />}
                {toolMode === 'shape' && shapeKind === 'line' && <Minus size={16} />}
                {toolMode === 'shape' && shapeKind === 'rect' && <Square size={15} />}
                {toolMode === 'shape' && shapeKind === 'circle' && <Circle size={15} />}
                {toolMode === 'lasso' && <Lasso size={16} />}
                {toolMode === 'eraser' && <Eraser size={16} />}
              </button>

              {/* Ink Color & Size Button */}
              <button
                type="button"
                className={`note-dock-btn ${openDropdown === 'ink' ? 'active' : ''}`}
                onClick={() => setOpenDropdown((v) => (v === 'ink' ? null : 'ink'))}
                title={`Ink (${inkSize}px)`}
                aria-label={`Ink (${inkSize}px)`}
              >
                <span
                  style={{
                    width: 17,
                    height: 17,
                    borderRadius: '50%',
                    background: inkColor,
                    display: 'inline-block',
                    border: '2px solid #FFFFFF',
                    boxShadow: '0 0 0 1.5px rgba(74,53,64,0.22)',
                  }}
                />
              </button>

              {/* Text Formatting Button */}
              <button
                type="button"
                className={`note-dock-btn ${openDropdown === 'text' ? 'active' : ''}`}
                onClick={() => setOpenDropdown((v) => (v === 'text' ? null : 'text'))}
                title="Text formatting"
                aria-label="Text formatting"
              >
                <strong style={{ fontSize: '0.88rem', lineHeight: 1 }}>B</strong>
              </button>

              {/* Stickers Button */}
              <button
                type="button"
                className={`note-dock-btn ${openDropdown === 'stickers' ? 'active' : ''}`}
                onClick={() => setOpenDropdown((v) => (v === 'stickers' ? null : 'stickers'))}
                title="Stickers"
                aria-label="Stickers"
              >
                <Sparkles size={16} />
              </button>

              {/* Quick 1-Tap Stylus-Only Toggle */}
              <button
                type="button"
                className={`note-dock-btn ${palmReject ? 'active' : ''}`}
                onClick={() => {
                  const next = !palmReject;
                  updateStylusOnly(next);
                  onToast(
                    next
                      ? 'Stylus-Only ON: only stylus draws; fingers scroll & pinch-zoom!'
                      : 'Stylus-Only OFF: both finger & stylus can draw.'
                  );
                }}
                title={palmReject ? 'Stylus-Only ON (fingers scroll & zoom)' : 'Touch + Pen ON'}
                aria-label="Toggle Stylus-Only mode"
              >
                <span style={{ fontSize: '0.92rem', lineHeight: 1 }}>{palmReject ? '✍️' : '✋'}</span>
              </button>

              {/* Quick 1-Tap Undo */}
              <button
                type="button"
                className="note-dock-btn"
                onClick={handleUndoInk}
                title="Undo last stroke"
                aria-label="Undo last stroke"
              >
                <Undo2 size={15} />
              </button>

              {/* Page, PDF, Voice Memo & More Button */}
              <button
                type="button"
                className={`note-dock-btn ${isRecording || openDropdown === 'page' ? 'active' : ''}`}
                onClick={() => setOpenDropdown((v) => (v === 'page' ? null : 'page'))}
                title="Page options & more"
                aria-label="Page options & more"
              >
                <FilePlus2 size={16} />
              </button>
            </>
          )}

          {/* Side Floating Popovers (always open to the LEFT of the right dock — never clipped!) */}
          {openDropdown === 'mode' && (
            <div className="note-fs-popover" style={{ minWidth: 210 }}>
              <div className="muted" style={{ fontSize: '0.7rem', padding: '0 6px 4px' }}>Writing Mode</div>
              <button
                className={`dd-item ${toolMode === 'type' ? 'selected' : ''}`}
                onClick={() => { setToolMode('type'); setOpenDropdown(null); onToast('Scroll / Type mode active'); }}
              >
                <Type size={15} /> Scroll / Type
              </button>
              <button
                className={`dd-item ${toolMode === 'pen' ? 'selected' : ''}`}
                onClick={() => { setToolMode('pen'); setOpenDropdown(null); onToast('Pen mode — smooth stylus ink'); }}
              >
                <PenTool size={15} /> Pen (Smooth Ink)
              </button>
              <button
                className={`dd-item ${toolMode === 'fountain' ? 'selected' : ''}`}
                onClick={() => { setToolMode('fountain'); setOpenDropdown(null); onToast('Fountain pen — variable pressure'); }}
              >
                <PenTool size={15} /> Fountain Pen
              </button>
              <button
                className={`dd-item ${toolMode === 'highlighter' ? 'selected' : ''}`}
                onClick={() => { setToolMode('highlighter'); setOpenDropdown(null); onToast('Highlighter mode'); }}
              >
                <Highlighter size={15} /> Highlighter
              </button>
              <button
                className={`dd-item ${toolMode === 'lasso' ? 'selected' : ''}`}
                onClick={() => { setToolMode('lasso'); setOpenDropdown(null); onToast('Lasso — draw box to select & move'); }}
              >
                <Lasso size={15} /> Lasso (Move / Resize)
              </button>
              <button
                className={`dd-item ${toolMode === 'eraser' ? 'selected' : ''}`}
                onClick={() => { setToolMode('eraser'); setOpenDropdown(null); onToast('Eraser — tap ink or shapes'); }}
              >
                <Eraser size={15} /> Stroke Eraser
              </button>
              <div style={{ borderTop: '1px solid var(--border-soft)', marginTop: 4, paddingTop: 6 }}>
                <div className="muted" style={{ fontSize: '0.68rem', padding: '0 6px 4px' }}>Snap Shape</div>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button
                    type="button"
                    className={`btn-soft ${toolMode === 'shape' && shapeKind === 'line' ? 'sakura-active' : ''}`}
                    style={{ flex: 1, padding: '6px 4px' }}
                    onClick={() => { setShapeKind('line'); setToolMode('shape'); setOpenDropdown(null); onToast('Shape: Straight Line'); }}
                    aria-label="Straight line shape"
                  >
                    <Minus size={15} />
                  </button>
                  <button
                    type="button"
                    className={`btn-soft ${toolMode === 'shape' && shapeKind === 'rect' ? 'sakura-active' : ''}`}
                    style={{ flex: 1, padding: '6px 4px' }}
                    onClick={() => { setShapeKind('rect'); setToolMode('shape'); setOpenDropdown(null); onToast('Shape: Rectangle'); }}
                    aria-label="Rectangle shape"
                  >
                    <Square size={14} />
                  </button>
                  <button
                    type="button"
                    className={`btn-soft ${toolMode === 'shape' && shapeKind === 'circle' ? 'sakura-active' : ''}`}
                    style={{ flex: 1, padding: '6px 4px' }}
                    onClick={() => { setShapeKind('circle'); setToolMode('shape'); setOpenDropdown(null); onToast('Shape: Circle / Oval'); }}
                    aria-label="Circle shape"
                  >
                    <Circle size={14} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {openDropdown === 'ink' && (
            <div className="note-fs-popover" style={{ padding: 12, minWidth: 215, gap: 10 }}>
              <div>
                <div className="muted" style={{ fontSize: '0.7rem', marginBottom: 6 }}>Ink Color</div>
                <div className="color-picker-row">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      className={`color-swatch ${inkColor === c.hex ? 'selected' : ''}`}
                      style={{ background: c.hex }}
                      title={c.label}
                      aria-label={`${c.label} ink`}
                      onClick={() => {
                        setInkColor(c.hex);
                        if (toolMode === 'type' || toolMode === 'eraser' || toolMode === 'lasso') {
                          setToolMode('pen');
                        }
                      }}
                    />
                  ))}
                </div>
              </div>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span className="muted" style={{ fontSize: '0.7rem' }}>Stroke Size</span>
                  <span className="muted" style={{ fontSize: '0.7rem' }}>{inkSize}px</span>
                </div>
                <input
                  type="range"
                  min={1.5}
                  max={14}
                  step={0.5}
                  value={inkSize}
                  onChange={(e) => setInkSize(Number(e.target.value))}
                  className="cute-slider"
                  aria-label="Stylus stroke size"
                />
              </div>
              <button
                type="button"
                className={`dd-item ${palmReject ? 'selected' : ''}`}
                style={{ border: '1.5px solid var(--border-soft)', justifyContent: 'center' }}
                onClick={() => {
                  const next = !palmReject;
                  updateStylusOnly(next);
                  onToast(
                    next
                      ? 'Stylus-Only ON: only stylus draws; fingers scroll & pinch-zoom!'
                      : 'Stylus-Only OFF: both finger & stylus can draw.'
                  );
                }}
              >
                {palmReject ? '✍️ Stylus-Only: On' : '✋ Stylus-Only: Off'}
              </button>
              {nativeInkAvailable && (
                <button
                  type="button"
                  className={`dd-item ${nativeInkEnabled ? 'selected' : ''}`}
                  style={{ border: '1.5px solid var(--border-soft)', justifyContent: 'center' }}
                  onClick={toggleNativeInk}
                >
                  {nativeInkEnabled ? '⚡ Native Jetpack Ink: On' : 'Web Canvas Ink: On'}
                </button>
              )}
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn-soft"
                  style={{ flex: 1, padding: '6px 8px', fontSize: '0.74rem' }}
                  onClick={() => { handleUndoInk(); setOpenDropdown(null); }}
                >
                  <Undo2 size={13} /> Undo
                </button>
                <button
                  type="button"
                  className="btn-soft"
                  style={{ flex: 1, padding: '6px 8px', fontSize: '0.74rem', color: '#B03558' }}
                  onClick={() => { handleClearActivePageInk(); setOpenDropdown(null); }}
                >
                  Clear Ink
                </button>
              </div>
            </div>
          )}

          {openDropdown === 'text' && (
            <div className="note-fs-popover" style={{ minWidth: 175 }}>
              <button className="dd-item" onClick={() => handleFormatText('bold')}>
                <strong style={{ width: 16 }}>B</strong> Bold
              </button>
              <button className="dd-item" onClick={() => handleFormatText('italic')}>
                <em style={{ width: 16 }}>I</em> Italic
              </button>
              <button className="dd-item" onClick={() => handleFormatText('underline')}>
                <span style={{ textDecoration: 'underline', width: 16 }}>U</span> Underline
              </button>
              <button className="dd-item" onClick={() => handleFormatText('insertUnorderedList')}>
                <span style={{ width: 16 }}>•</span> Bullet List
              </button>
              <button
                className="dd-item"
                style={{ background: '#FFF6D6', color: '#6E5611' }}
                onClick={() => handleFormatText('hiliteColor', '#FFF3A8')}
              >
                Marker Highlight
              </button>
            </div>
          )}

          {openDropdown === 'stickers' && (
            <div className="note-fs-popover" style={{ padding: 10, minWidth: 204 }}>
              <div className="muted" style={{ fontSize: '0.68rem', marginBottom: 6, paddingLeft: 2 }}>
                Tap to stamp on active page
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                {STICKERS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    className="btn-soft"
                    style={{ padding: '7px 4px', fontSize: '1.15rem', borderRadius: 12 }}
                    onClick={() => handleAddSticker(emoji)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          {openDropdown === 'page' && (
            <div className="note-fs-popover" style={{ padding: 11, minWidth: 220, gap: 8 }}>
              {!activeNote.isPdf && (
                <>
                  <div className="muted" style={{ fontSize: '0.7rem' }}>Paper Style</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                    {(['plain', 'lined', 'dotted', 'grid'] as PaperStyle[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`btn-soft ${activeNote.paper === st ? 'sakura-active' : ''}`}
                        style={{ padding: '6px 8px', fontSize: '0.73rem', textTransform: 'capitalize' }}
                        onClick={() => {
                          persistNote({ ...activeNote, paper: st, updatedAt: Date.now() }, true);
                          setOpenDropdown(null);
                        }}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={`dd-item ${activeNote.darkPaper ? 'selected' : ''}`}
                    style={{ border: '1.5px solid var(--border-soft)', justifyContent: 'center', marginTop: 2 }}
                    onClick={() => {
                      const next = !activeNote.darkPaper;
                      persistNote({ ...activeNote, darkPaper: next, updatedAt: Date.now() }, true);
                      onToast(next ? 'Dark Paper Mode ON — cozy night studying 🌙' : 'Light Paper Mode ON ☀️');
                    }}
                  >
                    {activeNote.darkPaper ? '🌙 Dark Paper: On' : '☀️ Dark Paper: Off'}
                  </button>
                </>
              )}

              <div>
                <div className="muted" style={{ fontSize: '0.7rem', marginBottom: 4 }}>Note Color</div>
                <div className="color-picker-row">
                  {(Object.keys(PASTEL_PALETTE) as PastelColor[]).map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-swatch ${activeNote.color === c ? 'selected' : ''}`}
                      style={{ background: PASTEL_PALETTE[c].dot, width: 20, height: 20 }}
                      onClick={() => persistNote({ ...activeNote, color: c, updatedAt: Date.now() }, true)}
                      aria-label={PASTEL_PALETTE[c].label}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="muted" style={{ fontSize: '0.7rem', marginBottom: 4 }}>Folder</div>
                <select
                  className="select"
                  style={{ padding: '6px 9px', fontSize: '0.78rem' }}
                  value={activeNote.folder}
                  onChange={(e) => persistNote({ ...activeNote, folder: e.target.value, updatedAt: Date.now() }, true)}
                >
                  {DEFAULT_FOLDERS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>

              {timetableSubjects.length > 0 && (
                <div>
                  <div className="muted" style={{ fontSize: '0.7rem', marginBottom: 4 }}>Link Timetable Subject</div>
                  <select
                    className="select"
                    style={{ padding: '6px 9px', fontSize: '0.78rem' }}
                    value={activeNote.linkedSubject || ''}
                    onChange={(e) =>
                      persistNote(
                        { ...activeNote, linkedSubject: e.target.value || undefined, updatedAt: Date.now() },
                        true
                      )
                    }
                  >
                    <option value="">None</option>
                    {timetableSubjects.map((sub) => (
                      <option key={sub} value={sub}>{sub}</option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                className="btn-soft sakura-active"
                style={{ padding: '7px 10px', fontSize: '0.76rem', width: '100%' }}
                onClick={() => void handleToggleRecording()}
              >
                <Mic size={14} /> {isRecording ? `Stop Recording (${formatSec(recSec)})` : 'Record Voice Memo'}
              </button>
              <button
                type="button"
                className="btn-soft"
                style={{ padding: '7px 10px', fontSize: '0.76rem', width: '100%' }}
                disabled={exportingPdf}
                onClick={() => void handleExportPdf()}
              >
                <Download size={14} /> {exportingPdf ? 'Exporting PDF…' : 'Export as PDF'}
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '8px 12px', fontSize: '0.78rem', width: '100%' }}
                onClick={() => { handleAddPage(); setOpenDropdown(null); }}
              >
                <FilePlus2 size={14} /> Add A4 Page
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // === NOTES & PDF LIBRARY VIEW ===
  return (
    <div className="fade-in">
      <div className="card hero">
        <div className="card-title-row" style={{ marginBottom: 8, flexWrap: 'wrap' }}>
          <h2 className="card-title">
            <BookOpen size={17} color="#E06184" /> Study Notes
          </h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="badge mint">
              {notes.length} note{notes.length === 1 ? '' : 's'} · Unlimited
            </span>
            <button
              type="button"
              className="btn-soft"
              style={{ padding: '5px 10px', fontSize: '0.7rem' }}
              onClick={handleExportJson}
              title="Export notes backup as JSON"
            >
              <Download size={12} /> Backup
            </button>
            <button
              type="button"
              className="btn-soft"
              style={{ padding: '5px 10px', fontSize: '0.7rem' }}
              onClick={() => fileInputRef.current?.click()}
              title="Restore notes from JSON backup"
            >
              <Upload size={12} /> Restore
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportJson(e)}
            />
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              style={{ display: 'none' }}
              onChange={(e) => void handleImportPdf(e)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ position: 'relative', flex: '1 1 180px' }}>
            <Search
              size={14}
              color="#AE92A0"
              style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 32 }}
              placeholder="Search notes & PDFs..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn-soft active"
            style={{ padding: '10px 13px', fontSize: '0.8rem' }}
            disabled={importingPdf}
            onClick={() => pdfInputRef.current?.click()}
          >
            <FileUp size={15} /> {importingPdf ? 'Importing…' : 'Import PDF'}
          </button>
          <button
            type="button"
            className="btn-primary"
            style={{ padding: '10px 15px', fontSize: '0.82rem' }}
            onClick={() => void handleCreateNote()}
          >
            <Plus size={16} /> New A4 Note
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {folders.map((f) => (
            <button
              key={f}
              type="button"
              className={`btn-soft ${folderFilter === f ? 'sakura-active' : ''}`}
              style={{ padding: '5px 11px', fontSize: '0.73rem', whiteSpace: 'nowrap' }}
              onClick={() => setFolderFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {!loaded ? (
        <div className="card empty-state">Opening your cute notebook… 🌸</div>
      ) : visibleNotes.length === 0 ? (
        <div className="card empty-state" style={{ padding: '30px 18px' }}>
          <div style={{ fontSize: 30, marginBottom: 8 }}>📓</div>
          <div style={{ fontWeight: 700, color: 'var(--cocoa)', marginBottom: 4 }}>
            {notes.length === 0 ? 'Your notebook is fresh & ready!' : 'No notes match your search'}
          </div>
          <div style={{ marginBottom: 14 }}>
            {notes.length === 0
              ? 'Create unlimited A4 notes with stylus ink, shapes, stickers, voice memos — or import a PDF to annotate offline!'
              : 'Try clearing the search bar or choosing a different folder.'}
          </div>
          {notes.length === 0 && (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button type="button" className="btn-primary" onClick={() => void handleCreateNote()}>
                <Plus size={16} /> Create First A4 Note
              </button>
              <button type="button" className="btn-soft active" onClick={() => pdfInputRef.current?.click()}>
                <FileUp size={15} /> Import PDF
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="tablet-list-grid">
          {visibleNotes.map((note) => {
            const pal = PASTEL_PALETTE[note.color];
            const memoCount = note.memos?.length || 0;
            return (
              <div
                key={note.id}
                className="card"
                style={{
                  marginBottom: 0,
                  background: pal.bg,
                  borderColor: pal.border,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
                onClick={() => void handleOpenNote(note)}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span
                      className="badge"
                      style={{ background: 'rgba(255,255,255,0.85)', color: pal.text, fontSize: '0.66rem' }}
                    >
                      {note.isPdf ? '📄 PDF' : note.folder}
                    </span>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button
                        type="button"
                        className="icon-btn"
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 10,
                          color: note.pinned ? '#E06184' : '#7F6372',
                          background: note.pinned ? '#FFFFFF' : 'rgba(255,255,255,0.6)',
                        }}
                        onClick={(e) => handleTogglePin(note, e)}
                        title={note.pinned ? 'Unpin' : 'Pin note'}
                        aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                      >
                        <Pin size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        style={{ width: 28, height: 28, borderRadius: 10, background: 'rgba(255,255,255,0.6)' }}
                        onClick={(e) => void handleDeleteNote(note.id, e)}
                        title="Delete note"
                        aria-label="Delete note"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '0.96rem', color: pal.text, marginTop: 8 }}>
                    {note.title.trim() || 'Untitled Note'}
                  </div>
                  <div
                    className="muted"
                    style={{
                      fontSize: '0.76rem',
                      marginTop: 4,
                      color: 'var(--cocoa)',
                      opacity: 0.78,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {extractExcerpt(note)}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.68rem', fontWeight: 700, color: pal.text, opacity: 0.85 }}>
                  <span>
                    {note.isPdf ? 'PDF' : note.paper.charAt(0).toUpperCase() + note.paper.slice(1)} · {note.pages.length}p
                    {memoCount > 0 ? ` · 🎙${memoCount}` : ''}
                  </span>
                  <span>
                    {note.linkedSubject ? `🔗 ${note.linkedSubject}` : new Date(note.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const NotesView = React.memo(NotesViewComponent);
