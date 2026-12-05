/**
 * Точечная запись frontmatter заметки-задачи (§7.9, FR-15, FR-17, NFR-3, NFR-4).
 *
 * - `processFrontMatter` меняет только переданные ключи; Obsidian сохраняет
 *   файл за один вызов, задевая только затронутые поля.
 * - `status → done/canceled`: пустой `completed` = сегодняшняя ISO-дата;
 *   `status → todo/doing`: `completed` удаляется.
 * - `type: task` — обычный ключ frontmatter. `domain` не является полем
 *   frontmatter заметки — домен определяется путём файла (§7.2), поэтому
 *   размещение/перемещение файла остаётся за вызывающим (§7.10).
 * - Конфликт: файла нет в хранилище — ничего не писать, `Notice`,
 *   инвалидировать кэш.
 * - После записи — инвалидация кэша файла + `refresh`. В реальном Obsidian
 *   запись через `fileManager` порождает событие `vault 'change'`, которое
 *   инвалидирует кэш и перерисовывает виды (`main/index.ts`, FR-22); колбэки
 *   ниже позволяют сделать то же целевым образом без ожидания события.
 *
 * Слой `src/data` может импортировать `obsidian`.
 */

import { App, Notice, TFile } from 'obsidian';

import { today, isoToday } from '../core/dates.js';
import { t } from '../i18n/index.js';
import type { Quadrant, Status } from '../model/types.js';

/**
 * Поля frontmatter заметки-задачи, которые можно записать точечно (§6.4).
 * `domain` в контракте создания/конвертации — для полноты; домен задачи
 * определяется путём файла, а не полем frontmatter (§7.2).
 */
export interface TaskFields {
	type?: 'task';
	domain?: string;
	subdomain?: string;
	priority?: string;
	due?: string;
	effort?: string;
	energy?: string;
	status?: Status;
	completed?: string;
	quadrant?: Quadrant;
	boost?: number;
	link?: string;
	description?: string;
}

/** Колбэки записи: инвалидация кэша файла и перерисовка видов. */
export interface WriteNoteOptions {
	/** Вызывается с путём файла после записи и при конфликте. */
	invalidateFile?: (path: string) => void;
	/** Вызывается после успешной записи. */
	refresh?: () => void;
}

type FileManager = {
	processFrontMatter(
		file: TFile,
		callback: (frontmatter: Record<string, unknown>) => unknown,
	): Promise<void>;
};

export interface FileRef {
	path: string;
	basename: string;
}

/**
 * Точечно меняет frontmatter заметки-задачи: только ключи из `changes`;
 * пустое/undefined значение удаляет ключ. При конфликте — без записи.
 */
export async function writeNote(
	app: App,
	file: TFile | FileRef,
	changes: Partial<TaskFields>,
	options: WriteNoteOptions = {},
): Promise<void> {
	const { invalidateFile, refresh } = options;

	// Конфликт: файла нет в хранилище — ничего не писать (§7.9, NFR-3).
	const target = app.vault.getAbstractFileByPath(file.path);
	if (!(target instanceof TFile)) {
		new Notice(t('notice.conflict', { name: file.basename }));
		invalidateFile?.(file.path);
		return;
	}

	const fileManager = app.fileManager as unknown as FileManager;
	await fileManager.processFrontMatter(target, (frontmatter) => {
		applyTaskChanges(frontmatter, changes);
	});

	// После записи — инвалидация кэша файла + refresh (§7.9 п.6).
	invalidateFile?.(file.path);
	refresh?.();
}

function applyTaskChanges(
	frontmatter: Record<string, unknown>,
	changes: Partial<TaskFields>,
): void {
	const { status, completed: completedChange, ...rest } = changes;

	//сам ключ `status` записывается как обычное поле frontmatter (§7.9).
	if (status !== undefined) frontmatter.status = status;

	// status → done/canceled: пустой completed = сегодняшняя ISO-дата (§7.9, FR-15).
	if (status === 'done' || status === 'canceled') {
		const next =
			completedChange ??
			(typeof frontmatter.completed === 'string'
				? frontmatter.completed
				: undefined) ??
			'';
		frontmatter.completed = next === '' ? isoToday(today()) : next;
	}
	// status → todo/doing: дата завершения удаляется (§7.9, FR-15).
	if (status === 'todo' || status === 'doing') {
		delete frontmatter.completed;
	}

	for (const [key, value] of Object.entries(rest)) {
		// `domain` — по пути файла, не поле frontmatter заметки (§7.2).
		if (key === 'domain') continue;
		// Пустое/undefined → удалить ключ (§7.9, NFR-4).
		if (value === undefined || value === '') {
			delete frontmatter[key];
		} else {
			frontmatter[key] = value;
		}
	}
}
