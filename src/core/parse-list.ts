/**
 * Pure parser for `type: list` files (§6.4, §7.1).
 *
 * Turns a list file body into top-level checklist items with parameters,
 * subtasks and link data. Imports nothing from Obsidian or Node.
 *
 * - Upper level: `^([-*+])\s+\[(.)\]\s+(.*)$` at indent 0.
 * - Statuses: `[ ]` todo, `[/]` doing, `[xX]` done, `[-]` canceled.
 * - Parameters: indented `- Key: value` lines with known en/ru aliases.
 * - Indentation counts tabs as one unit (`\t` = 2 spaces).
 * - Multiline value: continuation lines indented more than the key, until
 *   the next known key or a line at/below the key's indent.
 * - Subtasks: checkbox lines with indent > 0; `canceled` counts in `total`
 *   only.
 * - Unknown indented lines are kept in `raw` and never become parameters.
 * - `fileLanguage` is accepted for signature compatibility; the parser
 *   recognises both languages regardless of it (§6.4).
 */

import type { Quadrant, Status, TaskSource } from '../model/types.js';

export interface ListItem {
	source: TaskSource;      // 'list'
	line: number;            // 0-based строка пункта верхнего уровня
	order: number;           // позиция в файле = индекс строки
	title: string;           // текст без первой ссылки [[...]]
	displayTitle: string;    // алиас ссылки, иначе target, иначе текст
	linkTarget?: string;     // цель первой [[target|alias]]
	linkPath?: string;       // результат linkResolver(target)
	itemId?: string;         // из параметра `id` (`tm-…`)
	status: Status;          // по символу чекбокса
	priority?: string;
	due?: string;            // ISO YYYY-MM-DD
	effort?: string;
	energy?: string;
	subdomain?: string;
	manualQuadrant?: Quadrant; // только q1..q4
	completed?: string;      // ISO-дата
	boost?: number;
	description?: string;    // значение `Description` (многострочное)
	subtasks: { total: number; done: number };
	raw?: string[];          // неизвестные подпункты, не потеряны
	/** Param keys/values that look invalid (for UI warning). */
	invalidParams?: string[];
}

export type ListParam =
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

export const PARAM_ALIASES: Record<ListParam, string[]> = {
	priority: ['Priority', '\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442'],
	due: ['Due', '\u0421\u0440\u043e\u043a'],
	effort: ['Effort', '\u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b'],
	energy: ['Energy', '\u042d\u043d\u0435\u0440\u0433\u0438\u044f'],
	subdomain: ['Subdomain', '\u041f\u043e\u0434\u0434\u043e\u043c\u0435\u043d'],
	quadrant: ['Quadrant', '\u041a\u0432\u0430\u0434\u0440\u0430\u043d\u0442'],
	completed: ['Completed', '\u0417\u0430\u0432\u0435\u0440\u0448\u0435\u043d\u043e'],
	boost: ['Boost', '\u041f\u043e\u043f\u0440\u0430\u0432\u043a\u0430'],
	description: ['Description', '\u041e\u043f\u0438\u0441\u0430\u043d\u0438\u0435'],
	id: ['Id', '\u0418\u0434\u0435\u043d\u0442\u0438\u0444\u0438\u043a\u0430\u0442\u043e\u0440'],
	'depends-on': ['Depends on', '\u0417\u0430\u0432\u0438\u0441\u0438\u0442\u0020\u043e\u0442'],
};

const ALIAS_TO_KEY: Record<string, ListParam> = {};
for (const [key, aliases] of Object.entries(PARAM_ALIASES)) {
	for (const alias of aliases) {
		ALIAS_TO_KEY[alias] = key as ListParam;
	}
}

const CHECKBOX_RE = /^([-*+])\s+\[(.)\](\s+(.*))?$/;
const PARAM_RE = /^[-*+]\s+([^:\n]+):\s*(.*)$/;
const LINK_RE = /\[\[([^|\]]+)(?:\|([^\]]*))?\]\]/;
const QUADRANT_RE = /^q[1-4]$/;
const TAB_WIDTH = 2;
const LIST_MARKER_RE = /^[-*+][ \t]+/;

/** Визуальный отступ строки и длина ведущих пробельных символов. */
function leadingWhitespace(line: string): { width: number; length: number } {
	let width = 0;
	let index = 0;
	while (index < line.length) {
		const char = line[index];
		if (char === ' ') width += 1;
		else if (char === '\t') width += TAB_WIDTH;
		else break;
		index += 1;
	}
	return { width, length: index };
}

function dedentLine(line: string, amount: number): string {
	if (amount <= 0) return line;
	let width = 0;
	let index = 0;
	while (index < line.length) {
		const char = line[index];
		const charWidth = char === ' ' ? 1 : char === '\t' ? TAB_WIDTH : 0;
		if (charWidth === 0 || width + charWidth > amount) break;
		width += charWidth;
		index += 1;
	}
	return line.slice(index);
}

function buildDescription(inline: string, rawLines: string[]): string {
	const lines = [...rawLines];
	while (lines.length > 0 && (lines[lines.length - 1] ?? '').trim() === '') {
		lines.pop();
	}
	const hasInline = inline.trim() !== '';
	if (!hasInline) {
		while (lines.length > 0 && (lines[0] ?? '').trim() === '') {
			lines.shift();
		}
	}
	const widths = lines
		.filter((line) => line.trim() !== '')
		.map((line) => leadingWhitespace(line).width);
	const commonIndent = widths.length > 0 ? Math.min(...widths) : 0;
	const normalized = lines.map((line) => {
		if (line.trim() === '') return '';
		const dedented = dedentLine(line, commonIndent);
		return dedented.replace(LIST_MARKER_RE, '').trimEnd();
	});
	const result = hasInline ? [inline.trimEnd(), ...normalized] : normalized;
	return result.join('\n');
}

function statusOf(char: string): Status {
	switch (char) {
		case ' ':
			return 'todo';
		case '/':
			return 'doing';
		case 'x':
		case 'X':
			return 'done';
		case '-':
			return 'canceled';
		default:
			return 'todo';
	}
}

function isValidParamValue(key: ListParam, value: string): boolean {
	if (value.trim() === '') return true; // empty is allowed (user can fill later)
	switch (key) {
		case 'due':
			return /^(\d{4}-\d{2}-\d{2}|\d{2}\.\d{2}\.\d{4})$/.test(value.trim());
		case 'effort':
			return /^(\d+(\.\d+)?\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours))$/i.test(value.trim()) || /^(\d+)\s*:(\d{1,2})$/.test(value.trim());
		case 'quadrant':
			return /^(q[1-4]|[1-4])$/i.test(value.trim());
		case 'completed':
			return /^\d{4}-\d{2}-\d{2}(T.*)?$/.test(value.trim());
		case 'boost':
			return Number.isFinite(Number(value.trim()));
		case 'id':
			return /^tm-[a-z0-9]+$/i.test(value.trim()) || value.trim().length > 0;
		case 'depends-on':
		case 'subdomain':
		case 'description':
			return true;
		default:
			return true;
	}
}

function applyParam(item: ListItem, key: ListParam, value: string): void {
	if (!isValidParamValue(key, value)) {
		item.invalidParams = item.invalidParams ?? [];
		item.invalidParams.push(`${key}:${value}`);
	}
	switch (key) {
		case 'description':
			item.description = value;
			break;
		case 'id':
			item.itemId = value;
			break;
		case 'priority':
			item.priority = value;
			break;
		case 'due':
			item.due = value;
			break;
		case 'effort':
			item.effort = value;
			break;
		case 'energy':
			item.energy = value;
			break;
		case 'subdomain':
			item.subdomain = value;
			break;
		case 'quadrant':
			if (QUADRANT_RE.test(value)) {
				item.manualQuadrant = value as Quadrant;
			}
			break;
		case 'completed':
			item.completed = value;
			break;
		case 'boost': {
			const number = Number(value);
			if (Number.isFinite(number)) {
				item.boost = number;
			}
			break;
		}
		case 'depends-on':
			// §6.4: зарезервировано, в v1 игнорируется.
			break;
	}
}

function newItem(
	line: number,
	text: string,
	statusChar: string,
	linkResolver: (target: string) => string | undefined,
): ListItem {
	const link = text.match(LINK_RE);
	let title = text;
	let linkTarget: string | undefined;
	let displayTitle = text;

	if (link !== null) {
		const target = link[1] ?? '';
		const alias = link[2];
		linkTarget = target;
		displayTitle = alias ? alias : target;
		// Убранная ссылка заменяется пробелом, лишние пробелы сжимаются.
		title =
			text.slice(0, link.index ?? 0) +
			' ' +
			text.slice((link.index ?? 0) + (link[0] ?? '').length);
		title = title.replace(/\s+/g, ' ').trim();
	}

	const linkPath =
		linkTarget !== undefined ? linkResolver(linkTarget) : undefined;

	return {
		source: 'list',
		line,
		order: line,
		title,
		displayTitle,
		...(linkTarget !== undefined ? { linkTarget } : {}),
		...(linkPath !== undefined && linkPath !== '' ? { linkPath } : {}),
		status: statusOf(statusChar),
		subtasks: { total: 0, done: 0 },
	};
}

function addSubtask(item: ListItem, char: string): void {
	item.subtasks.total += 1;
	if (char === 'x' || char === 'X') {
		item.subtasks.done += 1;
	}
}

export function parseList(
	body: string,
	linkResolver: (target: string) => string | undefined,
	fileLanguage?: 'en' | 'ru',
): ListItem[] {
	// fileLanguage задán для совместимости сигнатуры: парсер принимает
	// ключи на обоих языках независимо от языка файла (§6.4).
	void fileLanguage;

	const lines = body.split('\n');
	const items: ListItem[] = [];
	let current: ListItem | null = null;
	let openKey: ListParam | null = null;
	let openIndent = 0;
	let openInline = '';
	const openLines: string[] = [];
	const seenKeys = new Set<ListParam>(); // ключи, уже применённые для текущего пункта

	function closeParam(item: ListItem | null): void {
		if (openKey !== null && item !== null) {
			const value =
				openKey === 'description'
					? buildDescription(openInline, openLines)
					: [openInline, ...openLines.map((line) => line.trim()).filter((line) => line !== '')].join('\n');
			applyParam(item, openKey, value);
		}
		openKey = null;
		openIndent = 0;
		openInline = '';
		openLines.length = 0;
	}

	function startItem(): void {
		seenKeys.clear();
	}

	for (let index = 0; index < lines.length; index++) {
		const line = lines[index];
		if (line === undefined) continue;
		const whitespace = leadingWhitespace(line);
		const indent = whitespace.width;
		const content = line.slice(whitespace.length);
		const checkbox = content.match(CHECKBOX_RE);

		if (checkbox !== null && indent === 0) {
			closeParam(current);
			current = newItem(
				index,
				(checkbox[4] ?? '').trim(),
				checkbox[2] ?? ' ',
				linkResolver,
			);
			items.push(current);
			startItem();
			continue;
		}

		if (current === null) continue;

		if (line.trim() === '') {
			if (openKey === 'description') openLines.push(line);
			continue;
		}

		if (checkbox !== null && indent > 0) {
			closeParam(current);
			addSubtask(current, checkbox[2] ?? ' ');
			continue;
		}

		if (indent > 0) {
			const param = content.match(PARAM_RE);
			const paramKey =
				param !== null ? ALIAS_TO_KEY[(param[1] ?? '').trim()] : undefined;
			const descriptionContinuation =
				openKey === 'description' && indent > openIndent;

			if (!descriptionContinuation && param !== null && paramKey !== undefined) {
				if (seenKeys.has(paramKey)) {
					// дубль ключа в одном пункте — помечаем и игнорируем значение.
					current.invalidParams = current.invalidParams ?? [];
					current.invalidParams.push(`duplicate:${paramKey}`);
					continue;
				}
				closeParam(current);
				openKey = paramKey;
				openIndent = indent;
				openInline = param[2] ?? '';
				openLines.length = 0;
				seenKeys.add(paramKey);
				continue;
			}

			if (openKey !== null && indent > openIndent) {
				if (openKey === 'description') openLines.push(line);
				else openLines.push(line.trim());
				continue;
			}

			closeParam(current);
			if (line.trim() !== '') {
				(current.raw ??= []).push(line);
			}
			continue;
		}

		// indent === 0, не чекбокс: новый заголовок/текст закрывает открытый параметр.
		closeParam(current);
	}

	closeParam(current);
	// Flag missing core params for UI warning (do not mutate content here).
	for (const item of items) {
		const missing: string[] = [];
		if (!item.priority) missing.push('priority');
		if (!item.due) missing.push('due');
		if (!item.effort) missing.push('effort');
		if (!item.energy) missing.push('energy');
		if (!item.itemId) missing.push('id');
		if (missing.length > 0) {
			item.invalidParams = item.invalidParams ?? [];
			for (const m of missing) {
				const tag = `missing:${m}`;
				if (!item.invalidParams.includes(tag)) item.invalidParams.push(tag);
			}
		}
	}
	return items;
}
