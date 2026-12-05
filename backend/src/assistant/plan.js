import { genreFromText } from '../lib/bookMeta.js';

function cleanup(fragment) {
  return String(fragment || '')
    .replace(/^[\s"'“”]+|[\s"'“”?.!]+$/g, '')
    .replace(/^(the book|book|title|called|titled|named)\s+/i, '')
    .replace(/\b(please|to my library|to library|for me|in the catalog)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function quoted(text) {
  const match = String(text).match(/[“"]([^”"]+)[”"]/);
  return match ? match[1].trim() : '';
}

function authorFrom(text) {
  const match = String(text).match(/\bby\s+([A-Z][A-Za-z.'’\-]+(?:\s+[A-Z][A-Za-z.'’\-]+){0,3})/);
  return match ? match[1].trim() : '';
}

function titleFrom(text) {
  const quote = quoted(text);
  if (quote) return cleanup(quote);
  let rest = String(text)
    .replace(/\b(compare|recommend|suggest|favourite|favorite|heart|save|add|find|search|show|what should i read)\b/gi, ' ')
    .replace(/\b(to my library|to library|my library|a book|books|about|called|titled)\b/gi, ' ');
  rest = rest.replace(/\bby\s+[A-Z][A-Za-z.'’\-]+(?:\s+[A-Z][A-Za-z.'’\-]+){0,3}/, ' ');
  return cleanup(rest);
}

/**
 * Turns a chat message into a catalog action. The assistant only acts on this plan.
 */
export function planMessage(message) {
  const text = String(message || '').trim();
  const lower = text.toLowerCase();
  if (!text) return { intent: 'help' };
  if (/^(yes|yep|yeah|confirm|save it|do it|go ahead|ok|okay)\b/.test(lower)) return { intent: 'confirm' };
  if (/^(no|nope|cancel|stop|not now|never mind|nevermind)\b/.test(lower)) return { intent: 'cancel' };

  const compare = text.match(/\bcompare\s+(.+?)\s+(?:and|with|vs\.?|versus)\s+(.+)/i);
  if (compare) return { intent: 'compare', a: cleanup(compare[1]), b: cleanup(compare[2]) };

  if (/\b(recommend|suggest|what should i read|something to read|similar)\b/i.test(text)) {
    return { intent: 'recommend', query: titleFrom(text), genre: genreFromText(text) };
  }
  if (/\bfavou?rites?\b|\bheart\b/i.test(text)) {
    return { intent: 'favorite', title: titleFrom(text) };
  }
  if (/\b(save|add)\b/i.test(text) && /\blibrary\b/i.test(text)) {
    return { intent: 'save', title: titleFrom(text) };
  }
  if (/^(save|add)\s+/i.test(text)) return { intent: 'save', title: titleFrom(text) };

  return {
    intent: 'search',
    title: quoted(text),
    author: authorFrom(text),
    query: titleFrom(text) || text,
    genre: genreFromText(text),
  };
}
