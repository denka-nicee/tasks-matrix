import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderPanel } from '../src/ui/panel.js';
import type { ViewState } from '../src/view/state.js';
import { setLocale } from '../src/i18n/index.js';

setLocale('en');

function mount(): HTMLElement {
	const root = document.createElement('div');
	document.body.appendChild(root);
	return root;
}

function state(overrides: Partial<ViewState> = {}): ViewState {
	return {
		showQuadrants: true,
		groupByDomain: false,
		activeTab: 'active',
		manualOrder: false,
		...overrides,
	};
}

beforeEach(() => {
	setLocale('en');
});

afterEach(() => {
	document.body.replaceChildren();
});

describe('панель — вкладки как кнопки с aria-pressed (P2-2)', () => {
	it('у вкладок нет role="tab"/"tablist", группа с доступным именем', () => {
		const root = mount();
		const panel = renderPanel(root, state(), {}, { active: 2, completed: 5 });

		expect(panel.querySelector('[role="tab"]')).toBeNull();
		expect(panel.querySelector('[role="tablist"]')).toBeNull();
		expect(panel.querySelector('[role="tabpanel"]')).toBeNull();

		const group = panel.querySelector('.task-matrix-tabs')!;
		expect(group.getAttribute('role')).toBe('group');
		expect(group.getAttribute('aria-label')).toBe('Tasks');
	});

	it('выбранная вкладка помечена aria-pressed="true", невыбранная — "false"', () => {
		const root = mount();
		renderPanel(root, state({ activeTab: 'completed' }), {}, { active: 2, completed: 5 });

		const active = root.querySelector('.task-matrix-tab[data-tab="active"]')!;
		const completed = root.querySelector('.task-matrix-tab[data-tab="completed"]')!;
		expect(completed.getAttribute('aria-pressed')).toBe('true');
		expect(active.getAttribute('aria-pressed')).toBe('false');
		expect(active.getAttribute('aria-selected')).toBeNull();
		expect(completed.getAttribute('aria-selected')).toBeNull();
	});

	it('счётчик остаётся текстом подписи и входит в доступное имя', () => {
		const root = mount();
		renderPanel(root, state(), {}, { active: 2, completed: 5 });

		const active = root.querySelector('.task-matrix-tab[data-tab="active"]')!;
		const completed = root.querySelector('.task-matrix-tab[data-tab="completed"]')!;
		expect(active.textContent).toContain('· 2');
		expect(completed.textContent).toContain('· 5');
	});

	it('клик по вкладке вызывает onTab с её именем', () => {
		const root = mount();
		const onTab = vi.fn();
		renderPanel(root, state(), { onTab }, { active: 0, completed: 0 });

		(root.querySelector('.task-matrix-tab[data-tab="completed"]') as HTMLButtonElement).click();
		expect(onTab).toHaveBeenCalledWith('completed');
	});
});

describe('панель — кнопка «Сбросить» всегда на месте (P3-4)', () => {
	it('в автоматическом режиме присутствует и disabled', () => {
		const root = mount();
		renderPanel(root, state({ manualOrder: false }), { onResetOrder: vi.fn() });

		const reset = root.querySelector('.task-matrix-button-reset-order') as HTMLButtonElement;
		expect(reset).not.toBeNull();
		expect(reset.disabled).toBe(true);
		expect(reset.hasAttribute('disabled')).toBe(true);
		expect(reset.hasAttribute('data-auto-mode')).toBe(true);
	});

	it('в ручном режиме активна и вызывает onResetOrder', () => {
		const root = mount();
		const onResetOrder = vi.fn();
		renderPanel(root, state({ manualOrder: true }), { onResetOrder });

		const reset = root.querySelector('.task-matrix-button-reset-order') as HTMLButtonElement;
		expect(reset).not.toBeNull();
		expect(reset.disabled).toBe(false);
		expect(reset.hasAttribute('data-auto-mode')).toBe(false);
		reset.click();
		expect(onResetOrder).toHaveBeenCalledTimes(1);
	});
});

describe('панель — сегменты без изменений', () => {
	it('6 сегментов с aria-pressed в группах с aria-label', () => {
		const root = mount();
		renderPanel(root, state({ manualOrder: true }));

		const segments = root.querySelectorAll('.task-matrix-segment');
		expect(segments).toHaveLength(6);
		for (const segment of Array.from(segments)) {
			expect(segment.getAttribute('aria-pressed')).toMatch(/true|false/);
		}
		const groups = root.querySelectorAll('.task-matrix-segmented');
		expect(groups).toHaveLength(3);
		for (const group of Array.from(groups)) {
			expect(group.getAttribute('role')).toBe('group');
			expect(group.getAttribute('aria-label')).toBeTruthy();
		}
	});
});

describe('панель — граничные случаи (независимая проверка T026)', () => {
	it('кнопки вкладок: нет role/aria-selected/aria-controls/aria-label; имя — текст со счётчиком', () => {
		const root = mount();
		renderPanel(root, state(), {}, { active: 2, completed: 5 });

		const cases: Array<[string, string]> = [
			['active', 'Active · 2'],
			['completed', 'Completed · 5'],
		];
		for (const [tab, expectedText] of cases) {
			const button = root.querySelector(`.task-matrix-tab[data-tab="${tab}"]`)!;
			expect(button.tagName).toBe('BUTTON');
			expect(button.getAttribute('role')).toBeNull();
			expect(button.getAttribute('aria-selected')).toBeNull();
			expect(button.getAttribute('aria-controls')).toBeNull();
			expect(button.getAttribute('aria-label')).toBeNull();
			expect(button.textContent).toBe(expectedText);
		}
	});

	it('счётчик 0 показывается; без counts подпись — без числа', () => {
		const withZero = mount();
		renderPanel(withZero, state(), {}, { active: 0, completed: 0 });
		expect(withZero.querySelector('.task-matrix-tab[data-tab="active"]')!.textContent).toBe('Active · 0');

		const withoutCounts = mount();
		renderPanel(withoutCounts, state(), {});
		expect(withoutCounts.querySelector('.task-matrix-tab[data-tab="active"]')!.textContent).toBe('Active');
	});

	it('disabled «Сбросить» в авторежиме не вызывает onResetOrder при клике', () => {
		const root = mount();
		const onResetOrder = vi.fn();
		renderPanel(root, state({ manualOrder: false }), { onResetOrder });
		(root.querySelector('.task-matrix-button-reset-order') as HTMLButtonElement).click();
		expect(onResetOrder).not.toHaveBeenCalled();
	});

	it('позиция и набор элементов панели одинаковы в обоих режимах порядка', () => {
		for (const manualOrder of [false, true]) {
			const root = mount();
			const panel = renderPanel(root, state({ manualOrder }));
			const classes = Array.from(panel.children).map((el) => el.className);
			expect(classes).toEqual([
				'task-matrix-panel-toggle',
				'task-matrix-segmented',
				'task-matrix-segmented',
				'task-matrix-segmented',
				'task-matrix-button-reset-order',
				'task-matrix-tabs',
				'task-matrix-button-add',
			]);
			document.body.replaceChildren();
		}
	});
});

describe('панель — кнопка-иконка фильтра (сворачиваемые фильтры)', () => {
	it('по умолчанию свёрнута: aria-expanded="false", иконка filter, без класса expanded', () => {
		const root = mount();
		const panel = renderPanel(root, state());

		const toggle = panel.querySelector('.task-matrix-panel-toggle')!;
		expect(toggle.tagName).toBe('BUTTON');
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect(toggle.getAttribute('aria-label')).toBe('Filters');
		expect(toggle.querySelector('svg')?.getAttribute('data-icon')).toBe('filter');
		expect(panel.classList.contains('task-matrix-panel--expanded')).toBe(false);
	});

	it('развёрнутая панель помечена классом и aria-expanded="true"', () => {
		const root = mount();
		const panel = renderPanel(root, state(), {}, undefined, undefined, true);

		expect(panel.classList.contains('task-matrix-panel--expanded')).toBe(true);
		expect(panel.querySelector('.task-matrix-panel-toggle')?.getAttribute('aria-expanded')).toBe('true');
	});

	it('клик по кнопке вызывает onTogglePanel', () => {
		const root = mount();
		const onTogglePanel = vi.fn();
		renderPanel(root, state(), { onTogglePanel });

		(root.querySelector('.task-matrix-panel-toggle') as HTMLButtonElement).click();
		expect(onTogglePanel).toHaveBeenCalledTimes(1);
	});
});