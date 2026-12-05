/**
 * Команда `open-dashboard` (§6.5).
 *
 * Берёт существующий лист или создаёт новый, переводит его на вид
 * `task-matrix-view` и выводит на передний план (`revealLeaf`, Obsidian ≥ 1.7.2).
 *
 * Возвращает открытый вид (если он создан) — это нужно командам, которые
 * работают с дашбордом (`open-completed`, `add-task`).
 *
 * Отложенные листы: `revealLeaf` дожидается загрузки вида, но проверка
 * `leaf.view instanceof TaskMatrixView` страхует вызов `refresh()` от
 * постороннего представления, пока собственное ещё не создано.
 */

import { App } from 'obsidian';
import { TaskMatrixView } from '../view/task-matrix-view.js';

export async function openDashboard(app: App): Promise<TaskMatrixView | undefined> {
	// Повторный вызов не создаёт новый таб: используем уже открытый вид.
	const existing = app.workspace.getLeavesOfType('task-matrix-view')[0];
	const leaf = existing ?? app.workspace.getLeaf(true);

	if (existing === undefined) {
		await leaf.setViewState({ type: 'task-matrix-view' });
	}
	await app.workspace.revealLeaf(leaf);

	if (leaf.view instanceof TaskMatrixView) {
		leaf.view.refresh();
		return leaf.view;
	}
	return undefined;
}
