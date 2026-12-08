import {formatMessage} from '@/lib/i18n/messages.mjs';

export const usageWindows = ['5h','7d','30d'];

export function usageTime(iso, locale) {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const sameDay = date.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(locale, sameDay
    ? {hour:'numeric',minute:'2-digit'}
    : {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(date);
}

export function formatFlowcyError(error, copy, locale) {
  if (!error) return copy.failed;
  const detail = error.detail ?? error;
  if (detail.code === 'allowance_insufficient') {
    const window = usageWindows.includes(detail.window) ? copy[detail.window] + '.' : '';
    const reset = detail.resetsAt ? formatMessage(copy.resets,{time:usageTime(detail.resetsAt,locale)}) + '.' : '';
    return [copy.allowance_insufficient, window, reset].filter(Boolean).join(' ');
  }
  if (detail.code === 'rate_limited') {
    const retry = detail.retryAt ? formatMessage(copy.retryAt,{time:usageTime(detail.retryAt,locale)}) : copy.retrySoon;
    return copy.rate_limited + ' ' + retry;
  }
  if (typeof detail.code === 'string' && Object.hasOwn(copy, detail.code)) return copy[detail.code];
  if (typeof detail.message === 'string' && detail.message.trim()) return detail.message;
  if (typeof error.message === 'string' && error.message.trim()) return error.message;
  return copy.failed;
}
