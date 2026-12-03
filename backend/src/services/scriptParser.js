// Very deliberately simple, rule-based script parsing — no external NLP
// dependency. Good enough to turn a marketing script into search keywords;
// a developer could later swap `extractKeyword` for a call to an LLM if
// smarter matching is needed.

const STOPWORDS = new Set([
  'the','a','an','and','or','but','of','in','on','at','to','for','with','from','by','is','are','was','were',
  'be','been','being','it','its','this','that','these','those','as','into','your','our','their','his','her',
  'you','we','they','he','she','i','my','me','us','them','so','than','then','if','not','no','yes','do','does',
  'did','will','would','can','could','should','just','very','more','most','some','any','all','each','every',
  'up','down','out','over','under','again','once'
]);

/**
 * Splits a script into short display/search segments — one per sentence
 * (falls back to line breaks if there's no punctuation).
 */
function splitScript(script) {
  const cleaned = String(script || '').trim();
  if (!cleaned) return [];
  let parts = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length <= 1) {
    parts = cleaned.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  }
  return parts;
}

/**
 * Extracts a short (1-3 word) search keyword from a sentence by stripping
 * stopwords/punctuation and keeping the most "content-bearing" words.
 */
function extractKeyword(sentence) {
  const words = sentence
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
  if (words.length === 0) return sentence.split(/\s+/)[0] || 'business';
  return words.slice(0, 3).join(' ');
}

/**
 * Estimates how long (in seconds) a sentence takes to read aloud at a given
 * pace, used as the default duration for its matching clip.
 */
function estimateReadSeconds(sentence, wordsPerMinute = 150) {
  const wordCount = sentence.trim().split(/\s+/).filter(Boolean).length;
  const seconds = (wordCount / wordsPerMinute) * 60;
  return Math.max(1.5, Math.min(8, seconds)); // clamp to a sane per-line range
}

module.exports = { splitScript, extractKeyword, estimateReadSeconds };
