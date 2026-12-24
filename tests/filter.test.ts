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
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: ['p1'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: ['p2'] })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: ['e2'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: ['e1'] })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, domain: ['work'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, domain: ['home'] })).toBe(false);
	});

	it('у задачи без приоритета/энергии фильтр не совпадает', () => {
		const task = makeTask({ priority: undefined, energy: undefined });
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: ['p1'] })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: ['e1'] })).toBe(false);
	});

	it('OR внутри поля: задача проходит по любому выбранному значению', () => {
		const task = makeTask({ priority: 'p2', energy: 'e1', domain: 'home' });
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: ['p1', 'p2'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, priority: ['p1', 'p3'] })).toBe(false);
		expect(matchesFilter(task, { ...EMPTY_FILTER, energy: ['e1', 'e2'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, domain: ['work', 'home'] })).toBe(true);
		expect(matchesFilter(task, { ...EMPTY_FILTER, domain: ['work'] })).toBe(false);
	});

	it('AND между полями: должны совпасть все выбранные поля', () => {
		const task = makeTask({ priority: 'p1', energy: 'e2', domain: 'work' });
		expect(
			matchesFilter(task, { ...EMPTY_FILTER, priority: ['p1'], energy: ['e1', 'e2'] }),
		).toBe(true);
		expect(
			matchesFilter(task, { ...EMPTY_FILTER, priority: ['p1'], energy: ['e1'] }),
		).toBe(false);
	});

	it('пустой массив — фильтр не активен', () => {
		const task = makeTask({ priority: 'p1' });
		expect(matchesFilter(task, EMPTY_FILTER)).toBe(true);
	});
});

describe('matchesFilter — срок: диапазон дат (§5.8 п. 4)', () => {
	const range = { ...EMPTY_FILTER, dueFrom: '2026-12-15', dueTo: '2026-12-20' };

	it('от и до включительно', () => {
		expect(matchesFilter(makeTask({ due: '2026-12-15' }), range, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-18' }), range, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-20' }), range, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-14' }), range, DUE_NOW)).toBe(false);
		expect(matchesFilter(makeTask({ due: '2026-12-21' }), range, DUE_NOW)).toBe(false);
	});

	it('только нижняя граница / только верхняя', () => {
		const fromOnly = { ...EMPTY_FILTER, dueFrom: '2026-12-15' };
		expect(matchesFilter(makeTask({ due: '2026-12-15' }), fromOnly, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2027-01-10' }), fromOnly, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2026-12-14' }), fromOnly, DUE_NOW)).toBe(false);

		const toOnly = { ...EMPTY_FILTER, dueTo: '2026-12-31' };
		expect(matchesFilter(makeTask({ due: '2026-01-01' }), toOnly, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '2027-01-01' }), toOnly, DUE_NOW)).toBe(false);
	});

	it('задача без даты или с не-ISO датой не проходит активный диапазон', () => {
		expect(matchesFilter(makeTask({ due: undefined }), range, DUE_NOW)).toBe(false);
		expect(matchesFilter(makeTask({ due: 'не-дата' }), range, DUE_NOW)).toBe(false);
	});

	it('понимает срок в формате DD.MM.YYYY', () => {
		expect(matchesFilter(makeTask({ due: '20.12.2026' }), range, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '15.12.2026' }), range, DUE_NOW)).toBe(true);
		expect(matchesFilter(makeTask({ due: '14.12.2026' }), range, DUE_NOW)).toBe(false);
		expect(matchesFilter(makeTask({ due: '21.12.2026' }), range, DUE_NOW)).toBe(false);
	});

	it('пустые границы — фильтр не активен', () => {
		expect(matchesFilter(makeTask({ due: undefined }), EMPTY_FILTER, DUE_NOW)).toBe(true);
	});
});

describe('matchesFilter — трудозатраты: диапазон «от/до» (§5.8 п. 5)', () => {
	const range = { ...EMPTY_FILTER, effortMin: '30m', effortMax: '1h' };

	it('свободный формат границ и включительность', () => {
		expect(matchesFilter(makeTask({ effort: '30m' }), range)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '45m' }), range)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '1h' }), range)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '29m' }), range)).toBe(false);
		expect(matchesFilter(makeTask({ effort: '1h 1m' }), range)).toBe(false);
	});

	it('одна граница; часы и число минут', () => {
		const min = { ...EMPTY_FILTER, effortMin: '1h' };
		expect(matchesFilter(makeTask({ effort: '90' }), min)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '30m' }), min)).toBe(false);

		const max = { ...EMPTY_FILTER, effortMax: '15' };
		expect(matchesFilter(makeTask({ effort: '15m' }), max)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '16m' }), max)).toBe(false);
	});

	it('задача без распознанных трудозатрат не проходит активный диапазон', () => {
		const min = { ...EMPTY_FILTER, effortMin: '10m' };
		expect(matchesFilter(makeTask({ effort: undefined }), min)).toBe(false);
		expect(matchesFilter(makeTask({ effort: '' }), min)).toBe(false);
		expect(matchesFilter(makeTask({ effort: 'скоро' }), min)).toBe(false);
	});

	it('нечисловая граница игнорируется (не применяется и не считается активной)', () => {
		const bogus = { ...EMPTY_FILTER, effortMin: 'abc' };
		expect(matchesFilter(makeTask({ effort: undefined }), bogus)).toBe(true);
		expect(matchesFilter(makeTask({ effort: '15m' }), bogus)).toBe(true);
		expect(countActiveFilters(bogus)).toBe(0);
		expect(hasActiveFilters(bogus)).toBe(false);
	});
});

describe('фильтры и поиск комбинируются по «И» (§5.2.5)', () => {
	const filter: FilterState = {
		...EMPTY_FILTER,
		query: 'отчёт',
		priority: ['p1'],
		domain: ['work'],
		dueFrom: '2026-12-15',
		dueTo: '2026-12-31',
		energy: ['e2'],
		effortMin: '15m',
		effortMax: '1h',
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
			priority: ['p1'],
			dueFrom: '2026-12-15',
			effortMin: '15m',
		};
		expect(hasActiveFilters(filter)).toBe(true);
		expect(countActiveFilters(filter)).toBe(4);
	});

	it('несколько значений в одном мультивыборе — одно условие (§5.15 п. 4)', () => {
		const filter: FilterState = {
			...EMPTY_FILTER,
			priority: ['high', 'low'],
			domain: ['work', 'home'],
			energy: ['e1', 'e2', 'e3'],
		};
		expect(countActiveFilters(filter)).toBe(3);
	});

	it('whitespace-запрос не считается условием', () => {
		expect(countActiveFilters({ ...EMPTY_FILTER, query: '   ' })).toBe(0);
	});

	it('пустые значения не считаются условием', () => {
		expect(
			countActiveFilters({
				...EMPTY_FILTER,
				priority: [],
				domain: [],
				dueFrom: null,
				dueTo: null,
				energy: [],
				effortMin: '',
				effortMax: '',
			}),
		).toBe(0);
		expect(countActiveFilters({ ...EMPTY_FILTER, effortMin: '  ', effortMax: ' ' })).toBe(0);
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