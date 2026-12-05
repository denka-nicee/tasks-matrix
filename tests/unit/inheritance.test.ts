import { describe, expect, it } from 'vitest';
import { inheritListItem, inheritNote } from '../../src/core/inheritance.js';
import type { Status } from '../../src/model/types.js';

type ItemParams = {
	priority?: string | undefined;
	due?: string | undefined;
	effort?: string | undefined;
	energy?: string | undefined;
	boost?: number | undefined;
	status?: Status | undefined;
	completed?: string | undefined;
};

describe('inheritance — заметка: frontmatter > defaults домена > встроенные (§7.3)', () => {
	const defaults = { priority: 'medium', effort: '30m', energy: 'low' };

	it('frontmatter сильнее defaults; отсутствующие берутся из defaults', () => {
		const result = inheritNote(
			{ priority: 'high', due: '2026-12-20' },
			defaults,
		);
		expect(result.priority).toBe('high');
		expect(result.due).toBe('2026-12-20');
		expect(result.effort).toBe('30m');
		expect(result.energy).toBe('low');
		expect(result.status).toBe('todo');
		expect(result.boost).toBe(0);
	});

	it('defaults.status применяется, если в frontmatter нет статуса', () => {
		const result = inheritNote(
			{ priority: 'high' },
			{ ...defaults, status: 'doing' },
		);
		expect(result.status).toBe('doing');
	});

	it('невалидный статус в frontmatter → todo', () => {
		expect(inheritNote({ status: 'wtf' }, {}).status).toBe('todo');
		expect(inheritNote({}, {}).status).toBe('todo');
	});

	it('boost: frontmatter > defaults > 0; нечисловое → пропускается', () => {
		expect(inheritNote({ boost: '5' }, {}).boost).toBe(5);
		expect(inheritNote({}, { boost: '2' }).boost).toBe(2);
		expect(inheritNote({ boost: 'abc' }, {}).boost).toBe(0);
		expect(inheritNote({}, {}).boost).toBe(0);
		expect(inheritNote({ boost: 3.5 }, {}).boost).toBe(3.5);
	});

	it('отсутствующие приоритет/срок/трудозатраты/энергия — не заданы', () => {
		const result = inheritNote({}, {});
		expect(result.priority).toBeUndefined();
		expect(result.due).toBeUndefined();
		expect(result.effort).toBeUndefined();
		expect(result.energy).toBeUndefined();
		expect(result.completed).toBeUndefined();
	});
});

describe('inheritance — пункт списка: параметр > frontmatter > defaults > встроенные (§7.3)', () => {
	const fileFrontmatter = { priority: 'high', due: '2026-12-10', effort: '1h' };
	const defaults = { priority: 'medium', energy: 'low' };

	it('параметр пункта сильнее frontmatter и defaults', () => {
		const result = inheritListItem(
			{ priority: 'low', effort: '15m' } as ItemParams,
			fileFrontmatter,
			defaults,
		);
		expect(result.priority).toBe('low');
		expect(result.due).toBe('2026-12-10'); // из frontmatter списка
		expect(result.effort).toBe('15m'); // из пункта
		expect(result.energy).toBe('low'); // из defaults
		expect(result.boost).toBe(0);
	});

	it('всё отсутствует → встроенные: todo, boost 0, остальное нет', () => {
		const result = inheritListItem({} as ItemParams, {}, {});
		expect(result.status).toBe('todo');
		expect(result.priority).toBeUndefined();
		expect(result.due).toBeUndefined();
		expect(result.effort).toBeUndefined();
		expect(result.energy).toBeUndefined();
		expect(result.boost).toBe(0);
	});

	it('статус из чекбокса пункта сильнее frontmatter', () => {
		const result = inheritListItem(
			{ status: 'done' } as ItemParams,
			{ status: 'doing' },
			{},
		);
		expect(result.status).toBe('done');
	});

	it('completed: пункт > frontmatter > defaults', () => {
		const result = inheritListItem(
			{ completed: '2026-12-01' } as ItemParams,
			{ completed: '2026-12-02' },
			{ completed: '2026-12-03' },
		);
		expect(result.completed).toBe('2026-12-01');

		const result2 = inheritListItem(
			{} as ItemParams,
			{ completed: '2026-12-02' },
			{ completed: '2026-12-03' },
		);
		expect(result2.completed).toBe('2026-12-02');

		const result3 = inheritListItem(
			{} as ItemParams,
			{},
			{ completed: '2026-12-03' },
		);
		expect(result3.completed).toBe('2026-12-03');
	});

	it('boost: нечисловое в пункте пропускается, дальше по цепочке', () => {
		const result = inheritListItem(
			{ boost: 'x' } as unknown as ItemParams,
			{ boost: '4' },
			{},
		);
		expect(result.boost).toBe(4);
	});
});
