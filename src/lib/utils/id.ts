/** ID + device helpers — no external deps */

export function newId(prefix = ''): string {
  const r = Math.random().toString(36).slice(2, 10);
  const t = Date.now().toString(36);
  return `${prefix}${r}${t}`;
}

export function deviceId(): string {
  if (typeof window === 'undefined') return 'server';
  const key = 'sbdma-device-id';
  let v = localStorage.getItem(key);
  if (!v) {
    v = newId('dev-');
    localStorage.setItem(key, v);
  }
  return v;
}
