import type { DefinitionResult, GeminiSettings, SummaryResult } from '../types';

const STORAGE_KEY = 'folio-gemini-settings';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export function loadGeminiSettings(): GeminiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GeminiSettings>;
      return {
        apiKey: parsed.apiKey?.trim() || '',
        model: parsed.model?.trim() || DEFAULT_GEMINI_MODEL,
      };
    }
  } catch {
    // ignore corrupt localStorage
  }
  return { apiKey: '', model: DEFAULT_GEMINI_MODEL };
}

export function saveGeminiSettings(settings: GeminiSettings): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        apiKey: settings.apiKey.trim(),
        model: settings.model?.trim() || DEFAULT_GEMINI_MODEL,
      })
    );
  } catch {
    // ignore
  }
}

export class MissingApiKeyError extends Error {
  constructor(message = 'Add your Gemini API key in AI Settings, or configure GEMINI_API_KEY on the server.') {
    super(message);
    this.name = 'MissingApiKeyError';
  }
}

function stripCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function callDirectGemini(
  prompt: string,
  settings: GeminiSettings,
  jsonMode: boolean
): Promise<string> {
  const apiKey = settings.apiKey.trim();
  const model = settings.model.trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: jsonMode ? 0.25 : 0.4,
        maxOutputTokens: 1200,
        ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
      },
    }),
  });

  if (!response.ok) {
    let message = `Gemini API error (${response.status})`;
    try {
      const errData = (await response.json()) as { error?: { message?: string } };
      if (errData.error?.message) {
        message = errData.error.message;
      }
    } catch {
      // keep default
    }
    throw new Error(message);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const text = data.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }

  return text;
}

async function callProxy<T>(payload: Record<string, unknown>): Promise<T> {
  const response = await fetch('/api/gemini', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    let message = `AI proxy error (${response.status})`;
    let code = '';
    try {
      const errData = (await response.json()) as { error?: string; code?: string };
      if (errData.error) message = errData.error;
      if (errData.code) code = errData.code;
    } catch {
      // If running under plain `vite dev` without Vercel CLI, /api/gemini returns 404 HTML
      if (response.status === 404) {
        throw new MissingApiKeyError(
          'Deploy to Vercel with GEMINI_API_KEY set, or add your own Gemini API key in AI Settings.'
        );
      }
    }

    if (code === 'PROXY_NOT_CONFIGURED' || response.status === 503) {
      throw new MissingApiKeyError(message);
    }

    throw new Error(message);
  }

  return (await response.json()) as T;
}

export async function summarizeSpread(params: {
  bookTitle: string;
  spreadLabel: string;
  leftPage?: { number: number; text: string } | null;
  rightPage?: { number: number; text: string } | null;
  settings: GeminiSettings;
}): Promise<SummaryResult> {
  const { bookTitle, spreadLabel, leftPage, rightPage, settings } = params;

  const sections: string[] = [];
  if (leftPage && leftPage.text.trim()) {
    sections.push(`--- LEFT PAGE (PDF Page ${leftPage.number}) ---\n${leftPage.text.slice(0, 7000)}`);
  }
  if (rightPage && rightPage.text.trim()) {
    sections.push(`--- RIGHT PAGE (PDF Page ${rightPage.number}) ---\n${rightPage.text.slice(0, 7000)}`);
  }

  if (sections.length === 0) {
    throw new Error('No readable text found on the visible pages (these pages may be blank or scanned images).');
  }

  // Optional BYOK fallback: if user entered their own key locally, call Gemini directly
  if (settings.apiKey.trim()) {
    const prompt = `You are a refined, concise literary reading companion inside an Apple Books-style PDF reader.
Summarize the currently visible spread from "${bookTitle}" (${spreadLabel}).

Respond ONLY with valid JSON matching this exact schema:
{
  "headline": "A short evocative 5-10 word title capturing this spread's central idea",
  "summary": "A crisp, insightful 2-4 sentence prose summary weaving together the visible page(s)",
  "keyPoints": ["3 to 5 concise bullet takeaways capturing the core arguments or details"],
  "notableTerms": [{"term": "keyword or concept", "meaning": "brief 1-sentence explanation in context"}]
}

Visible page text:
${sections.join('\n\n')}`;

    const raw = await callDirectGemini(prompt, settings, true);
    const parsed = JSON.parse(stripCodeFences(raw)) as Partial<SummaryResult>;

    return {
      headline: parsed.headline?.trim() || spreadLabel,
      summary: parsed.summary?.trim() || 'Unable to summarize this spread.',
      keyPoints: Array.isArray(parsed.keyPoints)
        ? parsed.keyPoints.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).slice(0, 6)
        : [],
      notableTerms: Array.isArray(parsed.notableTerms)
        ? parsed.notableTerms
            .filter(
              (t): t is { term: string; meaning: string } =>
                Boolean(t && typeof t.term === 'string' && typeof t.meaning === 'string')
            )
            .slice(0, 5)
        : [],
      spreadLabel,
      generatedAt: Date.now(),
    };
  }

  // Default secure path: Vercel serverless proxy (/api/gemini)
  return callProxy<SummaryResult>({
    action: 'summarize',
    model: settings.model || DEFAULT_GEMINI_MODEL,
    bookTitle,
    spreadLabel,
    leftPage,
    rightPage,
  });
}

export async function askAboutSpread(params: {
  question: string;
  bookTitle: string;
  spreadLabel: string;
  combinedText: string;
  settings: GeminiSettings;
}): Promise<string> {
  const { question, bookTitle, spreadLabel, combinedText, settings } = params;

  if (settings.apiKey.trim()) {
    const prompt = `You are a thoughtful reading companion for the book "${bookTitle}" (${spreadLabel}).
Answer the reader's question clearly and concisely (2-4 sentences) grounded in the visible spread below. If the spread doesn't cover it directly, say so briefly and still offer helpful context.

Question: ${question}

Visible spread excerpt:
${combinedText.slice(0, 12000)}`;

    return callDirectGemini(prompt, settings, false);
  }

  const res = await callProxy<{ text: string }>({
    action: 'ask',
    model: settings.model || DEFAULT_GEMINI_MODEL,
    bookTitle,
    spreadLabel,
    question,
    combinedText,
  });
  return res.text;
}

export async function defineSelection(params: {
  selection: string;
  context: string;
  bookTitle: string;
  pageNumber: number | null;
  settings: GeminiSettings;
}): Promise<DefinitionResult> {
  const { selection, context, bookTitle, pageNumber, settings } = params;
  const trimmed = selection.trim();
  const wordCount = trimmed.split(/\s+/).length;
  const inferredKind: DefinitionResult['kind'] =
    wordCount === 1 ? 'word' : wordCount <= 5 ? 'phrase' : 'sentence';

  if (settings.apiKey.trim()) {
    const prompt = `You are a concise, literary dictionary and reading assistant (like Apple Books Look Up) helping a reader understand a highlighted ${inferredKind} from "${bookTitle}"${pageNumber ? ` (Page ${pageNumber})` : ''}.

Highlighted text: "${trimmed}"
Surrounding page context: "${context.slice(0, 1800)}"

Respond ONLY with valid JSON matching this exact schema:
{
  "term": "${trimmed.replace(/"/g, '\\"').slice(0, 120)}",
  "kind": "${inferredKind}",
  "partOfSpeech": "e.g., noun, adjective, verb, idiom, or passage",
  "definition": "Clear, concise dictionary meaning or plain-language paraphrase (1-2 sentences)",
  "contextualMeaning": "What this specifically means or implies in THIS passage (1-2 sentences)",
  "example": "A brief original example or helpful takeaway"
}`;

    const raw = await callDirectGemini(prompt, settings, true);
    const parsed = JSON.parse(stripCodeFences(raw)) as Partial<DefinitionResult>;

    return {
      term: parsed.term?.trim() || trimmed,
      kind: parsed.kind ?? inferredKind,
      partOfSpeech: parsed.partOfSpeech?.trim() || inferredKind,
      definition: parsed.definition?.trim() || '',
      contextualMeaning: parsed.contextualMeaning?.trim() || '',
      example: parsed.example?.trim() || '',
    };
  }

  return callProxy<DefinitionResult>({
    action: 'define',
    model: settings.model || DEFAULT_GEMINI_MODEL,
    bookTitle,
    selection: trimmed,
    context,
    pageNumber,
  });
}
