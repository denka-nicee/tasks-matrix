/**
 * Операции над доменами и файлами-списками, общие для вида и команд
 * (§7.2, §7.10, FR-4, FR-16, FR-18).
 *
 * - `collectDomains` — домены из папок корня + `_domain.md` (для селекта формы);
 * - `collectSubdomains` — поддомены домена из папок любой глубины + `_domain.md`;
 * - `collectListFiles` — файлы `type: list` внутри корня;
 * - `ensureDomainFolder` — создаёт `<root>/<domain>/` и пустой `_domain.md`;
 * - `addSubdomainToDomain` — дописывает поддомен в `_domain.md`.
 *
 * `src/data` может импортировать `obsidian`.
 */

import { TFile, TFolder } from 'obsidian';
import type { App } from 'obsidian';

import { defaultDomain, parseDomainFrontmatter } from '../core/domain.js';
import type { SubdomainChoice } from '../core/domain.js';
import type { DomainDef, TaskMatrixSettings } from '../model/types.js';

const DOMAIN_FILE = '_domain.md';

export function normalizeTasksRoot(tasksRoot: string): string {
	return tasksRoot.replace(/^\/+|\/+$/g, '');
}

/** Папка корня задач (только чтение поддерева, без перечисления всего вольта). */
function tasksRootFolder(app: App, settings: TaskMatrixSettings): TFolder | null {
	const root = normalizeTasksRoot(settings.tasksRoot);
	if (root !== '') {
		const entry = app.vault.getAbstractFileByPath(root);
		return entry instanceof TFolder ? entry : null;
	}
	const vault = app.vault as unknown as { getRoot?: () => TFolder };
	return typeof vault.getRoot === 'function' ? vault.getRoot() : null;
}

/** Обходит папки внутри корня задач (только его поддерево). */
function walkFolders(folder: TFolder, visit: (child: TFolder) => void): void {
	for (const child of folder.children) {
		if (!(child instanceof TFolder)) continue;
		visit(child);
		walkFolders(child, visit);
	}
}

/** Обходит markdown-файлы внутри корня задач. */
function walkMarkdownFiles(folder: TFolder, visit: (file: TFile) => void): void {
	for (const child of folder.children) {
		if (child instanceof TFolder) {
			walkMarkdownFiles(child, visit);
		} else if (child instanceof TFile && child.extension === 'md') {
			visit(child);
		}
	}
}

/** Путь относительно корня задач или `null`, если файл вне корня. */
export function relativeToTasksRoot(path: string, root: string): string | null {
	if (!root) return path;
	return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : null;
}

export function domainFilePath(settings: TaskMatrixSettings, domain: string): string {
	const root = normalizeTasksRoot(settings.tasksRoot);
	return root ? `${root}/${domain}/${DOMAIN_FILE}` : `${domain}/${DOMAIN_FILE}`;
}

/** Сегменты пути поддомена через ` / ` — подпись для селекта. */
function subdomainLabel(id: string): string {
	return id.split('/').join(' / ');
}

/**
 * Поддомены домена: папки любой глубины (включая пустые) + записи `_domain.md`.
 * Дубли по `id` схлопываются; вес — из `_domain.md`, иначе 0.
 */
export function collectSubdomains(
	app: App,
	settings: TaskMatrixSettings,
	domainId: string,
): SubdomainChoice[] {
	const root = normalizeTasksRoot(settings.tasksRoot);
	const domainFolder = app.vault.getAbstractFileByPath(root ? `${root}/${domainId}` : domainId);
	const byId = new Map<string, SubdomainChoice>();

	if (domainFolder instanceof TFolder) {
		walkFolders(domainFolder, (entry) => {
			const id = entry.path.slice(domainFolder.path.length + 1);
			if (!id) return;
			byId.set(id, { id, label: subdomainLabel(id), weight: 0 });
		});
	}

	const cache = app.metadataCache.getCache(domainFilePath(settings, domainId));
	const parsed = parseDomainFrontmatter(cache?.frontmatter ?? {}, domainId);
	for (const subdomain of parsed.subdomains) {
		const id = subdomain.id;
		if (!id) continue;
		byId.set(id, {
			id,
			label: subdomainLabel(id),
			weight: subdomain.weight,
		});
	}

	return [...byId.values()].sort((a, b) => {
		if (b.weight !== a.weight) return b.weight - a.weight;
		return a.label.localeCompare(b.label);
	});
}

/** Домены из папок корня задач + `_domain.md`; `inbox` добавляется всегда. */
export function collectDomains(app: App, settings: TaskMatrixSettings): DomainDef[] {
	const root = normalizeTasksRoot(settings.tasksRoot);
	const domains = new Map<string, DomainDef>();
	const rootFolder = tasksRootFolder(app, settings);
	if (rootFolder !== null) {
		for (const child of rootFolder.children) {
			if (!(child instanceof TFolder)) continue;
			const domainId = child.path.slice(root ? root.length + 1 : 0);
			if (!domainId || domainId.includes('/')) continue;
			const cache = app.metadataCache.getCache(domainFilePath(settings, domainId));
			domains.set(domainId, parseDomainFrontmatter(cache?.frontmatter ?? {}, domainId));
		}
	}
	if (!domains.has('inbox')) domains.set('inbox', defaultDomain('inbox'));
	return [...domains.values()];
}

/** Файлы-списки (`type: list`) внутри корня задач. */
export function collectListFiles(app: App, settings: TaskMatrixSettings): string[] {
	const result: string[] = [];
	const rootFolder = tasksRootFolder(app, settings);
	if (rootFolder === null) return result;
	walkMarkdownFiles(rootFolder, (file) => {
		const cache = app.metadataCache.getCache(file.path);
		if (cache?.frontmatter?.type === 'list') result.push(file.path);
	});
	return result;
}

/** Создаёт папку домена и пустой `_domain.md`, чтобы домен появился в списке. */
export async function ensureDomainFolder(
	app: App,
	settings: TaskMatrixSettings,
	domain: string,
): Promise<void> {
	const root = normalizeTasksRoot(settings.tasksRoot);
	const folder = root ? `${root}/${domain}` : domain;
	if (!app.vault.getAbstractFileByPath(folder)) {
		await app.vault.createFolder(folder);
	}
	const config = domainFilePath(settings, domain);
	if (!app.vault.getAbstractFileByPath(config)) {
		await app.vault.create(config, '');
	}
}

function normalizeSubdomainId(subdomain: string): string {
	return subdomain
		.split('/')
		.map((segment) => segment.trim())
		.filter((segment) => segment !== '')
		.join('/');
}

/** Дописывает поддомен в `_domain.md` домена, если его там ещё нет (§7.2). */
export async function addSubdomainToDomain(
	app: App,
	settings: TaskMatrixSettings,
	domain: string,
	subdomain: string,
): Promise<void> {
	const id = normalizeSubdomainId(subdomain);
	if (id === '') return;
	await ensureDomainFolder(app, settings, domain);
	const config = app.vault.getAbstractFileByPath(domainFilePath(settings, domain));
	if (!(config instanceof TFile)) return;

	const fileManager = app.fileManager as unknown as {
		processFrontMatter: (
			file: TFile,
			callback: (frontmatter: Record<string, unknown>) => void,
		) => Promise<void>;
	};
	await fileManager.processFrontMatter(config, (frontmatter) => {
		const existing = Array.isArray(frontmatter.subdomains) ? frontmatter.subdomains : [];
		const has = existing.some((entry) => {
			if (typeof entry === 'string') return entry === id;
			if (entry !== null && typeof entry === 'object') {
				return (entry as { id?: unknown }).id === id;
			}
			return false;
		});
		if (!has) existing.push({ id, label: id, weight: 0 });
		frontmatter.subdomains = existing;
	});
}
