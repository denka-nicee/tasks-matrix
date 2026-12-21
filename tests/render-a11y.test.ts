import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { renderDashboard } from '../src/view/render.js';
import { initialViewState, type ViewState } from '../src/view/state.js';
import { setLocale } from '../src/i18n/index.js';
import type { Task } from '../src/model/types.js';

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

function stateOf(showQuadrants: boolean, groupByDomain: boolean): ViewState {
	return initialViewState({
		view: { showQuadrants, groupByDomain, activeTab: 'active', manualOrder: true },
	});
}

const tasks: Task[] = [
	makeTask({ id: 'note:Tasks/Work/A.md', displayTitle: 'A' }),
	makeTask({
		id: 'note:Tasks/Work/B.md',
		filePath: 'Tasks/Work/B.md',
		displayTitle: 'B',
		quadrant: 'q2',
	}),
	makeTask({
		id: 'note:Tasks/Personal/C.md',
		filePath: 'Tasks/Personal/C.md',
		displayTitle: 'C',
		domain: 'Personal',
		quadrant: 'q2',
	}),
];

function render(state: ViewState, list: Task[] = tasks): HTMLElement {
	const container = document.createElement('div');
	document.body.appendChild(container);
	renderDashboard(container, { tasks: list, state, hasRoot: true });
	return container;
}

/** listitem = числу карточек; role="list" без listitem не встречается. */
function expectListSemantics(container: HTMLElement, expected: number): void {
	const cards = Array.from(container.querySelectorAll('.task-matrix-card'));
	expect(cards).toHaveLength(expected);
	expect(container.querySelectorAll('[role="listitem"]')).toHaveLength(expected);
	for (const card of cards) {
		expect(card.getAttribute('role')).toBe('listitem');
		expect(card.closest('[role="list"]')).not.toBeNull();
	}
	const lists = Array.from(container.querySelectorAll('[role="list"]'));
	expect(lists.length).toBeGreaterThan(0);
	for (const list of lists) {
		expect(list.querySelector('[role="listitem"]')).not.toBeNull();
	}
}

beforeEach(() => {
	setLocale('en');
});

afterEach(() => {
	document.body.replaceChildren();
});

describe('T029: список — list/listitem в обоих режимах (P2-4)', () => {
	it('«Матрица» без группировки: listitem = числу карточек', () => {
		const container = render(stateOf(true, false));
		expect(container.querySelectorAll('.task-matrix-quadrant-cards[role="list"]')).toHaveLength(2);
		expectListSemantics(container, 3);
	});

	it('«Матрица» с группировкой по доменам: listitem = числу карточек', () => {
		const container = render(stateOf(true, true));
		expect(container.querySelectorAll('.task-matrix-domain-cards[role="list"]').length).toBeGreaterThan(0);
		expectListSemantics(container, 3);
	});

	it('«Список» без группировки: listitem = числу карточек', () => {
		const container = render(stateOf(false, false));
		expect(container.querySelector('.task-matrix-list[role="list"]')).not.toBeNull();
		expectListSemantics(container, 3);
	});

	it('«Список» с группировкой по доменам: listitem = числу карточек', () => {
		const container = render(stateOf(false, true));
		expect(container.querySelector('.task-matrix-list[role="list"]')).not.toBeNull();
		expectListSemantics(container, 3);
	});

	it('пустые квадранты не порождают role="list" без listitem', () => {
		const container = render(stateOf(true, false), [
			makeTask({ displayTitle: 'Only Q1' }),
		]);
		expectListSemantics(container, 1);
	});
});

describe('T029: квадранты — группа с именем и счётчик с контекстом (P3-8, P2-11)', () => {
	it('у каждой группы квадранта aria-labelledby указывает на существующий заголовок', () => {
		const container = render(stateOf(true, false));

		const groups = Array.from(container.querySelectorAll('[role="group"][data-quadrant]'));
		expect(groups).toHaveLength(4);
		for (const group of groups) {
			const labelledBy = group.getAttribute('aria-labelledby');
			expect(labelledBy).toBeTruthy();
			const heading = document.getElementById(labelledBy!);
			expect(heading).not.toBeNull();
			expect(group.contains(heading)).toBe(true);
			expect(heading!.tagName).toBe('H2');
			expect((heading!.textContent ?? '').trim().length).toBeGreaterThan(0);
		}
	});

	it('счётчик квадранта объявляется с контекстом: «<название>: <число>»', () => {
		const container = render(stateOf(true, false));

		const q2 = container.querySelector('.task-matrix-quadrant--q2')!;
		const count = q2.querySelector('.task-matrix-quadrant-count')!;
		expect(count.textContent).toBe('2');
		expect(count.getAttribute('aria-label')).toBe('Schedule: 2');

		const q1 = container.querySelector('.task-matrix-quadrant--q1')!;
		expect(q1.querySelector('.task-matrix-quadrant-count')!.getAttribute('aria-label')).toBe(
			'Do now: 1',
		);

		// Пустой квадрант: счётчик тоже с доступным именем.
		const q4 = container.querySelector('.task-matrix-quadrant--q4')!;
		expect(q4.querySelector('.task-matrix-quadrant-count')!.getAttribute('aria-label')).toBe(
			'Eliminate: 0',
		);
	});
});

describe('T029: режим «Список» — доступное имя и скрытый заголовок (P3-7)', () => {
	it('контейнер списка имеет aria-label, есть скрытый h2', () => {
		const container = render(stateOf(false, false));

		const list = container.querySelector('.task-matrix-list[role="list"]')!;
		expect(list.getAttribute('aria-label')).toBeTruthy();

		const heading = container.querySelector('h2.task-matrix-visually-hidden')!;
		expect(heading).not.toBeNull();
		expect((heading.textContent ?? '').trim().length).toBeGreaterThan(0);
		expect(heading.textContent?.trim()).toBe(list.getAttribute('aria-label'));
	});

	it('в режиме «Матрица» скрытого заголовка списка нет', () => {
		const container = render(stateOf(true, false));
		expect(container.querySelector('h2.task-matrix-visually-hidden')).toBeNull();
	});
});

describe('T029: пустое состояние — кнопка подписана текстом (P3-9)', () => {
	it('кнопка добавления задачи: текст и aria-label «New task», а не «+»', () => {
		const container = render(stateOf(false, false), []);

		const button = container.querySelector(
			'.task-matrix-empty .task-matrix-button-add',
		)! as HTMLButtonElement;
		expect(button).not.toBeNull();
		expect(button.textContent?.trim()).toBe('New task');
		expect(button.textContent?.trim()).not.toBe('+');
		expect(button.getAttribute('aria-label')).toBe('New task');
	});

	it('кнопка пустого состояния всё ещё вызывает создание задачи', () => {
		const container = document.createElement('div');
		document.body.appendChild(container);
		let added = 0;
		renderDashboard(container, {
			tasks: [],
			state: stateOf(false, false),
			hasRoot: true,
			panelActions: {
				onAdd: () => {
					added += 1;
				},
			},
		});
		(container.querySelector('.task-matrix-empty .task-matrix-button-add')! as HTMLButtonElement).click();
		expect(added).toBe(1);
	});
});
