/**
 * T037: жирные ключи параметров оценки в файле-списке (§5.12).
 */

import { describe, expect, it } from 'vitest';
import { App } from 'obsidian';

import {
	PARAM_KEYS,
	boldScoringParamKeys,
	findParamKeyRange,
} from '../src/editor/list-param-keys.js';
import { setLocale } from '../src/i18n/index.js';

setLocale('en');

const RUS_PRIORITY = '\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442';
const RUS_DUE = '\u0421\u0440\u043e\u043a';
const RUS_EFFORT = '\u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b';
const RUS_ENERGY = '\u042d\u043d\u0435\u0440\u0433\u0438\u044f';

describe('T037: findParamKeyRange — ключи оценки (§5.12)', () => {
	it('находит Priority, Due, Effort, Energy с двоеточием', () => {
		expect(findParamKeyRange('  - Priority: high')).toEqual({ from: 4, to: 13 });
		expect(findParamKeyRange('  - Due: 2026-01-01')).toEqual({ from: 4, to: 8 });
		expect(findParamKeyRange('  - Effort: 1h')).toEqual({ from: 4, to: 11 });
		expect(findParamKeyRange('  - Energy: medium')).toEqual({ from: 4, to: 11 });
	});

	it('находит русские алиасы', () => {
		expect(findParamKeyRange(`  - ${RUS_PRIORITY}: high`)).toEqual({
			from: 4,
			to: 4 + RUS_PRIORITY.length + 1,
		});
		expect(findParamKeyRange(`\t- ${RUS_DUE}:`)).not.toBeNull();
		expect(findParamKeyRange(`  - ${RUS_EFFORT}: 2h`)).not.toBeNull();
		expect(findParamKeyRange(`  - ${RUS_ENERGY}: high`)).not.toBeNull();
	});

	it('все ключи параметров списка (en/ru) — жирные, с двоеточием', () => {
		const keys: Array<[string, number]> = [
			['  - Id: tm-1', 4],
			['  - Description: text', 4],
			['  - Subdomain: x', 4],
			['  - Boost: 1.5', 4],
			['  - Completed: 2026-01-01', 4],
			['  - Quadrant: q1', 4],
			['  - Depends on: tm-2', 4],
			['\t- Id:', 3],
		];
		for (const [line, from] of keys) {
			const key = line.slice(from, line.indexOf(':') + 1);
			expect(findParamKeyRange(line)).toEqual({ from, to: from + key.length });
		}
		expect(findParamKeyRange('  - Поддомен: x')).not.toBeNull();
		expect(findParamKeyRange('  - Квадрант: q1')).not.toBeNull();
		expect(findParamKeyRange('  - Завершено: 2026-01-01')).not.toBeNull();
		expect(findParamKeyRange('  - Поправка: 1')).not.toBeNull();
		expect(findParamKeyRange('  - Описание: x')).not.toBeNull();
		expect(findParamKeyRange('  - Идентификатор: tm-1')).not.toBeNull();
		expect(findParamKeyRange('  - Зависит от: tm-2')).not.toBeNull();
	});

	it('не параметр: неизвестный ключ, строка без маркера, чекбокс, без двоеточия', () => {
		expect(findParamKeyRange('  - Foo: bar')).toBeNull();
		expect(findParamKeyRange('- [ ] Priority: high')).toBeNull();
		expect(findParamKeyRange('- Priority: high')).toBeNull();
		expect(findParamKeyRange('  - Priority high')).toBeNull();
		expect(findParamKeyRange('Priority: high')).toBeNull();
	});

	it('PARAM_KEYS содержит все алиасы PARAM_ALIASES (22)', () => {
		expect(PARAM_KEYS).toHaveLength(22);
		expect(PARAM_KEYS).toContain('Id');
		expect(PARAM_KEYS).toContain('Description');
		expect(PARAM_KEYS).toContain('Depends on');
	});
});

describe('T037: boldScoringParamKeys — режим чтения', () => {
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
		parent.appendChild(nested);
		for (const text of texts) {
			const li = document.createElement('li');
			const p = document.createElement('p');
			p.textContent = text;
			li.appendChild(p);
			nested.appendChild(li);
		}
		ul.appendChild(parent);
		return ul;
	}

	it('оборачивает ключ с двоеточием в <strong> внутри li, значения не трогает', () => {
		const ul = nestedList(['Priority: high']);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));

		const strong = ul.querySelector('strong.task-matrix-param-key');
		expect(strong).not.toBeNull();
		expect(strong?.textContent).toBe('Priority:');
		const p = strong?.parentElement;
		expect(p?.textContent).toBe('Priority: high');
	});

	it('Id/Description/Boost/Completed тоже жирные; значение — нет', () => {
		const ul = nestedList(['Id: tm-1', 'Description: x', 'Boost: 1', 'Completed: 2026-01-01']);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));
		const strongs = Array.from(ul.querySelectorAll('strong.task-matrix-param-key')).map(
			(st) => st.textContent,
		);
		expect(strongs).toEqual(['Id:', 'Description:', 'Boost:', 'Completed:']);
		expect(ul.querySelector('strong')?.textContent).not.toContain('tm-1');
	});

	it('неизвестный ключ не выделяется', () => {
		const ul = nestedList(['Foo: bar']);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));
		expect(ul.querySelector('strong')).toBeNull();
	});

	it('файл не type: list — ничего не меняется', () => {
		const ul = nestedList(['Priority: high']);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('task'));
		boldScoringParamKeys(ul, 'Tasks/Other.md', makeApp('list'));
		expect(ul.querySelector('strong')).toBeNull();
	});

	it('вне li и внутри code не выделяется', () => {
		const root = document.createElement('div');
		const p = document.createElement('p');
		p.textContent = 'Priority: high';
		root.appendChild(p);
		const pre = document.createElement('pre');
		pre.textContent = 'Priority: high';
		root.appendChild(pre);
		boldScoringParamKeys(root, 'Tasks/Work/list.md', makeApp('list'));
		expect(root.querySelector('strong')).toBeNull();
	});
});
