import { AiModelId, AiUsageStats } from '../types';
import { todayISO } from './storage';

const USAGE_KEY = 'sakura_ai_usage';
const INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

export function emptyUsage(date = todayISO()): AiUsageStats {
  return {
    date,
    requestsToday: 0,
    tokensToday: 0,
    minuteTimestamps: [],
    rateLimitedUntil: null,
    lastOkAt: null,
    lastError: null,
  };
}

export function loadAiUsage(): AiUsageStats {
  const today = todayISO();
  try {
    const raw = localStorage.getItem(USAGE_KEY);
    if (!raw) return emptyUsage(today);
    const parsed = JSON.parse(raw) as Partial<AiUsageStats>;
    if (parsed.date !== today) {
      return emptyUsage(today);
    }
    const cutoff = Date.now() - 60_000;
    return {
      date: today,
      requestsToday: Math.max(0, Number(parsed.requestsToday) || 0),
      tokensToday: Math.max(0, Number(parsed.tokensToday) || 0),
      minuteTimestamps: Array.isArray(parsed.minuteTimestamps)
        ? parsed.minuteTimestamps.filter((ts) => typeof ts === 'number' && ts > cutoff)
        : [],
      rateLimitedUntil:
        typeof parsed.rateLimitedUntil === 'number' && parsed.rateLimitedUntil > Date.now()
          ? parsed.rateLimitedUntil
          : null,
      lastOkAt: typeof parsed.lastOkAt === 'number' ? parsed.lastOkAt : null,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
    };
  } catch {
    return emptyUsage(today);
  }
}

export function saveAiUsage(usage: AiUsageStats) {
  try {
    localStorage.setItem(USAGE_KEY, JSON.stringify(usage));
  } catch {
    // ignore storage errors
  }
}

export function resetAiUsage(): AiUsageStats {
  const fresh = emptyUsage();
  saveAiUsage(fresh);
  return fresh;
}

export function getQuotaSummary(usage: AiUsageStats, dailyLimit: number) {
  const safeLimit = Math.max(1, dailyLimit || 250);
  const now = Date.now();
  const isRateLimited = Boolean(usage.rateLimitedUntil && usage.rateLimitedUntil > now);
  const cooldownSec = isRateLimited ? Math.ceil(((usage.rateLimitedUntil || now) - now) / 1000) : 0;
  const used = usage.requestsToday;
  const remaining = isRateLimited ? 0 : Math.max(0, safeLimit - used);
  const pctRemaining = Math.max(0, Math.min(100, Math.round((remaining / safeLimit) * 100)));
  const rpmUsed = usage.minuteTimestamps.filter((ts) => ts > now - 60_000).length;

  return {
    used,
    limit: safeLimit,
    remaining,
    pctRemaining,
    rpmUsed,
    tokensToday: usage.tokensToday,
    isRateLimited,
    cooldownSec,
  };
}

function extractTextFromInteraction(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as Record<string, unknown>;

  if (typeof obj.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }

  const parts: string[] = [];

  if (Array.isArray(obj.steps)) {
    for (const step of obj.steps) {
      if (!step || typeof step !== 'object') continue;
      const s = step as Record<string, unknown>;
      if (s.type !== 'model_output' && s.role !== 'model') continue;
      if (Array.isArray(s.content)) {
        for (const item of s.content) {
          if (item && typeof item === 'object') {
            const c = item as Record<string, unknown>;
            if (c.type === 'text' && typeof c.text === 'string') {
              parts.push(c.text);
            }
          }
        }
      }
    }
  }

  if (parts.length === 0 && Array.isArray(obj.outputs)) {
    for (const item of obj.outputs) {
      if (item && typeof item === 'object') {
        const c = item as Record<string, unknown>;
        if (typeof c.text === 'string') parts.push(c.text);
      }
    }
  }

  return parts.join('\n').trim();
}

function extractTokenCount(data: unknown, promptText: string, replyText: string): number {
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const usage = obj.usage as Record<string, unknown> | undefined;
    if (usage && typeof usage.total_tokens === 'number' && usage.total_tokens > 0) {
      return usage.total_tokens;
    }
  }
  return Math.max(10, Math.round((promptText.length + replyText.length) / 4));
}

export interface AskGeminiOptions {
  apiKey: string;
  model: AiModelId;
  prompt: string;
  systemInstruction?: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface AskGeminiResult {
  text: string;
  usage: AiUsageStats;
}

export async function askGemini(opts: AskGeminiOptions): Promise<AskGeminiResult> {
  const key = opts.apiKey.trim();
  if (!key) {
    throw new Error('Please add your free Gemini API key in Settings first.');
  }

  const input: Record<string, unknown>[] = [{ type: 'text', text: opts.prompt }];
  if (opts.imageBase64 && opts.imageMimeType) {
    input.push({
      type: 'image',
      mime_type: opts.imageMimeType,
      data: opts.imageBase64,
    });
  }

  const body: Record<string, unknown> = {
    model: opts.model,
    input,
  };
  if (opts.systemInstruction) {
    body.system_instruction = opts.systemInstruction;
  }

  const current = loadAiUsage();
  const now = Date.now();
  const updatedBase: AiUsageStats = {
    ...current,
    minuteTimestamps: [...current.minuteTimestamps.filter((ts) => ts > now - 60_000), now],
  };

  let res: Response;
  try {
    res = await fetch(INTERACTIONS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body: JSON.stringify(body),
    });
  } catch {
    const nextUsage = { ...updatedBase, lastError: 'Network error — check internet connection.' };
    saveAiUsage(nextUsage);
    throw new Error('Network error — please check your internet connection.');
  }

  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after')) || 60;
    const nextUsage: AiUsageStats = {
      ...updatedBase,
      requestsToday: updatedBase.requestsToday + 1,
      rateLimitedUntil: Date.now() + retryAfter * 1000,
      lastError: `Rate limit reached — wait ~${retryAfter}s`,
    };
    saveAiUsage(nextUsage);
    throw new Error(`Free limit reached for now! Try again in ~${retryAfter}s (or check AI Studio dashboard).`);
  }

  if (!res.ok) {
    let errText = `API error (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) errText = errJson.error.message;
    } catch {
      // ignore parse failure
    }
    const nextUsage = { ...updatedBase, lastError: errText };
    saveAiUsage(nextUsage);
    throw new Error(errText);
  }

  const data = await res.json();
  const text = extractTextFromInteraction(data);
  if (!text) {
    const nextUsage = { ...updatedBase, lastError: 'Empty response from model' };
    saveAiUsage(nextUsage);
    throw new Error('Gemini returned an empty reply. Please try again.');
  }

  const tokens = extractTokenCount(data, opts.prompt, text);
  const nextUsage: AiUsageStats = {
    ...updatedBase,
    requestsToday: updatedBase.requestsToday + 1,
    tokensToday: updatedBase.tokensToday + tokens,
    rateLimitedUntil: null,
    lastOkAt: Date.now(),
    lastError: null,
  };
  saveAiUsage(nextUsage);

  return { text, usage: nextUsage };
}

export async function testGeminiKey(apiKey: string, model: AiModelId): Promise<AskGeminiResult> {
  return askGemini({
    apiKey,
    model,
    prompt: 'Reply with only the short phrase: Mochi AI is ready!',
    systemInstruction: 'You are a concise study assistant.',
  });
}

export async function fileToBase64(file: File): Promise<{ data: string; mimeType: string }> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve({
        data: comma >= 0 ? res.slice(comma + 1) : res,
        mimeType: file.type || 'image/jpeg',
      });
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
