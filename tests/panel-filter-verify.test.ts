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

function triggerBySuffix(root: HTMLElement, suffix: string): HTMLButtonElement {
	return Array.from(
		root.querySelectorAll<HTMLButtonElement>('.task-matrix-filter-multi-trigger'),
	).find((s) => s.id.endsWith(suffix))!;
}

function inputBySuffix(root: HTMLElement, suffix: string): HTMLInputElement {
	return Array.from(root.querySelectorAll<HTMLInputElement>('input')).find((s) =>
		s.id.endsWith(suffix),
	)!;
}

function change(input: HTMLInputElement, value: string): void {
	input.value = value;
	input.dispatchEvent(new Event('change', { bubbles: true }));
}

afterEach(() => {
	document.body.replaceChildren();
	setLocale('ru');
});

describe('T038: диапазоны срока и трудозатрат (§5.8 п. 4–5)', () => {
	it('изменение дат срока от/до отдаёт dueFrom/dueTo (пустое — null)', () => {
		const { root, onFilterChange } = renderWithFilter();
		const from = inputBySuffix(root, 'filter-due-from');
		const to = inputBySuffix(root, 'filter-due-to');
		expect(from.type).toBe('date');
		expect(to.type).toBe('date');

		change(from, '2026-12-01');
		expect(onFilterChange).toHaveBeenCalledWith({ dueFrom: '2026-12-01', dueTo: null });

		change(to, '2026-12-31');
		expect(onFilterChange).toHaveBeenCalledWith({ dueFrom: '2026-12-01', dueTo: '2026-12-31' });

		change(from, '');
		expect(onFilterChange).toHaveBeenCalledWith({ dueFrom: null, dueTo: '2026-12-31' });
	});

	it('трудозатраты от/до — свободный ввод, значения идут в effortMin/effortMax', () => {
		const { root, onFilterChange } = renderWithFilter();
		const from = inputBySuffix(root, 'filter-effort-from');
		const to = inputBySuffix(root, 'filter-effort-to');
		expect(from.type).toBe('text');
		expect(to.type).toBe('text');
		expect(from.placeholder).toBe('от');
		expect(to.placeholder).toBe('до');

		change(from, '30m');
		expect(onFilterChange).toHaveBeenCalledWith({ effortMin: '30m', effortMax: '' });

		change(to, '1h');
		expect(onFilterChange).toHaveBeenCalledWith({ effortMin: '30m', effortMax: '1h' });
	});

	it('значения диапазонов отражаются в полях', () => {
		const { root } = renderWithFilter({
			dueFrom: '2026-12-01',
			dueTo: '2026-12-31',
			effortMin: '15m',
			effortMax: '1h',
		});
		expect(inputBySuffix(root, 'filter-due-from').value).toBe('2026-12-01');
		expect(inputBySuffix(root, 'filter-due-to').value).toBe('2026-12-31');
		expect(inputBySuffix(root, 'filter-effort-from').value).toBe('15m');
		expect(inputBySuffix(root, 'filter-effort-to').value).toBe('1h');
	});
});

describe('T031 verify: пустые словари и пробельный запрос', () => {
	it('без словарей priority/domain/energy — только «Любой» и пустые списки; due/effort — диапазоны', () => {
		const { root } = renderWithFilter();
		const triggers = root.querySelectorAll<HTMLButtonElement>(
			'.task-matrix-filter-multi-trigger',
		);
		expect(triggers).toHaveLength(3);
		for (const suffix of ['filter-priority', 'filter-domain', 'filter-energy']) {
			expect(triggerBySuffix(root, suffix).textContent).toContain('Любой');
			const multi = triggerBySuffix(root, suffix).closest('.task-matrix-filter-multi')!;
			expect(multi.querySelectorAll('.task-matrix-filter-checkbox')).toHaveLength(0);
		}
		expect(root.querySelectorAll('.task-matrix-filter-input')).toHaveLength(4);
		// Подписи «от»/«до» видны у обоих диапазонов.
		expect(
			Array.from(root.querySelectorAll('.task-matrix-filter-range-label')).map((l) =>
				(l.textContent ?? '').trim(),
			),
		).toEqual(['от', 'до', 'от', 'до']);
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
		const { root } = renderWithFilter({ priority: [], query: 'x' });
		expect(root.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!.type).toBe('button');
		expect(root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!.type).toBe('button');
	});

	it('en: подписи Search/Filter/Any и подсказка на английском', () => {
		setLocale('en');
		const { root } = renderWithFilter({ query: 'report' });
		const input = root.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input.getAttribute('aria-label')).toBe('Search');
		expect(root.querySelector('.task-matrix-filter-toggle')!.textContent).toContain('Filter');
		expect(root.querySelector('.task-matrix-filter-hint')!.textContent).toContain(
			'Manual order is unavailable',
		);
		const trigger = triggerBySuffix(root, 'filter-priority');
		expect(trigger.querySelector('.task-matrix-filter-multi-value')?.textContent).toBe('Any');
	});

	it('compat: actions без полей фильтра не показывают строку поиска', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		renderPanel(root, STATE, { onAdd: vi.fn() });
		expect(root.querySelector('.task-matrix-search-input')).toBeNull();
		expect(root.querySelector('.task-matrix-button-add')).not.toBeNull();
	});
});

