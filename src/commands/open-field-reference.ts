/**
 * Команда `open-field-reference` (§7.10, FR-19).
 *
 * Создаёт/перезаписывает `<root>/_Auto Eisenhower Matrix Fields.md` на языке интерфейса.
 * Таблица содержит: ключ, подпись EN, подпись RU, допустимые значения и
 * псевдонимы параметров списка. Допустимые значения приоритета/трудозатрат/
 * энергии строятся из настроек (§11, п.4).
 *
 * Файл справочника начинается с `_`, поэтому скан хранилища его пропускает
 * и он не попадает в вид как задача (`scan.ts`).
 */

import { App, TFile } from 'obsidian';

import { getLocale, type Locale } from '../i18n/index.js';
import type { TaskMatrixSettings } from '../model/types.js';

const FILE_NAME = '_Auto Eisenhower Matrix Fields.md';

interface ReferenceText {
	title: string;
	note: string;
	headers: [string, string, string, string, string];
}

const TEXT: Record<Locale, ReferenceText> = {
	en: {
		title: 'Auto Eisenhower Matrix field reference',
		note:
			'Note frontmatter keys are English-only. List parameters accept English and Russian keys; values should use plugin formats (settings ids like high/medium/low, ISO date YYYY-MM-DD, effort like 1h/30m).',
		headers: ['Key', 'Label (EN)', 'Label (RU)', 'Allowed values', 'Aliases'],
	},
	ru: {
		title:
			'\u0421\u043f\u0440\u0430\u0432\u043e\u0447\u043d\u0438\u043a \u043f\u043e\u043b\u0435\u0439 Auto Eisenhower Matrix',
		note:
			'\u041a\u043b\u044e\u0447\u0438 frontmatter \u0437\u0430\u043c\u0435\u0442\u043a\u0438 \u2014 \u0442\u043e\u043b\u044c\u043a\u043e \u0430\u043d\u0433\u043b\u0438\u0439\u0441\u043a\u0438\u0435. \u041f\u0430\u0440\u0430\u043c\u0435\u0442\u0440\u044b \u0441\u043f\u0438\u0441\u043a\u0430 \u0447\u0438\u0442\u0430\u044e\u0442\u0441\u044f \u043d\u0430 \u0430\u043d\u0433\u043b\u0438\u0439\u0441\u043a\u043e\u043c \u0438 \u0440\u0443\u0441\u0441\u043a\u043e\u043c; \u0437\u043d\u0430\u0447\u0435\u043d\u0438\u044f \u043b\u0443\u0447\u0448\u0435 \u043f\u0438\u0441\u0430\u0442\u044c \u0432 \u0444\u043e\u0440\u043c\u0430\u0442\u0435, \u043a\u043e\u0442\u043e\u0440\u044b\u0439 \u043f\u043e\u043d\u0438\u043c\u0430\u0435\u0442 \u043f\u043b\u0430\u0433\u0438\u043d (id \u0438\u0437 \u043d\u0430\u0441\u0442\u0440\u043e\u0435\u043a / ISO-\u0434\u0430\u0442\u0430 / \u0447\u0438\u0441\u043b\u043e).',
		headers: [
			'\u041a\u043b\u044e\u0447',
			'\u041f\u043e\u0434\u043f\u0438\u0441\u044c (EN)',
			'\u041f\u043e\u0434\u043f\u0438\u0441\u044c (RU)',
			'\u0414\u043e\u043f\u0443\u0441\u0442\u0438\u043c\u044b\u0435 \u0437\u043d\u0430\u0447\u0435\u043d\u0438\u044f',
			'\u041f\u0441\u0435\u0432\u0434\u043e\u043d\u0438\u043c\u044b',
		],
	},
};

interface FieldRow {
	key: string;
	en: string;
	ru: string;
	values: Record<Locale, string>;
	aliases: string;
}

/** Одинаковое значение в обоих языках (id, ISO-дата, перечисления-ключи). */
function same(value: string): Record<Locale, string> {
	return { en: value, ru: value };
}

function normalizeRoot(tasksRoot: string): string {
	return tasksRoot.replace(/^\/+|\/+$/g, '');
}

function cell(value: string): string {
	return value.replace(/\|/g, '\\|');
}

function dictionaryValues<T extends { id: string; label?: string }>(
	items: T[],
	format: (item: T) => string,
): string {
	if (items.length === 0) return '—';
	return items.map((item) => format(item)).join(', ');
}

function buildRows(settings: TaskMatrixSettings): FieldRow[] {
	const priorities = dictionaryValues(
		settings.priorities,
		(item) => item.label ?? item.id,
	);
	const energies = dictionaryValues(
		settings.energies,
		(item) => item.label ?? item.id,
	);

	return [
		{
			key: 'type',
			en: 'Type',
			ru: '\u0422\u0438\u043f',
			values: same('task | list'),
			aliases: '—',
		},
		{
			key: 'weight',
			en: 'Weight',
			ru: '\u0412\u0435\u0441',
			values: { en: 'number', ru: '\u0447\u0438\u0441\u043b\u043e' },
			aliases: '—',
		},
		{
			key: 'subdomain',
			en: 'Subdomain',
			ru: '\u041f\u043e\u0434\u0434\u043e\u043c\u0435\u043d',
			values: same('id'),
			aliases: 'Subdomain / \u041f\u043e\u0434\u0434\u043e\u043c\u0435\u043d',
		},
		{
			key: 'priority',
			en: 'Priority',
			ru: '\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442',
			values: same(priorities),
			aliases: 'Priority / \u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442',
		},
		{
			key: 'due',
			en: 'Due',
			ru: '\u0421\u0440\u043e\u043a',
			values: same('ISO date YYYY-MM-DD'),
			aliases: 'Due / \u0421\u0440\u043e\u043a',
		},
		{
			key: 'effort',
			en: 'Effort',
			ru: '\u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b',
			values: same('minutes/hours (90m, 2h, 1h30m)'),
			aliases:
				'Effort / \u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b',
		},
		{
			key: 'energy',
			en: 'Energy',
			ru: '\u042d\u043d\u0435\u0440\u0433\u0438\u044f',
			values: same(energies),
			aliases: 'Energy / \u042d\u043d\u0435\u0440\u0433\u0438\u044f',
		},
		{
			key: 'status',
			en: 'Status',
			ru: '\u0421\u0442\u0430\u0442\u0443\u0441',
			values: same('todo | doing | done | canceled'),
			aliases: '—',
		},
		{
			key: 'completed',
			en: 'Completed',
			ru: '\u0417\u0430\u0432\u0435\u0440\u0448\u0435\u043d\u043e',
			values: same('ISO date YYYY-MM-DD'),
			aliases: 'Completed / \u0417\u0430\u0432\u0435\u0440\u0448\u0435\u043d\u043e',
		},
		{
			key: 'quadrant',
			en: 'Quadrant',
			ru: '\u041a\u0432\u0430\u0434\u0440\u0430\u043d\u0442',
			values: same('q1 | q2 | q3 | q4'),
			aliases: 'Quadrant / \u041a\u0432\u0430\u0434\u0440\u0430\u043d\u0442',
		},
		{
			key: 'boost',
			en: 'Boost',
			ru: '\u041f\u043e\u043f\u0440\u0430\u0432\u043a\u0430',
			values: { en: 'number', ru: '\u0447\u0438\u0441\u043b\u043e' },
			aliases: 'Boost / \u041f\u043e\u043f\u0440\u0430\u0432\u043a\u0430',
		},
		{
			key: 'link',
			en: 'Link',
			ru: '\u0421\u0441\u044b\u043b\u043a\u0430',
			values: { en: 'text', ru: '\u0442\u0435\u043a\u0441\u0442' },
			aliases: '—',
		},
		{
			key: 'description',
			en: 'Description',
			ru: '\u041e\u043f\u0438\u0441\u0430\u043d\u0438\u0435',
			values: { en: 'text', ru: '\u0442\u0435\u043a\u0441\u0442' },
			aliases: 'Description / \u041e\u043f\u0438\u0441\u0430\u043d\u0438\u0435',
		},
		{
			key: 'id',
			en: 'Id',
			ru: '\u0418\u0434\u0435\u043d\u0442\u0438\u0444\u0438\u043a\u0430\u0442\u043e\u0440',
			values: same('tm-xxxxxxxx'),
			aliases: 'Id / \u0418\u0434\u0435\u043d\u0442\u0438\u0444\u0438\u043a\u0430\u0442\u043e\u0440',
		},
		{
			key: 'depends-on',
			en: 'Depends on',
			ru: '\u0417\u0430\u0432\u0438\u0441\u0438\u0442 \u043e\u0442',
			values: { en: 'reserved', ru: '\u0437\u0430\u0440\u0435\u0437\u0435\u0440\u0432\u0438\u0440\u043e\u0432\u0430\u043d\u043e' },
			aliases:
				'Depends on / \u0417\u0430\u0432\u0438\u0441\u0438\u0442 \u043e\u0442',
		},
	];
}

function buildReference(settings: TaskMatrixSettings, locale: Locale): string {
	const text = TEXT[locale];
	const rows = buildRows(settings);

	const lines: string[] = [
		`# ${text.title}`,
		'',
		text.note,
		'',
		`| ${text.headers.join(' | ')} |`,
		'| --- | --- | --- | --- | --- |',
	];
	for (const row of rows) {
		lines.push(
			`| ${cell(row.key)} | ${cell(row.en)} | ${cell(row.ru)} | ${cell(row.values[locale])} | ${cell(row.aliases)} |`,
		);
	}
	lines.push('');
	return lines.join('\n');
}

/**
 * Создаёт/перезаписывает файл справочника в корне задач. Если файл уже есть —
 * содержимое заменяется целиком; иначе создаётся новый.
 */
export async function openFieldReference(
	app: App,
	settings: TaskMatrixSettings,
): Promise<void> {
	const root = normalizeRoot(settings.tasksRoot);
	const path = root ? `${root}/${FILE_NAME}` : FILE_NAME;
	const content = buildReference(settings, getLocale());

	const existing = app.vault.getAbstractFileByPath(path);
	if (existing instanceof TFile) {
		await app.vault.modify(existing, content);
		return;
	}
	await app.vault.create(path, content);
}
