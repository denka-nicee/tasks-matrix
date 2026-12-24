/**
 * T042: независимая проверка — все ключи PARAM_ALIASES жирные (§5.12),
 * Description в buildNewListItem и defaultParamLines.
 */
import { describe, expect, it } from 'vitest';
import { App } from 'obsidian';

import { PARAM_ALIASES } from '../src/core/parse-list.js';
import { parseList } from '../src/core/parse-list.js';
import {
	PARAM_KEYS,
	boldScoringParamKeys,
	findParamKeyRange,
} from '../src/editor/list-param-keys.js';
import { buildNewListItem } from '../src/editor/list-params.js';
import { defaultParamLines } from '../src/editor/param-suggest.js';

const ALL_ALIASES = Object.values(PARAM_ALIASES).flat();

function makeApp(type: string | undefined): App {
	const app = new App();
	(app.metadataCache as unknown as { getCache: (path: string) => unknown }).getCache = (
		path: string,
	) => (path === 'Tasks/Work/list.md' ? { frontmatter: { type } } : null);
	return app;
}

function nestedList(texts: string[]): HTMLElement {
	const ul = document.createElement('ul');
	const parent = document.createElement('li');
	parent.appendChild(document.createElement('p')).textContent = 'Task';
	const nested = document.createElement('ul');
	for (const text of texts) {
		const li = document.createElement('li');
		const p = document.createElement('p');
		p.textContent = text;
		li.appendChild(p);
		nested.appendChild(li);
	}
	parent.appendChild(nested);
	ul.appendChild(parent);
	return ul;
}

describe('T042: редактор — все ключи PARAM_ALIASES', () => {
	it('PARAM_KEYS = все алиасы PARAM_ALIASES без дублей, длинные первыми', () => {
		expect(PARAM_KEYS).toHaveLength(ALL_ALIASES.length);
		expect(new Set(PARAM_KEYS).size).toBe(PARAM_KEYS.length);
		expect([...PARAM_KEYS].sort()).toEqual([...ALL_ALIASES].sort());
		expect(PARAM_ALIASES).toHaveProperty('id');
		expect(PARAM_ALIASES).toHaveProperty('description');
		expect(PARAM_ALIASES).toHaveProperty('depends-on');
		for (let i = 1; i < PARAM_KEYS.length; i++) {
			expect(PARAM_KEYS[i - 1]!.length).toBeGreaterThanOrEqual(PARAM_KEYS[i]!.length);
		}
	});

	it('каждый алиас (en+ru) выделяется с двоеточием при любом маркере и отступе', () => {
		const markers = ['-', '*', '+'];
		for (const alias of ALL_ALIASES) {
			for (let i = 0; i < markers.length; i++) {
				const indent = i === 0 ? '  ' : i === 1 ? '\t' : '    ';
				const line = `${indent}${markers[i]} ${alias}: значение`;
				const range = findParamKeyRange(line);
				expect(range, line).not.toBeNull();
				const from = indent.length + markers[i]!.length + 1;
				expect(range).toEqual({ from, to: from + alias.length + 1 });
				expect(line.slice(range!.from, range!.to)).toBe(`${alias}:`);
				// значение не входит в диапазон
				expect(line.slice(range!.to)).toBe(' значение');
			}
		}
	});

	it('составные ключи: Depends on / Зависит от распознаются целиком', () => {
		expect(findParamKeyRange('  - Depends on: tm-2')).toEqual({ from: 4, to: 15 });
		expect(findParamKeyRange(`  - ${PARAM_ALIASES['depends-on'][1]}: tm-2`)).toEqual({
			from: 4,
			to: 4 + PARAM_ALIASES['depends-on'][1]!.length + 1,
		});
	});

	it('не выделяются: значения, текст вне строки-параметра, похожие/неизвестные ключи', () => {
		const notKeys = [
			'  - Foo: bar',
			'  - PriorityX: high',
			'  - Description2: x',
			'  - Depends  on: tm-2',
			'  - priority: high',
			'  - ID: tm-1',
			'- Priority: high',
			'- [ ] Priority: high',
			'  - Priority high',
			'Priority: high',
			'  - Note: Priority: high',
		];
		for (const line of notKeys) {
			expect(findParamKeyRange(line), line).toBeNull();
		}
		// значение не выделяется, даже если содержит другой ключ
		const line = '  - Description: Priority: high';
		const range = findParamKeyRange(line)!;
		expect(line.slice(range.from, range.to)).toBe('Description:');
	});
});

describe('T042: режим чтения — все 22 алиаса, значения нет', () => {
	it('оборачивает каждый алиас в <strong>, текст не меняется', () => {
		const lines = ALL_ALIASES.map((alias) => `${alias}: значение`);
		const ul = nestedList(lines);
		const before = ul.textContent;
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));

		const strongs = Array.from(ul.querySelectorAll('strong.task-matrix-param-key'));
		expect(strongs.map((s) => s.textContent)).toEqual(ALL_ALIASES.map((a) => `${a}:`));
		expect(strongs.map((s) => s.parentElement?.textContent)).toEqual(
			ALL_ALIASES.map((a) => `${a}: значение`),
		);
		// ни одно значение не внутри strong
		for (const s of strongs) expect(s.textContent).not.toContain('значение');
		// текст DOM не изменился
		expect(ul.textContent).toBe(before);
	});

	it('pre/code внутри вложенного li не подсвечиваются', () => {
		const ul = nestedList([]);
		const nested = ul.querySelector('ul')!;
		const preLi = document.createElement('li');
		const pre = document.createElement('pre');
		pre.textContent = 'Priority: high';
		preLi.appendChild(pre);
		nested.appendChild(preLi);
		const codeLi = document.createElement('li');
		const code = document.createElement('code');
		code.textContent = 'Description: x';
		codeLi.appendChild(code);
		nested.appendChild(codeLi);

		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));
		expect(ul.querySelector('strong')).toBeNull();
	});

	it('значение с текстом ключа не выделяется; соседний код внутри строки не ломает ключ', () => {
		const ul = nestedList(['Description: Priority: high']);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));
		expect(Array.from(ul.querySelectorAll('strong')).map((s) => s.textContent)).toEqual([
			'Description:',
		]);

		const ul2 = nestedList([]);
		const outer = ul2.querySelector('li')!;
		const inner = outer.querySelector('ul')!;
		const li = document.createElement('li');
		const p = document.createElement('p');
		li.appendChild(p);
		inner.appendChild(li);
		p.textContent = '';
		p.append('Priority: ');
		const code = document.createElement('code');
		code.textContent = 'high';
		p.appendChild(code);
		boldScoringParamKeys(ul2, 'Tasks/Work/list.md', makeApp('list'));
		expect(Array.from(ul2.querySelectorAll('strong')).map((s) => s.textContent)).toEqual([
			'Priority:',
		]);
		expect(p.textContent).toBe('Priority: high');
	});

	it('файл не type: list и верхний уровень списка не трогаются; DOM не теряет текст', () => {
		const ul = nestedList(['Id: tm-1']);
		const before = ul.textContent;
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('task'));
		expect(ul.querySelector('strong')).toBeNull();
		expect(ul.textContent).toBe(before);

		const top = document.createElement('ul');
		const li = document.createElement('li');
		li.textContent = 'Priority: high';
		top.appendChild(li);
		boldScoringParamKeys(top, 'Tasks/Work/list.md', makeApp('list'));
		expect(top.querySelector('strong')).toBeNull();
		expect(top.textContent).toBe('Priority: high');
	});
});

describe('T042: buildNewListItem — Description, отступы, Id', () => {
	it('добавляет строку Description и сохраняет формат/отступы/Id', () => {
		for (const [indent, marker] of [
			[0, '-'],
			[2, '*'],
			[4, '+'],
		] as Array<[number, string]>) {
			for (const locale of ['en', 'ru'] as const) {
				const built = buildNewListItem(indent, marker, locale);
				const pad = ' '.repeat(indent);
				const lines = built.text.split('\n');
				// первый элемент — пустая строка после leading \n
				expect(lines[0]).toBe('');
				expect(lines[1]).toBe(`${pad}${marker} [ ] `);
				const paramLines = lines.slice(2);
				expect(paramLines).toEqual([
					`${pad}  - Priority: `,
					`${pad}  - Due: `,
					`${pad}  - Effort: `,
					`${pad}  - Energy: `,
					`${pad}  - Description: `,
					expect.stringMatching(new RegExp(`^${pad}  - Id: tm-[a-z0-9]+$`)),
				]);
				for (const line of paramLines) {
					expect(line.startsWith(`${pad}  - `)).toBe(true);
				}
				expect(built.lineDelta).toBe(1);
				expect(built.cursorCh).toBe(`${pad}${marker} [ ] `.length);
			}
		}
	});

	it('новый Id уникален, мусора/пустого описания нет (parseList)', () => {
		const a = buildNewListItem(0, '-', 'en');
		const b = buildNewListItem(0, '-', 'en');
		expect(a.text).not.toContain('undefined');
		expect(a.text).not.toContain('null');
		const idA = /\n  - Id: (tm-[a-z0-9]+)$/.exec(a.text)?.[1];
		const idB = /\n  - Id: (tm-[a-z0-9]+)$/.exec(b.text)?.[1];
		expect(idA).toBeTruthy();
		expect(idB).toBeTruthy();
		expect(idA).not.toBe(idB);

		const items = parseList(a.text.replace(/^\n/, ''), () => undefined);
		expect(items).toHaveLength(1);
		expect(items[0]!.itemId).toBe(idA);
		expect(items[0]!.description ?? '').toBe('');
		expect(items[0]!.invalidParams ?? []).not.toContain('description:');
		expect((items[0]!.invalidParams ?? []).some((p) => p.startsWith('description'))).toBe(false);
	});
});

describe('T042: defaultParamLines', () => {
	it('включает Description и все базовые ключи, строки валидны как параметры', () => {
		for (const locale of ['en', 'ru'] as const) {
			const lines = defaultParamLines(locale);
			expect(lines).toContain('  - Description: ');
			expect(lines).toEqual([
				'  - Priority: ',
				'  - Due: ',
				'  - Effort: ',
				'  - Energy: ',
				'  - Description: ',
				'  - Id: ',
			]);
			for (const line of lines) {
				expect(findParamKeyRange(line)?.from).toBe(4);
			}
		}
		const items = parseList(['- [ ] T', ...defaultParamLines('en')].join('\n'), () => undefined);
		expect(items[0]!.description ?? '').toBe('');
		expect((items[0]!.invalidParams ?? []).some((p) => p.startsWith('description'))).toBe(false);
	});
});


