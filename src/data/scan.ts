/**
 * Скан хранилища — сбор сырых записей задач из `tasksRoot` (§7.1, FR-1…FR-3).
 *
 * - `tasksRoot` нормализуется (без ведущего и замыкающего `/`).
 * - Отсутствующий или не-папка корень → `{files: [], hasRoot: false}`.
 * - Рекурсивный обход только внутри корня; файлы вне корня не читаются.
 * - Папки и файлы с префиксом `_` пропускаются, кроме `_domain.md` (конфиг домена).
 * - frontmatter берётся из `metadataCache`; тело читается только у `type: list`.
 * - Чтение тел ограничено по параллелизму (`MAX_PARALLEL_READS`, §7.12).
 * - Ошибка чтения файла → файл пропускается, `console.error` один раз на путь.
 * - `type: list` → список с пунктами (`parseList`), иначе заметка.
 * - домен = первый сегмент пути относительно корня (`inbox` для файлов в корне),
 *   поддомен = второй сегмент (глубже не углубляемся).
 *
 * `src/data` может импортировать `obsidian` (типы и рантайм плагина).
 */

import { TFile, TFolder } from 'obsidian';
import type { App } from 'obsidian';

import { parseList } from '../core/parse-list.js';
import type { ListItem } from '../core/parse-list.js';
import type { TaskSource } from '../model/types.js';
import { MAX_PARALLEL_READS, mapLimit } from './cache.js';

export interface RawFile {
	path: string;
	type: TaskSource;
	frontmatter: Record<string, unknown>;
	body?: string;
	items?: ListItem[];
	domain: string;
	subdomain?: string;
}

export interface ScanResult {
	files: RawFile[];
	hasRoot: boolean;
}

/** Пути, по которым уже сообщили об ошибке чтения (без спама, §7.13). */
const reportedReadErrors = new Set<string>();

function normalizeRoot(tasksRoot: string): string {
	return tasksRoot.replace(/^\/+|\/+$/g, '');
}

function nameOf(filePath: string): string {
	return filePath.split('/').pop() ?? '';
}

function fileDomain(
	filePath: string,
	root: string,
): { domain: string; subdomain?: string } {
	const relative = filePath.slice(root.length + 1);
	const segments = relative.split('/');
	// Последний сегмент — имя файла, остальные — папки.
	const folders = segments.slice(0, -1);
	const first = folders.length > 0 ? folders[0] : undefined;
	const domain = first !== undefined ? first : 'inbox';
	const second = folders.length >= 2 ? folders[1] : undefined;
	return { domain, subdomain: second };
}

function isIgnoredName(name: string): boolean {
	return name.startsWith('_') && name !== '_domain.md';
}

function walkFolder(
	folder: TFolder,
	root: string,
	files: RawFile[],
	app: App,
): void {
	for (const child of folder.children) {
		if (child instanceof TFolder) {
			if (isIgnoredName(nameOf(child.path))) continue;
			walkFolder(child, root, files, app);
			continue;
		}
		if (!(child instanceof TFile)) continue;
		processFile(child, root, files, app);
	}
}

function processFile(
	file: TFile,
	root: string,
	files: RawFile[],
	app: App,
): void {
	if (file.extension !== 'md') return;
	if (isIgnoredName(nameOf(file.path))) return;

	const cached = app.metadataCache.getCache(file.path);
	const frontmatter: Record<string, unknown> = cached?.frontmatter ?? {};
	const type: TaskSource = frontmatter.type === 'list' ? 'list' : 'note';

	files.push({
		path: file.path,
		type,
		frontmatter,
		...fileDomain(file.path, root),
	});
}

/** Тело и пункты файла-списка; при ошибке чтения файл помечается пропущенным. */
async function readListFile(
	app: App,
	raw: RawFile,
	failed: Set<string>,
): Promise<void> {
	const file = app.vault.getAbstractFileByPath(raw.path);
	if (!(file instanceof TFile)) {
		failed.add(raw.path);
		return;
	}
	try {
		const body = await app.vault.read(file);
		raw.body = body;
		const resolveLink = (target: string): string | undefined => {
			const dest = app.metadataCache.getFirstLinkpathDest(target, file.path);
			return dest?.path ?? undefined;
		};
		raw.items = parseList(body, resolveLink);
	} catch (error) {
		failed.add(raw.path);
		if (!reportedReadErrors.has(raw.path)) {
			reportedReadErrors.add(raw.path);
			console.error(`Auto Eisenhower Matrix: failed to read ${raw.path}`, error);
		}
	}
}

export async function scanVault(
	app: App,
	tasksRoot: string,
): Promise<ScanResult> {
	const root = normalizeRoot(tasksRoot);

	if (!root) {
		return { files: [], hasRoot: false };
	}

	const rootFile = app.vault.getAbstractFileByPath(root);
	if (!(rootFile instanceof TFolder)) {
		return { files: [], hasRoot: false };
	}

	const files: RawFile[] = [];
	walkFolder(rootFile, root, files, app);

	// Тело читаем только у файлов-списков, с ограничением параллелизма (§7.12).
	const failed = new Set<string>();
	await mapLimit(
		files.filter((raw) => raw.type === 'list'),
		MAX_PARALLEL_READS,
		(raw) => readListFile(app, raw, failed),
	);

	return {
		files: failed.size > 0 ? files.filter((raw) => !failed.has(raw.path)) : files,
		hasRoot: true,
	};
}
