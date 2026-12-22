import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderPanel } from '../src/ui/panel.js';
import { EMPTY_FILTER, type FilterState } from '../src/view/filter.js';
import { initialViewState } from '../src/view/state.js';
import { setLocale } from '../src/i18n/index.js';

// Независимые пробы тестировщика поверх tests/panel-filter.test.ts (T031).
setLocale('ru');

const STATE = initialViewState({
	view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: false },
});

function renderWithFilter(filter: Partial<FilterState> = {}, dicts: Record<string, unknown> = {}) {
	const root = document.createElement('div');
	document.body.appendChild(root);
	const onFilterChange = vi.fn();
	const onFilterReset = vi.fn();
	renderPanel(root, STATE, {}, undefined, {
		filter: { ...EMPTY_FILTER, ...filter },
		priorities: [],
		energies: [],
		domains: [],
		onFilterChange,
		onFilterReset,
		...dicts,
	});
	return { root, onFilterChange, onFilterReset };
}

function selectBySuffix(root: HTMLElement, suffix: string): HTMLSelectElement {
	return Array.from(root.querySelectorAll<HTMLSelectElement>('select')).find((s) =>
		s.id.endsWith(suffix),
	)!;
}

afterEach(() => {
	document.body.replaceChildren();
	setLocale('ru');
});

describe('T031 verify: бакеты срока и трудозатрат', () => {
	it('изменение due/effort даёт бакеты, возврат к «Любой» — null', () => {
		const { root, onFilterChange } = renderWithFilter();
		const due = selectBySuffix(root, 'filter-due');
		due.value = 'overdue';
		due.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ due: 'overdue' });

		const effort = selectBySuffix(root, 'filter-effort');
		effort.value = 'none';
		effort.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ effort: 'none' });

		due.value = '';
		due.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ due: null });
	});

	it(' due/effort опции — из i18n, значения фильтра отражаются в selects', () => {
		const { root } = renderWithFilter({ due: 'none', effort: 'long' });
		expect(selectBySuffix(root, 'filter-due').value).toBe('none');
		expect(selectBySuffix(root, 'filter-effort').value).toBe('long');
		expect(
			Array.from(selectBySuffix(root, 'filter-due').options).map((o) => o.value),
		).toEqual(['', 'overdue', 'today', 'week', 'none']);
		expect(
			Array.from(selectBySuffix(root, 'filter-effort').options).map((o) => o.value),
		).toEqual(['', 'short', 'hour', 'half-day', 'long', 'none']);
	});
});

describe('T031 verify: пустые словари и пробельный запрос', () => {
	it('без словарей priority/domain/energy — только «Любой», due/effort — фиксированные бакеты', () => {
		const { root } = renderWithFilter();
		const selects = root.querySelectorAll<HTMLSelectElement>('.task-matrix-filter-select');
		expect(selects).toHaveLength(5);
		for (const suffix of ['filter-priority', 'filter-domain', 'filter-energy']) {
			expect(
				Array.from(selectBySuffix(root, suffix).options).map((o) => o.textContent),
			).toEqual(['Любой']);
		}
		expect(selectBySuffix(root, 'filter-due').options).toHaveLength(5);
		expect(selectBySuffix(root, 'filter-effort').options).toHaveLength(6);
	});

	it('запрос из одних пробелов не считается активным: нет бейджа, сброса и подсказки', () => {
		const { root } = renderWithFilter({ query: '   ' });
		expect(root.querySelector('.task-matrix-filter-count')).toBeNull();
		expect(root.querySelector('.task-matrix-filter-reset')).toBeNull();
		expect(root.querySelector('.task-matrix-filter-hint')).toBeNull();
	});
});

describe('T031 verify: кнопки и локаль en', () => {
	it('кнопки «Фильтры» и сброса — type=button', () => {
		const { root } = renderWithFilter({ priority: null, query: 'x' });
		expect(root.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!.type).toBe('button');
		expect(root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!.type).toBe('button');
	});

	it('en: подписи Search/Filters/Any и подсказка на английском', () => {
		setLocale('en');
		const { root } = renderWithFilter({ query: 'report' });
		const input = root.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input.getAttribute('aria-label')).toBe('Search');
		expect(root.querySelector('.task-matrix-filter-toggle')!.textContent).toContain('Filters');
		expect(root.querySelector('.task-matrix-filter-hint')!.textContent).toContain(
			'Manual order is unavailable',
		);
		const first = selectBySuffix(root, 'filter-priority').options[0];
		expect(first!.textContent).toBe('Any');
	});

	it('compat: actions без полей фильтра не показывают строку поиска', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		renderPanel(root, STATE, { onAdd: vi.fn() });
		expect(root.querySelector('.task-matrix-search-input')).toBeNull();
		expect(root.querySelector('.task-matrix-button-add')).not.toBeNull();
	});
});

