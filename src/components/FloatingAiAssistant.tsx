import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Send, Settings, X } from 'lucide-react';
import { AiUsageStats, AppSettings, SoundLayers, TimetableBlock, TodoItem } from '../types';
import { askGemini, fileToBase64, getQuotaSummary } from '../utils/geminiAi';

interface ChatMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
}

interface FloatingAiAssistantProps {
  settings: AppSettings;
  aiUsage: AiUsageStats;
  activeTab: string;
  todos: TodoItem[];
  timetable: TimetableBlock[];
  onAiUsageChange: (usage: AiUsageStats) => void;
  onOpenSettings: () => void;
  onApplyMusicMix: (layers: SoundLayers) => void;
  onToast: (msg: string) => void;
}

const SYSTEM_PROMPT =
  'You are Mochi Panda, a warm, concise, encouraging study buddy inside Sakura Study. Keep replies short, structured, scannable, and practical for students.';

export const FloatingAiAssistant: React.FC<FloatingAiAssistantProps> = ({
  settings,
  aiUsage,
  todos,
  timetable,
  onAiUsageChange,
  onOpenSettings,
  onApplyMusicMix,
  onToast,
}) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('sakura-ai-popover', { detail: { open } }));
  }, [open]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'ai',
      text: 'Hi! Tap a quick chip below, attach a photo of notes, or ask any study question ✨',
    },
  ]);

  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const hasKey = Boolean(settings.geminiApiKey.trim());
  const quota = getQuotaSummary(aiUsage, settings.aiDailyLimit);

  const scrollToBottom = () => {
    setTimeout(() => {
      if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
    }, 30);
  };

  /** Reads visible text from any open A4 note sheet in the DOM (zero extra prop plumbing!) */
  const readOpenNoteContext = (): string => {
    const titleEl = document.querySelector<HTMLInputElement>('.a4-title-input');
    const editors = Array.from(document.querySelectorAll<HTMLElement>('.a4-editable'));
    const title = titleEl?.value?.trim() || '';
    const body = editors
      .map((el) => el.innerText.trim())
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 6000);
    if (!title && !body) return '';
    return `Note Title: ${title || 'Untitled Note'}\n\n${body}`;
  };

  const pushMsg = (role: 'user' | 'ai', text: string) => {
    setMessages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, role, text }]);
    scrollToBottom();
  };

  const sendPrompt = async (
    displayUser: string,
    actualPrompt: string,
    imageFile?: File,
    isMusicDj = false
  ) => {
    if (!hasKey) {
      pushMsg('ai', 'Please add your free Gemini API key in Settings first (tap the gear icon above!).');
      return;
    }
    if (loading) return;

    pushMsg('user', displayUser);
    setLoading(true);
    try {
      let imageBase64: string | undefined;
      let imageMimeType: string | undefined;
      if (imageFile) {
        const b64 = await fileToBase64(imageFile);
        imageBase64 = b64.data;
        imageMimeType = b64.mimeType;
      }

      const res = await askGemini({
        apiKey: settings.geminiApiKey,
        model: settings.aiModel,
        prompt: actualPrompt,
        systemInstruction: SYSTEM_PROMPT,
        imageBase64,
        imageMimeType,
      });
      onAiUsageChange(res.usage);

      if (isMusicDj) {
        const jsonMatch = res.text.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          try {
            const parsed = JSON.parse(jsonMatch[0]) as Partial<SoundLayers> & { message?: string };
            const clamp = (v: unknown) => Math.max(0, Math.min(1, Number(v) || 0));
            onApplyMusicMix({
              lofi: clamp(parsed.lofi),
              rain: clamp(parsed.rain),
              whiteNoise: clamp(parsed.whiteNoise),
              brownNoise: clamp(parsed.brownNoise),
              fireplace: clamp(parsed.fireplace),
              wind: clamp(parsed.wind),
              cafe: clamp(parsed.cafe),
            });
            pushMsg('ai', parsed.message || 'Applied a custom cozy Study Music mix for you ♪');
            onToast('Mochi AI updated your Study Music mix ♪');
            return;
          } catch {
            // fall through to show raw text
          }
        }
      }

      pushMsg('ai', res.text);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong.';
      pushMsg('ai', `⚠️ ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  const handleQuickAction = (kind: string) => {
    const noteCtx = readOpenNoteContext();

    if (kind === 'summarize') {
      if (!noteCtx) {
        pushMsg('ai', 'Open an A4 note with some text first, then tap Summarize! Or paste text below.');
        return;
      }
      void sendPrompt('Summarize this note', `Summarize this study note into 3–5 crisp bullet takeaways:\n\n${noteCtx}`);
    } else if (kind === 'cornell') {
      if (!noteCtx) {
        pushMsg('ai', 'Open an A4 note first so I can format it into Cornell Notes!');
        return;
      }
      void sendPrompt(
        'Cornell Note format',
        `Reformat this study note into clean Cornell Notes with **Cues**, **Key Notes**, and **Summary**:\n\n${noteCtx}`
      );
    } else if (kind === 'explain') {
      if (!noteCtx) {
        pushMsg('ai', 'Open a note (or type a confusing topic below) and I’ll explain it simply!');
        return;
      }
      void sendPrompt(
        'Explain simply',
        `Explain the main concepts in this note like I am 12, using a friendly everyday analogy:\n\n${noteCtx}`
      );
    } else if (kind === 'flashcards') {
      if (!noteCtx) {
        pushMsg('ai', 'Open an A4 note first to generate flashcards from it!');
        return;
      }
      void sendPrompt(
        'Generate flashcards',
        `Create 5 short Q&A study flashcards from this note formatted cleanly as **Q:** ... / **A:** ...\n\n${noteCtx}`
      );
    } else if (kind === 'quiz') {
      if (!noteCtx) {
        pushMsg('ai', 'Open an A4 note first to generate a quick practice quiz!');
        return;
      }
      void sendPrompt(
        'Quiz me on this note',
        `Create 3 multiple-choice quiz questions (A–D) from this note with the answers listed at the bottom:\n\n${noteCtx}`
      );
    } else if (kind === 'plan') {
      const openTasks = todos.filter((t) => !t.completed).map((t) => `- ${t.title}`).join('\n') || 'None yet';
      const classes = timetable.map((b) => `- ${b.subject} (${b.startTime})`).join('\n') || 'Open schedule';
      void sendPrompt(
        '3-Day Study Plan',
        `Make a cozy, stress-free 3-day study plan based on my current tasks and timetable.\n\nTasks:\n${openTasks}\n\nTimetable:\n${classes}`
      );
    } else if (kind === 'music') {
      const mood = input.trim() || 'focused and calm studying';
      setInput('');
      void sendPrompt(
        `Music DJ: "${mood}"`,
        `Choose a cozy ambient study sound mix for the mood "${mood}". Reply ONLY with valid JSON: {"lofi":0..1,"rain":0..1,"whiteNoise":0..1,"brownNoise":0..1,"fireplace":0..1,"wind":0..1,"cafe":0..1,"message":"short cute 1-sentence reason"}.`,
        undefined,
        true
      );
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void sendPrompt(
      `📷 Scan photo: ${file.name}`,
      'Read all handwritten or printed text from this image accurately and return it as clean, organized study notes with headings and bullet points.',
      file
    );
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q) return;
    setInput('');
    const noteCtx = readOpenNoteContext();
    const fullPrompt = noteCtx ? `Open note context:\n${noteCtx}\n\nStudent question: ${q}` : q;
    void sendPrompt(q, fullPrompt);
  };

  return (
    <>
      {open && (
        <div className="ai-popover" role="dialog" aria-label="Mochi AI Assistant">
          <div className="ai-popover-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <span style={{ fontSize: 18 }}>🐼</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '0.84rem', lineHeight: 1.15 }}>Mochi AI</div>
                <div style={{ fontSize: '0.66rem', opacity: 0.8 }}>
                  {hasKey ? `${quota.remaining} left today` : 'No API key added'}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 28, height: 28, borderRadius: 999 }}
                title="AI Key & Quota Settings"
                aria-label="Open AI settings"
                onClick={() => {
                  setOpen(false);
                  onOpenSettings();
                }}
              >
                <Settings size={13} />
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 28, height: 28, borderRadius: 999 }}
                aria-label="Close AI popover"
                onClick={() => setOpen(false)}
              >
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="ai-popover-log" ref={logRef}>
            {messages.map((m) => (
              <div key={m.id} className={`ai-bubble ${m.role}`}>
                {m.text}
              </div>
            ))}
            {loading && <div className="ai-bubble ai">Thinking… ✨</div>}
          </div>

          <div className="ai-chips">
            <button type="button" onClick={() => handleQuickAction('summarize')}>Summarize</button>
            <button type="button" onClick={() => handleQuickAction('cornell')}>Cornell Note</button>
            <button type="button" onClick={() => handleQuickAction('explain')}>Explain Simply</button>
            <button type="button" onClick={() => handleQuickAction('flashcards')}>Flashcards</button>
            <button type="button" onClick={() => handleQuickAction('quiz')}>Quiz Me</button>
            <button type="button" onClick={() => handleQuickAction('plan')}>3-Day Plan</button>
            <button type="button" onClick={() => handleQuickAction('music')}>Music DJ</button>
          </div>

          <form className="ai-input-row" onSubmit={handleSendText}>
            <button
              type="button"
              className="icon-btn"
              style={{ width: 34, height: 34, flexShrink: 0 }}
              title="Scan photo or handwriting (OCR)"
              aria-label="Upload photo for OCR"
              onClick={() => imgInputRef.current?.click()}
            >
              <ImagePlus size={15} />
            </button>
            <input
              ref={imgInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleImagePick}
            />
            <input
              className="input"
              style={{ padding: '7px 10px', fontSize: '0.79rem' }}
              placeholder={hasKey ? 'Ask Mochi anything...' : 'Add API key in Settings'}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="submit"
              className="icon-btn"
              disabled={loading}
              aria-label="Send message"
              style={{
                width: 34,
                height: 34,
                flexShrink: 0,
                background: 'var(--sakura)',
                color: '#FFFFFF',
                border: 'none',
              }}
            >
              <Send size={14} />
            </button>
          </form>

          {/* Subtle remaining daily limit bar at bottom of popover */}
          <div style={{ padding: '0 10px 8px' }}>
            <div className="progress-track" style={{ height: 5 }}>
              <div
                className="progress-fill"
                style={{
                  width: `${quota.pctRemaining}%`,
                  background:
                    quota.pctRemaining <= 10
                      ? '#E0486E'
                      : quota.pctRemaining <= 30
                      ? '#FF9F7A'
                      : 'linear-gradient(90deg, #86DEC1, #A78BFA)',
                }}
              />
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        className="ai-fab"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open Mochi AI Assistant"
        title="Mochi AI Assistant"
      >
        <span style={{ fontSize: '1.05rem', lineHeight: 1 }}>🐼</span>
        <span>AI</span>
      </button>
    </>
  );
};
