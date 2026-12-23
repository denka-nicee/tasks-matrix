import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderPanel } from '../src/ui/panel.js';
import { EMPTY_FILTER, type FilterState } from '../src/view/filter.js';
import { initialViewState } from '../src/view/state.js';
import { setLocale } from '../src/i18n/index.js';

setLocale('ru');

const STATE = initialViewState({
	view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: false },
});

function renderWithFilter(filter: Partial<FilterState> = {}, extra: Record<string, unknown> = {}) {
	const root = document.createElement('div');
	document.body.appendChild(root);
	const onFilterChange = vi.fn();
	const onFilterReset = vi.fn();
	renderPanel(root, STATE, {}, undefined, {
		filter: { ...EMPTY_FILTER, ...filter },
		priorities: [
			{ id: 'high', label: 'Высокий' },
			{ id: 'low', label: 'Низкий' },
		],
		energies: [{ id: 'low', label: 'Низкая' }],
		domains: [{ id: 'work', label: 'Работа' }],
		onFilterChange,
		onFilterReset,
		...extra,
	});
	return { root, onFilterChange, onFilterReset };
}

afterEach(() => {
	document.body.replaceChildren();
	setLocale('ru');
});

describe('панель: поиск (§4, §5.3.6)', () => {
	it('поле поиска связано с видимой подписью и aria-label', () => {
		const { root } = renderWithFilter({ query: 'отчёт' });
		const input = root.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input).not.toBeNull();
		expect(input.getAttribute('type')).toBe('search');
		expect(input.value).toBe('отчёт');
		expect(input.getAttribute('aria-label')).toBe('Поиск');
		const label = root.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`);
		expect(label).not.toBeNull();
		expect(label!.textContent).toBe('Поиск');
		expect(label!.control).toBe(input);
	});

	it('ввод вызывает onFilterChange({ query })', () => {
		const { root, onFilterChange } = renderWithFilter();
		const input = root.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		input.value = 'кварт';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ query: 'кварт' });
	});

	it('Escape в поле очищает только запрос', () => {
		const { root, onFilterChange } = renderWithFilter({ query: 'отчёт', priority: 'high' });
		const input = root.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ query: '' });
		expect(input.value).toBe('');
	});

	it('строка поиска всегда видна при переданных фильтрах (даже без условий)', () => {
		const { root } = renderWithFilter();
		expect(root.querySelector('.task-matrix-search-input')).not.toBeNull();
		expect(root.querySelector('.task-matrix-filter-toggle')).not.toBeNull();
	});
});

describe('панель: фильтры (§4, §5.8)', () => {
	it('у каждого <select> есть подпись; у полей-диапазонов — id и aria-label', () => {
		const { root } = renderWithFilter();
		const selects = root.querySelectorAll<HTMLSelectElement>('.task-matrix-filter-select');
		expect(selects).toHaveLength(3);
		for (const select of Array.from(selects)) {
			expect(select.id).not.toBe('');
			const label = root.querySelector<HTMLLabelElement>(`label[for="${select.id}"]`);
			expect(label).not.toBeNull();
			expect((label!.textContent ?? '').trim().length).toBeGreaterThan(0);
			expect(label!.control).toBe(select);
			// Первый пункт — «любой» (null).
			const first = select.options[0]!;
			expect(first.value).toBe('');
			expect(first.textContent).toBe('Любой');
		}
		const inputs = root.querySelectorAll<HTMLInputElement>('.task-matrix-filter-input');
		expect(inputs).toHaveLength(4);
		for (const input of Array.from(inputs)) {
			expect(input.id).not.toBe('');
			expect((input.getAttribute('aria-label') ?? '').trim().length).toBeGreaterThan(0);
		}
	});

	it('опции приоритета/домена/энергии — из переданных словарей, значения фильтра отражаются', () => {
		const { root } = renderWithFilter({
			priority: 'high',
			domain: 'work',
			energy: 'low',
			dueFrom: '2026-12-01',
			effortMin: '15m',
		});
		const byId = (id: string) =>
			Array.from(root.querySelectorAll<HTMLSelectElement>('select')).find((s) => s.id.endsWith(id));
		expect(byId('filter-priority')!.value).toBe('high');
		expect(Array.from(byId('filter-priority')!.options).map((o) => o.textContent)).toEqual([
			'Любой',
			'Высокий',
			'Низкий',
		]);
		expect(byId('filter-domain')!.value).toBe('work');
		expect(byId('filter-energy')!.value).toBe('low');
		const inputBySuffix = (suffix: string) =>
			Array.from(root.querySelectorAll<HTMLInputElement>('.task-matrix-filter-input')).find((i) =>
				i.id.endsWith(suffix),
			)!;
		expect(inputBySuffix('filter-due-from').value).toBe('2026-12-01');
		expect(inputBySuffix('filter-effort-from').value).toBe('15m');
	});

	it('изменение select вызывает onFilterChange с patch; «любой» — null', () => {
		const { root, onFilterChange } = renderWithFilter({ priority: 'high' });
		const priority = Array.from(
			root.querySelectorAll<HTMLSelectElement>('.task-matrix-filter-select'),
		).find((s) => s.id.endsWith('filter-priority'))!;
		priority.value = '';
		priority.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ priority: null });
		priority.value = 'low';
		priority.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ priority: 'low' });
	});

	it('кнопка «Фильтр» раскрывает строку (aria-expanded / aria-controls), по умолчанию свёрнута', () => {
		const { root } = renderWithFilter();
		const toggle = root.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!;
		const controlsId = toggle.getAttribute('aria-controls')!;
		const row = Array.from(root.querySelectorAll<HTMLElement>('[id]')).find(
			(el) => el.id === controlsId,
		)!;
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect((row as HTMLElement).hidden).toBe(true);
		toggle.click();
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect((row as HTMLElement).hidden).toBe(false);
		toggle.click();
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect((row as HTMLElement).hidden).toBe(true);
	});

	it('раскрытое состояние приходит извне и переживает перерисовку (filtersOpen)', () => {
		const onFiltersToggle = vi.fn();
		const { root } = renderWithFilter({}, { filtersOpen: true, onFiltersToggle });
		const toggle = root.querySelector<HTMLButtonElement>('.task-matrix-filter-toggle')!;
		const row = root.querySelector<HTMLElement>('.task-matrix-filters')!;
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect(row.hidden).toBe(false);

		toggle.click();
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect(row.hidden).toBe(true);
		expect(onFiltersToggle).toHaveBeenCalledWith(false);
	});

	it('у кнопки «Фильтр» есть шеврон, у поля поиска — placeholder', () => {
		const { root } = renderWithFilter();
		expect(
			root.querySelector('.task-matrix-filter-toggle .task-matrix-filter-chevron svg')?.getAttribute(
				'data-icon',
			),
		).toBe('chevron-down');
		const input = root.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input.getAttribute('placeholder')).toBe('Поиск…');
	});
});

describe('панель: счётчик, сброс, пояснение (§5.3.4–5.3.6)', () => {
	it('счётчик активных условий виден только при активном фильтре', () => {
		const empty = renderWithFilter();
		expect(empty.root.querySelector('.task-matrix-filter-count')).toBeNull();

		const active = renderWithFilter({ query: 'отчёт', priority: 'high', dueFrom: '2026-12-01' });
		const badge = active.root.querySelector('.task-matrix-filter-count');
		expect(badge).not.toBeNull();
		expect(badge!.textContent).toBe('3');
		expect(active.root.querySelector('.task-matrix-filter-toggle')!.textContent).toContain('3');
	});

	it('«Сбросить фильтры» скрыта без фильтров и вызывает onFilterReset при активном', () => {
		const empty = renderWithFilter();
		expect(empty.root.querySelector('.task-matrix-filter-reset')).toBeNull();

		const active = renderWithFilter({ priority: 'high' });
		const reset = active.root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(reset).not.toBeNull();
		expect(reset.textContent).toBe('Сбросить фильтры');
		reset.click();
		expect(active.onFilterReset).toHaveBeenCalledTimes(1);
	});

	it('при активном фильтре видно пояснение про недоступность ручного порядка', () => {
		const empty = renderWithFilter();
		expect(empty.root.querySelector('.task-matrix-filter-hint')).toBeNull();

		const active = renderWithFilter({ query: 'отчёт' });
		const hint = active.root.querySelector('.task-matrix-filter-hint')!;
		expect(hint).not.toBeNull();
		expect(hint.textContent).toContain('Ручной порядок недоступен');
	});
});

describe('панель: совместимость (§4)', () => {
	it('без опций фильтра панель прежняя: нет поиска, остальные контролы на месте', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		renderPanel(root, STATE);
		expect(root.querySelector('.task-matrix-search-input')).toBeNull();
		expect(root.querySelector('.task-matrix-filter-toggle')).toBeNull();
		expect(root.querySelectorAll('.task-matrix-segment')).toHaveLength(6);
		expect(root.querySelector('.task-matrix-button-add')).not.toBeNull();
	});

	it('фильтры можно передать и через actions', () => {
		const root = document.createElement('div');
		document.body.appendChild(root);
		const onFilterChange = vi.fn();
		renderPanel(root, STATE, {
			filter: { ...EMPTY_FILTER, query: 'x' },
			priorities: [],
			onFilterChange,
		});
		const input = root.querySelector<HTMLInputElement>('.task-matrix-search-input')!;
		expect(input.value).toBe('x');
		input.value = 'y';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ query: 'y' });
	});
});
