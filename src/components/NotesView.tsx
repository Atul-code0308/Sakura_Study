import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Download,
  Eraser,
  FilePlus2,
  Highlighter,
  PenTool,
  Pin,
  Plus,
  Search,
  Trash2,
  Type,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  InkStroke,
  NoteToolMode,
  PASTEL_PALETTE,
  PaperStyle,
  PastelColor,
  StudyNote,
  TimetableBlock,
} from '../types';
import {
  createBlankNote,
  exportNotesToJson,
  extractExcerpt,
  getAllNotes,
  importNotesFromFile,
  putNote,
  removeNote,
} from '../utils/notesDb';
import { NoteA4Page } from './NoteA4Page';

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

const DEFAULT_FOLDERS = ['General', 'Study', 'Lecture', 'Homework', 'Exam Prep'];

export const NotesView: React.FC<NotesViewProps> = ({ timetable, onToast }) => {
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');

  // A4 Editor toolbar state (clean single-row dropdowns!)
  const [openDropdown, setOpenDropdown] = useState<null | 'mode' | 'ink' | 'text' | 'page'>(null);
  const [toolMode, setToolMode] = useState<NoteToolMode>('type');
  const [inkColor, setInkColor] = useState('#4A3540');
  const [inkSize, setInkSize] = useState(3.5);
  const [palmReject, setPalmReject] = useState(false);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<{ pageId: string; prevStrokes: InkStroke[] }[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  // Load all unlimited notes from IndexedDB
  useEffect(() => {
    void getAllNotes().then((list) => {
      setNotes(list);
      setLoaded(true);
    });
  }, []);

  // Close dropdown menus when clicking outside
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const persistNote = (updated: StudyNote, immediate = false) => {
    setNotes((prev) =>
      prev
        .map((n) => (n.id === updated.id ? updated : n))
        .sort((a, b) => (a.pinned !== b.pinned ? (a.pinned ? -1 : 1) : b.updatedAt - a.updatedAt))
    );
    if (immediate) {
      void putNote(updated);
      return;
    }
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void putNote(updated);
    }, 220);
  };

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );

  // Available folders (defaults + any custom + Timetable subjects)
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

  const handleCreateNote = async () => {
    const folder = folderFilter === 'All' ? 'General' : folderFilter;
    const fresh = createBlankNote(folder);
    await putNote(fresh);
    setNotes((prev) => [fresh, ...prev]);
    setActiveNoteId(fresh.id);
    setActivePageId(fresh.pages[0].id);
    setUndoStack([]);
    setToolMode('type');
    setOpenDropdown(null);
    onToast('Created a fresh unlimited A4 note 🌸');
  };

  const handleOpenNote = (note: StudyNote) => {
    setActiveNoteId(note.id);
    setActivePageId(note.pages[0]?.id || null);
    setUndoStack([]);
    setToolMode('type');
    setOpenDropdown(null);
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
    const newPage = { id: `pg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, html: '', strokes: [] };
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
    setUndoStack((prev) => prev.filter((u) => u.pageId !== pageId));
    onToast('Removed A4 page');
  };

  const handleAddStroke = (pageId: string, stroke: InkStroke) => {
    if (!activeNote) return;
    const targetPage = activeNote.pages.find((p) => p.id === pageId);
    if (!targetPage) return;
    setUndoStack((prev) => [...prev.slice(-29), { pageId, prevStrokes: targetPage.strokes }]);
    const updated: StudyNote = {
      ...activeNote,
      pages: activeNote.pages.map((p) =>
        p.id === pageId ? { ...p, strokes: [...p.strokes, stroke] } : p
      ),
      updatedAt: Date.now(),
    };
    persistNote(updated, true);
  };

  const handleEraseStrokeIds = (pageId: string, ids: string[]) => {
    if (!activeNote || ids.length === 0) return;
    const targetPage = activeNote.pages.find((p) => p.id === pageId);
    if (!targetPage) return;
    const idSet = new Set(ids);
    setUndoStack((prev) => [...prev.slice(-29), { pageId, prevStrokes: targetPage.strokes }]);
    const updated: StudyNote = {
      ...activeNote,
      pages: activeNote.pages.map((p) =>
        p.id === pageId ? { ...p, strokes: p.strokes.filter((s) => !idSet.has(s.id)) } : p
      ),
      updatedAt: Date.now(),
    };
    persistNote(updated, true);
  };

  const handleUndoInk = () => {
    if (!activeNote || undoStack.length === 0) {
      onToast('Nothing to undo');
      return;
    }
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    const updated: StudyNote = {
      ...activeNote,
      pages: activeNote.pages.map((p) =>
        p.id === last.pageId ? { ...p, strokes: last.prevStrokes } : p
      ),
      updatedAt: Date.now(),
    };
    persistNote(updated, true);
  };

  const handleClearActivePageInk = () => {
    if (!activeNote) return;
    const targetId = activePageId || activeNote.pages[0]?.id;
    const targetPage = activeNote.pages.find((p) => p.id === targetId);
    if (!targetPage || targetPage.strokes.length === 0) {
      onToast('No handwriting on this page');
      return;
    }
    setUndoStack((prev) => [...prev.slice(-29), { pageId: targetPage.id, prevStrokes: targetPage.strokes }]);
    const updated: StudyNote = {
      ...activeNote,
      pages: activeNote.pages.map((p) => (p.id === targetId ? { ...p, strokes: [] } : p)),
      updatedAt: Date.now(),
    };
    persistNote(updated, true);
    onToast('Cleared handwriting on current page');
  };

  const handleFormatText = (cmd: string, value?: string) => {
    if (toolMode !== 'type') setToolMode('type');
    document.execCommand(cmd, false, value);
    setOpenDropdown(null);
  };

  const handleExport = () => {
    if (notes.length === 0) {
      onToast('No notes to back up yet!');
      return;
    }
    exportNotesToJson(notes);
    onToast(`Exported ${notes.length} note${notes.length === 1 ? '' : 's'} to JSON backup ✓`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
    eraser: 'Eraser',
  };

  // === OPENED FULL A4 NOTE VIEW ===
  if (activeNote) {
    return (
      <div className="fade-in">
        {/* Clean Single-Row Categorized Dropdown Toolbar */}
        <div className="notes-toolbar" ref={toolbarRef}>
          <button
            type="button"
            className="dd-trigger"
            onClick={() => {
              setOpenDropdown(null);
              setActiveNoteId(null);
            }}
          >
            <ArrowLeft size={14} /> Library
          </button>

          {/* 1. Mode Dropdown */}
          <div className="dd-wrap">
            <button
              type="button"
              className={`dd-trigger ${toolMode !== 'type' ? 'active' : ''}`}
              onClick={() => setOpenDropdown((v) => (v === 'mode' ? null : 'mode'))}
            >
              {toolMode === 'type' && <Type size={14} />}
              {(toolMode === 'pen' || toolMode === 'fountain') && <PenTool size={14} />}
              {toolMode === 'highlighter' && <Highlighter size={14} />}
              {toolMode === 'eraser' && <Eraser size={14} />}
              <span>{modeLabels[toolMode]}</span>
              <ChevronDown size={13} />
            </button>
            {openDropdown === 'mode' && (
              <div className="dd-menu">
                <button
                  className={`dd-item ${toolMode === 'type' ? 'selected' : ''}`}
                  onClick={() => { setToolMode('type'); setOpenDropdown(null); onToast('Type mode active'); }}
                >
                  <Type size={15} /> Type (Edit Text)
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
                  className={`dd-item ${toolMode === 'eraser' ? 'selected' : ''}`}
                  onClick={() => { setToolMode('eraser'); setOpenDropdown(null); onToast('Eraser — tap strokes to erase'); }}
                >
                  <Eraser size={15} /> Stroke Eraser
                </button>
              </div>
            )}
          </div>

          {/* 2. Ink Dropdown */}
          <div className="dd-wrap">
            <button
              type="button"
              className="dd-trigger"
              onClick={() => setOpenDropdown((v) => (v === 'ink' ? null : 'ink'))}
            >
              <span
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: '50%',
                  background: inkColor,
                  display: 'inline-block',
                  border: '1.5px solid #FFFFFF',
                  boxShadow: '0 0 0 1px rgba(74,53,64,0.2)',
                }}
              />
              <span>Ink {inkSize}</span>
              <ChevronDown size={13} />
            </button>
            {openDropdown === 'ink' && (
              <div className="dd-menu" style={{ padding: 12, minWidth: 215, gap: 10 }}>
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
                          if (toolMode === 'type' || toolMode === 'eraser') setToolMode('pen');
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
                    setPalmReject(next);
                    onToast(
                      next
                        ? 'Palm Rejection ON: finger touch ignored while stylus writes!'
                        : 'Palm Rejection OFF: both finger & stylus draw.'
                    );
                  }}
                >
                  Palm Reject: {palmReject ? 'On' : 'Off'}
                </button>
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
          </div>

          {/* 3. Text Formatting Dropdown */}
          <div className="dd-wrap">
            <button
              type="button"
              className="dd-trigger"
              onClick={() => setOpenDropdown((v) => (v === 'text' ? null : 'text'))}
            >
              <span>Text</span>
              <ChevronDown size={13} />
            </button>
            {openDropdown === 'text' && (
              <div className="dd-menu" style={{ minWidth: 175 }}>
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
          </div>

          {/* 4. Page & Note Settings Dropdown */}
          <div className="dd-wrap">
            <button
              type="button"
              className="dd-trigger"
              onClick={() => setOpenDropdown((v) => (v === 'page' ? null : 'page'))}
            >
              <span>
                Page: {activeNote.paper.charAt(0).toUpperCase() + activeNote.paper.slice(1)}
              </span>
              <ChevronDown size={13} />
            </button>
            {openDropdown === 'page' && (
              <div className="dd-menu right" style={{ padding: 11, minWidth: 215, gap: 8 }}>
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

        {/* Desk with Unlimited Stacked A4 Pages */}
        <div className="a4-desk">
          <div
            style={{
              width: '100%',
              maxWidth: 680,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              padding: '0 4px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span
                className="badge"
                style={{
                  background: PASTEL_PALETTE[activeNote.color].bg,
                  color: PASTEL_PALETTE[activeNote.color].text,
                }}
              >
                {activeNote.folder}
              </span>
              {activeNote.linkedSubject && (
                <span className="badge lavender">🔗 {activeNote.linkedSubject}</span>
              )}
              <span className="badge mint">
                {activeNote.pages.length} page{activeNote.pages.length === 1 ? '' : 's'} · Auto-saved
              </span>
            </div>
            <button
              type="button"
              className="btn-soft sakura-active"
              style={{ padding: '6px 12px', fontSize: '0.74rem' }}
              onClick={handleAddPage}
            >
              <Plus size={14} /> Add Page
            </button>
          </div>

          {activeNote.pages.map((page, idx) => (
            <NoteA4Page
              key={page.id}
              noteTitle={activeNote.title}
              page={page}
              pageIndex={idx}
              totalPages={activeNote.pages.length}
              paperStyle={activeNote.paper}
              toolMode={toolMode}
              inkColor={inkColor}
              inkSize={inkSize}
              palmReject={palmReject}
              onFocusPage={() => setActivePageId(page.id)}
              onTitleChange={(title) =>
                persistNote({ ...activeNote, title, updatedAt: Date.now() })
              }
              onHtmlChange={(html) =>
                persistNote({
                  ...activeNote,
                  pages: activeNote.pages.map((p) => (p.id === page.id ? { ...p, html } : p)),
                  updatedAt: Date.now(),
                })
              }
              onAddStroke={(stroke) => handleAddStroke(page.id, stroke)}
              onEraseStrokeIds={(ids) => handleEraseStrokeIds(page.id, ids)}
              onDeletePage={() => handleDeletePage(page.id)}
            />
          ))}

          <button
            type="button"
            className="btn-soft"
            style={{ borderStyle: 'dashed', borderColor: 'var(--sakura)', color: 'var(--sakura-deep)' }}
            onClick={handleAddPage}
          >
            <FilePlus2 size={15} /> Add Another A4 Page (No Limit)
          </button>
        </div>
      </div>
    );
  }

  // === NOTES LIBRARY VIEW ===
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
              onClick={handleExport}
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
              onChange={(e) => void handleImportFile(e)}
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
              placeholder="Search notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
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
              ? 'Create unlimited A4 notes with typing & stylus handwriting (stored right on your device).'
              : 'Try clearing the search bar or choosing a different folder.'}
          </div>
          {notes.length === 0 && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleCreateNote()}
            >
              <Plus size={16} /> Create First A4 Note
            </button>
          )}
        </div>
      ) : (
        <div className="tablet-list-grid">
          {visibleNotes.map((note) => {
            const pal = PASTEL_PALETTE[note.color];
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
                onClick={() => handleOpenNote(note)}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span
                      className="badge"
                      style={{ background: 'rgba(255,255,255,0.85)', color: pal.text, fontSize: '0.66rem' }}
                    >
                      {note.folder}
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
                    {note.paper.charAt(0).toUpperCase() + note.paper.slice(1)} · {note.pages.length}p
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
