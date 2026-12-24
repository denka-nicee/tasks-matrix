import { describe, expect, it } from 'vitest';

import { parseList } from '../src/core/parse-list.js';

const resolveLink = (): string | undefined => undefined;

describe('parseList — многострочное описание с табами и маркерами (§5.3)', () => {
	it('строки глубже Description с табами и маркером списка идут в описание', () => {
		const body = [
			'- [ ] Task',
			'  - Description:',
			'\t  - first item',
			'\t  - second item',
			'  - Due: 2026-12-20',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('first item\nsecond item');
		expect(item.due).toBe('2026-12-20');
	});

	it('Description с inline-значением и вложенными строками', () => {
		const body = [
			'- [ ] Task',
			'  - Description: Summary line',
			'    - Detail one',
			'    * Detail two',
			'  - Priority: custom',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('Summary line\nDetail one\nDetail two');
		expect(item.priority).toBe('custom');
	});

	it('снимает общий отступ, сохраняя внутреннюю вложенность', () => {
		const body = [
			'- [ ] Task',
			'  - Description: Intro',
			'    first',
			'      nested',
			'    + last',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('Intro\nfirst\n  nested\nlast');
	});

	it('сохраняет пустые строки внутри описания, обрезая хвостовые', () => {
		const body = [
			'- [ ] Task',
			'  - Description: First paragraph',
			'    second line',
			'',
			'    third paragraph',
			'',
			'  - Due: 2026-12-20',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('First paragraph\nsecond line\n\nthird paragraph');
		expect(item.due).toBe('2026-12-20');
	});

	it('пустое Description без вложенных строк даёт пустое описание', () => {
		const item = parseList('- [ ] Task\n  - Description:', resolveLink)[0]!;
		expect(item.description).toBe('');
	});

	it('пустое Description с вложенными строками не добавляет пустую первую строку', () => {
		const body = [
			'- [ ] Task',
			'  - Description:',
			'    only line',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('only line');
	});

	it('глубже Description известный ключ остаётся частью описания', () => {
		const body = [
			'- [ ] Task',
			'  - Description:',
			'    - Priority: not a param',
			'  - Priority: high',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('Priority: not a param');
		expect(item.priority).toBe('high');
	});

	it('описание заканчивается на заголовке/строке нулевого уровня', () => {
		const body = [
			'- [ ] Task',
			'  - Description: before',
			'    cont',
			'# Heading',
			'    after heading',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('before\ncont');
	});

	it('вложенные чекбоксы — подзадачи, а не описание', () => {
		const body = [
			'- [ ] Task',
			'  - Description: text',
			'    - [x] subtask',
			'  - Priority: high',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('text');
		expect(item.subtasks).toEqual({ total: 1, done: 1 });
		expect(item.priority).toBe('high');
	});
});

describe('parseList — отступы табами и свободные Priority/Energy (§5.2, §5.3)', () => {
	it('строка с табом в начале — вложенная, а не пункт верхнего уровня', () => {
		const body = '- [ ] Parent\n\t- [ ] Child';
		const items = parseList(body, resolveLink);

		expect(items).toHaveLength(1);
		expect(items[0]!.subtasks).toEqual({ total: 1, done: 0 });
	});

	it('параметр с табом распознаётся', () => {
		const body = '- [ ] Task\n\t- Priority: high';
		const item = parseList(body, resolveLink)[0]!;
		expect(item.priority).toBe('high');
	});

	it('любое непустое значение Priority/Energy допустимо', () => {
		const body = [
			'- [ ] Task',
			'  - Priority: critical',
			'  - Energy: drained',
			'  - Due: 2026-12-20',
			'  - Effort: 1h',
			'  - Id: tm-12345',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.priority).toBe('critical');
		expect(item.energy).toBe('drained');
		expect(item.invalidParams ?? []).not.toContain('priority:critical');
		expect(item.invalidParams ?? []).not.toContain('energy:drained');
	});
});
