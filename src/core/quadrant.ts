/**
 * Urgency scoring and Eisenhower quadrant logic (§7.4, §7.5).
 * Pure functions over calendar dates; imports nothing from Obsidian or Node.
 */
import type { Quadrant } from '../model/types.js';
import { daysUntil, parseDate } from './dates.js';

export interface QuadrantResult {
	quadrant: Quadrant;
	source: 'auto' | 'manual';
}

/**
 * Urgency score 0..20 (§7.5).
 * - no due → 0
 * - overdue (d < 0) → 20
 * - 0 ≤ d ≤ H → 20 * (H - d) / H, rounded to 0.1
 * - d > H → 0
 * where d = days until due and H = horizonDays.
 */
export function urgencyScore(
	due: string | null | undefined,
	today: Date,
	horizonDays: number,
): number {
	if (!due) return 0;
	const dueDate = parseDate(due);
	if (!dueDate) return 0;
	const d = daysUntil(dueDate, today);
	if (!Number.isFinite(d)) return 0;
	if (d < 0) return 20; // overdue is maximally urgent
	if (horizonDays <= 0) return 0;
	if (d > horizonDays) return 0;
	return Math.round((20 * (horizonDays - d)) / horizonDays * 10) / 10;
}

/**
 * `due` is set and `due - today ≤ urgentWithinDays`; overdue counts as urgent (§7.4).
 */
export function isUrgent(
	due: string | null | undefined,
	today: Date,
	urgentWithinDays: number,
): boolean {
	if (!due) return false;
	const dueDate = parseDate(due);
	if (!dueDate) return false;
	const d = daysUntil(dueDate, today);
	if (!Number.isFinite(d)) return false;
	return d <= urgentWithinDays;
}

/**
 * Automatic Eisenhower quadrant (§7.4).
 * Q1 = important + urgent, Q2 = important + not urgent,
 * Q3 = not important + urgent, Q4 = not important + not urgent.
 */
export function autoQuadrant(
	priority: string | null | undefined,
	importantPriorities: string[],
	due: string | null | undefined,
	today: Date,
	urgentWithinDays: number,
): Quadrant {
	const normalized = typeof priority === 'string' ? priority.trim().toLowerCase() : '';
	const alias: Record<string, string> = {
		'high': 'high', '\u0432\u044b\u0441\u043e\u043a\u0438\u0439': 'high', '\u0432\u044b\u0441\u043e\u043a\u0430\u044f': 'high', '\u0432\u044b\u0441\u043e\u043a\u043e\u0435': 'high',
		'medium': 'medium', '\u0441\u0440\u0435\u0434\u043d\u0438\u0439': 'medium', '\u0441\u0440\u0435\u0434\u043d\u044f\u044f': 'medium', '\u0441\u0440\u0435\u0434\u043d\u0435\u0435': 'medium',
		'low': 'low', '\u043d\u0438\u0437\u043a\u0438\u0439': 'low', '\u043d\u0438\u0437\u043a\u0430\u044f': 'low', '\u043d\u0438\u0437\u043a\u043e\u0435': 'low',
	};
	const resolved = alias[normalized] ?? (normalized || undefined);
	const important =
		resolved != null && importantPriorities.includes(resolved);
	const urgent = isUrgent(due, today, urgentWithinDays);
	if (important && urgent) return 'q1';
	if (important && !urgent) return 'q2';
	if (!important && urgent) return 'q3';
	return 'q4';
}

/**
 * Resolves the final quadrant: a valid manual `q1..q4` wins over the auto value;
 * otherwise the auto value is used. Returns `{ quadrant, source }`.
 * Invalid manual values (e.g. `q5`, empty, null) fall back to auto.
 */
export function resolveQuadrant(
	auto: Quadrant,
	manual: string | null | undefined,
): QuadrantResult {
	if (
		manual === 'q1' ||
		manual === 'q2' ||
		manual === 'q3' ||
		manual === 'q4'
	) {
		return { quadrant: manual, source: 'manual' };
	}
	return { quadrant: auto, source: 'auto' };
}
