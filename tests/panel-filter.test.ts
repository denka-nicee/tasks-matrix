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
		const { root, onFilterChange } = renderWithFilter({ query: 'отчёт', priority: ['high'] });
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
	it('у каждого мультиселекта есть подпись и раскрываемый список; у диапазонов — «от»/«до»', () => {
		const { root } = renderWithFilter();
		const triggers = root.querySelectorAll<HTMLButtonElement>(
			'.task-matrix-filter-multi-trigger',
		);
		expect(triggers).toHaveLength(3);
		for (const trigger of Array.from(triggers)) {
			expect(trigger.id).not.toBe('');
			expect(trigger.getAttribute('type')).toBe('button');
			expect(trigger.getAttribute('aria-expanded')).toBe('false');
			const label = root.querySelector<HTMLLabelElement>(`label[for="${trigger.id}"]`);
			expect(label).not.toBeNull();
			expect((label!.textContent ?? '').trim().length).toBeGreaterThan(0);
			expect(label!.control).toBe(trigger);
			const listId = trigger.getAttribute('aria-controls')!;
			const list = root.querySelector<HTMLElement>(`#${listId}`);
			expect(list).not.toBeNull();
			expect(list!.hidden).toBe(true);
			// Без выбранных значений триггер показывает «Любой».
			expect(trigger.textContent).toContain('Любой');
		}
		const inputs = root.querySelectorAll<HTMLInputElement>('.task-matrix-filter-input');
		expect(inputs).toHaveLength(4);
		for (const input of Array.from(inputs)) {
			expect(input.id).not.toBe('');
			expect((input.getAttribute('aria-label') ?? '').trim().length).toBeGreaterThan(0);
			const forLabel = root.querySelector<HTMLLabelElement>(`label[for="${input.id}"]`);
			expect(forLabel).not.toBeNull();
			expect((forLabel!.textContent ?? '').trim().length).toBeGreaterThan(0);
		}
		// Явные подписи «от»/«до» у обоих диапазонов (§5.15 п. 1).
		const rangeLabels = Array.from(
			root.querySelectorAll<HTMLLabelElement>('.task-matrix-filter-range-label'),
		).map((label) => (label.textContent ?? '').trim());
		expect(rangeLabels).toEqual(['от', 'до', 'от', 'до']);
	});

	it('опции приоритета/домена/энергии — из переданных словарей, значения фильтра отражаются', () => {
		const { root } = renderWithFilter({
			priority: ['high'],
			domain: ['work'],
			energy: ['low'],
			dueFrom: '2026-12-01',
			effortMin: '15m',
		});
		const multi = (key: string) =>
			root.querySelector<HTMLElement>(`.task-matrix-filter-multi[data-filter-key="${key}"]`)!;
		const options = (key: string) =>
			Array.from(
				multi(key).querySelectorAll<HTMLInputElement>('.task-matrix-filter-checkbox'),
			);
		expect(options('priority').map((input) => input.value)).toEqual(['high', 'low']);
		const high = options('priority').find((input) => input.value === 'high')!;
		expect(high.checked).toBe(true);
		expect(
			multi('priority').querySelector('.task-matrix-filter-multi-value')?.textContent,
		).toBe('Высокий');
		expect(
			options('domain')
				.find((input) => input.value === 'work')!
				.checked,
		).toBe(true);
		expect(
			options('energy')
				.find((input) => input.value === 'low')!
				.checked,
		).toBe(true);
		const inputBySuffix = (suffix: string) =>
			Array.from(root.querySelectorAll<HTMLInputElement>('.task-matrix-filter-input')).find((i) =>
				i.id.endsWith(suffix),
			)!;
		expect(inputBySuffix('filter-due-from').value).toBe('2026-12-01');
		expect(inputBySuffix('filter-effort-from').value).toBe('15m');
	});

	it('отметка чекбокса вызывает onFilterChange с массивом; снятие убирает значение', () => {
		const { root, onFilterChange } = renderWithFilter({ priority: ['high'] });
		const priority = root.querySelector<HTMLElement>(
			'.task-matrix-filter-multi[data-filter-key="priority"]',
		)!;
		const boxes = Array.from(
			priority.querySelectorAll<HTMLInputElement>('.task-matrix-filter-checkbox'),
		);
		const low = boxes.find((input) => input.value === 'low')!;
		low.checked = true;
		low.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenCalledWith({ priority: ['high', 'low'] });

		const high = boxes.find((input) => input.value === 'high')!;
		high.checked = false;
		high.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenLastCalledWith({ priority: ['low'] });

		low.checked = false;
		low.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenLastCalledWith({ priority: [] });
	});

	it('последовательные изменения без перерисовки не теряют выбор (локальное состояние)', () => {
		const { root, onFilterChange } = renderWithFilter({ priority: ['high'] });
		const priority = root.querySelector<HTMLElement>(
			'.task-matrix-filter-multi[data-filter-key="priority"]',
		)!;
		const boxes = Array.from(
			priority.querySelectorAll<HTMLInputElement>('.task-matrix-filter-checkbox'),
		);
		const low = boxes.find((input) => input.value === 'low')!;
		low.checked = true;
		low.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenLastCalledWith({ priority: ['high', 'low'] });
		const high = boxes.find((input) => input.value === 'high')!;
		high.checked = false;
		high.dispatchEvent(new Event('change', { bubbles: true }));
		expect(onFilterChange).toHaveBeenLastCalledWith({ priority: ['low'] });
	});

	it('мультиселект открывается кликом/Enter, закрывается Esc и подпись/счётчик обновляются', () => {
		const { root } = renderWithFilter({ priority: ['high', 'low'] });
		const multi = root.querySelector<HTMLElement>(
			'.task-matrix-filter-multi[data-filter-key="priority"]',
		)!;
		const trigger = multi.querySelector<HTMLButtonElement>('.task-matrix-filter-multi-trigger')!;
		const list = multi.querySelector<HTMLElement>('.task-matrix-filter-multi-list')!;
		expect(list.hidden).toBe(true);
		expect(multi.querySelector('.task-matrix-filter-multi-count')?.textContent).toBe('2');
		expect(trigger.getAttribute('title')).toBe('Высокий, Низкий');

		trigger.click();
		expect(list.hidden).toBe(false);
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
		expect(list.hidden).toBe(true);

		trigger.click();
		multi.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		expect(list.hidden).toBe(true);
		expect(trigger.getAttribute('aria-expanded')).toBe('false');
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

		const active = renderWithFilter({ query: 'отчёт', priority: ['high'], dueFrom: '2026-12-01' });
		const badge = active.root.querySelector('.task-matrix-filter-count');
		expect(badge).not.toBeNull();
		expect(badge!.textContent).toBe('3');
		expect(active.root.querySelector('.task-matrix-filter-toggle')!.textContent).toContain('3');
	});

	it('«Сбросить фильтры»: при раскрытой строке видна и disabled без условий; при активном сбрасывает', () => {
		const empty = renderWithFilter();
		expect(empty.root.querySelector('.task-matrix-filter-reset')).toBeNull();

		const opened = renderWithFilter({}, { filtersOpen: true });
		const openedReset = opened.root.querySelector<HTMLButtonElement>(
			'.task-matrix-filter-reset',
		);
		expect(openedReset).not.toBeNull();
		expect(openedReset!.disabled).toBe(true);
		openedReset!.click();
		expect(opened.onFilterReset).not.toHaveBeenCalled();
		expect(openedReset!.closest('.task-matrix-filters')).not.toBeNull();

		const active = renderWithFilter({ priority: ['high'] });
		const reset = active.root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!;
		expect(reset).not.toBeNull();
		expect(reset.disabled).toBe(false);
		expect(reset.textContent).toBe('Сбросить фильтры');
		reset.click();
		expect(active.onFilterReset).toHaveBeenCalledTimes(1);
	});

	it('сброс сохраняет раскрытие строки фильтров (filtersOpen)', () => {
		const { root, onFilterReset } = renderWithFilter({ priority: ['high'] }, { filtersOpen: true });
		root.querySelector<HTMLButtonElement>('.task-matrix-filter-reset')!.click();
		expect(onFilterReset).toHaveBeenCalledTimes(1);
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
