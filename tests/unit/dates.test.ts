import { describe, expect, it } from 'vitest';
import {
	daysUntil,
	formatDate,
	isoToday,
	parseDate,
	today,
} from '../../src/core/dates.js';

const ymd = (y: number, m: number, d: number): Date => new Date(y, m - 1, d);

describe('dates — parseDate (§6.5)', () => {
	it('parses ISO YYYY-MM-DD', () => {
		const result = parseDate('2026-12-15');
		expect(result).not.toBeUndefined();
		expect(result!.getTime()).toBe(ymd(2026, 12, 15).getTime());
	});

	it('parses DD.MM.YYYY', () => {
		const result = parseDate('15.12.2026');
		expect(result).not.toBeUndefined();
		expect(result!.getTime()).toBe(ymd(2026, 12, 15).getTime());
	});

	it('parses single-digit day/month with leading zero in both formats', () => {
		expect(parseDate('2026-01-05')!.getTime()).toBe(ymd(2026, 1, 5).getTime());
		expect(parseDate('05.01.2026')!.getTime()).toBe(ymd(2026, 1, 5).getTime());
	});

	it('rejects invalid strings', () => {
		expect(parseDate('not-a-date')).toBeUndefined();
		expect(parseDate('')).toBeUndefined();
		expect(parseDate('2026-13-01')).toBeUndefined(); // no month 13
		expect(parseDate('2026-02-30')).toBeUndefined(); // impossible calendar date
		expect(parseDate('99.99.9999')).toBeUndefined();
		expect(parseDate('2026/12/15')).toBeUndefined(); // wrong separator
		expect(parseDate('15-12-2026')).toBeUndefined(); // wrong order/separator
	});
});

describe('dates — formatDate', () => {
	it('ru → DD.MM.YYYY', () => {
		expect(formatDate(ymd(2026, 12, 5), 'ru')).toBe('05.12.2026');
		expect(formatDate(ymd(2026, 1, 5), 'ru')).toBe('05.01.2026');
	});

	it('en → YYYY-MM-DD', () => {
		expect(formatDate(ymd(2026, 12, 5), 'en')).toBe('2026-12-05');
		expect(formatDate(ymd(2026, 1, 5), 'en')).toBe('2026-01-05');
	});

	it('missing input → empty string', () => {
		expect(formatDate(null, 'en')).toBe('');
		expect(formatDate(undefined, 'ru')).toBe('');
	});

	it('invalid date → empty string without crashing', () => {
		expect(formatDate(new Date(NaN), 'en')).toBe('');
		expect(formatDate(new Date(NaN), 'ru')).toBe('');
	});

	it('a string input is returned as-is', () => {
		expect(formatDate('2026-12-15' as unknown as Date, 'en')).toBe(
			'2026-12-15',
		);
	});
});

describe('dates — today / isoToday', () => {
	it('today() is local midnight', () => {
		const result = today();
		expect(result.getHours()).toBe(0);
		expect(result.getMinutes()).toBe(0);
		expect(result.getSeconds()).toBe(0);
		expect(result.getMilliseconds()).toBe(0);
	});

	it('today(now) uses the provided instant', () => {
		const now = new Date(2026, 11, 15, 14, 30, 45, 999);
		const result = today(now);
		expect(result.getTime()).toBe(ymd(2026, 12, 15).getTime());
	});

	it('isoToday → YYYY-MM-DD', () => {
		expect(isoToday(ymd(2026, 12, 5))).toBe('2026-12-05');
		expect(isoToday(ymd(2026, 1, 5))).toBe('2026-01-05');
	});
});

describe('dates — daysUntil', () => {
	const today = ymd(2026, 12, 15);

	it('future date → positive days', () => {
		expect(daysUntil(ymd(2026, 12, 16), today)).toBe(1);
		expect(daysUntil(ymd(2026, 12, 20), today)).toBe(5);
	});

	it('same day → 0', () => {
		expect(daysUntil(ymd(2026, 12, 15), today)).toBe(0);
	});

	it('past date → negative days (overdue)', () => {
		expect(daysUntil(ymd(2026, 12, 14), today)).toBe(-1);
		expect(daysUntil(ymd(2026, 12, 10), today)).toBe(-5);
	});

	it('ISO string input works', () => {
		expect(daysUntil('2026-12-16', today)).toBe(1);
		expect(daysUntil('2026-12-10', today)).toBe(-5);
	});

	it('invalid / missing due → NaN', () => {
		expect(daysUntil(undefined, today)).toBeNaN();
		expect(daysUntil(null, today)).toBeNaN();
		expect(daysUntil('not-a-date', today)).toBeNaN();
	});
});
