/**
 * Чистая логика поиска и фильтров дашборда (§4, §5.1, §5.2, §5.8).
 * Без `obsidian` и без DOM; зависит только от типа задачи и парсеров дат/трудозатрат.
 */

import type { Task } from '../model/types.js';
import { parseDate } from '../core/dates.js';
import { parseEffortMinutes } from '../core/effort.js';

/** Диапазон дат в ISO `YYYY-MM-DD` (границы включительно); `null` — границы нет. */
export interface DueRange {
	from: string | null;
	to: string | null;
}

export interface FilterState {
	query: string;
	priority: string[];
	domain: string[];
	dueFrom: string | null;
	dueTo: string | null;
	energy: string[];
	/** Нижняя граница трудозатрат в свободном формате (`30m`, `1h`, `90`). */
	effortMin: string;
	/** Верхняя граница трудозатрат в свободном формате. */
	effortMax: string;
}

export const EMPTY_FILTER: FilterState = {
	query: '',
	priority: [],
	domain: [],
	dueFrom: null,
	dueTo: null,
	energy: [],
	effortMin: '',
	effortMax: '',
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

/** Задан ли диапазон дат хотя бы одной границей. */
function hasDueRange(filter: FilterState): boolean {
	return filter.dueFrom !== null || filter.dueTo !== null;
}

/** Заданы ли границы трудозатрат хотя бы одной разбираемой границей. */
function hasEffortRange(filter: FilterState): boolean {
	return (
		parseEffortMinutes(filter.effortMin) !== undefined ||
		parseEffortMinutes(filter.effortMax) !== undefined
	);
}

export function hasActiveFilters(filter: FilterState): boolean {
	return countActiveFilters(filter) > 0;
}

/** OR внутри поля: пустой массив — условие не задано (§5.15 п. 4). */
function matchesMulti(value: string | undefined, selected: readonly string[]): boolean {
	if (selected.length === 0) return true;
	return value !== undefined && selected.includes(value);
}

/** Считает заданные условия: поиск + каждый непустой фильтр (§4, §5.8, §5.15). */
export function countActiveFilters(filter: FilterState): number {
	let count = 0;
	if (isQueryActive(filter.query)) count += 1;
	if (filter.priority.length > 0) count += 1;
	if (filter.domain.length > 0) count += 1;
	if (hasDueRange(filter)) count += 1;
	if (filter.energy.length > 0) count += 1;
	if (hasEffortRange(filter)) count += 1;
	return count;
}

/** Поиск по названию и описанию; каждое слово — «И», подстрока (§5.1). */
export function matchesQuery(task: Task, query: string): boolean {
	const words = normalize(query).split(' ').filter((word) => word !== '');
	if (words.length === 0) return true;
	const text = normalize(`${task.displayTitle} ${task.description ?? ''}`);
	return words.every((word) => text.includes(word));
}

/** Срок в диапазоне дат включительно (§5.8 п. 4): понимает `YYYY-MM-DD` и `DD.MM.YYYY`. */
function matchesDueRange(due: string | undefined, from: string | null, to: string | null): boolean {
	if (from === null && to === null) return true;
	if (due === undefined) return false;
	const dueDate = parseDate(due);
	if (dueDate === undefined) return false;
	if (from !== null) {
		const fromDate = parseDate(from);
		if (fromDate !== undefined && dueDate.getTime() < fromDate.getTime()) return false;
	}
	if (to !== null) {
		const toDate = parseDate(to);
		if (toDate !== undefined && dueDate.getTime() > toDate.getTime()) return false;
	}
	return true;
}

/**
 * Трудозатраты в диапазоне «от/до» включительно (§5.8 п. 5).
 * Нечисловая граница игнорируется; задача без распознанных минут не проходит.
 */
function matchesEffortRange(effort: string | undefined, minRaw: string, maxRaw: string): boolean {
	const min = parseEffortMinutes(minRaw);
	const max = parseEffortMinutes(maxRaw);
	if (min === undefined && max === undefined) return true;
	const minutes = parseEffortMinutes(effort);
	if (minutes === undefined) return false;
	if (min !== undefined && minutes < min) return false;
	if (max !== undefined && minutes > max) return false;
	return true;
}

/** Все заданные фильтры по «И»; внутри поля — «ИЛИ» (§5.2.5, §5.15 п. 4). Поиск сюда не входит. */
export function matchesFilter(task: Task, filter: FilterState, _now?: Date): boolean {
	if (!matchesMulti(task.priority, filter.priority)) return false;
	if (!matchesMulti(task.domain, filter.domain)) return false;
	if (!matchesMulti(task.energy, filter.energy)) return false;
	if (hasDueRange(filter) && !matchesDueRange(task.due, filter.dueFrom, filter.dueTo)) {
		return false;
	}
	if (hasEffortRange(filter) && !matchesEffortRange(task.effort, filter.effortMin, filter.effortMax)) {
		return false;
	}
	return true;
}

/** Поиск + фильтры по «И»; входной массив не меняется, порядок сохраняется (§5.2.5). */
export function filterTasks(tasks: Task[], filter: FilterState, now?: Date): Task[] {
	return tasks.filter(
		(task) => matchesQuery(task, filter.query) && matchesFilter(task, filter, now),
	);
}
