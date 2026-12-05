/** Pure download-cap rule: a repeat of a book already owned does not consume another slot. */
export function decideDownload({ already, used, limit }) {
  const owned = Number(used) || 0;
  const cap = Number(limit) || 0;
  if (already) return { allowed: true, consumes: false, used: owned, remaining: Math.max(cap - owned, 0) };
  if (owned >= cap) return { allowed: false, consumes: false, used: owned, remaining: 0 };
  const next = owned + 1;
  return { allowed: true, consumes: true, used: next, remaining: cap - next };
}
