import { describe, expect, it } from 'vitest';
import {
	EMPTY_FILTER,
	countActiveFilters,
	filterTasks,
	hasActiveFilters,
	matchesFilter,
	matchesQuery,
	type FilterState,
} from '../src/view/filter.js';
import type { Task } from '../src/model/types.js';

function makeTask(overrides: Partial<Task> = {}): Task {
	return {
		id: 't1',
		source: 'list',
		filePath: 'tasks.md',
		title: 'Задача',
		displayTitle: 'Задача',
		domain: 'work',
		listWeight: 1,
		status: 'todo',
		quadrant: 'q1',
		quadrantSource: 'auto',
		subtasks: { total: 0, done: 0 },
		order: 0,
		...overrides,
	};
}

const DUE_NOW = new Date(2026, 11, 15); // 15.12.2026

describe('matchesQuery (§5.1)', () => {
	it('находит по слову из названия', () => {
		const task = makeTask({ displayTitle: 'Квартальный отчёт' });
		expect(matchesQuery(task, 'отчёт')).toBe(true);
	});

	it('ищет подстроку, а не слово целиком', () => {
		const task = makeTask({ displayTitle: 'Квартальный отчёт' });
		expect(matchesQuery(task, 'отчёт')).toBe(true);
		expect(matchesQuery(task, 'кварт')).toBe(true);
	});

	it('находит по слову из описания', () => {
		const task = makeTask({
			displayTitle: 'Задача',
			description: 'подготовить презентацию для клиента',
		});
		expect(matchesQuery(task, 'презентацию')).toBe(true);
	});

	it('регистр не влияет', () => {
		const task = makeTask({ displayTitle: 'Отчёт', description: 'Презентация' });
		expect(matchesQuery(task, 'ОТЧЁТ')).toBe(true);
		expect(matchesQuery(task, 'отчёт')).toBe(true);
	});

	it('ё/е взаимозаменяемы в обе стороны', () => {
		const task = makeTask({ displayTitle: 'чёткий план', description: '' });
		expect(matchesQuery(task, 'четкий')).toBe(true);
		const task2 = makeTask({ displayTitle: 'четкий план', description: '' });
		expect(matchesQuery(task2, 'чёткий')).toBe(true);
	});

	it('многословный запрос — каждое слово должно найтись (И)', () => {
		const task = makeTask({
			displayTitle: 'Отчёт',
			description: 'квартальный по продажам',
		});
		expect(matchesQuery(task, 'отчёт квартальный')).toBe(true);
		expect(matchesQuery(task, 'отчёт несуществующее')).toBe(false);
	});

	it('слова могут быть в разных полях', () => {
		const task = makeTask({
			displayTitle: 'Отчёт',
			description: 'квартальный по продажам',
		});
		expect(matchesQuery(task, 'отчёт продажам')).toBe(true);
	});

	it('пустой и whitespace-запрос совпадает со всем', () => {
		const task = makeTask({ displayTitle: 'Отчёт' });
		expect(matchesQuery(task, '')).toBe(true);
		expect(matchesQuery(task, '   ')).toBe(true);
	});

	it('задача без описания ищется по названию', () => {
		const task = makeTask({ displayTitle: 'Отчёт', description: undefined });
		expect(matchesQuery(task, 'отчёт')).toBe(true);
		expect(matchesQuery(task, 'квартальный')).toBe(false);
	});

	it('схлопывает множественные пробелы в запросе', () => {
		const task = makeTask({ displayTitle: 'Квартальный отчёт' });
		expect(matchesQuery(task, '  квартальный    отчёт  ')).toBe(true);
	});
});

describe('matchesFilter — приоритет/энергия/домен (§5.2.2)', () => {
	it('сравнение по id', () => {
		const task = makeTask({ priority: 'p1', energy: 'e2', domain: 'work' });
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: 'p1' })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: 'p2' })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: 'e2' })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: 'e1' })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, domain: 'work' })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, domain: 'home' })).toBe(false);
	});

	it('у задачи без приоритета/энергии фильтр не совпадает', () => {
		const task = makeTask({ priority: undefined, energy: undefined });
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: 'p1' })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: 'e1' })).toBe(false);
	});

	it('null — фильтр не активен', () => {
		const task = makeTask({ priority: 'p1' });
		expect(matchesFilter(task, EMPTY_FILTER)).toBe(true);
	});
});

describe('matchesFilter — срок (§5.2.3)', () => {
	const overdue = { ...EMPTY_FILTER, due: 'overdue' as const };
	const today = { ...EMPTY_FILTER, due: 'today' as const };
	const week = { ...EMPTY_FILTER, due: 'week' as const };
	const none = { ...EMPTY_FILTER, due: 'none' as const };

	it('overdue — дата раньше сегодня', () => {
		expect(matchesFilter(makeTask({ due: '2026-12-14' }), overdue, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-15' }), overdue, DUE_NOW)).toBe(false);
	});

	it('today — дата равна сегодня', () => {
		expect(matchesFilter(makeTask({ due: '2026-12-15' }), today, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-14' }), today, DUE_NOW)).toBe(false);
		expect(matchesFilter(makeTask({ due: '2026-12-16' }), today, DUE_NOW)).toBe(false);
	});

	it('week — от сегодня до +7 включительно', () => {
		expect(matchesFilter(makeTask({ due: '2026-12-15' }), week, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-22' }), week, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-23' }), week, DUE_NOW)).toBe(false);
		expect(matchesFilter(makeTask({ due: '2026-12-14' }), week, DUE_NOW)).toBe(false);
	});

	it('none — дата не указана', () => {
		expect(matchesFilter(makeTask({ due: undefined }), none, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-15' }), none, DUE_NOW)).toBe(false);
	});

	it('неразбираемое значение срока → none, не исчезает молча', () => {
		const broken = makeTask({ due: 'не-дата' });
		expect(matchesFilter(broken, none, DUE_NOW)).toBe(true);
		// остальные бакеты не отсекают неразбираемую дату по ошибке
		expect(matchesFilter(broken, overdue, DUE_NOW)).toBe(false);
		expect(matchesFilter(broken, today, DUE_NOW)).toBe(false);
		expect(matchesFilter(broken, week, DUE_NOW)).toBe(false);
	});
});

describe('matchesFilter — трудозатраты (§5.2.4)', () => {
	const short = { ...EMPTY_FILTER, effort: 'short' as const };
	const hour = { ...EMPTY_FILTER, effort: 'hour' as const };
	const halfDay = { ...EMPTY_FILTER, effort: 'half-day' as const };
	const long = { ...EMPTY_FILTER, effort: 'long' as const };
	const none = { ...EMPTY_FILTER, effort: 'none' as const };

	it('short ≤ 15 минут', () => {
		expect(matchesFilter(makeTask({ effort: '15m' }), short)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '5m' }), short)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '16m' }), short)).toBe(false);
	});

	it('hour ≤ 60 минут', () => {
		expect(matchesFilter(makeTask({ effort: '60m' }), hour)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '1h' }), hour)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '61m' }), hour)).toBe(false);
	});

	it('half-day ≤ 240 минут', () => {
		expect(matchesFilter(makeTask({ effort: '240m' }), halfDay)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '4h' }), halfDay)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '241m' }), halfDay)).toBe(false);
	});

	it('long > 240 минут', () => {
		expect(matchesFilter(makeTask({ effort: '241m' }), long)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '5h' }), long)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '240m' }), long)).toBe(false);
	});

	it('none — трудозатраты не указаны', () => {
		expect(matchesFilter(makeTask({ effort: undefined }), none)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '' }), none)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '15m' }), none)).toBe(false);
	});

	it('неразбираемое значение трудозатрат → none', () => {
		const broken = makeTask({ effort: 'скоро' });
		expect(matchesFilter(broken, none)).toBe(true);
		expect(matchesFilter(broken, short)).toBe(false);
		expect(matchesFilter(broken, hour)).toBe(false);
		expect(matchesFilter(broken, halfDay)).toBe(false);
		expect(matchesFilter(broken, long)).toBe(false);
	});
});

describe('фильтры и поиск комбинируются по «И» (§5.2.5)', () => {
	const filter: FilterState = {
		query: 'отчёт',
		priority: 'p1',
		domain: 'work',
		due: 'week',
		energy: 'e2',
		effort: 'hour',
	};

	it('все условия совпадают', () => {
		const task = makeTask({
			displayTitle: 'Квартальный отчёт',
			priority: 'p1',
			domain: 'work',
			due: '2026-12-20',
			energy: 'e2',
			effort: '30m',
		});
		expect(matchesFilter(task, filter, DUE_NOW)).toBe(true);
		expect(matchesQuery(task, filter.query)).toBe(true);
		expect(filterTasks([task], filter, DUE_NOW)).toHaveLength(1);
	});

	it('один несовпавший фильтр отсекает задачу', () => {
		const task = makeTask({
			displayTitle: 'Квартальный отчёт',
			priority: 'p9',
			domain: 'work',
			due: '2026-12-20',
			energy: 'e2',
			effort: '30m',
		});
		expect(matchesFilter(task, filter, DUE_NOW)).toBe(false);
	});
});

describe('hasActiveFilters / countActiveFilters (§4)', () => {
	it('EMPTY_FILTER не активен', () => {
		expect(hasActiveFilters(EMPTY_FILTER)).toBe(false);
		expect(countActiveFilters(EMPTY_FILTER)).toBe(0);
	});

	it('считает поиск и каждый заданный фильтр', () => {
		const filter: FilterState = {
			...EMPTY_FILTER,
			query: 'отчёт',
			priority: 'p1',
			due: 'week',
			effort: 'hour',
		};
		expect(hasActiveFilters(filter)).toBe(true);
		expect(countActiveFilters(filter)).toBe(4);
	});

	it('whitespace-запрос не считается условием', () => {
		expect(countActiveFilters({ ...EMPTY_FILTER, query: '   ' })).toBe(0);
	});

	it('нулевые значения (`null`) не считаются условием', () => {
		expect(
			countActiveFilters({
				...EMPTY_FILTER,
				priority: null,
				domain: null,
				due: null,
				energy: null,
				effort: null,
			}),
		).toBe(0);
	});
});

describe('filterTasks (§4, §5.2.5)', () => {
	it('не мутирует входной массив и сохраняет порядок', () => {
		const tasks = [
			makeTask({ id: 'a', displayTitle: 'отчёт' }),
			makeTask({ id: 'b', displayTitle: 'почта' }),
			makeTask({ id: 'c', displayTitle: 'квартальный отчёт' }),
		];
		const snapshot = tasks.slice();
		const result = filterTasks(tasks, { ...EMPTY_FILTER, query: 'отчёт' });
		expect(result.map((t) => t.id)).toEqual(['a', 'c']);
		expect(tasks).toEqual(snapshot);
	});

	it('пустой фильтр возвращает копию всех задач', () => {
		const tasks = [makeTask({ id: 'a' }), makeTask({ id: 'b' })];
		expect(filterTasks(tasks, EMPTY_FILTER)).toHaveLength(2);
		expect(tasks).toHaveLength(2);
	});
});