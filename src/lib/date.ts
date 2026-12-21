import { en, type Language } from '../i18n/en';
import { zh } from '../i18n/zh';

/** Local calendar day as YYYY-MM-DD. */
export function toDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

/** "Today" / "Yesterday" / "20 Dec" relative to the viewer's local calendar. */
export function formatSessionDate(
  iso: string,
  today: Date = new Date(),
  language: Language = 'en',
): string {
  const labels = language === 'zh' ? zh.dates : en.dates;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return labels.recently;
  const dateKey = toDateKey(date);
  const todayKey = toDateKey(today);
  const yesterdayKey = toDateKey(addDays(today, -1));
  if (dateKey === todayKey) return labels.today;
  if (dateKey === yesterdayKey) return labels.yesterday;
  return date.toLocaleDateString(language === 'zh' ? 'zh-CN' : 'en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

export function daysSinceEpoch(date: Date = new Date()): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
}
