/**
 * Модальные формы используют `Modal` из Obsidian, а не `window.Modal`
 * (в Electron/Obsidian `window.Modal` отсутствует) — D15 финальной проверки.
 */

import { describe, expect, it, vi } from 'vitest';

import { App, Modal } from 'obsidian';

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

describe('модальные формы (D15)', () => {
	it('openTaskForm рендерит форму в модальном контейнере', () => {
		const app = new App();
		const openSpy = vi.spyOn(Modal.prototype, 'open');
		openTaskForm({
			app,
			settings: structuredClone(DEFAULT_SETTINGS),
			domains: [],
			listFiles: [],
			onSubmit: vi.fn(),
		});

		expect(openSpy).toHaveBeenCalledTimes(1);
		const form = document.querySelector('.task-matrix-form') as HTMLFormElement | null;
		expect(form).not.toBeNull();
		expect(form?.isConnected).toBe(true);
		openSpy.mockRestore();
	});

	it('openEditForm рендерит форму правки', () => {
		const app = new App();
		const openSpy = vi.spyOn(Modal.prototype, 'open');
		openEditForm({
			app,
			settings: structuredClone(DEFAULT_SETTINGS),
			task,
		});

		expect(openSpy).toHaveBeenCalledTimes(1);
		const form = document.querySelector('.task-matrix-edit-form') as HTMLFormElement | null;
		expect(form).not.toBeNull();
		expect(form?.isConnected).toBe(true);
		openSpy.mockRestore();
	});
});
