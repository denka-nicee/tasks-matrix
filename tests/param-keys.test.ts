/**
 * T037: жирные ключи параметров оценки в файле-списке (§5.12).
 */

import { describe, expect, it } from 'vitest';
import { App } from 'obsidian';

import {
	SCORING_PARAM_KEYS,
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

	it('остальные ключи и строки не выделяются', () => {
		expect(findParamKeyRange('  - Id: tm-1')).toBeNull();
		expect(findParamKeyRange('  - Subdomain: x')).toBeNull();
		expect(findParamKeyRange('  - Description: text')).toBeNull();
		expect(findParamKeyRange('  - Boost: 1.5')).toBeNull();
		expect(findParamKeyRange('  - Completed: 2026-01-01')).toBeNull();
		expect(findParamKeyRange('- [ ] Priority: high')).toBeNull();
		expect(findParamKeyRange('- Priority: high')).toBeNull();
		expect(findParamKeyRange('  - Priority high')).toBeNull();
		expect(findParamKeyRange('Priority: high')).toBeNull();
	});

	it('SCORING_PARAM_KEYS содержит ровно 8 ключей', () => {
		expect([...SCORING_PARAM_KEYS]).toHaveLength(8);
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

	it('Id/Description/Boost/Completed не выделяются', () => {
		const ul = nestedList(['Id: tm-1', 'Description: x', 'Boost: 1', 'Completed: 2026-01-01']);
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
