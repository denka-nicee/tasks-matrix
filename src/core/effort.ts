/**
 * Effort as free-form input (§7.5, FR-8).
 *
 * Accepts `90m`, `2h`, `1.5h`, `1h30m`, `45` (minutes), `1:30`.
 * Values are normalized to minutes; scoring uses hours.
 * No preset dictionary is required.
 */

import { t } from '../i18n/index.js';

/** Minutes parsed from a free-form value; `undefined` when unrecognized. */
export function parseEffortMinutes(value: string | null | undefined): number | undefined {
	if (value === null || value === undefined) return undefined;
	const text = value
		.trim()
		.toLowerCase()
		.replace(',', '.')
		.replace(/\u0447/g, 'h')
		.replace(/\u043c\u0438\u043d/g, 'm')
		.replace(/\u043c(?=\s|$)/g, 'm');
	if (text === '') return undefined;

	// Bare number means minutes.
	if (/^\d+(?:\.\d+)?\+?$/.test(text)) return Math.round(Number(text.replace('+', '')));

	// 1h30m / 1h 30m / 1.5h / 2h+
	const hours = /^(\d+(?:\.\d+)?)\s*h(?:\s*(\d+)\s*m?(?:in)?)?\+?$/.exec(text);
	if (hours !== null) {
		const whole = Number(hours[1]);
		const minutes = hours[2] !== undefined ? Number(hours[2]) : 0;
		return Math.round(whole * 60 + minutes);
	}

	// 90m / 90 min
	const minutesOnly = /^(\d+(?:\.\d+)?)\s*m(?:in)?\+?$/.exec(text);
	if (minutesOnly !== null) return Math.round(Number(minutesOnly[1]));

	// 1:30
	const clock = /^(\d+):(\d{2})$/.exec(text);
	if (clock !== null) return Number(clock[1]) * 60 + Number(clock[2]);

	return undefined;
}

/** Human-readable duration: `2 h`, `1 h 30 min`, `45 min`. */
export function formatEffortMinutes(minutes: number, _locale?: 'ru' | 'en'): string {
	const safe = Math.max(0, Math.round(minutes));
	const hours = Math.floor(safe / 60);
	const rest = safe % 60;
	const h = t('effort.unit.h');
	const m = t('effort.unit.min');
	if (hours === 0) return `${rest} ${m}`;
	if (rest === 0) return `${hours} ${h}`;
	return `${hours} ${h} ${rest} ${m}`;
}

/** Duration from a task value; unrecognized values are shown as-is. */
export function formatEffort(value: string | null | undefined, locale?: 'ru' | 'en'): string {
	if (value === null || value === undefined || value.trim() === '') return '';
	const minutes = parseEffortMinutes(value);
	return minutes === undefined ? value : formatEffortMinutes(minutes, locale);
}
