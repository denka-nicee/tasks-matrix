import { describe, expect, it } from 'vitest';
import type { ListItem } from '../../src/core/parse-list.js';
import { parseList } from '../../src/core/parse-list.js';

const resolveLink = (target: string): string | undefined => {
	switch (target) {
		case 'Book':
			return 'Books/Book.md';
		case 'Plain':
			return 'Notes/Plain.md';
		default:
			return undefined;
	}
};

describe('parseList — верхний уровень и статусы (§7.1)', () => {
	it('разбирает все пять статусов по символу чекбокса', () => {
		const body = `- [ ] Todo
- [/] Doing
- [x] DoneX
- [X] DoneUpper
- [-] Canceled`;
		const items = parseList(body, resolveLink);
		expect(items).toHaveLength(5);
		expect(items[0]!.status).toBe('todo');
		expect(items[1]!.status).toBe('doing');
		expect(items[2]!.status).toBe('done');
		expect(items[3]!.status).toBe('done');
		expect(items[4]!.status).toBe('canceled');
		expect(items.map((item) => item.line)).toEqual([0, 1, 2, 3, 4]);
		expect(items.map((item) => item.order)).toEqual([0, 1, 2, 3, 4]);
		expect(items.every((item) => item.source === 'list')).toBe(true);
	});

	it('пустое тело → пустой список', () => {
		expect(parseList('', resolveLink)).toEqual([]);
		expect(parseList('\n\n', resolveLink)).toEqual([]);
	});

	it('строка верхнего уровня без чекбокса не становится пунктом', () => {
		const body = 'просто текст\n- [ ] Task';
		const items = parseList(body, resolveLink);
		expect(items).toHaveLength(1);
		expect(items[0]!.title).toBe('Task');
	});
});

describe('parseList — параметры en/ru (§6.4)', () => {
	it('принимает английские и русские ключи, повторяющийся ключ перезаписывает', () => {
		const body = [
			'- [ ] Task',
			'  - Priority: high',
			'  - Приоритет: низкий',
			'  - Due: 2026-12-20',
			'  - Срок: 2026-12-21',
			'  - Effort: 1h',
			'  - Трудозатраты: 30m',
			'  - Energy: high',
			'  - Энергия: low',
			'  - Subdomain: bpms',
			'  - Поддомен: specialty',
			'  - Quadrant: q2',
			'  - Квадрант: q3',
			'  - Completed: 2026-12-01',
			'  - Завершено: 2026-12-02',
			'  - Boost: 2.5',
			'  - Поправка: -1',
			'  - Description: en text',
			'  - Описание: ru text',
			'  - Id: tm-00000001',
			'  - Идентификатор: tm-00000002',
			'  - Depends on: x',
			'  - Зависит от: y',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		// Первый ключ勝; повторяющиеся ключи игнорируются и попадают в invalidParams.
		expect(item.priority).toBe('high');
		expect(item.due).toBe('2026-12-20');
		expect(item.effort).toBe('1h');
		expect(item.energy).toBe('high');
		expect(item.subdomain).toBe('bpms');
		expect(item.manualQuadrant).toBe('q2');
		expect(item.completed).toBe('2026-12-01');
		expect(item.boost).toBe(2.5);
		expect(item.description).toBe('en text');
		expect(item.itemId).toBe('tm-00000001');
		expect(item.invalidParams).toContain('duplicate:priority');
		expect(item.invalidParams).toContain('duplicate:due');
		expect(item.invalidParams).toContain('duplicate:effort');
		expect(item.invalidParams).toContain('duplicate:energy');
		expect(item.invalidParams).toContain('duplicate:subdomain');
		expect(item.invalidParams).toContain('duplicate:quadrant');
		expect(item.invalidParams).toContain('duplicate:completed');
		expect(item.invalidParams).toContain('duplicate:boost');
		expect(item.invalidParams).toContain('duplicate:description');
		expect(item.invalidParams).toContain('duplicate:id');
		// зарезервированный ключ не попадает в модель
		expect(item).not.toHaveProperty('dependsOn');
		// зарезервированный ключ не попадает в модель
		expect(item).not.toHaveProperty('dependsOn');
	});

	it('невалидный квадрант игнорируется', () => {
		const item = parseList('- [ ] Task\n  - Quadrant: q9', resolveLink)[0]!;
		expect(item.manualQuadrant).toBeUndefined();
	});

	it('boost парсится как число, нечисло игнорируется', () => {
		const a = parseList('- [ ] A\n  - Boost: 3.5', resolveLink)[0]!;
		expect(a.boost).toBe(3.5);
		const b = parseList('- [ ] B\n  - Boost: abc', resolveLink)[0]!;
		expect(b.boost).toBeUndefined();
	});

	it('параметр до первого пункта не ломает парсинг', () => {
		const body = '  - Priority: high\n- [ ] Task';
		const items = parseList(body, resolveLink);
		expect(items).toHaveLength(1);
		expect(items[0]!.priority).toBeUndefined();
	});
});

describe('parseList — многострочное значение Description', () => {
	it('продолжение с бóльшим отступом до следующего известного ключа', () => {
		const body = [
			'- [ ] [[Atomic Habits]]',
			'  - Priority: high',
			'  - Description: Start with the chapters on systems instead of goals.',
			'    Finish by the end of the month.',
			'  - Due: 2026-12-15',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe(
			'Start with the chapters on systems instead of goals.\nFinish by the end of the month.',
		);
		expect(item.priority).toBe('high');
		expect(item.due).toBe('2026-12-15');
	});

	it('значение заканчивается на строке с тем же или меньшим отступом', () => {
		const body = [
			'- [ ] Task',
			'  - Description: line one',
			'  - Priority: high',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;
		expect(item.description).toBe('line one');
		expect(item.priority).toBe('high');
	});
});

describe('parseList — подзадачи', () => {
	it('total считает все чекбоксы, done только [xX], canceled — только в total', () => {
		const body = [
			'- [ ] Parent',
			'  - [x] First',
			'  - [ ] Second',
			'  - [-] Third',
			'  - [X] Fourth',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;
		expect(item.subtasks).toEqual({ total: 4, done: 2 });
	});

	it('пункт без подзадач даёт ноль', () => {
		const item = parseList('- [ ] Alone', resolveLink)[0]!;
		expect(item.subtasks).toEqual({ total: 0, done: 0 });
	});
});

describe('parseList — неизвестные строки', () => {
	it('неизвестные подпункты хранятся в raw и не становятся параметрами', () => {
		const body = [
			'- [ ] Task',
			'  - NoSuchKey: value',
			'  - просто текст',
			'  - Another: thing',
			'  - Priority: high',
		].join('\n');
		const item = parseList(body, resolveLink)[0]!;

		expect(item.priority).toBe('high');
		expect(item.raw).toEqual([
			'  - NoSuchKey: value',
			'  - просто текст',
			'  - Another: thing',
		]);
	});
});

describe('parseList — ссылка [[target|alias]]', () => {
	it('с алиасом: заголовок без ссылки, displayTitle = alias, путь через resolver', () => {
		const body = '- [ ] [[Book|My Book]] extra text';
		const item = parseList(body, resolveLink)[0]!;

		expect(item.title).toBe('extra text');
		expect(item.displayTitle).toBe('My Book');
		expect(item.linkTarget).toBe('Book');
		expect(item.linkPath).toBe('Books/Book.md');
	});

	it('без алиаса: displayTitle = target', () => {
		const body = '- [ ] [[Plain]]';
		const item = parseList(body, resolveLink)[0]!;

		expect(item.title).toBe('');
		expect(item.displayTitle).toBe('Plain');
		expect(item.linkTarget).toBe('Plain');
		expect(item.linkPath).toBe('Notes/Plain.md');
	});

	it('resolver не нашёл цель → linkPath undefined', () => {
		const body = '- [ ] [[Missing]]';
		const item = parseList(body, resolveLink)[0]!;

		expect(item.linkTarget).toBe('Missing');
		expect(item.linkPath).toBeUndefined();
	});

	it('без ссылки: весь текст — título', () => {
		const body = '- [ ] Просто задача';
		const item = parseList(body, resolveLink)[0]!;

		expect(item.title).toBe('Просто задача');
		expect(item.displayTitle).toBe('Просто задача');
		expect(item.linkTarget).toBeUndefined();
		expect(item.linkPath).toBeUndefined();
	});

	it('ссылка в середине текста убирается из заголовка', () => {
		const body = '- [ ] Читать [[Book]] дома';
		const item = parseList(body, resolveLink)[0]!;

		expect(item.title).toBe('Читать дома');
		expect(item.displayTitle).toBe('Book');
	});
});

describe('parseList — сложный файл', () => {
	it('несколько пунктов со смесью всего', () => {
		const body = [
			'- [ ] [[Book|My Book]] read it',
			'  - Priority: high',
			'  - Description: note one',
			'    note two',
			'  - [ ] Subtodo',
			'  - [x] Subdone',
			'- [/] Doing Task',
			'  - Приоритет: medium',
			'- [-] Canceled Task',
		].join('\n');
		const items = parseList(body, resolveLink);

		expect(items).toHaveLength(3);
		const first = items[0]!;
		expect(first.title).toBe('read it');
		expect(first.displayTitle).toBe('My Book');
		expect(first.linkTarget).toBe('Book');
		expect(first.priority).toBe('high');
		expect(first.description).toBe('note one\nnote two');
		expect(first.subtasks).toEqual({ total: 2, done: 1 });
		expect(items[1]!.status).toBe('doing');
		expect(items[1]!.priority).toBe('medium');
		expect(items[2]!.status).toBe('canceled');
	});
});

describe('parseList — крайние случаи (§6.4, §7.1)', () => {
	it('многострочное Description продолжается до конца файла', () => {
		const body = '- [ ] Task\n  - Description: first\n    second';
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('first\nsecond');
		expect(item.priority).toBeUndefined();
	});

	it('квадрант только в нижнем регистре q1–q4; Q2 игнорируется', () => {
		expect(parseList('- [ ] Task\n  - Quadrant: Q2', resolveLink)[0]!.manualQuadrant).toBeUndefined();
		expect(parseList('- [ ] Task\n  - Quadrant: q2', resolveLink)[0]!.manualQuadrant).toBe('q2');
	});

	it('пункт без текста после чекбокса имеет пустой título', () => {
		const item = parseList('- [ ]', resolveLink)[0]!;

		expect(item.title).toBe('');
		expect(item.displayTitle).toBe('');
		expect(item.linkTarget).toBeUndefined();
		expect(item.linkPath).toBeUndefined();
	});

	it('ссылка с пустым алиасом [[Book|]] берёт цель как displayTitle', () => {
		const item = parseList('- [ ] [[Book|]]', resolveLink)[0]!;

		expect(item.title).toBe('');
		expect(item.displayTitle).toBe('Book');
		expect(item.linkTarget).toBe('Book');
		expect(item.linkPath).toBe('Books/Book.md');
	});

	it('параметр на том же отступе закрывает предыдущий; неизвестный уходит в raw', () => {
		const body = '- [ ] Task\n  - Description: start\n  - Unknown: x';
		const item = parseList(body, resolveLink)[0]!;

		expect(item.description).toBe('start');
		expect(item.raw).toEqual(['  - Unknown: x']);
	});

	it('чекбокс-подзадача без текущего пункта не ломает парсинг', () => {
		const body = '  - [x] Orphan\n- [ ] Real';
		const items = parseList(body, resolveLink);

		expect(items).toHaveLength(1);
		expect(items[0]!.title).toBe('Real');
		expect(items[0]!.subtasks).toEqual({ total: 0, done: 0 });
	});
});
