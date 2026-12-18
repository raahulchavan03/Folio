// Vercel Serverless Function: POST /api/gemini
// Keeps GEMINI_API_KEY strictly on the server — never bundled into client assets.

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => ApiResponse;
  json: (payload: unknown) => void;
  end: () => void;
}

interface GeminiProxyBody {
  action?: 'summarize' | 'ask' | 'define';
  model?: string;
  bookTitle?: string;
  spreadLabel?: string;
  leftPage?: { number: number; text: string } | null;
  rightPage?: { number: number; text: string } | null;
  question?: string;
  combinedText?: string;
  selection?: string;
  context?: string;
  pageNumber?: number | null;
}

const ALLOWED_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash',
]);

const DEFAULT_MODEL = 'gemini-2.5-flash';

function stripCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function clamp(text: unknown, maxLen: number): string {
  if (typeof text !== 'string') return '';
  return text.trim().slice(0, maxLen);
}

async function callUpstreamGemini(
  apiKey: string,
  model: string,
  prompt: string,
  jsonMode: boolean
): Promise<string> {
  const safeModel = ALLOWED_MODELS.has(model) ? model : DEFAULT_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const upstream = await fetch(endpoint, {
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

  if (!upstream.ok) {
    let message = `Gemini upstream error (${upstream.status})`;
    try {
      const errData = (await upstream.json()) as { error?: { message?: string } };
      if (errData.error?.message) {
        message = errData.error.message;
      }
    } catch {
      // keep default
    }
    throw new Error(message);
  }

  const data = (await upstream.json()) as {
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

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      error: 'Server Gemini proxy is not configured. Add GEMINI_API_KEY in Vercel or enter your own key in AI Settings.',
      code: 'PROXY_NOT_CONFIGURED',
    });
    return;
  }

  let body: GeminiProxyBody;
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as GeminiProxyBody;
  } catch {
    res.status(400).json({ error: 'Invalid JSON request body.' });
    return;
  }

  const action = body?.action;
  const model = clamp(body?.model, 64) || DEFAULT_MODEL;
  const bookTitle = clamp(body?.bookTitle, 200) || 'Untitled Book';
  const spreadLabel = clamp(body?.spreadLabel, 80) || 'Visible Page';

  try {
    if (action === 'summarize') {
      const sections: string[] = [];
      if (body.leftPage && clamp(body.leftPage.text, 7000)) {
        sections.push(`--- LEFT PAGE (PDF Page ${Number(body.leftPage.number) || 1}) ---\n${clamp(body.leftPage.text, 7000)}`);
      }
      if (body.rightPage && clamp(body.rightPage.text, 7000)) {
        sections.push(`--- RIGHT PAGE (PDF Page ${Number(body.rightPage.number) || 1}) ---\n${clamp(body.rightPage.text, 7000)}`);
      }

      if (sections.length === 0) {
        res.status(400).json({ error: 'No readable text found on the visible pages.' });
        return;
      }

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

      const raw = await callUpstreamGemini(apiKey, model, prompt, true);
      const parsed = JSON.parse(stripCodeFences(raw)) as {
        headline?: string;
        summary?: string;
        keyPoints?: unknown[];
        notableTerms?: unknown[];
      };

      res.status(200).json({
        headline: clamp(parsed.headline, 240) || spreadLabel,
        summary: clamp(parsed.summary, 2000) || 'Unable to summarize this spread.',
        keyPoints: Array.isArray(parsed.keyPoints)
          ? parsed.keyPoints.filter((k): k is string => typeof k === 'string' && k.trim().length > 0).slice(0, 6)
          : [],
        notableTerms: Array.isArray(parsed.notableTerms)
          ? parsed.notableTerms
              .filter(
                (t): t is { term: string; meaning: string } =>
                  Boolean(t && typeof t === 'object' && 'term' in t && 'meaning' in t)
              )
              .slice(0, 5)
          : [],
        spreadLabel,
        generatedAt: Date.now(),
      });
      return;
    }

    if (action === 'ask') {
      const question = clamp(body.question, 600);
      const combinedText = clamp(body.combinedText, 12000);
      if (!question) {
        res.status(400).json({ error: 'Question is required.' });
        return;
      }

      const prompt = `You are a thoughtful reading companion for the book "${bookTitle}" (${spreadLabel}).
Answer the reader's question clearly and concisely (2-4 sentences) grounded in the visible spread below. If the spread doesn't cover it directly, say so briefly and still offer helpful context.

Question: ${question}

Visible spread excerpt:
${combinedText}`;

      const text = await callUpstreamGemini(apiKey, model, prompt, false);
      res.status(200).json({ text });
      return;
    }

    if (action === 'define') {
      const selection = clamp(body.selection, 600);
      const context = clamp(body.context, 2200);
      const pageNumber = typeof body.pageNumber === 'number' ? body.pageNumber : null;
      if (!selection) {
        res.status(400).json({ error: 'Highlighted text is required.' });
        return;
      }

      const wordCount = selection.split(/\s+/).length;
      const inferredKind = wordCount === 1 ? 'word' : wordCount <= 5 ? 'phrase' : 'sentence';

      const prompt = `You are a concise, literary dictionary and reading assistant (like Apple Books Look Up) helping a reader understand a highlighted ${inferredKind} from "${bookTitle}"${pageNumber ? ` (Page ${pageNumber})` : ''}.

Highlighted text: "${selection}"
Surrounding page context: "${context}"

Respond ONLY with valid JSON matching this exact schema:
{
  "term": "${selection.replace(/"/g, '\\"').slice(0, 120)}",
  "kind": "${inferredKind}",
  "partOfSpeech": "e.g., noun, adjective, verb, idiom, or passage",
  "definition": "Clear, concise dictionary meaning or plain-language paraphrase (1-2 sentences)",
  "contextualMeaning": "What this specifically means or implies in THIS passage (1-2 sentences)",
  "example": "A brief original example or helpful takeaway"
}`;

      const raw = await callUpstreamGemini(apiKey, model, prompt, true);
      const parsed = JSON.parse(stripCodeFences(raw)) as {
        term?: string;
        kind?: 'word' | 'phrase' | 'sentence';
        partOfSpeech?: string;
        definition?: string;
        contextualMeaning?: string;
        example?: string;
      };

      res.status(200).json({
        term: clamp(parsed.term, 200) || selection,
        kind: parsed.kind ?? inferredKind,
        partOfSpeech: clamp(parsed.partOfSpeech, 60) || inferredKind,
        definition: clamp(parsed.definition, 800),
        contextualMeaning: clamp(parsed.contextualMeaning, 800),
        example: clamp(parsed.example, 600),
      });
      return;
    }

    res.status(400).json({ error: 'Unsupported action. Expected summarize, ask, or define.' });
  } catch (err) {
    console.error('[/api/gemini] Error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to reach Gemini API.',
    });
  }
}
