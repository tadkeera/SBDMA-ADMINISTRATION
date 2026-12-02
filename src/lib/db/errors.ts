/**
 * DB errors — explicit handling for quota, blocked, abort, not-found, validation
 */

export class DbNotAvailableError extends Error {
  constructor(msg = 'IndexedDB غير متاح في هذا المتصفح/الوضع.') {
    super(msg);
    this.name = 'DbNotAvailableError';
  }
}
export class DbVersionBlockedError extends Error {
  constructor(msg = 'ترقية قاعدة البيانات محظورة — تبويب آخر مفتوح. أغلق التبويبات الأخرى وأعد المحاولة.') {
    super(msg);
    this.name = 'DbVersionBlockedError';
  }
}
export class DbQuotaExceededError extends Error {
  constructor(msg = 'مساحة التخزين ممتلئة — احذف نسخًا احتياطية قديمة أو بيانات غير ضرورية.') {
    super(msg);
    this.name = 'DbQuotaExceededError';
  }
}
export class DbTransactionAbortedError extends Error {
  constructor(msg = 'فشلت المعاملة — لم يتم حفظ أي بيانات جزئية.') {
    super(msg);
    this.name = 'DbTransactionAbortedError';
  }
}
export class DbValidationError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'DbValidationError';
  }
}
export class DbNotFoundError extends Error {
  constructor(entity: string, id: string) {
    super(`غير موجود: ${entity} #${id}`);
    this.name = 'DbNotFoundError';
  }
}
export class DbCorruptedRecordError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'DbCorruptedRecordError';
  }
}

export function isQuotaError(e: unknown): boolean {
  const err = e as DOMException & { name?: string };
  return err?.name === 'QuotaExceededError' || err?.name === 'NS_ERROR_DOM_QUOTA_REACHED';
}

export function mapIdbError(e: unknown, fallbackMsg?: string): Error {
  if (e instanceof Error) return e;
  const dom = e as DOMException;
  if (isQuotaError(dom)) return new DbQuotaExceededError();
  if (dom?.name === 'VersionError') return new DbVersionBlockedError(dom.message);
  if (dom?.name === 'AbortError' || dom?.name === 'TransactionInactiveError') return new DbTransactionAbortedError(dom.message || fallbackMsg);
  return new Error((dom as Error)?.message || fallbackMsg || 'خطأ غير معروف في IndexedDB');
}
