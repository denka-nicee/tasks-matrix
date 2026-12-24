/**
 * T041 verify (tester): независимая проверка DoD §5.8/§5.15/§5.16 —
 * FilterState-массивы, resolveEffectiveFilter, ширины, подписи «от»/«до»,
 * сброс, мультиселекты, фокус после перерисовки.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('obsidian', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	class View {
		app: unknown = null;
		containerEl: HTMLElement = document.createElement('div');
		constructor(leaf: { app?: unknown }) {
			this.app = leaf.app ?? null;
		}
	}
	class ItemView extends View {
		contentEl: HTMLElement = document.createElement('div');
	}
	return { ...actual, View, ItemView };
});

import { App, TFile, WorkspaceLeaf } from 'obsidian';

import { renderPanel } from '../src/ui/panel.js';
import {
	EMPTY_FILTER,
	countActiveFilters,
	filterTasks,
	hasActiveFilters,
	matchesFilter,
	type FilterState,
} from '../src/view/filter.js';
import { resolveEffectiveFilter } from '../src/view/render.js';
import { TaskMatrixView } from '../src/view/task-matrix-view.js';
import { TaskStore } from '../src/data/task-store.js';
import { initialViewState } from '../src/view/state.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import { setLocale } from '../src/i18n/index.js';
import { setMockLanguage } from './mocks/obsidian.js';
import type { Task, TaskMatrixSettings } from '../src/model/types.js';

const css = readFileSync(join(process.cwd(), 'styles.css'), 'utf8');

function blockHas(selectorPattern: string, ...checks: RegExp[]): boolean {
	const re = new RegExp(`(?:${selectorPattern})\\s*\\{([^}]*)\\}`, 's');
	const match = re.exec(css);
	if (!match) return false;
	const body = match[1] ?? '';
	return checks.every((check) => check.test(body));
}

function makeTask(overrides: Partial<Task> = {}): Task {
	const id = overrides.id ?? 'note:Tasks/A.md';
	return {
		id,
		source: 'note',
		filePath: overrides.filePath ?? 'Tasks/A.md',
		title: overrides.title ?? 'A',
		displayTitle: overrides.displayTitle ?? overrides.title ?? 'A',
		domain: overrides.domain ?? 'Work',
		listWeight: 0,
		status: 'todo',
		quadrant: 'q1',
		quadrantSource: 'auto',
		subtasks: { total: 0, done: 0 },
		order: 0,
		...overrides,
	};
}

const PANEL_STATE = initialViewState({
	view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: false },
});

const PANEL_OPTIONS = {
	priorities: [
		{ id: 'high', label: 'Высокий' },
		{ id: 'medium', label: 'Средний' },
		{ id: 'low', label: 'Низкий' },
	],
	energies: [
		{ id: 'low', label: 'Низкая' },
		{ id: 'high', label: 'Высокая' },
	],
	domains: [
		{ id: 'work', label: 'Работа' },
		{ id: 'home', label: 'Дом' },
	],
};

function renderPanelWith(filter: Partial<FilterState> = {}, extra: Record<string, unknown> = {}) {
	const root = document.createElement('div');
	document.body.appendChild(root);
	const onFilterChange = vi.fn();
	const onFilterReset = vi.fn();
	const onFiltersToggle = vi.fn();
	renderPanel(root, PANEL_STATE, {}, undefined, {
		filter: { ...EMPTY_FILTER, ...filter },
		...PANEL_OPTIONS,
		onFilterChange,
		onFilterReset,
		onFiltersToggle,
		...extra,
	});
	return { root, onFilterChange, onFilterReset, onFiltersToggle };
}

function multi(root: HTMLElement, key: string): HTMLElement {
	return root.querySelector<HTMLElement>(`.task-matrix-filter-multi[data-filter-key="${key}"]`)!;
}

function trigger(multiEl: HTMLElement): HTMLButtonElement {
	return multiEl.querySelector<HTMLButtonElement>('.task-matrix-filter-multi-trigger')!;
}

function list(multiEl: HTMLElement): HTMLElement {
	return multiEl.querySelector<HTMLElement>('.task-matrix-filter-multi-list')!;
}

function checkbox(multiEl: HTMLElement, value: string): HTMLInputElement {
	return multiEl.querySelector<HTMLInputElement>(
		`.task-matrix-filter-checkbox[value="${value}"]`,
	)!;
}

afterEach(() => {
	document.body.replaceChildren();
	setLocale('ru');
});

beforeEach(() => {
	setLocale('ru');
});
/* FilterState: массивы, OR/AND, счётчик (§5.15 п. 4) */

describe('T041: FilterState — мультивыбор (§5.15 п. 4)', () => {
	it('EMPTY_FILTER: priority/domain/energy — пустые массивы, неактивны', () => {
		expect(Array.isArray(EMPTY_FILTER.priority)).toBe(true);
		expect(Array.isArray(EMPTY_FILTER.domain)).toBe(true);
		expect(Array.isArray(EMPTY_FILTER.energy)).toBe(true);
		expect(EMPTY_FILTER.priority).toEqual([]);
		expect(EMPTY_FILTER.domain).toEqual([]);
		expect(EMPTY_FILTER.energy).toEqual([]);
		expect(countActiveFilters(EMPTY_FILTER)).toBe(0);
		expect(hasActiveFilters(EMPTY_FILTER)).toBe(false);
	});

	it('OR внутри поля: задача проходит при совпадении хотя бы одного выбранного', () => {
		const task = makeTask({ priority: 'medium', domain: 'home', energy: 'low' });
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: ['high', 'medium'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: ['high', 'low'] })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, domain: ['work', 'home'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, domain: ['work'] })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: ['high', 'low'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: ['high'] })).toBe(false);
	});

	it('AND между полями: должны совпасть все непустые мультивыборы', () => {
		const task = makeTask({ priority: 'high', domain: 'work', energy: 'high' });
		expect(
			matchesFilter(task, {
				...EMPTY_FILTER,
				priority: ['high', 'low'],
				domain: ['work'],
				energy: ['high', 'medium'],
			}),
		).toBe(true);
		expect(
			matchesFilter(task, {
				...EMPTY_FILTER,
				priority: ['high'],
				domain: ['home', 'work'],
				energy: ['low', 'medium'],
			}),
		).toBe(false);
		expect(
			matchesFilter(task, {
				...EMPTY_FILTER,
				priority: ['high'],
				domain: ['home'],
			}),
		).toBe(false);
	});

	it('пустой массив не фильтрует; задача без значения не проходит непустой мультивыбор', () => {
		const task = makeTask();
		expect(matchesFilter(task, EMPTY_FILTER)).toBe(true);
		const bare = makeTask({ priority: undefined, energy: undefined });
		expect(matchesFilter(bare, { ...EMPTY_FILTER, priority: ['high'] })).toBe(false);
		expect(matchesFilter(bare, { ...EMPTY_FILTER, energy: ['high'] })).toBe(false);
		expect(matchesFilter(bare, EMPTY_FILTER)).toBe(true);
	});

	it('countActiveFilters считает непустой мультивыбор за одно условие', () => {
		expect(
			countActiveFilters({
				...EMPTY_FILTER,
				priority: ['high', 'medium', 'low'],
			}),
		).toBe(1);
		expect(
			countActiveFilters({
				...EMPTY_FILTER,
				priority: ['high', 'low'],
				domain: ['work', 'home'],
				energy: ['low', 'high'],
			}),
		).toBe(3);
		expect(
			countActiveFilters({
				...EMPTY_FILTER,
				query: 'отчёт',
				priority: ['high', 'low'],
				domain: ['work', 'home'],
				dueFrom: '2026-12-01',
				energy: ['low'],
				effortMin: '30m',
			}),
		).toBe(6);
	});

	it('filterTasks сохраняет порядок и применяет OR/AND', () => {
		const tasks = [
			makeTask({ id: 'a', priority: 'high', domain: 'work' }),
			makeTask({ id: 'b', priority: 'low', domain: 'work' }),
			makeTask({ id: 'c', priority: 'medium', domain: 'home' }),
		];
		const filtered = filterTasks(tasks, {
			...EMPTY_FILTER,
			priority: ['high', 'medium'],
		});
		expect(filtered.map((task) => task.id)).toEqual(['a', 'c']);
		const both = filterTasks(tasks, {
			...EMPTY_FILTER,
			priority: ['high', 'medium'],
			domain: ['home'],
		});
		expect(both.map((task) => task.id)).toEqual(['c']);
	});
});

describe('T041: resolveEffectiveFilter чистит неизвестные id (§5.15 п. 5)', () => {
	const dicts = {
		priorities: [
			{ id: 'high', label: 'Высокий' },
			{ id: 'low', label: 'Низкий' },
		],
		energies: [{ id: 'low', label: 'Низкая' }],
		domains: [{ id: 'Work', label: 'Work' }],
	};

	it('отбрасывает неизвестные id во всех трёх полях, сохраняя порядок известных', () => {
		const source: FilterState = {
			...EMPTY_FILTER,
			priority: ['gone', 'high', 'gone2', 'low'],
			energy: ['nope', 'low'],
			domain: ['Work', 'Gone'],
		};
		const eff = resolveEffectiveFilter(source, dicts);
		expect(eff.priority).toEqual(['high', 'low']);
		expect(eff.energy).toEqual(['low']);
		expect(eff.domain).toEqual(['Work']);
		expect(source.priority).toEqual(['gone', 'high', 'gone2', 'low']);
	});

	it('пустой после чистки массив поле не фильтрует (count = 0, задача проходит)', () => {
		const eff = resolveEffectiveFilter(
			{ ...EMPTY_FILTER, priority: ['gone'], energy: ['gone'], domain: ['Gone'] },
			dicts,
		);
		expect(eff.priority).toEqual([]);
		expect(eff.energy).toEqual([]);
		expect(eff.domain).toEqual([]);
		expect(countActiveFilters(eff)).toBe(0);
		expect(matchesFilter(makeTask(), eff)).toBe(true);
	});

	it('словарь не задан (undefined) — значения сохраняются как копия', () => {
		const source: FilterState = { ...EMPTY_FILTER, domain: ['Gone'], priority: ['x'] };
		const eff = resolveEffectiveFilter(source, {});
		expect(eff.domain).toEqual(['Gone']);
		expect(eff.priority).toEqual(['x']);
		expect(eff.domain).not.toBe(source.domain);
	});

	it('пустой словарь — все выбранные id отбрасываются', () => {
		const eff = resolveEffectiveFilter(
			{ ...EMPTY_FILTER, priority: ['high'], energy: ['low'], domain: ['Work'] },
			{ priorities: [], energies: [], domains: [] },
		);
		expect(eff.priority).toEqual([]);
		expect(eff.energy).toEqual([]);
		expect(eff.domain).toEqual([]);
	});
});
describe('T041: ширины окон в styles.css (§5.16)', () => {
	it('формы создания/правки: 640px (min(640px,100%)) + max-width 100%', () => {
		expect(
			blockHas(
				String.raw`\.task-matrix-form,\s*\.task-matrix-edit-form`,
				/(width:\s*640px|width:\s*min\(640px,\s*100%\))/,
				/max-width:\s*100%/,
			),
		).toBe(true);
		expect(
			blockHas(
				String.raw`\.task-matrix-modal:has\(> \.task-matrix-form\),\s*\.task-matrix-modal:has\(> \.task-matrix-edit-form\)`,
				/width:\s*min\(640px,\s*100%\)/,
			),
		).toBe(true);
	});

	it('модал словаря: 520px (min(520px,100%)) + max-width 100%', () => {
		expect(
			blockHas(
				String.raw`\.task-matrix-dictionary-modal`,
				/(width:\s*520px|width:\s*min\(520px,\s*100%\))/,
				/max-width:\s*100%/,
			),
		).toBe(true);
		expect(
			blockHas(
				String.raw`\.task-matrix-modal:has\(> \.task-matrix-dictionary-modal\)`,
				/width:\s*min\(520px,\s*100%\)/,
			),
		).toBe(true);
	});

	it('prompt на широком не уже 360px и помещается на 390px', () => {
		expect(
			blockHas(
				String.raw`\.task-matrix-prompt-form`,
				/width:\s*100%/,
				/max-width:\s*min\(360px,\s*100%\)/,
			),
		).toBe(true);
		expect(css).toMatch(/\.task-matrix-prompt\s*\{[^}]*padding:\s*16px/);
	});

	it('на <720px формы занимают 100% и без горизонтального скролла', () => {
		const mediaStart = css.indexOf('@media (max-width: 719px)');
		expect(mediaStart).toBeGreaterThanOrEqual(0);
		const mediaBlock = css.slice(mediaStart);
		expect(mediaBlock).toMatch(
			/\.task-matrix-form,\s*\.task-matrix-edit-form\s*\{[^}]*width:\s*100%/,
		);
	});
});

describe('T041: видимые подписи «от»/«до» (§5.15 п. 1)', () => {
	it('у обоих диапазонов 4 видимых label «от»/«до», связанных со своими input', () => {
		const { root } = renderPanelWith();
		const labels = Array.from(
			root.querySelectorAll<HTMLLabelElement>('.task-matrix-filter-range-label'),
		);
		expect(labels.map((label) => (label.textContent ?? '').trim())).toEqual([
			'от',
			'до',
			'от',
			'до',
		]);
		for (const label of labels) {
			expect(label.htmlFor).not.toBe('');
			const input = root.querySelector<HTMLInputElement>(`#${label.htmlFor}`);
			expect(input).not.toBeNull();
			expect(label.control).toBe(input);
		}
		const ranges = Array.from(root.querySelectorAll<HTMLElement>('.task-matrix-filter-range'));
		expect(ranges).toHaveLength(2);
		for (const range of ranges) {
			const inputs = Array.from(
				range.querySelectorAll<HTMLInputElement>('.task-matrix-filter-input'),
			);
			expect(inputs).toHaveLength(2);
			expect(inputs[0]!.getAttribute('aria-label')).toContain('от');
			expect(inputs[1]!.getAttribute('aria-label')).toContain('до');
		}
	});

	it('подписи не скрыты; на <360px подпись поля над контролом (CSS)', () => {
		expect(css).toMatch(/\.task-matrix-filter-range-label\s*\{[^}]*color:/);
		expect(css).not.toMatch(/\.task-matrix-filter-range-label\s*\{[^}]*display:\s*none/);
		expect(css).toMatch(
			/@container task-matrix-view \(max-width: 359px\)\s*\{\s*\.task-matrix-filter-field\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/,
		);
	});

	it('effort: подписи «от»/«до» одновременно в label, placeholder и aria-label', () => {
		const { root } = renderPanelWith({ effortMin: '15m', effortMax: '1h' });
		const from = root.querySelector<HTMLInputElement>('input[id$="filter-effort-from"]')!;
		const to = root.querySelector<HTMLInputElement>('input[id$="filter-effort-to"]')!;
		expect(from.placeholder).toBe('от');
		expect(to.placeholder).toBe('до');
		expect(from.value).toBe('15m');
		expect(to.value).toBe('1h');
		const fromLabel = root.querySelector<HTMLLabelElement>(`label[for="${from.id}"]`)!;
		const toLabel = root.querySelector<HTMLLabelElement>(`label[for="${to.id}"]`)!;
		expect(fromLabel.textContent).toBe('от');
		expect(toLabel.textContent).toBe('до');
	});
});

describe('T041: «Сбросить фильтры» (§5.15 п. 2)', () => {
	it('без активных и при свёрнутой строке — кнопки нет', () => {
		const { root } = renderPanelWith();
		expect(root.querySelector('.task-matrix-filter-reset')).toBeNull();
	});

	it('при раскрытой строке и count=0 — кнопка в строке фильтров, disabled, клик игнорируется', () => {
		const { root, onFilterReset } = renderPanelWith({}, { filtersOpen: true });
		const reset = root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(reset).not.toBeNull();
		expect(reset.disabled).toBe(true);
		expect(reset.type).toBe('button');
		expect(reset.closest('.task-matrix-filters')).not.toBeNull();
		reset.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		expect(onFilterReset).not.toHaveBeenCalled();
	});

	it('при активных и свёрнутой строке — кнопка в строке поиска и сбрасывает', () => {
		const { root, onFilterReset } = renderPanelWith({ priority: ['high'] });
		const reset = root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(reset).not.toBeNull();
		expect(reset.disabled).toBe(false);
		expect(reset.closest('.task-matrix-search')).not.toBeNull();
		expect(root.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(true);
		reset.click();
		expect(onFilterReset).toHaveBeenCalledTimes(1);
	});

	it('раскрытие строки: пустой сброс появляется disabled и исчезает при сворачивании', () => {
		const { root } = renderPanelWith();
		const toggle = root.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!;
		const filters = root.querySelector<HTMLElement>('.task-matrix-filters')!;
		expect(filters.hidden).toBe(true);
		expect(root.querySelector('.task-matrix-filter-reset')).toBeNull();
		toggle.click();
		expect(filters.hidden).toBe(false);
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		const reset = root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset');
		expect(reset).not.toBeNull();
		expect(reset!.disabled).toBe(true);
		expect(reset!.closest('.task-matrix-filters')).not.toBeNull();
		toggle.click();
		expect(filters.hidden).toBe(true);
		expect(root.querySelector('.task-matrix-filter-reset')).toBeNull();
	});

	it('при активных условиях сброс виден и при раскрытой, и при свёрнутой строке', () => {
		const closed = renderPanelWith({ query: 'x' });
		const closedReset = closed.root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(closedReset).not.toBeNull();
		expect(closedReset.disabled).toBe(false);

		const open = renderPanelWith({ query: 'x' }, { filtersOpen: true });
		const openReset = open.root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(openReset).not.toBeNull();
		expect(openReset.disabled).toBe(false);
		openReset.click();
		expect(open.onFilterReset).toHaveBeenCalledTimes(1);
	});
});
describe('T041: мультиселекты (§5.15 п. 3)', () => {
	it('триггеры: подпись через label[for], aria-expanded=false, aria-controls → список', () => {
		const { root } = renderPanelWith();
		const triggers = Array.from(
			root.querySelectorAll<HTMLButtonElement>('.task-matrix-filter-multi-trigger'),
		);
		expect(triggers).toHaveLength(3);
		for (const btn of triggers) {
			expect(btn.type).toBe('button');
			expect(btn.getAttribute('aria-expanded')).toBe('false');
			const label = root.querySelector<HTMLLabelElement>(`label[for="${btn.id}"]`);
			expect(label).not.toBeNull();
			const listId = btn.getAttribute('aria-controls')!;
			const listEl = root.querySelector<HTMLElement>(`#${listId}`);
			expect(listEl).not.toBeNull();
			expect(listEl!.hidden).toBe(true);
			expect(listEl!.getAttribute('aria-label')).toBe((label!.textContent ?? '').trim());
			expect(btn.textContent).toContain('Любой');
		}
	});

	it('триггер показывает выбранные значения; при >1 — счётчик; чекбоксы отмечены', () => {
		const { root } = renderPanelWith({ priority: ['high', 'low'] });
		const priority = multi(root, 'priority');
		const btn = trigger(priority);
		expect(btn.querySelector('.task-matrix-filter-multi-value')?.textContent).toBe(
			'Высокий, Низкий',
		);
		expect(btn.querySelector('.task-matrix-filter-multi-count')?.textContent).toBe('2');
		expect(btn.getAttribute('title')).toBe('Высокий, Низкий');
		expect(checkbox(priority, 'high').checked).toBe(true);
		expect(checkbox(priority, 'low').checked).toBe(true);
		expect(checkbox(priority, 'medium').checked).toBe(false);
		expect(multi(root, 'domain').querySelector('.task-matrix-filter-multi-count')).toBeNull();
	});

	it('одиночный выбор — подпись без счётчика', () => {
		const { root } = renderPanelWith({ energy: ['low'] });
		const energy = multi(root, 'energy');
		expect(trigger(energy).querySelector('.task-matrix-filter-multi-value')?.textContent).toBe(
			'Низкая',
		);
		expect(trigger(energy).querySelector('.task-matrix-filter-multi-count')).toBeNull();
	});

	it('открытие кликом, Enter и Space; aria-expanded и hidden синхронны', () => {
		const { root } = renderPanelWith();
		const priority = multi(root, 'priority');
		const btn = trigger(priority);
		const listEl = list(priority);
		expect(listEl.hidden).toBe(true);

		btn.click();
		expect(listEl.hidden).toBe(false);
		expect(btn.getAttribute('aria-expanded')).toBe('true');

		btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(listEl.hidden).toBe(true);
		expect(btn.getAttribute('aria-expanded')).toBe('false');

		btn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
		expect(listEl.hidden).toBe(false);
		expect(btn.getAttribute('aria-expanded')).toBe('true');
	});

	it('выбор чекбоксов отдаёт массив: добавление в конец, снятие, пустой массив', () => {
		const { root, onFilterChange } = renderPanelWith({ priority: ['high'] });
		const priority = multi(root, 'priority');
		const low = checkbox(priority, 'low');
		low.checked = true;
		low.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ priority: ['high', 'low'] });

		const high = checkbox(priority, 'high');
		high.checked = false;
		high.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ priority: ['low'] });

		low.checked = false;
		low.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ priority: [] });
	});

	it('опции — label с for на чекбокс и видимым текстом', () => {
		const { root } = renderPanelWith();
		const domain = multi(root, 'domain');
		for (const input of Array.from(
			domain.querySelectorAll<HTMLInputElement>('.task-matrix-filter-checkbox'),
		)) {
			const label = domain.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`);
			expect(label).not.toBeNull();
			expect(label!.control).toBe(input);
			expect((label!.textContent ?? '').trim().length).toBeGreaterThan(0);
		}
	});

	it('Escape закрывает список и возвращает фокус на триггер', () => {
		const { root } = renderPanelWith();
		const priority = multi(root, 'priority');
		const btn = trigger(priority);
		const listEl = list(priority);
		btn.click();
		const high = checkbox(priority, 'high');
		high.focus();
		expect(document.activeElement).toBe(high);
		high.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(listEl.hidden).toBe(true);
		expect(btn.getAttribute('aria-expanded')).toBe('false');
		expect(document.activeElement).toBe(btn);
	});

	it('клик вне закрывает список, pointerdown внутри — нет', () => {
		const { root } = renderPanelWith();
		const priority = multi(root, 'priority');
		const btn = trigger(priority);
		const listEl = list(priority);
		btn.click();
		expect(listEl.hidden).toBe(false);

		checkbox(priority, 'high').dispatchEvent(new Event('pointerdown', { bubbles: true }));
		expect(listEl.hidden).toBe(false);

		document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
		expect(listEl.hidden).toBe(true);
		expect(btn.getAttribute('aria-expanded')).toBe('false');
	});

	it('длинные значения: полный текст в опции/триггере, ellipsis/wrap в CSS', () => {
		const longLabel = 'Очень-длинное-название-приоритета-'.repeat(8);
		const { root } = renderPanelWith(
			{ priority: ['long1', 'long2'] },
			{
				priorities: [
					{ id: 'long1', label: longLabel },
					{ id: 'long2', label: `${longLabel}-2` },
				],
			},
		);
		const priority = multi(root, 'priority');
		const btn = trigger(priority);
		expect(btn.querySelector('.task-matrix-filter-multi-value')?.textContent).toContain(longLabel);
		expect(btn.getAttribute('title')).toContain(longLabel);
		const labels = Array.from(
			priority.querySelectorAll<HTMLElement>('.task-matrix-filter-option-label'),
		).map((el) => el.textContent);
		expect(labels).toContain(longLabel);
		expect(css).toMatch(
			/\.task-matrix-filter-multi-value\s*\{[^}]*overflow:\s*hidden[^}]*text-overflow:\s*ellipsis/,
		);
		expect(css).toMatch(/\.task-matrix-filter-option-label\s*\{[^}]*overflow-wrap:\s*anywhere/);
	});
});
/* Вид: состояние, сброс и фокус переживают перерисовку */

function makeViewTasks(): Task[] {
	return [
		makeTask({
			id: 'note:Tasks/Work/Alpha.md',
			filePath: 'Tasks/Work/Alpha.md',
			title: 'Alpha',
			displayTitle: 'Alpha',
			domain: 'Work',
			priority: 'high',
			energy: 'high',
			quadrant: 'q1',
		}),
		makeTask({
			id: 'note:Tasks/Home/Beta.md',
			filePath: 'Tasks/Home/Beta.md',
			title: 'Beta',
			displayTitle: 'Beta',
			domain: 'Home',
			priority: 'low',
			energy: 'low',
			quadrant: 'q2',
		}),
		makeTask({
			id: 'note:Tasks/Work/Gamma.md',
			filePath: 'Tasks/Work/Gamma.md',
			title: 'Gamma',
			displayTitle: 'Gamma',
			domain: 'Work',
			priority: 'medium',
			energy: 'medium',
			quadrant: 'q3',
		}),
	];
}

function flush(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

async function flushTwice(): Promise<void> {
	await flush();
	await flush();
}

async function openViewWith(
	tasks: Task[],
): Promise<{ view: TaskMatrixView; settings: TaskMatrixSettings }> {
	const app = new App();
	const file = new (TFile as unknown as new (path: string) => TFile)('Tasks/Work/Alpha.md');
	const vault = app.vault as unknown as {
		getAbstractFileByPath: (path: string) => unknown;
		getAllLoadedFiles: () => TFile[];
	};
	vault.getAbstractFileByPath = () => file;
	vault.getAllLoadedFiles = () => [file];
	(app as unknown as { fileManager: unknown }).fileManager = {
		processFrontMatter: vi.fn(async (): Promise<void> => undefined),
	};
	const store = new TaskStore();
	vi.spyOn(store, 'buildTasks').mockResolvedValue(tasks);
	const settings: TaskMatrixSettings = {
		...structuredClone(DEFAULT_SETTINGS),
		tasksRoot: 'Tasks',
		locale: 'ru',
		view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: true },
	};
	const view = new TaskMatrixView({ app } as unknown as WorkspaceLeaf, settings, store);
	await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
	document.body.appendChild(view.contentEl);
	return { view, settings };
}

function viewCheckbox(view: TaskMatrixView, key: string, value: string): HTMLInputElement {
	return view.contentEl.querySelector<HTMLInputElement>(
		`.task-matrix-filter-multi[data-filter-key="${key}"] .task-matrix-filter-checkbox[value="${value}"]`,
	)!;
}

function viewTrigger(view: TaskMatrixView, key: string): HTMLButtonElement {
	return view.contentEl.querySelector<HTMLButtonElement>(
		`.task-matrix-filter-multi[data-filter-key="${key}"] .task-matrix-filter-multi-trigger`,
	)!;
}
describe('T041: вид — мультивыбор, сброс и фокус после перерисовки', () => {
	beforeEach(() => {
		setMockLanguage('ru');
	});

	it('выбор приоритета фильтрует по OR, фокус остаётся на чекбоксе, список открыт', async () => {
		const { view } = await openViewWith(makeViewTasks());
		view.contentEl.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!.click();
		expect(view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(false);

		const old = viewCheckbox(view, 'priority', 'high');
		old.focus();
		old.checked = true;
		old.dispatchEvent(new Event('change', { bubbles: true }));
		await flushTwice();

		const cards = Array.from(view.contentEl.querySelectorAll('.task-matrix-card'));
		expect(cards).toHaveLength(1);
		expect(cards[0]!.textContent).toContain('Alpha');

		const fresh = viewCheckbox(view, 'priority', 'high');
		expect(fresh).not.toBe(old);
		expect(fresh.checked).toBe(true);
		expect(document.activeElement).toBe(fresh);
		const priorityMulti = fresh.closest<HTMLElement>('.task-matrix-filter-multi')!;
		expect(priorityMulti.querySelector<HTMLElement>('.task-matrix-filter-multi-list')!.hidden).toBe(
			false,
		);
		expect(viewTrigger(view, 'priority').getAttribute('aria-expanded')).toBe('true');
		expect(view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(false);

		const low = viewCheckbox(view, 'priority', 'low');
		low.focus();
		low.checked = true;
		low.dispatchEvent(new Event('change', { bubbles: true }));
		await flushTwice();
		const cardsAfter = Array.from(view.contentEl.querySelectorAll('.task-matrix-card'));
		expect(cardsAfter).toHaveLength(2);
		const text = cardsAfter.map((card) => card.textContent ?? '').join(' | ');
		expect(text).toContain('Alpha');
		expect(text).toContain('Beta');
		expect(view.contentEl.querySelector('.task-matrix-filter-count')?.textContent).toBe('1');
		expect(
			view.contentEl.querySelector(
				'.task-matrix-filter-multi[data-filter-key="priority"] .task-matrix-filter-multi-count',
			)?.textContent,
		).toBe('2');
		expect(viewCheckbox(view, 'priority', 'low').checked).toBe(true);
	});

	it('AND между полями: приоритет high + домен Home даёт пустой результат', async () => {
		const { view } = await openViewWith(makeViewTasks());
		for (const [key, value] of [
			['priority', 'high'],
			['domain', 'Home'],
		] as const) {
			viewTrigger(view, key).click();
			const box = viewCheckbox(view, key, value);
			box.focus();
			box.checked = true;
			box.dispatchEvent(new Event('change', { bubbles: true }));
			await flushTwice();
		}
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(0);
		expect(view.contentEl.querySelector('.task-matrix-empty--no-results')).not.toBeNull();
		expect(view.contentEl.querySelector('.task-matrix-filter-count')?.textContent).toBe('2');
	});

	it('сброс сохраняет раскрытие строки, очищает фильтр и становится disabled', async () => {
		const { view } = await openViewWith(makeViewTasks());
		view.contentEl.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!.click();

		const box = viewCheckbox(view, 'priority', 'high');
		box.checked = true;
		box.dispatchEvent(new Event('change', { bubbles: true }));
		await flushTwice();
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(1);

		const reset = view.contentEl.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(reset).not.toBeNull();
		expect(reset.disabled).toBe(false);
		reset.click();
		await flushTwice();

		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(3);
		expect(view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(false);
		expect(
			view.contentEl
				.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!
				.getAttribute('aria-expanded'),
		).toBe('true');
		const resetAfter = view.contentEl.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(resetAfter).not.toBeNull();
		expect(resetAfter.disabled).toBe(true);
		expect(resetAfter.closest('.task-matrix-filters')).not.toBeNull();
		expect(viewCheckbox(view, 'priority', 'high').checked).toBe(false);
		expect(
			viewTrigger(view, 'priority').querySelector('.task-matrix-filter-multi-value')?.textContent,
		).toBe('Любой');
	});

	it('сброс из свёрнутой строки (активный поиск) сохраняет свёрнутую строку', async () => {
		const { view } = await openViewWith(makeViewTasks());
		const input = view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		input.focus();
		input.value = 'Alpha';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		await flushTwice();
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(1);

		const reset = view.contentEl.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(reset).not.toBeNull();
		expect(reset.closest('.task-matrix-search')).not.toBeNull();
		expect(reset.disabled).toBe(false);
		reset.click();
		await flushTwice();

		expect(view.contentEl.querySelector<HTMLInputElement>('.task-matrix-search-input')!.value).toBe(
			'',
		);
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(3);
		expect(view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(true);
		expect(view.contentEl.querySelector('.task-matrix-filter-reset')).toBeNull();
	});

	it('раскрытие строки переживает переключение вкладки; состояние фильтра сохраняется', async () => {
		const { view } = await openViewWith(makeViewTasks());
		view.contentEl.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!.click();
		const box = viewCheckbox(view, 'priority', 'high');
		box.checked = true;
		box.dispatchEvent(new Event('change', { bubbles: true }));
		await flushTwice();

		view.setTab('completed');
		await flushTwice();
		expect(view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(false);
		expect(
			view.contentEl
				.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!
				.getAttribute('aria-expanded'),
		).toBe('true');
		expect(viewCheckbox(view, 'priority', 'high').checked).toBe(true);
		expect(viewTrigger(view, 'priority').textContent).toContain('Высокий');

		view.setTab('active');
		await flushTwice();
		expect(view.contentEl.querySelector<HTMLElement>('.task-matrix-filters')!.hidden).toBe(false);
		expect(viewCheckbox(view, 'priority', 'high').checked).toBe(true);
		expect(view.contentEl.querySelectorAll('.task-matrix-card')).toHaveLength(1);
	});

	it('фокус на триггере мультиселекта переживает перерисовку', async () => {
		const { view } = await openViewWith(makeViewTasks());
		view.contentEl.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!.click();
		const oldTrigger = viewTrigger(view, 'priority');
		oldTrigger.click();
		oldTrigger.focus();
		expect(document.activeElement).toBe(oldTrigger);

		view.setTab('completed');
		await flushTwice();

		const freshTrigger = viewTrigger(view, 'priority');
		expect(freshTrigger).not.toBe(oldTrigger);
		expect(document.activeElement).toBe(freshTrigger);
	});

	it('Escape на открытом мультиселекте в виде закрывает список и возвращает фокус', async () => {
		const { view } = await openViewWith(makeViewTasks());
		view.contentEl.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!.click();
		const btn = viewTrigger(view, 'domain');
		btn.click();
		const multiEl = btn.closest<HTMLElement>('.task-matrix-filter-multi')!;
		const listEl = multiEl.querySelector<HTMLElement>('.task-matrix-filter-multi-list')!;
		expect(listEl.hidden).toBe(false);
		btn.focus();
		btn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(listEl.hidden).toBe(true);
		expect(btn.getAttribute('aria-expanded')).toBe('false');
		expect(document.activeElement).toBe(btn);
	});
});
describe('T041: пустой словарь мультиселекта', () => {
	it('список с пустым словарём показывает подсказку «Нет доступных значений» (ru/en)', () => {
		const { root } = renderPanelWith({}, { priorities: [] });
		const priority = multi(root, 'priority');
		expect(priority.querySelectorAll('.task-matrix-filter-checkbox')).toHaveLength(0);
		expect(
			priority.querySelector('.task-matrix-filter-option-empty')?.textContent,
		).toBe('Нет доступных значений');
		expect(trigger(priority).textContent).toContain('Любой');

		document.body.replaceChildren();
		setLocale('en');
		const enRoot = document.createElement('div');
		document.body.appendChild(enRoot);
		renderPanel(enRoot, PANEL_STATE, {}, undefined, {
			filter: { ...EMPTY_FILTER },
			priorities: [],
			energies: [],
			domains: [],
		});
		expect(
			enRoot.querySelector('.task-matrix-filter-option-empty')?.textContent,
		).toBe('No options');
		expect(enRoot.querySelector('.task-matrix-filter-multi-trigger')?.textContent).toContain('Any');
	});
});