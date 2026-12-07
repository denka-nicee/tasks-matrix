/**
 * Команда «Сделать задачей» (§7.10, FR-18).
 *
 * На открытой заметке ставит `type: task` и привязывает домен по пути файла:
 * - `type: list` — отказ с `Notice`, тело и запись не трогаются;
 * - файл вне `tasksRoot` — переносится в `<root>/<domain>/` через
 *   `fileManager.renameFile` (иначе задача не попадёт в вид);
 * - внутри корня — `type: task` ставится на месте; перенос в подпапку
 *   домена — опция `moveIntoDomain` (по умолчанию выключена);
 * - тело заметки не меняется;
 * - уже `type: task` — запись идемпотентна (домен задаётся путём файла, §7.2);
 * - после записи — инвалидация кэша файла + `refresh` (§7.9 п.6).
 */

import { App, Notice, TFile } from 'obsidian';

import { writeNote, type TaskFields } from '../data/write-note.js';
import type { TaskMatrixSettings } from '../model/types.js';
import { t } from '../i18n/index.js';

export interface MakeTaskOptions {
	/** Домен задачи: имя папки-домена или 'inbox'. */
	domain: string;
	/** Перенести файл в подпапку домена внутри корня (по умолчанию выключено). */
	moveIntoDomain?: boolean;
	/** Инвалидация кэша файла после записи. */
	invalidateFile?: (path: string) => void;
	/** Перерисовка видов после записи. */
	refresh?: () => void;
}

type FileManager = {
	renameFile(file: TFile, path: string): Promise<void>;
};

/** Имя файла по полному пути. */
function fileNameOf(path: string): string {
	return path.split('/').pop() ?? path;
}

/** Корень задач без ведущего и замыкающего `/` (§7.1). */
function normalizeRoot(tasksRoot: string): string {
	return tasksRoot.replace(/^\/+|\/+$/g, '');
}

/** Файл лежит внутри папки корня. */
function isInsideRoot(filePath: string, root: string): boolean {
	return root ? filePath.startsWith(`${root}/`) : false;
}

/**
 * Переносит файл в папку домена внутри корня, если он там ещё не лежит.
 * В реальном Obsidian `renameFile` обновляет `TFile.path` на месте, поэтому
 * объект файла остаётся актуальным после вызова.
 */
async function moveIntoDomainFolder(
	fileManager: FileManager,
	file: TFile,
	root: string,
	domain: string,
): Promise<void> {
	const name = fileNameOf(file.path);
	const targetDir = domain === 'inbox' ? root : `${root}/${domain}`;
	const newPath = `${targetDir}/${name}`;
	if (file.path === newPath) return;
	await fileManager.renameFile(file, newPath);
}

export async function makeTask(
	app: App,
	settings: TaskMatrixSettings,
	options: MakeTaskOptions,
): Promise<void> {
	const { domain, moveIntoDomain = false, invalidateFile, refresh } = options;
	const root = normalizeRoot(settings.tasksRoot);

	const file = app.workspace.getActiveFile();
	if (!(file instanceof TFile)) return;

	const cached = app.metadataCache.getCache(file.path);
	const frontmatter = (cached?.frontmatter ?? {}) as Record<string, unknown>;

	// type: list — отказ, тело не трогаем (§7.10, FR-18).
	if (frontmatter.type === 'list') {
		new Notice(t('notice.make-task-list', { name: fileNameOf(file.path) }));
		return;
	}

	const fileManager = app.fileManager as unknown as FileManager;

	// Файл вне корня — обязательный перенос в <root>/<domain>/ (§7.10, FR-18).
	if (!isInsideRoot(file.path, root)) {
		await moveIntoDomainFolder(fileManager, file, root, domain);
	}
	// Внутри корня: опциональный перенос в подпапку домена (§7.10).
	else if (moveIntoDomain) {
		await moveIntoDomainFolder(fileManager, file, root, domain);
	}

	// type: task на месте, тело не меняется. Домен — по пути файла (§7.2),
	// в frontmatter не пишется (`writeNote` пропускает ключ `domain`).
		// Make the file a task note and ensure core properties exist (so the user can pick values, not type from memory).
	const existingKeys = new Set(Object.keys(frontmatter));
	const changes: TaskFields = { type: 'task' };
	if (!existingKeys.has('status')) changes.status = 'todo';
	if (!existingKeys.has('priority')) changes.priority = '';
	if (!existingKeys.has('due')) changes.due = '';
	if (!existingKeys.has('effort')) changes.effort = '';
	if (!existingKeys.has('energy')) changes.energy = '';
	if (!existingKeys.has('subdomain')) changes.subdomain = '';
	await writeNote(app, file, changes, {
		invalidateFile,
		refresh,
	});
}
