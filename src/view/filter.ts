/**
 * Чистая логика поиска и фильтров дашборда (§4, §5.1, §5.2).
 * Без `obsidian` и без DOM; зависит только от типа задачи и парсеров дат/трудозатрат.
 */

import type { Task } from '../model/types.js';
import { daysUntil } from '../core/dates.js';
import { parseEffortMinutes } from '../core/effort.js';

export type DueBucket = 'overdue' | 'today' | 'week' | 'none';
export type EffortBucket = 'short' | 'hour' | 'half-day' | 'long' | 'none';

export interface FilterState {
	query: string;
	priority: string | null;
	domain: string | null;
	due: DueBucket | null;
	energy: string | null;
	effort: EffortBucket | null;
}

export const EMPTY_FILTER: FilterState = {
	query: '',
	priority: null,
	domain: null,
	due: null,
	energy: null,
	effort: null,
};

/** lowercase, `ё`→`е`, схлопывание пробелов (§5.1). */
function normalize(text: string): string {
	return text
		.toLowerCase()
		.replace(/\u0451/g, '\u0435')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Задан ли поиск (непустой после нормализации). */
function isQueryActive(query: string): boolean {
	return normalize(query) !== '';
}

export function hasActiveFilters(filter: FilterState): boolean {
	return countActiveFilters(filter) > 0;
}

/** Считает заданные условия: поиск + каждый непустой фильтр (§4). */
export function countActiveFilters(filter: FilterState): number {
	let count = 0;
	if (isQueryActive(filter.query)) count += 1;
	if (filter.priority !== null) count += 1;
	if (filter.domain !== null) count += 1;
	if (filter.due !== null) count += 1;
	if (filter.energy !== null) count += 1;
	if (filter.effort !== null) count += 1;
	return count;
}

/** Поиск по названию и описанию; каждое слово — «И», подстрока (§5.1). */
export function matchesQuery(task: Task, query: string): boolean {
	const words = normalize(query).split(' ').filter((word) => word !== '');
	if (words.length === 0) return true;
	const text = normalize(`${task.displayTitle} ${task.description ?? ''}`);
	return words.every((word) => text.includes(word));
}

/** Срок по `task.due` относительно текущего дня (§5.2.3). */
function matchesDue(
	due: string | undefined,
	bucket: DueBucket,
	now?: Date,
): boolean {
	const days = daysUntil(due, now ?? new Date());
	if (Number.isNaN(days)) return bucket === 'none';
	switch (bucket) {
		case 'none':
			return false;
		case 'overdue':
			return days < 0;
		case 'today':
			return days === 0;
		case 'week':
			return days >= 0 && days <= 7;
	}
}

/** Трудозатраты по минутам из `parseEffortMinutes` (§5.2.4). */
function matchesEffort(effort: string | undefined, bucket: EffortBucket): boolean {
	const minutes = parseEffortMinutes(effort);
	if (minutes === undefined) return bucket === 'none';
	switch (bucket) {
		case 'none':
			return false;
		case 'short':
			return minutes <= 15;
		case 'hour':
			return minutes <= 60;
		case 'half-day':
			return minutes <= 240;
		case 'long':
			return minutes > 240;
	}
}

/** Все заданные фильтры по «И» (§5.2.5). Поиск сюда не входит. */
export function matchesFilter(task: Task, filter: FilterState, now?: Date): boolean {
	if (filter.priority !== null && task.priority !== filter.priority) return false;
	if (filter.domain !== null && task.domain !== filter.domain) return false;
	if (filter.energy !== null && task.energy !== filter.energy) return false;
	if (filter.due !== null && !matchesDue(task.due, filter.due, now)) return false;
	if (filter.effort !== null && !matchesEffort(task.effort, filter.effort)) return false;
	return true;
}

/** Поиск + фильтры по «И»; входной массив не меняется, порядок сохраняется (§5.2.5). */
export function filterTasks(tasks: Task[], filter: FilterState, now?: Date): Task[] {
	return tasks.filter(
		(task) => matchesQuery(task, filter.query) && matchesFilter(task, filter, now),
	);
}