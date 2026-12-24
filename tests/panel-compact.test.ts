/**
 * T037: компактная панель — поиск всегда виден, «Фильтр» и бейдж в строке
 * поиска, большой panel-toggle отсутствует (§5.8).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderPanel } from '../src/ui/panel.js';
import { EMPTY_FILTER } from '../src/view/filter.js';
import { initialViewState } from '../src/view/state.js';
import { setLocale } from '../src/i18n/index.js';

setLocale('en');

const STATE = initialViewState({
	view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: true },
});

function renderWithFilter(active: boolean): HTMLElement {
	const root = document.createElement('div');
	document.body.appendChild(root);
	renderPanel(root, STATE, {}, undefined, {
		filter: active ? { ...EMPTY_FILTER, priority: ['high'], query: 'x' } : { ...EMPTY_FILTER },
		priorities: [{ id: 'high', label: 'High' }],
		energies: [],
		domains: [],
		onFilterChange: vi.fn(),
		onFilterReset: vi.fn(),
	});
	return root;
}

afterEach(() => {
	document.body.replaceChildren();
});

describe('T037: компактная панель (§5.8)', () => {
	it('поиск, «Фильтр» и сброс — в одной строке поиска; большого panel-toggle нет', () => {
		const root = renderWithFilter(true);
		const searchRow = root.querySelector('.task-matrix-search')!;
		expect(searchRow.querySelector('.task-matrix-search-input')).not.toBeNull();
		expect(searchRow.querySelector('.task-matrix-filter-toggle')).not.toBeNull();
		expect(searchRow.querySelector('.task-matrix-filter-reset')).not.toBeNull();
		expect(searchRow.querySelector('.task-matrix-filter-count')?.textContent).toBe('2');
		expect(root.querySelector('.task-matrix-panel-toggle')).toBeNull();
		expect(root.querySelector('.task-matrix-panel')?.classList.contains('task-matrix-panel--expanded')).toBe(
			false,
		);
	});

	it('«Фильтр» раскрывает строку селектов под поиском (толкает контент, не перекрывает)', () => {
		const root = renderWithFilter(false);
		const toggle = root.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!;
		const row = root.querySelector<HTMLElement>('.task-matrix-filters')!;
		expect(row.hidden).toBe(true);
		toggle.click();
		expect(row.hidden).toBe(false);
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
	});

	it('остальные контролы на месте: сегменты, сброс порядка, вкладки, «+»', () => {
		const root = renderWithFilter(false);
		expect(root.querySelectorAll('.task-matrix-segment')).toHaveLength(6);
		expect(root.querySelector('.task-matrix-button-reset-order')).not.toBeNull();
		expect(root.querySelectorAll('.task-matrix-tab')).toHaveLength(2);
		expect(root.querySelector('.task-matrix-button-add')).not.toBeNull();
	});

	it('строка фильтров и подсказка идут последними — раскрытие не сдвигает контролы', () => {
		const root = renderWithFilter(true);
		const children = Array.from(root.querySelector('.task-matrix-panel')!.children);
		const classes = children.map((c) => c.className);
		expect(classes.at(-2)).toContain('task-matrix-filters');
		expect(classes.at(-1)).toContain('task-matrix-filter-hint');
		expect(classes.indexOf('task-matrix-filters')).toBeGreaterThan(
			classes.findIndex((c) => c.includes('task-matrix-button-add')),
		);
	});

	it('кнопка добавления: aria-label и title «New task», короткая подпись для узкого', () => {
		const root = renderWithFilter(false);
		const add = root.querySelector('.task-matrix-button-add')!;
		expect(add.getAttribute('aria-label')).toBe('New task');
		expect(add.getAttribute('title')).toBe('New task');
		expect(add.querySelector('.task-matrix-button-add-short')?.textContent).toBe('Task');
		expect(add.querySelector('.task-matrix-button-add-text')?.textContent).toBe('New task');
	});
});
