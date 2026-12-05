import { config } from './config.js';

// Calls the Gemini generateContent REST API. The key stays in this process.
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export class GeminiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function visibleText(parts) {
  return (parts || [])
    .filter((part) => part.text && !part.thought)
    .map((part) => part.text)
    .join('')
    .trim();
}

function callsOf(parts) {
  return (parts || [])
    .filter((part) => part.functionCall?.name)
    .map((part) => {
      const call = part.functionCall;
      let args = call.args ?? {};
      if (typeof args === 'string') {
        try { args = JSON.parse(args); } catch { args = {}; }
      }
      if (!args || typeof args !== 'object') args = {};
      return { name: call.name, id: call.id || '', args };
    });
}

/**
 * One Gemini turn. Returns the model content unchanged so function-call
 * turns can be sent back exactly, plus any text and tool calls in it.
 */
export async function generateContent({ system, contents, tools }) {
  if (!config.geminiApiKey) {
    throw new GeminiError(503, 'The assistant is not connected yet. Set GEMINI_API_KEY on the server and restart.', 'GEMINI_NOT_CONFIGURED');
  }

  const model = config.geminiModel;
  const generationConfig = { temperature: 0.4, maxOutputTokens: 2048 };
  // 2.5 Flash spends the reply budget on hidden thinking unless this is set.
  if (model.startsWith('gemini-2.5')) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  let res;
  try {
    res = await fetch(`${ENDPOINT}/${model}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.geminiApiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        ...(tools?.length ? { tools } : {}),
        generationConfig,
      }),
      signal: AbortSignal.timeout(25000),
    });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new GeminiError(504, 'Gemini took too long to answer. Try again.', 'GEMINI_TIMEOUT');
    }
    throw new GeminiError(502, 'Could not reach the Gemini API.', 'GEMINI_UNREACHABLE');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = String(data.error?.message || data.error?.status || '').slice(0, 300);
    console.error('Gemini', res.status, detail);
    if (res.status === 401 || res.status === 403) {
      throw new GeminiError(503, 'Gemini rejected the API key. Check GEMINI_API_KEY.', 'GEMINI_REJECTED');
    }
    if (res.status === 404) {
      throw new GeminiError(503, `Gemini model “${model}” is not available. Check GEMINI_MODEL.`, 'GEMINI_MODEL');
    }
    if (res.status === 429) {
      throw new GeminiError(429, 'Gemini is busy right now. Try again in a moment.', 'GEMINI_BUSY');
    }
    throw new GeminiError(502, 'Gemini could not answer that. Try asking in a different way.', 'GEMINI_ERROR');
  }

  const candidate = data.candidates?.[0];
  const content = candidate?.content;
  if (!content?.parts?.length) {
    const blocked = data.promptFeedback?.blockReason;
    throw new GeminiError(502, blocked ? 'The assistant declined that message.' : 'Gemini returned an empty response.', 'GEMINI_EMPTY');
  }
  if (!content.role) content.role = 'model';

  return { content, text: visibleText(content.parts), calls: callsOf(content.parts) };
}
