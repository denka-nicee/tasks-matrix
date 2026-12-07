/**
 * Точечная запись пункта файла-списка (§7.9, FR-23, FR-15, NFR-3, NFR-4, NFR-5).
 *
 * - Находит пункт по `id` (строка `id:` → ближайший пункт выше) или по `line` + точному заголовку.
 * - Не найден / заголовок изменился → `Notice`, инвалидация кэша, без записи и без `refresh`.
 * - Меняет только целевые строки: символ чекбокса, строку параметра, удаление параметра
 *   с его многострочными продолжениями, добавление параметра после последнего параметра пункта.
 * - Добавляет `id` при первой записи; `Completed` при done/canceled, удаляет при todo/doing.
 * - Сохраняет `\r\n`/`\n` файла. После записи — инвалидация кэша файла + `refresh`.
 */

import { App, Notice, TFile } from 'obsidian';

import { generateId } from '../core/ids.js';
import { isoToday, today } from '../core/dates.js';
import { parseList } from '../core/parse-list.js';
import { t } from '../i18n/index.js';
import type { Status } from '../model/types.js';
import type { FileRef } from './write-note.js';

const CHECKBOX_RE = /^([-*+])\s+\[(.)\](\s+(.*))?$/;
const PARAM_RE = /^[-*+]\s+([^:\n]+):\s*(.*)$/;

type ListParam =
	| 'priority'
	| 'due'
	| 'effort'
	| 'energy'
	| 'subdomain'
	| 'quadrant'
	| 'completed'
	| 'boost'
	| 'description'
	| 'id'
	| 'depends-on';

const KEY_ALIAS: Record<ListParam, { en: string; ru: string }> = {
	priority: { en: 'Priority', ru: '\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442' },
	due: { en: 'Due', ru: '\u0421\u0440\u043e\u043a' },
	effort: { en: 'Effort', ru: '\u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b' },
	energy: { en: 'Energy', ru: '\u042d\u043d\u0435\u0440\u0433\u0438\u044f' },
	subdomain: { en: 'Subdomain', ru: '\u041f\u043e\u0434\u0434\u043e\u043c\u0435\u043d' },
	quadrant: { en: 'Quadrant', ru: '\u041a\u0432\u0430\u0434\u0440\u0430\u043d\u0442' },
	completed: { en: 'Completed', ru: '\u0417\u0430\u0432\u0435\u0440\u0448\u0435\u043d\u043e' },
	boost: { en: 'Boost', ru: '\u041f\u043e\u043f\u0440\u0430\u0432\u043a\u0430' },
	description: { en: 'Description', ru: '\u041e\u043f\u0438\u0441\u0430\u043d\u0438\u0435' },
	id: { en: 'Id', ru: '\u0418\u0434\u0435\u043d\u0442\u0438\u0444\u0438\u043a\u0430\u0442\u043e\u0440' },
	'depends-on': { en: 'Depends on', ru: '\u0417\u0430\u0432\u0438\u0441\u0438\u0442\u0020\u043e\u0442' },
};

const KEY_TEXT_TO_KEY: Record<string, ListParam> = {};

// Кириллица без literal-символов (§7.11: в src вне ru.ts кириллица запрещена).
const CYRILLIC_RE = /[\u0430-\u044f\u0451\u0410-\u042f\u0401]/;
for (const [key, aliases] of Object.entries(KEY_ALIAS)) {
	KEY_TEXT_TO_KEY[aliases.en] = key as ListParam;
	KEY_TEXT_TO_KEY[aliases.ru] = key as ListParam;
}

export interface ListItemChanges {
	title?: string;
	status?: Status;
	priority?: string;
	due?: string;
	effort?: string;
	energy?: string;
	subdomain?: string;
	quadrant?: string;
	completed?: string;
	boost?: string | number;
	description?: string;
	'depends-on'?: string;
}

export interface WriteListOptions {
	invalidateFile?: (path: string) => void;
	refresh?: () => void;
	// Перезаписать файл даже без явных изменений — используется для автоочистки
	// дубликатов параметров при чтении/рендеринге дашборда.
	force?: boolean;
}

interface ParamRef {
	index: number;
	key: ListParam;
	indent: number;
	keyText: string;
	value: string;
}

function indentOf(line: string): number {
	const match = line.match(/^ */);
	return match ? match[0].length : 0;
}

function statusToChar(status: Status): string {
	switch (status) {
		case 'todo':
			return ' ';
		case 'doing':
			return '/';
		case 'done':
			return 'x';
		case 'canceled':
			return '-';
	}
}

/**
 * Находит целевой пункт и границу его блока (до следующего пункта верхнего уровня).
 * По `id` — строка параметра `id:` ближайшего пункта выше; по `line` + точному заголовку.
 */
function findItem(
	body: string,
	idOrLine: string | number,
	expectedTitle?: string,
): { itemLine: number; blockEnd: number; itemId?: string } | null {
	// \r\n и одиночные \r нормализуются для разбора; количество строк не меняется.
	const normalized = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
	const items = parseList(normalized, () => undefined);
	const lineCount = normalized.split('\n').length;

	let target = -1;
	if (typeof idOrLine === 'string') {
		target = items.findIndex((item) => item.itemId === idOrLine);
	} else {
		target = items.findIndex((item) => item.line === idOrLine);
	}
	if (target === -1) return null;

	const item = items[target];
	if (item === undefined) return null;
	const itemLine = item.line;
	if (itemLine < 0 || itemLine >= lineCount) return null;
	// По `line` сверяем точный заголовок; по `id` идентификатор уже уникален.
	if (
		typeof idOrLine === 'number' &&
		expectedTitle !== undefined &&
		item.title !== expectedTitle
	) {
		return null;
	}
	const blockEnd = items[target + 1]?.line ?? lineCount;

	return { itemLine, blockEnd, itemId: item.itemId };
}

export async function writeListItem(
	app: App,
	file: TFile | FileRef,
	idOrLine: string | number,
	changes: ListItemChanges,
	options: WriteListOptions = {},
): Promise<void> {
	const { invalidateFile, refresh, force } = options;

	// Конфликт: файла нет в хранилище — без записи (§7.9, NFR-3).
	const target = app.vault.getAbstractFileByPath(file.path);
	if (!(target instanceof TFile)) {
		new Notice(t('notice.conflict', { name: file.basename }));
		invalidateFile?.(file.path);
		return;
	}

	const body = await app.vault.read(target);
	const eol = body.includes('\r\n') ? '\r\n' : '\n';
	const lines = body.split('\n').map((line) => line.replace(/\r$/, ''));

	const found = findItem(body, idOrLine, changes.title);
	if (found === null) {
		new Notice(t('notice.conflict', { name: file.basename }));
		invalidateFile?.(file.path);
		return;
	}

	const { itemLine, blockEnd, itemId } = found;
	const itemIndent = indentOf(lines[itemLine] ?? '');

	// Параметры пункта внутри его блока (до следующего пункта верхнего уровня).
	const existing: ParamRef[] = [];
	let lastParamIndex = -1;
	for (let i = itemLine + 1; i < blockEnd; i++) {
		const line = lines[i];
		if (line === undefined) continue;
		const indent = indentOf(line);
		if (indent === 0) continue;
		const content = line.slice(indent);
		const m = content.match(PARAM_RE);
		if (m === null) continue;
		const keyText = (m[1] ?? '').trim();
		const key = KEY_TEXT_TO_KEY[keyText];
		if (key === undefined) continue;
		existing.push({ index: i, key, indent, keyText, value: m[2] ?? '' });
		if (i > lastParamIndex) lastParamIndex = i;
	}

	const firstParam = existing[0];
	const lang =
		firstParam !== undefined && CYRILLIC_RE.test(firstParam.keyText)
			? 'ru'
			: 'en';
	const alias = (key: ListParam): string => KEY_ALIAS[key][lang];

	const indentStr = (n: number): string => ' '.repeat(n);

	const replacements: Record<number, string> = {};
	const deletions: Set<number> = new Set();
	const insertions: Record<number, string[]> = {};

	const insertAfter = lastParamIndex === -1 ? itemLine : lastParamIndex;
	const insertLines: string[] = [];

	const indentNew = firstParam !== undefined ? firstParam.indent : itemIndent + 2;

	// Убираем дубликаты ключей параметров: оставляем только первое вхождение,
	// остальные (и их многострочные продолжения) помечаем на удаление.
	const seenKeys = new Set<ListParam>();
	for (const ref of existing) {
		if (seenKeys.has(ref.key)) {
			deletions.add(ref.index);
			let j = ref.index + 1;
			while (j < blockEnd) {
				const line = lines[j];
				if (line === undefined) break;
				const indent = indentOf(line);
				if (indent <= ref.indent || line.trim() === '') break;
				deletions.add(j);
				j++;
			}
		} else {
			seenKeys.add(ref.key);
		}
	}

	// Символ чекбокса по статусу.
	if (changes.status !== undefined) {
		const m = (lines[itemLine] ?? '').match(CHECKBOX_RE);
		if (m !== null) {
			replacements[itemLine] = `${m[1]} [${statusToChar(changes.status)}]${m[3] ?? ''}`;
		}
	}

	// Completed по переходу статуса (и прямому полю completed при отсутствии перехода).
	let completedValue: string | undefined;
	if (changes.status === 'done' || changes.status === 'canceled') {
		completedValue = changes.completed ?? isoToday(today());
	} else if (changes.status === 'todo' || changes.status === 'doing') {
		completedValue = '';
	} else if ('completed' in changes) {
		completedValue = changes.completed;
	}

	const applyParam = (key: ListParam, value: string | undefined): void => {
		if (value === undefined || value === '') {
			const ref = existing.find((p) => p.key === key);
			if (ref === undefined) return;
			deletions.add(ref.index);
			let j = ref.index + 1;
			while (j < blockEnd) {
				const line = lines[j];
				if (line === undefined) break;
				const indent = indentOf(line);
				if (indent <= ref.indent || line.trim() === '') break;
				deletions.add(j);
				j++;
			}
			return;
		}
		const ref = existing.find((p) => p.key === key);
		if (ref !== undefined) {
			replacements[ref.index] = `${indentStr(ref.indent)}- ${ref.keyText}: ${value}`;
		} else {
			insertLines.push(`${indentStr(indentNew)}- ${alias(key)}: ${value}`);
		}
	};

	const simpleKeys = [
		'priority',
		'due',
		'effort',
		'energy',
		'subdomain',
		'quadrant',
		'boost',
		'description',
		'depends-on',
	] as const;
	for (const key of simpleKeys) {
		if (!(key in changes)) continue;
		const value = changes[key];
		if (value === undefined) continue;
		applyParam(key, String(value));
	}
	if (completedValue !== undefined) applyParam('completed', completedValue);

	// id must exist (FR-23).
	if (itemId === undefined) {
		insertLines.push(`${indentStr(indentNew)}- ${alias('id')}: ${generateId()}`);
	}

	if (insertLines.length > 0) {
		insertions[insertAfter] = insertLines;
	}

	const hasModification =
		Object.keys(replacements).length > 0 || deletions.size > 0 || insertLines.length > 0;
	if (!hasModification && !force) return;

	const result: string[] = [];
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (line === undefined) {
			const ins = insertions[i];
			if (ins !== undefined) result.push(...ins);
			continue;
		}
		if (deletions.has(i)) {
			const ins = insertions[i];
			if (ins !== undefined) result.push(...ins);
			continue;
		}
		result.push(replacements[i] ?? line);
		const ins = insertions[i];
		if (ins !== undefined) result.push(...ins);
	}

	const newBody = result.join(eol);
	await app.vault.modify(target, newBody);

	// После записи — инвалидация кэша файла + refresh (§7.9 п.6).
	invalidateFile?.(file.path);
	refresh?.();
}
