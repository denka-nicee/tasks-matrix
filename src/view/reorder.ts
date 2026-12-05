/**
 * Ручной порядок задач: «Выше»/«Ниже»/перетаскивание (§7.6, FR-10, FR-14).
 *
 * Вычисляет целевую оценку из соседей текущей визуальной группы, переводит
 * её в `boost` и пишет через `writeNote` (заметка — frontmatter) или
 * `writeListItem` (пункт списка — параметр пункта). Сброс удаляет поле `boost`.
 * `boost` — одно глобальное поле, действует во всех режимах (§7.6).
 * Слой `src/view` может импортировать `obsidian`; чистый расчёт — в `src/core/boost`.
 */

import { App, type TFile } from 'obsidian';

import {
	computeBoost,
	targetScore,
	type Neighbor,
} from '../core/boost.js';
import { writeListItem } from '../data/write-list.js';
import { writeNote } from '../data/write-note.js';
import type { FileRef } from '../data/write-note.js';
import type { Task } from '../model/types.js';

/** Входные данные для расчёта поправки задачи (§7.5 + §7.6). */
export interface BoostInputs {
	/** Целевая задача. */
	task: Task;
	/** Сосед сверху в текущей визуальной группе (`null` — первая в группе). */
	upper: Neighbor | null;
	/** Сосед снизу в текущей визуальной группе (`null` — последняя в группе). */
	lower: Neighbor | null;
	/** `baseValue` задачи по формуле скоринга (§7.5). */
	baseValue: number;
	/** `effortFactor` задачи (§7.5). */
	effortFactor: number;
	/** `energyFactor` задачи (§7.5). */
	energyFactor: number;
}

/** Результат расчёта целевой оценки и поправки `boost`. */
export interface BoostResult {
	target: number;
	boost: number;
}

/**
 * Вычисляет целевую оценку и поправку `boost`, не записывая (§7.6).
 * Используется меню «Выше»/«Ниже» и перетаскиванием.
 */
export function calculateBoost(inputs: BoostInputs): BoostResult {
	const { upper, lower, baseValue, effortFactor, energyFactor } = inputs;
	const target = targetScore(upper, lower);
	const boost = computeBoost(target, baseValue, effortFactor, energyFactor);
	return { target, boost };
}

/** Идентификатор пункта списка для записи: `id` приоритетнее, иначе строка `line`. */
function itemIdOrLine(task: Task): string | number | undefined {
	return task.itemId ?? task.line ?? undefined;
}

/**
 * Записывает `boost` задачи (§7.9):
 * заметка — ключ `boost` во frontmatter через `processFrontMatter`;
 * список — параметр пункта `Boost`/`Поправка` через `vault.process`.
 */
export async function writeBoost(
	app: App,
	task: Task,
	file: TFile | FileRef,
	boost: number,
): Promise<void> {
	if (task.source === 'list') {
		const idOrLine = itemIdOrLine(task);
		if (idOrLine === undefined) {
			throw new Error(
				`Cannot find list item to write boost: ${task.filePath}`,
			);
		}
		await writeListItem(app, file, idOrLine, { boost });
		return;
	}
	await writeNote(app, file, { boost });
}

/** Сбрасывает `boost` задачи — удаляет поле (§7.6). */
export async function resetBoost(
	app: App,
	task: Task,
	file: TFile | FileRef,
): Promise<void> {
	if (task.source === 'list') {
		const idOrLine = itemIdOrLine(task);
		if (idOrLine === undefined) {
			throw new Error(
				`Cannot find list item to reset boost: ${task.filePath}`,
			);
		}
		// Пустая строка — сигнал удаления параметра (§7.9; `undefined` пропускается).
		await writeListItem(app, file, idOrLine, { boost: '' });
		return;
	}
	await writeNote(app, file, { boost: undefined });
}
