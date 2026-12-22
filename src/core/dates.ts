/**
 * Pure calendar-date helpers for Auto Eisenhower Matrix (§6.5, §7.4, §7.5).
 * All dates are local calendar dates; time components are ignored.
 * This module imports nothing from Obsidian or Node.
 */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DOT_RE = /^(\d{2})\.(\d{2})\.(\d{4})$/;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Parses `YYYY-MM-DD` (ISO) or `DD.MM.YYYY` into a local-date `Date`.
 * Invalid strings and impossible calendar dates (e.g. 30.02) → `undefined`.
 */
export function parseDate(value: string): Date | undefined {
	if (typeof value !== 'string') return undefined;

	const iso = value.match(ISO_RE);
	if (iso) {
		return buildDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
	}

	const dot = value.match(DOT_RE);
	if (dot) {
		// DD.MM.YYYY: groups are day, month, year.
		return buildDate(Number(dot[3]), Number(dot[2]), Number(dot[1]));
	}

	return undefined;
}

function buildDate(y: number, m: number, d: number): Date | undefined {
	const date = new Date(y, m - 1, d);
	if (Number.isNaN(date.getTime())) return undefined;
	// The Date constructor rolls invalid components over (e.g. Feb 30 → Mar 2),
	// so reject anything that does not round-trip exactly.
	if (
		date.getFullYear() !== y ||
		date.getMonth() !== m - 1 ||
		date.getDate() !== d
	) {
		return undefined;
	}
	return date;
}

/** Start of the local day for `date` (time zeroed, same instant preserved otherwise). */
function startOfDay(date: Date): Date {
	const result = new Date(date.getTime());
	result.setHours(0, 0, 0, 0);
	return result;
}

/** Today's date at local midnight. `now` defaults to the current time. */
export function today(now: Date = new Date()): Date {
	return startOfDay(now);
}

/** `YYYY-MM-DD` representation of `today`. */
export function isoToday(today: Date): string {
	const y = today.getFullYear();
	const m = String(today.getMonth() + 1).padStart(2, '0');
	const d = String(today.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

/**
 * Days from `today` to `due`: positive = future, 0 = same day, negative = overdue.
 * Invalid / missing `due` → `NaN`.
 */
export function daysUntil(
	due: Date | string | null | undefined,
	today: Date,
): number {
	if (due === null || due === undefined) return NaN;
	const dueDate = typeof due === 'string' ? parseDate(due) : due;
	if (!dueDate || Number.isNaN(dueDate.getTime())) return NaN;
	const diffMs = startOfDay(dueDate).getTime() - startOfDay(today).getTime();
	return Math.round(diffMs / MS_PER_DAY);
}

/**
 * Formats `date` for the UI: `ru` → `DD.MM.YYYY`, `en` → `YYYY-MM-DD`.
 * Missing or invalid input is returned as-is (empty string / the original string).
 */
export function formatDate(
	date: Date | string | null | undefined,
	locale: 'ru' | 'en',
): string {
	if (date === null || date === undefined) return '';
	if (typeof date === 'string') return date;
	if (Number.isNaN(date.getTime())) return '';
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return locale === 'ru' ? `${d}.${m}.${y}` : `${y}-${m}-${d}`;
}
