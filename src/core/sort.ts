/**
 * Сортировка задач (§7.7, FR-9).
 * Чистые функции; не импортируют `obsidian`.
 *
 * Активные: score убыв., due возр. (без срока — в конце),
 * order возр., displayTitle через localeCompare (локаль интерфейса).
 * Завершённые: completed убыв. (свежие сверху; без даты — в конце),
 * затем displayTitle.
 */

import type { Task } from '../model/types.js';

export type ScoreOf = (task: Task) => number;

function compareDue(a: string | undefined, b: string | undefined): number {
	const aMissing = a === undefined || a === '';
	const bMissing = b === undefined || b === '';
	if (aMissing && bMissing) return 0;
	if (aMissing) return 1;
	if (bMissing) return -1;
	return a < b ? -1 : a > b ? 1 : 0;
}

function compareCompleted(
	a: string | undefined,
	b: string | undefined,
): number {
	const aMissing = !a;
	const bMissing = !b;
	if (aMissing && bMissing) return 0;
	if (aMissing) return 1;
	if (bMissing) return -1;
	return b < a ? -1 : b > a ? 1 : 0;
}

function compareTitle(a: string, b: string, locale: string): number {
	try {
		return a.localeCompare(b, locale);
	} catch {
		return a.localeCompare(b);
	}
}

/**
 * Активные задачи: score↓, due↑ (без — в конце), order↑, displayTitle.
 * `scoreOf` берёт оценку задачи (модель `Task` не хранит score напрямую).
 */
export function sortActive(
	tasks: readonly Task[],
	locale: string,
	scoreOf: ScoreOf,
): Task[] {
	return [...tasks].sort((a, b) => {
		const scoreDiff = scoreOf(b) - scoreOf(a);
		if (scoreDiff !== 0) return scoreDiff;

		const dueDiff = compareDue(a.due, b.due);
		if (dueDiff !== 0) return dueDiff;

		if (a.order !== b.order) return a.order - b.order;

		return compareTitle(a.displayTitle, b.displayTitle, locale);
	});
}

/**
 * Завершённые задачи: completed↓ (без даты — в конце), затем displayTitle.
 */
export function sortCompleted(
	tasks: readonly Task[],
	locale: string,
): Task[] {
	return [...tasks].sort((a, b) => {
		const completedDiff = compareCompleted(a.completed, b.completed);
		if (completedDiff !== 0) return completedDiff;
		return compareTitle(a.displayTitle, b.displayTitle, locale);
	});
}

/**
 * Разбивает задачи на активные и завершённые (`done`/`canceled`),
 * сохраняя relativo порядок внутри каждой группы.
 */
export function splitActiveCompleted(tasks: readonly Task[]): {
	active: Task[];
	completed: Task[];
} {
	const active: Task[] = [];
	const completed: Task[] = [];
	for (const task of tasks) {
		if (task.status === 'done' || task.status === 'canceled') {
			completed.push(task);
		} else {
			active.push(task);
		}
	}
	return { active, completed };
}
