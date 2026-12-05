import { describe, expect, it } from 'vitest';
import {
	autoQuadrant,
	isUrgent,
	resolveQuadrant,
	urgencyScore,
} from '../../src/core/quadrant.js';

const ymd = (y: number, m: number, d: number): Date => new Date(y, m - 1, d);
const TODAY = ymd(2026, 12, 15);
const HORIZON = 14; // urgencyHorizonDays default (§6.3)
const URGENT_WITHIN = 3; // urgentWithinDays default (§6.3)

describe('quadrant — urgencyScore (§7.5)', () => {
	it('no due → 0', () => {
		expect(urgencyScore(undefined, TODAY, HORIZON)).toBe(0);
		expect(urgencyScore(null, TODAY, HORIZON)).toBe(0);
		expect(urgencyScore('', TODAY, HORIZON)).toBe(0);
		expect(urgencyScore('not-a-date', TODAY, HORIZON)).toBe(0);
	});

	it('overdue → 20', () => {
		expect(urgencyScore('2026-12-14', TODAY, HORIZON)).toBe(20); // d = -1
		expect(urgencyScore('2026-12-01', TODAY, HORIZON)).toBe(20); // d = -14
	});

	it('due today → 20 (d = 0)', () => {
		expect(urgencyScore('2026-12-15', TODAY, HORIZON)).toBe(20);
	});

	it('within horizon → 20*(H-d)/H rounded to 0.1', () => {
		expect(urgencyScore('2026-12-16', TODAY, HORIZON)).toBe(18.6); // d = 1
		expect(urgencyScore('2026-12-22', TODAY, HORIZON)).toBe(10);   // d = 7
		expect(urgencyScore('2026-12-28', TODAY, HORIZON)).toBe(1.4);  // d = 13
	});

	it('at horizon → 0 (d = H)', () => {
		expect(urgencyScore('2026-12-29', TODAY, HORIZON)).toBe(0); // d = 14
	});

	it('beyond horizon → 0 (d > H)', () => {
		expect(urgencyScore('2026-12-30', TODAY, HORIZON)).toBe(0); // d = 15
		expect(urgencyScore(urgencyDateFuture(TODAY, 100), TODAY, HORIZON)).toBe(0);
	});
});

function urgencyDateFuture(today: Date, days: number): string {
	const d = new Date(today.getTime());
	d.setDate(d.getDate() + days);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

describe('quadrant — isUrgent (§7.4)', () => {
	it('no due → false', () => {
		expect(isUrgent(undefined, TODAY, URGENT_WITHIN)).toBe(false);
		expect(isUrgent(null, TODAY, URGENT_WITHIN)).toBe(false);
		expect(isUrgent('', TODAY, URGENT_WITHIN)).toBe(false);
		expect(isUrgent('not-a-date', TODAY, URGENT_WITHIN)).toBe(false);
	});

	it('overdue → urgent', () => {
		expect(isUrgent('2026-12-14', TODAY, URGENT_WITHIN)).toBe(true);
	});

	it('due today → urgent (d = 0 ≤ 3)', () => {
		expect(isUrgent('2026-12-15', TODAY, URGENT_WITHIN)).toBe(true);
	});

	it('within urgentWithinDays → urgent (d = 3 ≤ 3)', () => {
		expect(isUrgent('2026-12-18', TODAY, URGENT_WITHIN)).toBe(true);
	});

	it('beyond urgentWithinDays → not urgent (d = 4 > 3)', () => {
		expect(isUrgent('2026-12-19', TODAY, URGENT_WITHIN)).toBe(false);
	});
});

describe('quadrant — autoQuadrant (§7.4)', () => {
	it('important + urgent → q1', () => {
		expect(
			autoQuadrant('high', ['high', 'medium'], '2026-12-16', TODAY, URGENT_WITHIN),
		).toBe('q1');
	});

	it('important + not urgent → q2', () => {
		expect(
			autoQuadrant('high', ['high', 'medium'], '2026-12-20', TODAY, URGENT_WITHIN),
		).toBe('q2');
	});

	it('not important + urgent → q3', () => {
		expect(
			autoQuadrant('low', ['high', 'medium'], '2026-12-16', TODAY, URGENT_WITHIN),
		).toBe('q3');
	});

	it('not important + not urgent → q4', () => {
		expect(
			autoQuadrant('low', ['high', 'medium'], '2026-12-20', TODAY, URGENT_WITHIN),
		).toBe('q4');
	});

	it('no priority → not important', () => {
		expect(
			autoQuadrant(undefined, ['high'], '2026-12-16', TODAY, URGENT_WITHIN),
		).toBe('q3');
		expect(
			autoQuadrant(undefined, ['high'], '2026-12-20', TODAY, URGENT_WITHIN),
		).toBe('q4');
	});
});

describe('quadrant — resolveQuadrant (§7.4)', () => {
	it('valid manual quadrant wins over auto', () => {
		expect(resolveQuadrant('q4', 'q1')).toEqual({
			quadrant: 'q1',
			source: 'manual',
		});
		expect(resolveQuadrant('q1', 'q3')).toEqual({
			quadrant: 'q3',
			source: 'manual',
		});
		expect(resolveQuadrant('q2', 'q2')).toEqual({
			quadrant: 'q2',
			source: 'manual',
		});
	});

	it('invalid manual → auto', () => {
		expect(resolveQuadrant('q2', 'q5')).toEqual({
			quadrant: 'q2',
			source: 'auto',
		});
		expect(resolveQuadrant('q2', null)).toEqual({
			quadrant: 'q2',
			source: 'auto',
		});
		expect(resolveQuadrant('q2', undefined)).toEqual({
			quadrant: 'q2',
			source: 'auto',
		});
		expect(resolveQuadrant('q2', '')).toEqual({
			quadrant: 'q2',
			source: 'auto',
		});
	});
});
