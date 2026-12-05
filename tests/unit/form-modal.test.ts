/**
 * Формы открываются в собственном оверлее, а не через Modal Obsidian:
 * закрытие формы не должно закрывать окно приложения.
 */

import { describe, expect, it, vi } from 'vitest';

import { App } from 'obsidian';

import { openTaskForm } from '../../src/ui/task-form.js';
import { openEditForm } from '../../src/ui/edit-form.js';
import { DEFAULT_SETTINGS } from '../../src/model/defaults.js';
import { setLocale } from '../../src/i18n/index.js';
import type { Task } from '../../src/model/types.js';

setLocale('en');

const task: Task = {
	id: 'note:Tasks/Work/A.md',
	source: 'note',
	filePath: 'Tasks/Work/A.md',
	title: 'A',
	displayTitle: 'A',
	domain: 'Work',
	listWeight: 0,
	status: 'todo',
	quadrant: 'q1',
	quadrantSource: 'auto',
	subtasks: { total: 0, done: 0 },
	order: 0,
};

describe('формы в оверлее (D15)', () => {
	it('openTaskForm рендерит форму в оверлее и «Отмена» закрывает только его', () => {
		const app = new App();
		const windowClose = vi.spyOn(window, 'close');
		openTaskForm({
			app,
			settings: structuredClone(DEFAULT_SETTINGS),
			domains: [],
			listFiles: [],
			onSubmit: vi.fn(),
		});

		const overlay = document.querySelector('.task-matrix-overlay');
		expect(overlay).not.toBeNull();
		expect(overlay?.querySelector('.task-matrix-form')).not.toBeNull();

		(overlay?.querySelector('.task-matrix-form-cancel') as HTMLButtonElement).click();
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
		expect(document.body.isConnected).toBe(true);
		// Регрессия: глобальный window.close() не должен вызываться.
		expect(windowClose).not.toHaveBeenCalled();
		windowClose.mockRestore();
	});

	it('openEditForm рендерит форму правки в оверлее', () => {
		const app = new App();
		openEditForm({
			app,
			settings: structuredClone(DEFAULT_SETTINGS),
			task,
		});

		expect(document.querySelector('.task-matrix-overlay .task-matrix-edit-form')).not.toBeNull();
		(document.querySelector('.task-matrix-edit-cancel') as HTMLButtonElement).click();
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
	});
});
