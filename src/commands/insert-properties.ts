/**
 * Команда `insert-properties` (§7.10, FR-20).
 *
 * Добавляет в frontmatter заметки/списка отсутствующие ключи шаблона пустыми
 * (`key:`), без комментариев. Существующие ключи и их значения не меняются,
 * порядок и переводы строк сохраняются. Если файла уже нет в хранилище —
 * `Notice` и без записи (NFR-3).
 *
 * Шаблон заметки: type, subdomain, priority, due, effort, energy, status,
 * completed, quadrant, boost, link. Шаблон списка: type, weight, subdomain.
 */

import { App, Notice, TFile } from 'obsidian';

import { t } from '../i18n/index.js';

const NOTE_KEYS = [
	'type',
	'subdomain',
	'priority',
	'due',
	'effort',
	'energy',
	'status',
	'completed',
	'quadrant',
	'boost',
	'link',
] as const;

const LIST_KEYS = ['type', 'weight', 'subdomain'] as const;

export interface InsertPropertiesOptions {
	invalidateFile?: (path: string) => void;
	refresh?: () => void;
}

function stripCr(line: string | undefined): string {
	return (line ?? '').replace(/\r$/, '');
}

function eolOf(body: string): string {
	return body.includes('\r\n') ? '\r\n' : '\n';
}

/** Тип файла: frontmatter `type: list` → список, иначе заметка. */
function detectType(app: App, file: TFile, body: string): 'list' | 'note' {
	const cachedType: unknown = app.metadataCache.getCache(file.path)?.frontmatter?.type;
	if (typeof cachedType === 'string') {
		return cachedType === 'list' ? 'list' : 'note';
	}

	const lines = body.split('\n');
	if (stripCr(lines[0]) !== '---') return 'note';
	for (let i = 1; i < lines.length; i++) {
		if (stripCr(lines[i]) === '---') break;
		const match = stripCr(lines[i]).match(/^type\s*:\s*(.*)$/);
		if (match !== null) {
			return (match[1] ?? '').trim() === 'list' ? 'list' : 'note';
		}
	}
	return 'note';
}

/** Вставляет недостающие ключи пустыми; существующие строки не трогает. */
function addMissingKeys(body: string, templateKeys: readonly string[]): string {
	const eol = eolOf(body);
	const suffix = eol === '\r\n' ? '\r' : '';
	const lines = body.split('\n');

	// Нет frontmatter — создаём блок целиком.
	if (stripCr(lines[0]) !== '---') {
		const block = ['---', ...templateKeys.map((key) => `${key}:`), '---', ''].join(eol);
		return block + body;
	}

	let closing = -1;
	for (let i = 1; i < lines.length; i++) {
		if (stripCr(lines[i]) === '---') {
			closing = i;
			break;
		}
	}
	// Незакрытый frontmatter — не трогаем файл, чтобы не повредить данные.
	if (closing === -1) return body;

	const existing = new Set<string>();
	for (let i = 1; i < closing; i++) {
		const match = stripCr(lines[i]).match(/^([A-Za-z0-9_-]+)\s*:/);
		if (match !== null && match[1] !== undefined) existing.add(match[1]);
	}

	const missing = templateKeys.filter((key) => !existing.has(key));
	if (missing.length === 0) return body;

	const inserted = missing.map((key) => `${key}:${suffix}`);
	const nextLines = [
		...lines.slice(0, closing),
		...inserted,
		...lines.slice(closing),
	];
	return nextLines.join('\n');
}

/**
 * Добавляет шаблон свойств в открытый файл (или в переданный `file`).
 * Существующие ключи не перезаписываются; при отсутствии файла — `Notice`.
 */
export async function insertProperties(
	app: App,
	file?: TFile | null,
	options: InsertPropertiesOptions = {},
): Promise<void> {
	const { invalidateFile, refresh } = options;
	const target = file ?? app.workspace.getActiveFile();
	if (!(target instanceof TFile)) return;

	if (!app.vault.getAbstractFileByPath(target.path)) {
		new Notice(t('notice.conflict', { name: target.basename }));
		invalidateFile?.(target.path);
		return;
	}

	const body = await app.vault.read(target);
	const type = detectType(app, target, body);
	const keys = type === 'list' ? LIST_KEYS : NOTE_KEYS;
	const next = addMissingKeys(body, keys);
	if (next === body) return;

	await app.vault.modify(target, next);
	invalidateFile?.(target.path);
	refresh?.();
}
