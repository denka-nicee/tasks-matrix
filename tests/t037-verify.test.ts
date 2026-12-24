/**
 * T037: независимая проверка — крайние случаи жирных ключей (§5.12) и
 * CSS-контракты панели/форм/липких заголовков (§5.8, §5.9, §5.11).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { App } from 'obsidian';

import {
	boldScoringParamKeys,
	findParamKeyRange,
} from '../src/editor/list-param-keys.js';

const css = readFileSync(join(process.cwd(), 'styles.css'), 'utf8');

const RUS_PRIORITY = '\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442';
const RUS_DUE = '\u0421\u0440\u043e\u043a';
const RUS_EFFORT = '\u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b';
const RUS_ENERGY = '\u042d\u043d\u0435\u0440\u0433\u0438\u044f';

describe('T037: findParamKeyRange — крайние случаи', () => {
	it('маркеры * и + и табы выделяют ключ с двоеточием', () => {
		expect(findParamKeyRange('  * Due: 2026-01-01')).toEqual({ from: 4, to: 8 });
		expect(findParamKeyRange('\t+ Effort: 30m')).toEqual({ from: 3, to: 10 });
		expect(findParamKeyRange('    - Energy:')).toEqual({ from: 6, to: 13 });
	});

	it('ru-ключи: диапазон ровно от начала ключа до двоеточия включительно', () => {
		const line = `  - ${RUS_DUE}: 20.12.2026`;
		const range = findParamKeyRange(line);
		expect(range).not.toBeNull();
		expect(line.slice(range!.from, range!.to)).toBe(`${RUS_DUE}:`);
		expect(findParamKeyRange(`  - ${RUS_EFFORT}:`)).toEqual({
			from: 4,
			to: 4 + RUS_EFFORT.length + 1,
		});
		expect(findParamKeyRange(`  - ${RUS_ENERGY}: `)).not.toBeNull();
	});

	it('подстрочные и похожие ключи не выделяются; известный Boost — выделяется', () => {
		expect(findParamKeyRange('  - PriorityX: high')).toBeNull();
		expect(findParamKeyRange('  - DueDate: 2026-01-01')).toBeNull();
		expect(findParamKeyRange('  - priority: high')).toBeNull();
		expect(findParamKeyRange('  - Boost: 1')).toEqual({ from: 4, to: 10 });
	});

	it('ru-ключ Priority алиас не путает с английским', () => {
		expect(findParamKeyRange(`  - ${RUS_PRIORITY}: high`)).toEqual({
			from: 4,
			to: 4 + RUS_PRIORITY.length + 1,
		});
	});
});

describe('T037: boldScoringParamKeys — крайние случаи', () => {
	function makeApp(type: string | undefined): App {
		const app = new App();
		(app.metadataCache as unknown as { getCache: (path: string) => unknown }).getCache = (
			path: string,
		) => (path === 'Tasks/Work/list.md' ? { frontmatter: { type } } : null);
		return app;
	}

	function nestedList(lines: string[]): HTMLElement {
		const ul = document.createElement('ul');
		const outer = document.createElement('li');
		const outerP = document.createElement('p');
		outerP.textContent = 'Task';
		outer.appendChild(outerP);
		const inner = document.createElement('ul');
		for (const line of lines) {
			const li = document.createElement('li');
			const p = document.createElement('p');
			p.textContent = line;
			li.appendChild(p);
			inner.appendChild(li);
		}
		outer.appendChild(inner);
		ul.appendChild(outer);
		return ul;
	}

	it('ru-алиасы в режиме чтения оборачиваются, значения не меняются', () => {
		const ul = nestedList([
			`${RUS_PRIORITY}: high`,
			`${RUS_DUE}: 20.12.2026`,
			`${RUS_EFFORT}: 1h`,
			`${RUS_ENERGY}: medium`,
		]);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));
		const keys = Array.from(ul.querySelectorAll('strong.task-matrix-param-key')).map(
			(el) => el.textContent,
		);
		expect(keys).toEqual([
			`${RUS_PRIORITY}:`,
			`${RUS_DUE}:`,
			`${RUS_EFFORT}:`,
			`${RUS_ENERGY}:`,
		]);
		const values = Array.from(ul.querySelectorAll('li > p')).map((p) => p.textContent);
		expect(values).toContain(`${RUS_DUE}: 20.12.2026`);
	});

	it('ключ не в начале текстового узла не выделяется', () => {
		const ul = nestedList(['Note: Priority: high']);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));
		expect(ul.querySelector('strong')).toBeNull();
	});

	it('ключ верхнего уровня (заголовок задачи) не выделяется', () => {
		const ul = document.createElement('ul');
		const li = document.createElement('li');
		const p = document.createElement('p');
		p.textContent = 'Priority: high';
		li.appendChild(p);
		ul.appendChild(li);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));
		expect(ul.querySelector('strong')).toBeNull();
	});

	it('несколько ключей в одном текстовом узле через перевод строки', () => {
		const ul = nestedList(['Priority: high\nDue: 2026-01-01\nId: tm-1']);
		boldScoringParamKeys(ul, 'Tasks/Work/list.md', makeApp('list'));
		const keys = Array.from(ul.querySelectorAll('strong.task-matrix-param-key')).map(
			(el) => el.textContent,
		);
		expect(keys).toEqual(['Priority:', 'Due:', 'Id:']);
	});
});

describe('T037: CSS-контракты (§5.8, §5.9, §5.11)', () => {
	it('панель: panel-toggle и panel--expanded удалены, поиск + «Фильтр» + сброс', () => {
		expect(css).not.toMatch(/\.task-matrix-panel-toggle\b/);
		expect(css).not.toMatch(/\.task-matrix-panel--expanded\b/);
		expect(css).toMatch(/\.task-matrix-filter-toggle,[\s\S]*?flex:\s*0 0 auto;/);
		expect(css).toMatch(/\.task-matrix-search-input\s*\{[^}]*flex:\s*1 1 auto;/);
	});

	it('липкие заголовки: position sticky с согласованными top и непрозрачным фоном', () => {
		expect(css).toMatch(
			/\.task-matrix-quadrant-title\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*background:\s*var\(--background-secondary\);/,
		);
		expect(css).toMatch(
			/\.task-matrix-domain-title\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*background:\s*var\(--background-primary\);/,
		);
		expect(css).toMatch(
			/\.task-matrix-quadrant \.task-matrix-domain-title\s*\{[^}]*top:\s*31px;[^}]*background:\s*var\(--background-secondary\);/,
		);
		expect(css).toMatch(
			/\.task-matrix-quadrant-title\s*\{[^}]*border-bottom:\s*1px solid var\(--background-modifier-border\);/,
		);
		expect(css).toMatch(
			/\.task-matrix-domain-title\s*\{[^}]*border-bottom:\s*1px solid var\(--background-modifier-border\);/,
		);
		expect(css).toMatch(/\.task-matrix-content\s*\{[^}]*overflow:\s*visible;/);
	});

	it('формы: сетка minmax(0,1fr) auto, поля без min-width и max-width 100%', () => {
		expect(css).toMatch(
			/\.task-matrix-form-field,\s*\.task-matrix-edit-field\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\) auto;/,
		);
		expect(css).toMatch(
			/\.task-matrix-edit-field textarea\s*\{[^}]*min-width:\s*0;[^}]*max-width:\s*100%;/,
		);
		expect(css).toMatch(
			/\.task-matrix-form-field textarea,\s*\.task-matrix-edit-field textarea\s*\{[^}]*overflow-wrap:\s*anywhere;/,
		);
		expect(css).toMatch(/\.task-matrix-overlay\s*\{[^}]*overflow:\s*hidden;/);
	});

	it('жирные ключи: класс task-matrix-param-key задаёт font-weight 700', () => {
		expect(css).toMatch(/\.task-matrix-param-key\s*\{[^}]*font-weight:\s*700;/);
	});
});
