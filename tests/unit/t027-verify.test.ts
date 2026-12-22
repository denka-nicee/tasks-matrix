import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderTaskCard } from '../../src/ui/task-card.js';
import { renderDashboard } from '../../src/view/render.js';
import { initialViewState, type ViewState } from '../../src/view/state.js';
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

function stateOf(showQuadrants: boolean, groupByDomain: boolean): ViewState {
	return initialViewState({ view: { showQuadrants, groupByDomain, activeTab: 'active', manualOrder: true } });
}

/** Все карточки — listitem, их число равно числу карточек, пустых role=list нет. */
function expectAllListitems(container: HTMLElement, expected: number): void {
	const cards = Array.from(container.querySelectorAll('.task-matrix-card'));
	expect(cards).toHaveLength(expected);
	expect(container.querySelectorAll('[role="listitem"]')).toHaveLength(expected);
	for (const card of cards) {
		expect(card.getAttribute('role')).toBe('listitem');
		expect(card.closest('[role="list"]')).not.toBeNull();
	}
	for (const list of Array.from(container.querySelectorAll('[role="list"]'))) {
		expect(list.querySelector('[role="listitem"]')).not.toBeNull();
	}
}

afterEach(() => {
	document.body.replaceChildren();
});

describe('T027 verify: role=listitem (P2-4)', () => {
	it('прямой контейнер role=list (отключён от документа) -> listitem', () => {
		const list = document.createElement('div');
		list.setAttribute('role', 'list');
		const card = renderTaskCard(list, makeTask());
		expect(card.getAttribute('role')).toBe('listitem');
	});

	it('вложенный присоединённый контейнер внутри role=list -> listitem', () => {
		const root = mount();
		const list = document.createElement('div');
		list.setAttribute('role', 'list');
		const inner = document.createElement('div');
		list.appendChild(inner);
		root.appendChild(list);
		const card = renderTaskCard(inner, makeTask());
		expect(card.getAttribute('role')).toBe('listitem');
	});

	it('вне role=list -> role не ставится', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask());
		expect(card.getAttribute('role')).toBeNull();
	});

	it('режим «Список» через renderDashboard: все карточки — listitem внутри role=list', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: [makeTask({ id: 'note:Tasks/Work/A.md' }), makeTask({ id: 'note:Tasks/Work/B.md', filePath: 'Tasks/Work/B.md', displayTitle: 'B' })],
			state: stateOf(false, false),
			hasRoot: true,
		});
		expect(container.querySelector('.task-matrix-list[role="list"]')).not.toBeNull();
		expectAllListitems(container, 2);
	});

	it('режим «Список» + группировка по доменам: карточки в .task-matrix-domain-cards — listitem', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: [
				makeTask({ id: 'note:Tasks/Work/A.md' }),
				makeTask({ id: 'note:Tasks/Personal/B.md', filePath: 'Tasks/Personal/B.md', displayTitle: 'B', domain: 'Personal' }),
			],
			state: stateOf(false, true),
			hasRoot: true,
		});
		const list = container.querySelector('[role="list"]')!;
		expect(list).not.toBeNull();
		// Вложенные контейнеры доменов — тоже role=list (T027-1).
		expect(container.querySelectorAll('.task-matrix-domain-cards[role="list"]')).toHaveLength(2);
		const cards = Array.from(container.querySelectorAll('.task-matrix-domain-cards .task-matrix-card'));
		expect(cards.length).toBeGreaterThan(0);
		for (const card of cards) expect(list.contains(card)).toBe(true);
		expectAllListitems(container, 2);
	});

	it('режим «Матрица» без группировки: все карточки — listitem в контейнере квадранта role=list', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: [
				makeTask({ id: 'note:Tasks/Work/A.md' }),
				makeTask({ id: 'note:Tasks/Work/B.md', filePath: 'Tasks/Work/B.md', displayTitle: 'B', quadrant: 'q2' }),
			],
			state: stateOf(true, false),
			hasRoot: true,
		});
		expect(container.querySelectorAll('.task-matrix-quadrant-cards[role="list"]')).toHaveLength(2);
		expectAllListitems(container, 2);
	});

	it('режим «Матрица» + группировка по доменам: все карточки — listitem', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: [
				makeTask({ id: 'note:Tasks/Work/A.md' }),
				makeTask({ id: 'note:Tasks/Personal/B.md', filePath: 'Tasks/Personal/B.md', displayTitle: 'B', domain: 'Personal' }),
				makeTask({ id: 'note:Tasks/Work/C.md', filePath: 'Tasks/Work/C.md', displayTitle: 'C', quadrant: 'q2' }),
			],
			state: stateOf(true, true),
			hasRoot: true,
		});
		expect(container.querySelectorAll('.task-matrix-domain-cards[role="list"]').length).toBeGreaterThan(0);
		expectAllListitems(container, 3);
	});
});

describe('T027 verify: иконки setIcon (P3-3)', () => {
	it('обе кнопки: svg с правильным data-icon, нет ↗/⋯, aria-label и title сохранены', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask({ displayTitle: 'Card' }), { onMenu: vi.fn() });

		const source = card.querySelector('[data-action="open-source"]')!;
		expect(source.querySelector('svg')?.getAttribute('data-icon')).toBe('external-link');
		expect(source.getAttribute('aria-label')).toBe('Source');
		expect(source.getAttribute('title')).toBe('Source');
		expect(source.textContent).not.toContain('↗');

		const menu = card.querySelector('[data-action="menu"]')!;
		expect(menu.querySelector('svg')?.getAttribute('data-icon')).toBe('more-horizontal');
		expect(menu.getAttribute('aria-label')).toBe('Actions');
		expect(menu.getAttribute('title')).toBe('Actions');
		expect(menu.getAttribute('aria-haspopup')).toBe('menu');
		expect(menu.textContent).not.toContain('⋯');
	});
});

describe('T027 verify: полный заголовок (P2-10)', () => {
	it('без описания title ссылки = displayTitle', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask({ displayTitle: 'Only title' }));
		expect(card.querySelector('.task-matrix-title')?.getAttribute('title')).toBe('Only title');
	});

	it('с описанием title = displayTitle + "\\n" + description', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask({ displayTitle: 'T', description: 'D details' }));
		expect(card.querySelector('.task-matrix-title')?.getAttribute('title')).toBe('T\nD details');
	});

	it('пустое описание не добавляет вторую строку', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask({ displayTitle: 'T2', description: '' }));
		expect(card.querySelector('.task-matrix-title')?.getAttribute('title')).toBe('T2');
	});

	it('renderTaskCard не ставит title на саму карточку (loadDescription остаётся владельцем)', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask({ displayTitle: 'T3', description: 'D' }));
		expect(card.getAttribute('title')).toBeNull();
	});
});

describe('T027 verify: регрессии карточки', () => {
	it('чекбокс с aria-label, чипы и предупреждение о некорректных параметрах на месте', () => {
		const root = mount();
		const task = makeTask({ displayTitle: 'Card', priority: 'high' }) as Task & { _invalidParams?: string[] };
		task._invalidParams = ['bogus=1'];
		const card = renderTaskCard(root, task, {});
		expect(card.querySelector('.task-matrix-checkbox')?.getAttribute('aria-label')).toBe('Status: Card');
		expect(card.querySelector('.task-matrix-chip--domain')?.textContent).toContain('Work');
		expect(card.querySelector('.task-matrix-chip--priority')).not.toBeNull();
		expect(card.querySelector('.task-matrix-chip--warn')?.getAttribute('title')).toContain('bogus=1');
	});

	it('drag&drop: todo-карточка с onDropTask перетаскиваема', () => {
		const root = mount();
		const card = renderTaskCard(root, makeTask(), { onDropTask: vi.fn() });
		expect(card.draggable).toBe(true);
	});

	it('hover/focus по заголовку вызывает onHover(task, card)', () => {
		const root = mount();
		const onHover = vi.fn();
		const task = makeTask({ displayTitle: 'Hov' });
		const card = renderTaskCard(root, task, { onHover });
		const link = card.querySelector('.task-matrix-title')!;
		link.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
		expect(onHover).toHaveBeenCalledWith(task, card);
		link.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
		expect(onHover).toHaveBeenCalledTimes(2);
	});
});
