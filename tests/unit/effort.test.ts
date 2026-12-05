import { describe, expect, it } from 'vitest';

import { formatEffort, formatEffortMinutes, parseEffortMinutes } from '../../src/core/effort.js';
import { setLocale } from '../../src/i18n/index.js';

describe('parseEffortMinutes (§7.5)', () => {
	it('минуты, часы, смешанный формат', () => {
		expect(parseEffortMinutes('45')).toBe(45);
		expect(parseEffortMinutes('90m')).toBe(90);
		expect(parseEffortMinutes('2h')).toBe(120);
		expect(parseEffortMinutes('1.5h')).toBe(90);
		expect(parseEffortMinutes('1h30m')).toBe(90);
		expect(parseEffortMinutes('1h 30m')).toBe(90);
		expect(parseEffortMinutes('1:30')).toBe(90);
		expect(parseEffortMinutes('4h+')).toBe(240);
		expect(parseEffortMinutes(' 2 ч ')).toBe(120);
	});

	it('нераспознанное и пустое — undefined', () => {
		expect(parseEffortMinutes('soon')).toBeUndefined();
		expect(parseEffortMinutes('')).toBeUndefined();
		expect(parseEffortMinutes(undefined)).toBeUndefined();
		expect(parseEffortMinutes(null)).toBeUndefined();
	});
});

describe('formatEffort (§7.5)', () => {
	it('часы и минуты на языке интерфейса', () => {
		setLocale('en');
		expect(formatEffortMinutes(45)).toBe('45 min');
		expect(formatEffortMinutes(120)).toBe('2 h');
		expect(formatEffortMinutes(90)).toBe('1 h 30 min');
		expect(formatEffort('1h30m')).toBe('1 h 30 min');

		setLocale('ru');
		expect(formatEffortMinutes(45)).toBe('45 мин');
		expect(formatEffortMinutes(120)).toBe('2 ч');
		expect(formatEffortMinutes(90)).toBe('1 ч 30 мин');
		setLocale('en');
	});

	it('нераспознанное значение показывается как есть', () => {
		expect(formatEffort('как-нибудь')).toBe('как-нибудь');
		expect(formatEffort(undefined)).toBe('');
	});
});
