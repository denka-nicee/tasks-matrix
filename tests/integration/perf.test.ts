/**
 * Производительность, пустые состояния и ошибки (§7.12, §7.13, NFR-2, NFR-5, NFR-13).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { App, TFile, TFolder } from 'obsidian';

import { renderDashboard } from '../../src/view/render.js';
import { initialViewState } from '../../src/view/state.js';
import { scanVault } from '../../src/data/scan.js';
import { setLocale } from '../../src/i18n/index.js';
import type { Task } from '../../src/model/types.js';

setLocale('en');

function makeTask(index: number, overrides: Partial<Task> = {}): Task {
	return {
		id: `note:Tasks/Work/T${index}.md`,
		source: 'note',
		filePath: `Tasks/Work/T${index}.md`,
		title: `Task ${index}`,
		displayTitle: `Task ${index}`,
		domain: 'Work',
		listWeight: 0,
		status: 'todo',
		quadrant: index % 4 === 0 ? 'q1' : index % 4 === 1 ? 'q2' : index % 4 === 2 ? 'q3' : 'q4',
		quadrantSource: 'auto',
		subtasks: { total: 0, done: 0 },
		order: index,
		...overrides,
	};
}

const listState = initialViewState({
	view: { showQuadrants: false, groupByDomain: false, activeTab: 'active', manualOrder: true },
});

afterEach(() => {
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

describe('рендер 1000 задач (§7.12, NFR-2)', () => {
	it('отрисовывает 1000 карточек за один проход в пределах бюджета jsdom', () => {
		const tasks = Array.from({ length: 1000 }, (_, index) => makeTask(index));
		const container = document.createElement('div');

		const started = performance.now();
		renderDashboard(container, { tasks, state: listState, hasRoot: true });
		const elapsed = performance.now() - started;

		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(1000);
		// Бюджет NFR-2 (500 мс) задан для Obsidian-десктопа; jsdom медленнее,
		// поэтому здесь проверяется отсутствие квадратичных просадок.
		expect(elapsed).toBeLessThan(2000);
	});

	it('повторный рендер заменяет содержимое, а не накапливает', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: Array.from({ length: 50 }, (_, index) => makeTask(index)),
			state: listState,
			hasRoot: true,
		});
		renderDashboard(container, {
			tasks: Array.from({ length: 10 }, (_, index) => makeTask(index)),
			state: listState,
			hasRoot: true,
		});
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(10);
	});
});

describe('пустые состояния (§7.13)', () => {
	it('нет корня → подсказка, кнопки «+» нет', () => {
		const container = document.createElement('div');
		renderDashboard(container, { tasks: [], state: listState, hasRoot: false });

		const empty = container.querySelector('.task-matrix-empty')!;
		expect(empty.textContent).toContain('Tasks root folder is not set');
		expect(empty.textContent).toContain('Set it in Settings → General.');
		expect(empty.querySelector('.task-matrix-button-add')).toBeNull();
	});

	it('нет задач → пустое состояние с кнопкой «Новая задача», вызывающей создание', () => {
		const container = document.createElement('div');
		const onAdd = vi.fn();
		renderDashboard(container, {
			tasks: [],
			state: listState,
			hasRoot: true,
			panelActions: { onAdd },
		});

		const button = container.querySelector(
			'.task-matrix-empty .task-matrix-button-add',
		) as HTMLButtonElement;
		expect(button).not.toBeNull();
		expect(button.getAttribute('aria-label')).toBe('New task');
		button.click();
		expect(onAdd).toHaveBeenCalledTimes(1);
	});
});

describe('битые значения (§7.13, NFR-5)', () => {
	it('неизвестная дата/приоритет показываются как есть, без падения', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: [
				makeTask(0, {
					due: 'not-a-date',
					priority: 'legendary',
					effort: '42h',
					energy: '??',
				}),
			],
			state: listState,
			hasRoot: true,
		});

		const card = container.querySelector('.task-matrix-card')!;
		expect(card.textContent).toContain('not-a-date');
		expect(card.textContent).toContain('legendary');
	});
});

describe('ошибка чтения файла (§7.13)', () => {
	it('файл-список с ошибкой чтения пропускается, console.error один раз', async () => {
		const app = new App();
		const folder = new (TFolder as unknown as new (path: string) => TFolder)('Tasks');
		const file = new (TFile as unknown as new (path: string) => TFile)('Tasks/Work/Broken.md');
		folder.children = [file];

		(app.vault as unknown as { getAbstractFileByPath: (path: string) => unknown }).getAbstractFileByPath = (
			path: string,
		) => (path === 'Tasks' ? folder : path === file.path ? file : null);
		(app.metadataCache as unknown as { getCache: (path: string) => unknown }).getCache = () => ({
			frontmatter: { type: 'list' },
		});
		(app.vault as unknown as { read: (file: TFile) => Promise<string> }).read = async () => {
			throw new Error('disk error');
		};
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		const first = await scanVault(app, 'Tasks');
		expect(first.files).toHaveLength(0);
		expect(first.hasRoot).toBe(true);
		expect(errorSpy).toHaveBeenCalledTimes(1);

		// Повторный скан не спамит тем же сообщением.
		await scanVault(app, 'Tasks');
		expect(errorSpy).toHaveBeenCalledTimes(1);
	});
});
