/**
 * Localized formatters — Asia/Aden, ar/en
 */

export function fmtDate(iso: string | undefined, locale: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-YE' : 'en-GB', {
    timeZone: 'Asia/Aden',
    year: 'numeric', month: 'short', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  }).format(d);
}

export function fmtDateOnly(iso: string | undefined, locale: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-YE' : 'en-GB', {
    timeZone: 'Asia/Aden',
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

export function fmtNumber(n: number | undefined, locale: string): string {
  if (n == null) return '—';
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-YE' : 'en-GB').format(n);
}

export function statusColor(status: string): string {
  const map: Record<string, string> = {
    DRAFT: '#8c8c8c',
    DOCUMENTS_RECEIVED: '#3D52A1',
    UNDER_INSPECTION: '#1677ff',
    LAB_TESTING: '#722ed1',
    QUARANTINED: '#fa541c',
    TEMP_CLEARED: '#faad14',
    FINAL_CLEARED_PARTIAL: '#52c41a',
    FINAL_CLEARED: '#237804',
    CLOSED: '#262626',
    REJECTED: '#cf1322',
    PENDING_INSPECTION: '#1677ff',
    PENDING_SAMPLING: '#1677ff',
    QUARANTINED_BATCH: '#fa541c',
    TEMP_CLEARED_BATCH: '#faad14',
    FINAL_CLEARED_BATCH: '#52c41a',
    REJECTED_BATCH: '#cf1322',
    DRAFT_MEMO: '#8c8c8c',
    ISSUED: '#237804',
    EXPIRED: '#cf1322',
  };
  return map[status] || '#3D52A1';
}
