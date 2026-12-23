import { describe, expect, it } from 'vitest';
import { renderDashboard } from '../../src/view/render.js';
import { initialViewState, type ViewState } from '../../src/view/state.js';
import { setLocale } from '../../src/i18n/index.js';
import type { Task } from '../../src/model/types.js';

setLocale('en');

const baseTask = (overrides: Partial<Task>): Task => ({
	id: 'note:Tasks/A.md',
	source: 'note',
	filePath: 'Tasks/A.md',
	title: 'A',
	displayTitle: 'A',
	domain: 'Work',
	listWeight: 0,
	status: 'todo',
	quadrant: 'q4',
	quadrantSource: 'auto',
	subtasks: { total: 0, done: 0 },
	order: 0,
	...overrides,
});

const q1Work = baseTask({
	id: 'note:Tasks/Work/Q1.md',
	filePath: 'Tasks/Work/Q1.md',
	displayTitle: 'Q1 task',
	domain: 'Work',
	quadrant: 'q1',
});
const q2Work = baseTask({
	id: 'note:Tasks/Work/Q2.md',
	filePath: 'Tasks/Work/Q2.md',
	displayTitle: 'Q2 task',
	domain: 'Work',
	quadrant: 'q2',
});
const q3Personal = baseTask({
	id: 'note:Tasks/Personal/Q3.md',
	filePath: 'Tasks/Personal/Q3.md',
	displayTitle: 'Q3 task',
	domain: 'Personal',
	quadrant: 'q3',
});
const q4Personal = baseTask({
	id: 'note:Tasks/Personal/Q4.md',
	filePath: 'Tasks/Personal/Q4.md',
	displayTitle: 'Q4 task',
	domain: 'Personal',
	quadrant: 'q4',
});
const doneWork = baseTask({
	id: 'note:Tasks/Work/Done.md',
	filePath: 'Tasks/Work/Done.md',
	displayTitle: 'Done task',
	domain: 'Work',
	quadrant: 'q1',
	status: 'done',
	completed: '2026-12-01',
});

const activeTasks = [q1Work, q2Work, q3Personal, q4Personal];
const allTasks = [...activeTasks, doneWork];

function stateOf(showQuadrants: boolean, groupByDomain: boolean, activeTab: 'active' | 'completed' = 'active'): ViewState {
	return initialViewState({ view: { showQuadrants, groupByDomain, activeTab, manualOrder: true } });
}

function render(state: ViewState, tasks: Task[] = allTasks, hasRoot = true): HTMLElement {
	const container = document.createElement('div');
	renderDashboard(container, { tasks, state, hasRoot });
	return container;
}

describe('dashboard — 4 режима (§7.8)', () => {
	it('матрица + домены: сетка, 4 квадранта, блоки доменов внутри', () => {
		const container = render(stateOf(true, true));
		expect(container.querySelector('.task-matrix-grid')).not.toBeNull();
		expect(container.querySelectorAll('.task-matrix-quadrant')).toHaveLength(4);
		// домен повторяется в каждом непустом квадранте (Work в Q1+Q2, Personal в Q3+Q4)
		expect(container.querySelectorAll('.task-matrix-domain-block').length).toBeGreaterThan(0);
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(4);
		// карточки лежат внутри блоков доменов, а не напрямую в квадранте
		const quadrant = container.querySelector('.task-matrix-quadrant--q1')!;
		const directCards = Array.from(quadrant.children).filter((c) =>
			c.classList.contains('task-matrix-card'),
		);
		expect(directCards).toHaveLength(0);
		expect(quadrant.querySelector('.task-matrix-domain-block')).not.toBeNull();
	});

	it('матрица без доменов: сетка, 4 квадранта, карточки напрямую', () => {
		const container = render(stateOf(true, false));
		expect(container.querySelector('.task-matrix-grid')).not.toBeNull();
		expect(container.querySelectorAll('.task-matrix-quadrant')).toHaveLength(4);
		expect(container.querySelectorAll('.task-matrix-domain-block')).toHaveLength(0);
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(4);
		const quadrant = container.querySelector('.task-matrix-quadrant--q1')!;
		expect(quadrant.querySelector('.task-matrix-card')).not.toBeNull();
	});

	it('список + домены: один список, блоки доменов', () => {
		const container = render(stateOf(false, true));
		expect(container.querySelector('.task-matrix-grid')).toBeNull();
		expect(container.querySelector('.task-matrix-list')).not.toBeNull();
		expect(container.querySelectorAll('.task-matrix-domain-block')).toHaveLength(2);
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(4);
	});

	it('список без доменов: один список, карточки напрямую', () => {
		const container = render(stateOf(false, false));
		expect(container.querySelector('.task-matrix-grid')).toBeNull();
		expect(container.querySelector('.task-matrix-list')).not.toBeNull();
		expect(container.querySelectorAll('.task-matrix-domain-block')).toHaveLength(0);
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(4);
	});

	it('вкладка "Завершённые": только done/canceled', () => {
		const container = render(stateOf(false, false, 'completed'));
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(1);
		expect(container.querySelector('.task-matrix-card')?.textContent).toContain('Done task');
	});

	it('пустое состояние когда нет задач', () => {
		const container = render(stateOf(false, false), []);
		expect(container.querySelector('.task-matrix-empty')).not.toBeNull();
		expect(container.querySelector('.task-matrix-card')).toBeNull();
	});

	it('задача без домена попадает в блок «inbox»', () => {
		const container = render(stateOf(false, true), [
			baseTask({ displayTitle: 'No domain', domain: 'inbox' }),
		]);
		expect(container.querySelectorAll('.task-matrix-domain-block')).toHaveLength(1);
		expect(container.querySelector('.task-matrix-domain-title')?.textContent).toBe('inbox');
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(1);
	});

	it('вкладка "Завершённые": показывает done и canceled', () => {
		const container = render(stateOf(false, false, 'completed'), [
			...allTasks,
			baseTask({ id: 'note:Tasks/Work/C.md', displayTitle: 'Canceled', status: 'canceled' }),
		]);
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(2);
		expect(container.querySelector('.task-matrix-empty')).toBeNull();
	});
});

describe('dashboard — панель и карточка', () => {
	it('панель: режим, группировка, 2 вкладки, кнопка «Новая задача»', () => {
		const container = render(stateOf(true, true));
		const panel = container.querySelector('.task-matrix-panel');
		expect(panel).not.toBeNull();
		expect(container.querySelectorAll('.task-matrix-segment')).toHaveLength(6);
		expect(container.querySelectorAll('.task-matrix-tab')).toHaveLength(2);
		const add = container.querySelector('.task-matrix-button-add');
		expect(add).not.toBeNull();
		expect(add?.textContent).toContain('New task');
		expect(add?.getAttribute('aria-label')).toBe('New task');
	});

	it('переключатели отражают состояние', () => {
		const container = render(stateOf(true, false));
		const activeSegments = Array.from(container.querySelectorAll('.task-matrix-segment--active'));
		expect(activeSegments.map((el) => el.textContent)).toEqual(['Matrix', 'Flat', 'Manual']);
		const pressed = container.querySelector('.task-matrix-segment[aria-pressed="true"]');
		expect(pressed?.textContent).toBe('Matrix');
	});

	it('карточка: чекбокс, название, метаданные, подзадачи, значки, источник, description в title', () => {
		const cardTask = baseTask({
			id: 'note:Tasks/Work/Card.md',
			filePath: 'Tasks/Work/Card.md',
			displayTitle: 'Card task',
			domain: 'Work',
			quadrant: 'q2',
			quadrantSource: 'manual',
			priority: 'high',
			due: '2026-12-20',
			effort: '1h',
			energy: 'high',
			subtasks: { total: 3, done: 1 },
			boost: 5,
			description: 'Описание задачи',
			linkPath: 'Tasks/Work/Linked.md',
		});
		const container = document.createElement('div');
		renderDashboard(container, { tasks: [cardTask], state: stateOf(false, false), hasRoot: true });
		const card = container.querySelector('.task-matrix-card')!;
		expect(card.getAttribute('data-quadrant')).toBe('q2');
		expect(card.querySelector('.task-matrix-checkbox')).not.toBeNull();
		expect(card.querySelector('.task-matrix-title')?.textContent).toBe('Card task');
		expect(card.querySelector('.task-matrix-title')?.getAttribute('href')).toBe('Tasks/Work/Linked.md');
		expect(card.querySelector('.task-matrix-title')?.getAttribute('title')).toBeNull();
		expect(card.querySelector('.task-matrix-title')?.getAttribute('aria-label')).toBe('Open: Card task');
		expect(card.querySelector('.task-matrix-chip--domain')?.textContent).toBe('Work');
		expect(
			card.querySelector('.task-matrix-chip--priority .task-matrix-chip-value')?.textContent,
		).toBe('High');
		expect(card.querySelector('.task-matrix-chip--due')?.textContent).toBe('2026-12-20');
		expect(card.querySelector('.task-matrix-chip--subtasks')?.textContent).toBe('1/3');
		expect(card.querySelector('.task-matrix-chip--manual')).not.toBeNull();
		expect(card.querySelector('.task-matrix-chip--boost')).not.toBeNull();
		expect(card.querySelector('[data-action="open-source"]')?.getAttribute('aria-label')).toBe('Source');
		expect(card.querySelector('[data-action="menu"]')).not.toBeNull();
	});

	it('карточка без подзадач: нет чипа прогресса', () => {
		const container = document.createElement('div');
		renderDashboard(container, { tasks: [baseTask({ displayTitle: 'No subs' })], state: stateOf(false, false), hasRoot: true });
		expect(container.querySelector('.task-matrix-chip--subtasks')).toBeNull();
	});

	it('карточка без буста: нет чипа буста и чипа ручного квадранта', () => {
		const container = document.createElement('div');
		renderDashboard(container, {
			tasks: [baseTask({ displayTitle: 'No boost', quadrantSource: 'auto' })],
			state: stateOf(false, false),
			hasRoot: true,
		});
		expect(container.querySelector('.task-matrix-chip--boost')).toBeNull();
		expect(container.querySelector('.task-matrix-chip--manual')).toBeNull();
	});

	it('пустое состояние без корня: подсказки про корневую папку', () => {
		const container = document.createElement('div');
		renderDashboard(container, { tasks: [], state: stateOf(false, false), hasRoot: false });
		expect(container.querySelector('.task-matrix-empty')?.textContent).toContain('Tasks root folder is not set');
		expect(container.querySelector('.task-matrix-empty')?.textContent).toContain('Set it in Settings → General.');
	});

	it('вкладка "Активные": todo и doing видны, done/canceled скрыты', () => {
		const tasks = [
			baseTask({ id: 'note:T1.md', displayTitle: 'Todo', status: 'todo' }),
			baseTask({ id: 'note:T2.md', displayTitle: 'Doing', status: 'doing' }),
			baseTask({ id: 'note:T3.md', displayTitle: 'Done', status: 'done' }),
			baseTask({ id: 'note:T4.md', displayTitle: 'Canceled', status: 'canceled' }),
		];
		const container = render(stateOf(false, false, 'active'), tasks);
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(2);
		expect(container.textContent).toContain('Todo');
		expect(container.textContent).toContain('Doing');
		expect(container.textContent).not.toContain('Done');
		expect(container.textContent).not.toContain('Canceled');
	});

	it('домен "inbox" отрисовывается в блоке домена', () => {
		const tasks = [baseTask({ id: 'note:Inbox/A.md', displayTitle: 'Inbox task', domain: 'inbox' })];
		const container = render(stateOf(false, true), tasks);
		expect(container.querySelector('.task-matrix-domain-block[data-domain="inbox"]')).not.toBeNull();
		expect(container.querySelector('.task-matrix-domain-title')?.textContent).toBe('inbox');
		expect(container.querySelectorAll('.task-matrix-card')).toHaveLength(1);
	});
});
