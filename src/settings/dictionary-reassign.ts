/**
 * Удаление записи словаря с переназначением задач (T034, §5.2 п. 7, 9).
 *
 * Используется настройками: находит задачи в корне задач с удаляемым
 * значением и переписывает `priority`/`energy` (заметка — frontmatter,
 * пункт списка — параметр) через `writeNote`/`writeListItem`.
 */

import { TFile } from 'obsidian';
import type { App } from 'obsidian';

import { TaskStore } from '../data/task-store.js';
import { writeNote } from '../data/write-note.js';
import type { FileRef } from '../data/write-note.js';
import { writeListItem, type ListItemChanges } from '../data/write-list.js';
import type { Task, TaskMatrixSettings } from '../model/types.js';
import type { DictionaryKind } from './dictionaries.js';

/** Задачи корня задач, где `priority`/`energy` равно `id`. */
export async function findTasksUsingValue(
	app: App,
	settings: TaskMatrixSettings,
	kind: DictionaryKind,
	id: string,
): Promise<Task[]> {
	if (id === '') return [];
	const store = new TaskStore();
	const tasks = await store.buildTasks(app, settings);
	return tasks.filter((task) => (kind === 'priority' ? task.priority : task.energy) === id);
}

/** Записывает `priority`/`energy` (= `value`, пустая строка — очистить) в задачи. */
export async function reassignTasks(
	app: App,
	tasks: Task[],
	kind: DictionaryKind,
	value: string,
): Promise<void> {
	for (const task of tasks) {
		const current = kind === 'priority' ? task.priority : task.energy;
		if (current === value) continue;
		const existing = app.vault.getAbstractFileByPath(task.filePath);
		const file: TFile | FileRef =
			existing instanceof TFile
				? existing
				: {
						path: task.filePath,
						basename: (task.filePath.split('/').pop() ?? '').replace(/\.md$/, ''),
					};
		if (task.source === 'list') {
			const idOrLine = task.itemId ?? task.line;
			if (idOrLine === undefined) continue;
			const changes: ListItemChanges =
				kind === 'priority' ? { priority: value } : { energy: value };
			await writeListItem(app, file, idOrLine, changes);
		} else if (kind === 'priority') {
			await writeNote(app, file, { priority: value });
		} else {
			await writeNote(app, file, { energy: value });
		}
	}
}
