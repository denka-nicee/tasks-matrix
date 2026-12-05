import { describe, expect, it } from 'vitest';
import { sortActive, sortCompleted, splitActiveCompleted, type ScoreOf } from '../../src/core/sort.js';
import type { Task } from '../../src/model/types.js';

const baseTask = (overrides: Partial<Task>): Task => ({
	id: 'note:Tasks/Work/A.md',
	source: 'note',
	filePath: 'Tasks/Work/A.md',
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

type ScoredTask = Task & { __score?: number };

const withScore = (score: number, overrides: Partial<Task> = {}): ScoredTask => {
	const t = baseTask(overrides);
	(t as unknown as { __score?: number }).__score = score;
	return t as unknown as ScoredTask;
};

const scoreOf: ScoreOf = (t) => (t as unknown as ScoredTask).__score ?? 0;

describe('sort — активные (§7.7)', () => {
	it('score убыв.', () => {
		const tasks = [withScore(10, { displayTitle: '10' }), withScore(30, { displayTitle: '30' }), withScore(20, { displayTitle: '20' })];
		expect(sortActive(tasks, 'en', scoreOf).map((t) => t.displayTitle)).toEqual([
			'30',
			'20',
			'10',
		]);
	});

	it('при равенстве score — due возраст., без срока — в конце', () => {
		const tasks = [
			withScore(10, { due: '2026-12-20', displayTitle: 'later' }),
			withScore(10, { due: undefined, displayTitle: 'nodue' }),
			withScore(10, { due: '2026-12-10', displayTitle: 'early' }),
		];
		const sorted = sortActive(tasks, 'en', scoreOf);
		expect(sorted.map((t) => t.displayTitle)).toEqual(['early', 'later', 'nodue']);
	});

	it('при равенстве score и due — order возраст.', () => {
		const tasks = [
			withScore(10, { order: 2, displayTitle: 'third' }),
			withScore(10, { order: 0, displayTitle: 'first' }),
			withScore(10, { order: 1, displayTitle: 'second' }),
		];
		expect(sortActive(tasks, 'en', scoreOf).map((t) => t.displayTitle)).toEqual([
			'first',
			'second',
			'third',
		]);
	});

	it('заглушка по title — localeCompare (en)', () => {
		const tasks = [
			withScore(10, { displayTitle: 'Beta' }),
			withScore(10, { displayTitle: 'Alpha' }),
		];
		expect(sortActive(tasks, 'en', scoreOf).map((t) => t.displayTitle)).toEqual([
			'Alpha',
			'Beta',
		]);
	});

	it('не мутирует исходный массив', () => {
		const tasks = [withScore(10), withScore(20)];
		sortActive(tasks, 'en', scoreOf);
		expect(tasks.map((t) => (t as unknown as ScoredTask).__score)).toEqual([10, 20]);
	});
});

describe('sort — завершённые (§7.7)', () => {
	const scoreOf: ScoreOf = () => 0;

	it('completed убыв. (свежие сверху), без даты — в конце, затем title', () => {
		const tasks = [
			baseTask({ status: 'done', completed: '2026-12-10', displayTitle: 'old' }),
			baseTask({ status: 'canceled', completed: undefined, displayTitle: 'nodate' }),
			baseTask({ status: 'done', completed: '2026-12-15', displayTitle: 'fresh' }),
			baseTask({ status: 'done', completed: '2026-12-15', displayTitle: 'alpha' }),
		];
		const sorted = sortCompleted(tasks, 'en');
		expect(sorted.map((t) => t.displayTitle)).toEqual(['alpha', 'fresh', 'old', 'nodate']);
	});
});

describe('sort — splitActiveCompleted', () => {
	it('done/canceled → completed, остальные → active, порядок сохраняется', () => {
		const tasks = [
			baseTask({ status: 'todo', title: 'a' }),
			baseTask({ status: 'done', title: 'b' }),
			baseTask({ status: 'doing', title: 'c' }),
			baseTask({ status: 'canceled', title: 'd' }),
		];
		const { active, completed } = splitActiveCompleted(tasks);
		expect(active.map((t) => t.title)).toEqual(['a', 'c']);
		expect(completed.map((t) => t.title)).toEqual(['b', 'd']);
	});
});

describe('sort — завершённые: сравнение с T008 (§7.7)', () => {
	it('сортировка completed убыв. совпадает с T008: свежие сверху, без даты — в конце, затем title', () => {
		// Ожидаемое поведение §7.7 (T008): completed↓, без даты в конец, затем displayTitle.
		const tasks = [
			baseTask({ status: 'done', completed: '2026-12-05', displayTitle: 'Zebra' }),
			baseTask({ status: 'canceled', completed: undefined, displayTitle: 'Alpha' }),
			baseTask({ status: 'done', completed: '2026-12-05', displayTitle: 'alpha' }),
			baseTask({ status: 'done', completed: '2026-12-01', displayTitle: 'Beta' }),
		];
		const sorted = sortCompleted(tasks, 'en');
		expect(sorted.map((t) => t.displayTitle)).toEqual([
			'alpha',
			'Zebra',
			'Beta',
			'Alpha',
		]);
	});

	it('не мутирует исходный массив', () => {
		const tasks = [
			baseTask({ status: 'done', completed: '2026-12-10', displayTitle: 'old' }),
			baseTask({ status: 'done', completed: '2026-12-15', displayTitle: 'fresh' }),
		];
		const before = tasks.map((t) => t.completed);
		sortCompleted(tasks, 'en');
		expect(tasks.map((t) => t.completed)).toEqual(before);
	});
});
