/**
 * Статические проверки кода (§8.3, NFR-1, NFR-6, NFR-9).
 *
 * Скан всех TypeScript-файлов в `src`:
 * - запрещены Node/Electron-модули и `node:*`;
 * - запрещены сетевые API (`fetch`, `XMLHttpRequest`, `requestUrl`) и `eval`;
 * - `model`/`core` не импортируют `obsidian`.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

function walk(dir: string): string[] {
	const result: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) {
			result.push(...walk(full));
			continue;
		}
		if (entry.endsWith('.ts')) result.push(full);
	}
	return result;
}

const files = walk(SRC);
const read = (file: string): string => readFileSync(file, 'utf8');
const rel = (file: string): string => relative(SRC, file).replace(/\\/g, '/');

const FORBIDDEN_IMPORTS = [
	/from\s+['"]fs['"]/,
	/from\s+['"]node:fs['"]/,
	/from\s+['"]path['"]/,
	/from\s+['"]node:path['"]/,
	/from\s+['"]child_process['"]/,
	/from\s+['"]node:child_process['"]/,
	/from\s+['"]electron['"]/,
	/from\s+['"]node:[^'"]+['"]/,
	/require\s*\(\s*['"]/,
];

const FORBIDDEN_CALLS = [
	/\bfetch\s*\(/,
	/\bXMLHttpRequest\b/,
	/\brequestUrl\s*\(/,
	/\beval\s*\(/,
	/\.innerHTML\s*=/,
	/\.outerHTML\s*=/,
];

describe('src — запрещённые импорты (§8.3, NFR-1)', () => {
	it('нет Node/Electron-модулей и require()', () => {
		const offenders: string[] = [];
		for (const file of files) {
			const code = read(file);
			for (const pattern of FORBIDDEN_IMPORTS) {
				if (pattern.test(code)) offenders.push(`${rel(file)}: ${pattern}`);
			}
		}
		expect(offenders).toEqual([]);
	});
});

describe('src — сеть и eval (§8.3, NFR-6)', () => {
	it('нет fetch, XMLHttpRequest, requestUrl, eval', () => {
		const offenders: string[] = [];
		for (const file of files) {
			const code = read(file);
			for (const pattern of FORBIDDEN_CALLS) {
				if (pattern.test(code)) offenders.push(`${rel(file)}: ${pattern}`);
			}
		}
		expect(offenders).toEqual([]);
	});
});

describe('src — слои без obsidian (§8.3, NFR-9)', () => {
	it('model и core не импортируют obsidian', () => {
		const offenders = files
			.filter((file) => /^(model|core)\//.test(rel(file)))
			.filter((file) => /from\s+['"]obsidian['"]/.test(read(file)))
			.map(rel);
		expect(offenders).toEqual([]);
	});
});
