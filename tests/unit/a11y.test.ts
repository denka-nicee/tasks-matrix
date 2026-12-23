import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
	bindEscapeClose,
	bindLongPress,
	bindOutsideClose,
	focusFirst,
	isInteractiveTarget,
	makeKeyboardActivatable,
	setIconButtonA11y,
	TOUCH_TARGET_PX,
} from '../../src/ui/a11y.js';
import { renderTaskCard } from '../../src/ui/task-card.js';
import { renderPanel } from '../../src/ui/panel.js';
import { renderTaskMenu } from '../../src/ui/task-menu.js';
import { initialViewState } from '../../src/view/state.js';
import { setLocale } from '../../src/i18n/index.js';
import type { Task } from '../../src/model/types.js';

setLocale('en');

function makeTask(overrides: Partial<Task> = {}): Task {
	return {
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
		...overrides,
	};
}

function mount(): HTMLElement {
	const root = document.createElement('div');
	document.body.appendChild(root);
	return root;
}

/** jsdom не заполняет `pointerType` у MouseEvent — задаём явно. */
function pointerEvent(
	type: string,
	init: { pointerType: string; clientX?: number; clientY?: number },
): MouseEvent {
	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		clientX: init.clientX ?? 0,
		clientY: init.clientY ?? 0,
	});
	Object.defineProperty(event, 'pointerType', { value: init.pointerType });
	return event;
}

afterEach(() => {
	vi.useRealTimers();
	document.body.replaceChildren();
});

describe('a11y helpers', () => {
	it('setIconButtonA11y ставит aria-label/title и состояния', () => {
		const el = document.createElement('button');
		setIconButtonA11y(el, 'Actions', {
			pressed: true,
			expanded: false,
			controls: 'panel-1',
			hasPopup: 'menu',
		});
		expect(el.getAttribute('aria-label')).toBe('Actions');
		expect(el.getAttribute('title')).toBe('Actions');
		expect(el.getAttribute('aria-pressed')).toBe('true');
		expect(el.getAttribute('aria-expanded')).toBe('false');
		expect(el.getAttribute('aria-controls')).toBe('panel-1');
		expect(el.getAttribute('aria-haspopup')).toBe('menu');
	});

	it('makeKeyboardActivatable: Enter/Space активируют, другие клавиши — нет', () => {
		const el = document.createElement('div');
		const onActivate = vi.fn();
		makeKeyboardActivatable(el, onActivate);
		expect(el.getAttribute('tabindex')).toBe('0');

		el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
		expect(onActivate).not.toHaveBeenCalled();

		el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
		el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
		expect(onActivate).toHaveBeenCalledTimes(2);
	});

	it('bindEscapeClose вызывает закрытие по Escape и отписывается', () => {
		const el = document.createElement('div');
		const onClose = vi.fn();
		const unbind = bindEscapeClose(el, onClose);

		el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(onClose).toHaveBeenCalledTimes(1);

		unbind();
		el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('bindOutsideClose: клик вне закрывает, внутри — нет', () => {
		const inside = document.createElement('div');
		const outside = document.createElement('div');
		document.body.append(inside, outside);
		const onClose = vi.fn();
		const unbind = bindOutsideClose(inside, onClose);

		inside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(onClose).not.toHaveBeenCalled();

		outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(onClose).toHaveBeenCalledTimes(1);

		unbind();
		outside.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it('bindLongPress: срабатывает через 500 мс на touch и отменяется при движении', () => {
		vi.useFakeTimers();
		const el = document.createElement('div');
		const onLongPress = vi.fn();
		const unbind = bindLongPress(el, onLongPress, 500);

		el.dispatchEvent(pointerEvent('pointerdown', { pointerType: 'mouse' }));
		vi.advanceTimersByTime(600);
		expect(onLongPress).not.toHaveBeenCalled();

		el.dispatchEvent(pointerEvent('pointerdown', { pointerType: 'touch', clientX: 10, clientY: 10 }));
		vi.advanceTimersByTime(400);
		expect(onLongPress).not.toHaveBeenCalled();
		vi.advanceTimersByTime(200);
		expect(onLongPress).toHaveBeenCalledTimes(1);
		el.dispatchEvent(pointerEvent('pointerup', { pointerType: 'touch' }));

		el.dispatchEvent(pointerEvent('pointerdown', { pointerType: 'touch', clientX: 10, clientY: 10 }));
		el.dispatchEvent(pointerEvent('pointermove', { pointerType: 'touch', clientX: 40, clientY: 40 }));
		vi.advanceTimersByTime(600);
		expect(onLongPress).toHaveBeenCalledTimes(1);

		unbind();
		el.dispatchEvent(pointerEvent('pointerdown', { pointerType: 'touch', clientX: 10, clientY: 10 }));
		vi.advanceTimersByTime(600);
		expect(onLongPress).toHaveBeenCalledTimes(1);
	});

	it('focusFirst фокусирует первую кнопку', () => {
		const container = document.createElement('div');
		const first = document.createElement('button');
		const second = document.createElement('button');
		container.append(first, second);
		document.body.appendChild(container);

		focusFirst(container);
		expect(document.activeElement).toBe(first);
	});

	it('isInteractiveTarget отличает управляющие элементы от карточки', () => {
		const card = document.createElement('div');
		const button = document.createElement('button');
		card.appendChild(button);
		expect(isInteractiveTarget(button)).toBe(true);
		expect(isInteractiveTarget(card)).toBe(false);
	});

	it('тач-таргет не меньше 44 px', () => {
		expect(TOUCH_TARGET_PX).toBe(44);
	});
});

describe('карточка — действия и aria (§7.8, FR-14, NFR-7)', () => {
	it('кнопки карточки имеют aria-label, меню — aria-haspopup', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask({ displayTitle: 'Card' }), {
			onMenu: vi.fn(),
		});

		const menuButton = card.querySelector('[data-action="menu"]')!;
		expect(menuButton.getAttribute('aria-label')).toBe('Actions');
		expect(menuButton.getAttribute('aria-haspopup')).toBe('menu');

		const sourceButton = card.querySelector('[data-action="open-source"]')!;
		expect(sourceButton.getAttribute('aria-label')).toBe('Source');

		expect(card.querySelector('.task-matrix-checkbox')?.getAttribute('aria-label')).toBe('Status: Card');
		expect(card.querySelector('.task-matrix-title')?.getAttribute('aria-label')).toBe('Open: Card');
	});

	it('иконки кнопок — SVG через setIcon, без текстовых символов; заголовок — aria-label без title-описания', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask({ displayTitle: 'Long title', description: 'Details' }), {
			onMenu: vi.fn(),
		});

		for (const selector of ['[data-action="open-source"]', '[data-action="menu"]']) {
			const button = card.querySelector(selector)!;
			expect(button.querySelector('svg')).not.toBeNull();
			expect(button.textContent).not.toContain('↗');
			expect(button.textContent).not.toContain('⋯');
		}
		expect(card.querySelector('[data-action="open-source"] svg')?.getAttribute('data-icon')).toBe('external-link');
		expect(card.querySelector('[data-action="menu"] svg')?.getAttribute('data-icon')).toBe('more-horizontal');

		expect(card.querySelector('.task-matrix-title')?.getAttribute('title')).toBeNull();
		expect(card.querySelector('.task-matrix-title')?.getAttribute('aria-label')).toBe('Open: Long title');
	});

	it('role="listitem" — только внутри role="list"', () => {
		const plain = mount();
		const outside = renderTaskCard(plain, makeTask());
		expect(outside.getAttribute('role')).toBeNull();

		const listRoot = mount();
		const list = document.createElement('div');
		list.setAttribute('role', 'list');
		listRoot.appendChild(list);
		const inside = renderTaskCard(list, makeTask());
		expect(inside.getAttribute('role')).toBe('listitem');
	});

	it('без обработчика меню кнопка меню отключена', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask());
		const menuButton = card.querySelector('[data-action="menu"]') as HTMLButtonElement;
		expect(menuButton.disabled).toBe(true);
	});

	it('кнопка меню, правый клик и long-press открывают меню', () => {
		vi.useFakeTimers();
		const root = mount();
		const onMenu = vi.fn();
		const card = renderTaskCard(root, makeTask(), { onMenu });

		(card.querySelector('[data-action="menu"]') as HTMLButtonElement).click();
		expect(onMenu).toHaveBeenCalledTimes(1);
		expect(onMenu.mock.calls[0]?.[1]).toBeInstanceOf(HTMLElement);

		card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		expect(onMenu).toHaveBeenCalledTimes(2);

		card.dispatchEvent(pointerEvent('pointerdown', { pointerType: 'touch', clientX: 5, clientY: 5 }));
		vi.advanceTimersByTime(600);
		expect(onMenu).toHaveBeenCalledTimes(3);
	});
});

describe('меню задач — клавиатура (§7.8, FR-14)', () => {
	it('все пункты меню — кнопки с текстом, доступные с клавиатуры', () => {
		const root = mount();
		const menu = renderTaskMenu(root, makeTask(), [{ id: 'high', score: 20, label: 'High' }], {});

		const buttons = Array.from(menu.querySelectorAll('button'));
		expect(buttons.length).toBeGreaterThan(5);
		for (const button of buttons) {
			expect(button.getAttribute('type')).toBe('button');
			expect((button.textContent ?? '').trim().length).toBeGreaterThan(0);
		}

		const first = buttons[0]!;
		const onClose = vi.fn();
		bindEscapeClose(menu, onClose);
		focusFirst(menu);
		expect(document.activeElement).toBe(first);
	});
});

describe('панель — aria (§7.8, NFR-7)', () => {
	it('сегменты и вкладки aria-pressed, «Новая задача» с aria-label', () => {
		const root = mount();
		renderPanel(root, initialViewState({ view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: true } }));

		const active = root.querySelector('.task-matrix-tab[data-tab="active"]')!;
		const completed = root.querySelector('.task-matrix-tab[data-tab="completed"]')!;
		expect(active.getAttribute('aria-pressed')).toBe('true');
		expect(completed.getAttribute('aria-pressed')).toBe('false');
		expect(active.getAttribute('role')).toBeNull();

		const segments = root.querySelectorAll('.task-matrix-segment');
		expect(segments).toHaveLength(6);
		for (const segment of Array.from(segments)) {
			expect(segment.getAttribute('aria-pressed')).toMatch(/true|false/);
		}

		const add = root.querySelector('.task-matrix-button-add')!;
		expect(add.getAttribute('aria-label')).toBe('New task');
	});
});

describe('styles.css — мобильная раскладка (§7.8, NFR-7)', () => {
	const cssPath = join(process.cwd(), 'styles.css');
	const css = existsSync(cssPath) ? readFileSync(cssPath, 'utf8') : '';

	it('узкий вид: container-запрос даёт одну колонку, медиазапрос остаётся для body-элементов', () => {
		expect(css).toContain('@media (max-width: 719px)');
		expect(css).toMatch(/@container task-matrix-view \(max-width: 899px\)[\s\S]*\.task-matrix-grid\s*\{\s*grid-template-columns:\s*1fr;/);
	});

	it('иконки карточки: 32 px на десктопе и 44 px на телефоне', () => {
		expect(css).toMatch(/\.task-matrix-icon-button\s*\{[^}]*width:\s*32px;/);
		expect(css).toMatch(/@container task-matrix-view \(max-width: 899px\)[\s\S]*\.task-matrix-icon-button\s*\{[^}]*min-width:\s*44px;/);
		expect(css).toMatch(/\.task-matrix-menu-item\s*\{[^}]*min-height:\s*32px;/);
	});

	it('стили только на классы task-matrix-* (нет голых селекторов вида .card)', () => {
		expect(css).not.toMatch(/^\s*\.(card|menu|panel|grid|quadrant)\s*\{/m);
	});
});
