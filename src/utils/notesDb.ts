import { StudyNote } from '../types';

const DB_NAME = 'sakura_study_notes_db';
const DB_VERSION = 1;
const STORE_NAME = 'notes';

/**
 * Zero-dependency IndexedDB storage for unlimited notes, unlimited A4 pages,
 * and crisp vector stylus strokes (avoids the tiny ~5 MB localStorage limit!).
 */
let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openNotesDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      db.onclose = () => {
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error);
    };
  });
  return cachedDbPromise;
}

export async function getAllNotes(): Promise<StudyNote[]> {
  try {
    const db = await openNotesDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = (req.result as StudyNote[]) || [];
        list.sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.updatedAt - a.updatedAt;
        });
        resolve(list);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function putNote(note: StudyNote): Promise<void> {
  try {
    const db = await openNotesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(note);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore storage errors gracefully
  }
}

export async function removeNote(id: string): Promise<void> {
  try {
    const db = await openNotesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function clearAllNotes(): Promise<void> {
  try {
    const db = await openNotesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function exportNotesToJson(notes: StudyNote[]): void {
  const payload = JSON.stringify(
    {
      app: 'Sakura Study',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      notes,
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `sakura-study-notes-${stamp}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function importNotesFromFile(file: File): Promise<number> {
  const text = await file.text();
  const parsed = JSON.parse(text) as { notes?: unknown } | unknown[];
  const list = Array.isArray(parsed) ? parsed : parsed.notes;
  if (!Array.isArray(list)) {
    throw new Error('Invalid backup file format');
  }

  let imported = 0;
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const n = raw as Partial<StudyNote>;
    if (!n.id || !Array.isArray(n.pages)) continue;
    const safeNote: StudyNote = {
      id: String(n.id),
      title: typeof n.title === 'string' ? n.title : 'Untitled Note',
      folder: typeof n.folder === 'string' ? n.folder : 'General',
      color: n.color || 'sakura',
      paper: n.paper || 'lined',
      pinned: Boolean(n.pinned),
      darkPaper: Boolean(n.darkPaper),
      linkedSubject: typeof n.linkedSubject === 'string' ? n.linkedSubject : undefined,
      isPdf: Boolean(n.isPdf),
      memos: Array.isArray(n.memos) ? n.memos : [],
      pages: n.pages.map((p, i) => ({
        id: p.id || `pg-${Date.now()}-${i}`,
        html: typeof p.html === 'string' ? p.html : '',
        strokes: Array.isArray(p.strokes) ? p.strokes : [],
        shapes: Array.isArray(p.shapes) ? p.shapes : [],
        stickers: Array.isArray(p.stickers) ? p.stickers : [],
        bgImage: typeof p.bgImage === 'string' ? p.bgImage : undefined,
      })),
      createdAt: typeof n.createdAt === 'number' ? n.createdAt : Date.now(),
      updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : Date.now(),
    };
    await putNote(safeNote);
    imported++;
  }
  return imported;
}

export function createBlankNote(folder = 'General', linkedSubject?: string): StudyNote {
  const now = Date.now();
  return {
    id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    folder,
    color: 'sakura',
    paper: 'lined',
    pinned: false,
    linkedSubject,
    isPdf: false,
    memos: [],
    pages: [{ id: `pg-${now}-1`, html: '', strokes: [], shapes: [], stickers: [] }],
    createdAt: now,
    updatedAt: now,
  };
}

export function extractExcerpt(note: StudyNote): string {
  const firstHtml = note.pages[0]?.html || '';
  const text = firstHtml
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text) return text.slice(0, 96) + (text.length > 96 ? '…' : '');
  const strokeCount = note.pages.reduce((sum, p) => sum + p.strokes.length, 0);
  const shapeCount = note.pages.reduce((sum, p) => sum + (p.shapes?.length || 0), 0);
  if (note.isPdf) return `PDF document (${note.pages.length} page${note.pages.length === 1 ? '' : 's'}) — tap to annotate`;
  if (strokeCount + shapeCount > 0) {
    return `Handwritten note (${strokeCount + shapeCount} mark${strokeCount + shapeCount === 1 ? '' : 's'})`;
  }
  return 'Blank A4 sheet — tap to type or write with stylus';
}
