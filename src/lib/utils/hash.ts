export async function sha256Hex(input: string): Promise<string> {
  // Browser: SubtleCrypto, Node: fallback
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const enc = new TextEncoder().encode(input);
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Node fallback (tests)
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nodeCrypto = require('crypto') as typeof import('crypto');
  return nodeCrypto.createHash('sha256').update(input).digest('hex');
}

export function normalizeUsername(u: string): string {
  return u.trim().toLowerCase();
}
