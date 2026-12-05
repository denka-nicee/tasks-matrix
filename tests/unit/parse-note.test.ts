import { describe, expect, it } from 'vitest';
import type { Task } from '../../src/model/types.js';
import { parseNote } from '../../src/core/parse-note.js';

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

const baseInput = {
	path: 'Tasks/My Note.md',
	basename: 'My Note.md',
	frontmatter: {} as Record<string, unknown>,
};

describe('parseNote — классификация (§7.1)', () => {
	it('type: list → undefined (файл-списка, не заметка)', () => {
		expect(
			parseNote(
				{ ...baseInput, frontmatter: { type: 'list' } },
				resolveLink,
			),
		).toBeUndefined();
	});

	it('без type — заметка: source = note, order = 0', () => {
		const task = parseNote(baseInput, resolveLink);
		expect(task).not.toBeUndefined();
		expect(task!.id).toBe('note:Tasks/My Note.md');
		expect(task!.filePath).toBe('Tasks/My Note.md');
		expect(task!.source).toBe('note');
		expect(task!.order).toBe(0);
		expect(task!.line).toBeUndefined();
	});
});

describe('parseNote — название и ссылка (§7.1)', () => {
	it('заголовок = basename без .md', () => {
		const task = parseNote(
			{ ...baseInput, basename: 'Review Quarter.md' },
			resolveLink,
		);
		expect(task!.title).toBe('Review Quarter');
		expect(task!.displayTitle).toBe('Review Quarter');
	});

	it('basename без расширения не обрезается', () => {
		const task = parseNote({ ...baseInput, basename: 'Readme' }, resolveLink);
		expect(task!.title).toBe('Readme');
	});

	it('frontmatter.link: displayTitle, linkTarget, linkPath', () => {
		const task = parseNote(
			{
				...baseInput,
				frontmatter: { type: 'task', link: 'Book' },
			},
			resolveLink,
		);
		expect(task!.displayTitle).toBe('Book');
		expect(task!.linkTarget).toBe('Book');
		expect(task!.linkPath).toBe('Books/Book.md');
	});

	it('frontmatter.link без цели в резолвере: linkPath отсутствует', () => {
		const task = parseNote(
			{ ...baseInput, frontmatter: { link: 'Missing' } },
			resolveLink,
		);
		expect(task!.linkTarget).toBe('Missing');
		expect(task!.linkPath).toBeUndefined();
	});

	it('пустой link не становится displayTitle', () => {
		const task = parseNote(
			{ ...baseInput, frontmatter: { link: '' } },
			resolveLink,
		);
		expect(task!.displayTitle).toBe('My Note');
		expect(task!.linkTarget).toBeUndefined();
	});

	it('ссылка [[Target|Alias]] в теле: displayTitle = алиас', () => {
		const task = parseNote(
			{ ...baseInput, body: '[[Book|My Book]] что-то ещё' },
			resolveLink,
		);
		expect(task!.displayTitle).toBe('My Book');
	});

	it('ссылка [[Target]] без алиаса: displayTitle = цель', () => {
		const task = parseNote(
			{ ...baseInput, body: 'Читать [[Plain]]' },
			resolveLink,
		);
		expect(task!.displayTitle).toBe('Plain');
		expect(task!.linkTarget).toBeUndefined();
	});

	it('без ссылок: displayTitle = название файла', () => {
		const task = parseNote({ ...baseInput, body: 'Просто текст' }, resolveLink);
		expect(task!.displayTitle).toBe('My Note');
		expect(task!.linkTarget).toBeUndefined();
		expect(task!.linkPath).toBeUndefined();
	});

	it('frontmatter.link приоритетнее ссылки в теле', () => {
		const task = parseNote(
			{
				...baseInput,
				frontmatter: { link: 'Plain' },
				body: '[[Book|My Book]]',
			},
			resolveLink,
		);
		expect(task!.displayTitle).toBe('Plain');
		expect(task!.linkTarget).toBe('Plain');
		expect(task!.linkPath).toBe('Notes/Plain.md');
	});
});

describe('parseNote — описание из тела', () => {
	it('description = всё тело, если передано', () => {
		const body = '- [ ] Punkt jeden\n- [x] Punkt dwa';
		const task = parseNote({ ...baseInput, body }, resolveLink);
		expect(task!.description).toBe(body);
	});

	it('без тела description отсутствует, а не пустая строка', () => {
		const task = parseNote(baseInput, resolveLink);
		expect(task!.description).toBeUndefined();
	});
});

describe('parseNote — поля из frontmatter', () => {
	it('все объявленные поля переносятся в задачу', () => {
		const task = parseNote(
			{
				...baseInput,
				frontmatter: {
					type: 'task',
					subdomain: 'bpms',
					priority: 'high',
					due: '2026-12-20',
					effort: '4h',
					energy: 'high',
					status: 'doing',
					completed: '2026-12-05',
					quadrant: 'q1',
					boost: '2.5',
					link: 'Plain',
					unknownKey: 'игнорируется',
					another: 42,
				},
			},
			resolveLink,
		);
		expect(task!.subdomain).toBe('bpms');
		expect(task!.priority).toBe('high');
		expect(task!.due).toBe('2026-12-20');
		expect(task!.effort).toBe('4h');
		expect(task!.energy).toBe('high');
		expect(task!.status).toBe('doing');
		expect(task!.completed).toBe('2026-12-05');
		expect(task!.manualQuadrant).toBe('q1');
		expect(task!.quadrant).toBe('q1');
		expect(task!.quadrantSource).toBe('manual');
		expect(task!.boost).toBe(2.5);
		expect(task!.linkTarget).toBe('Plain');
		expect(task!.linkPath).toBe('Notes/Plain.md');
		expect(task).not.toHaveProperty('unknownKey');
		expect(task).not.toHaveProperty('another');
	});

	it('пустой frontmatter: дефолтные значения', () => {
		const task = parseNote(baseInput, resolveLink);
		expect(task!.status).toBe('todo');
		expect(task!.quadrant).toBe('q4');
		expect(task!.quadrantSource).toBe('auto');
		expect(task!.manualQuadrant).toBeUndefined();
		expect(task!.boost).toBeUndefined();
		expect(task!.priority).toBeUndefined();
		expect(task!.due).toBeUndefined();
		expect(task!.domain).toBe('inbox');
		expect(task!.listWeight).toBe(0);
		expect(task!.subdomain).toBeUndefined();
		expect(task!.subtasks).toEqual({ total: 0, done: 0 });
		expect(task!.completed).toBeUndefined();
	});
});

describe('parseNote — прогресс по чекбоксам тела (§7.1 п.9)', () => {
	it('нет чекбоксов — ноль', () => {
		const task = parseNote(
			{ ...baseInput, body: 'просто текст\nвторая строка' },
			resolveLink,
		);
		expect(task!.subtasks).toEqual({ total: 0, done: 0 });
	});

	it('считает все чекбоксы тела, done только [xX], canceled — в total', () => {
		const body = [
			'- [ ] First',
			'- [x] Second',
			'- [X] Third',
			'- [-] Fourth',
			'- [/] Fifth',
		].join('\n');
		const task = parseNote({ ...baseInput, body }, resolveLink);
		expect(task!.subtasks).toEqual({ total: 5, done: 2 });
	});

	it('чекбоксы с отступом тоже считаются (подзадачи)', () => {
		const body = 'Заметка\n  - [x] Podzadacha\n  - [ ] Eshche odna';
		const task = parseNote({ ...baseInput, body }, resolveLink);
		expect(task!.subtasks).toEqual({ total: 2, done: 1 });
	});

	it('строка с похожим текстом, но не чекбокс, не считается', () => {
		const body = 'не чекбокс: [x]\n- [] пробел без пробела внутри скобок';
		const task = parseNote({ ...baseInput, body }, resolveLink);
		expect(task!.subtasks).toEqual({ total: 0, done: 0 });
	});
});

describe('parseNote — битые значения не роняют парсер', () => {
	it('неизвестный status → todo', () => {
		const task = parseNote(
			{ ...baseInput, frontmatter: { status: 'вProgress' } },
			resolveLink,
		);
		expect(task!.status).toBe('todo');
	});

	it('невалидный квадрант игнорируется, дефолт q4/auto', () => {
		const task = parseNote(
			{ ...baseInput, frontmatter: { quadrant: 'q9' } },
			resolveLink,
		);
		expect(task!.manualQuadrant).toBeUndefined();
		expect(task!.quadrant).toBe('q4');
		expect(task!.quadrantSource).toBe('auto');
	});

	it('Q2 в верхнем регистре невалиден (как в списках)', () => {
		const task = parseNote(
			{ ...baseInput, frontmatter: { quadrant: 'Q2' } },
			resolveLink,
		);
		expect(task!.manualQuadrant).toBeUndefined();
	});

	it('boost нечисло игнорируется; число парсится', () => {
		const a = parseNote(
			{ ...baseInput, frontmatter: { boost: 'abc' } },
			resolveLink,
		);
		expect(a!.boost).toBeUndefined();
		const b = parseNote(
			{ ...baseInput, frontmatter: { boost: '-3.5' } },
			resolveLink,
		);
		expect(b!.boost).toBe(-3.5);
		const c = parseNote(
			{ ...baseInput, frontmatter: { boost: 7 } },
			resolveLink,
		);
		expect(c!.boost).toBe(7);
	});

	it('битая дата проходит как есть, без падения', () => {
		const task = parseNote(
			{ ...baseInput, frontmatter: { due: 'не-дата', completed: 123 } },
			resolveLink,
		);
		expect(task!.due).toBe('не-дата');
		expect(task!.completed).toBeUndefined();
	});

	it('не строка в строковом поле игнорируется', () => {
		const task = parseNote(
			{
				...baseInput,
				frontmatter: { priority: null, due: undefined, subdomain: 7 },
			},
			resolveLink,
		);
		expect(task!.priority).toBeUndefined();
		expect(task!.due).toBeUndefined();
		expect(task!.subdomain).toBeUndefined();
	});

	it('не строковое frontmatter.link игнорируется, фолбэк на имя файла', () => {
		const task = parseNote(
			{ ...baseInput, frontmatter: { link: 123 } },
			resolveLink,
		);
		expect(task!.displayTitle).toBe('My Note');
		expect(task!.linkTarget).toBeUndefined();
		expect(task!.linkPath).toBeUndefined();
	});
});
