/**
 * Сборка итогового отсортированного `Task[]` из сырых файлов сканирования
 * (§7.2, §7.3, §7.5, §7.7, FR-4…FR-9) с кэшированием разбора.
 *
 * - `buildTasks(app, settings)` сканирует хранилище (`scanVault` из T007),
 *   обогащает файлы доменами/поддоменами (`domain.ts`), применяет наследование
 *   (`inheritance.ts`), вычисляет квадрант (`quadrant.ts`) и оценку
 *   (`scoring.ts`), сортирует (`sort.ts`).
 * - Кэш `path → {mtime, size, tasks}`: файлы без изменений не разбираются
 *   повторно (§7.12).
 * - `invalidateFile(path)` / `invalidateAll()` — инвалидация по событиям
 *   vault/metadataCache и при записи (§7.9 п.6, §7.12).
 * - `observe(app)` вешает обработчики событий с дебаунсом 250 мс и уведомляет
 *   подписчиков — хук перерисовки вида (§7.12, FR-22).
 *
 * Слой `src/data` может импортировать `obsidian`.
 */

import { App, TFile, type EventRef, type FileStats } from 'obsidian';

import { scanVault } from './scan.js';
import type { RawFile } from './scan.js';
import { ParseCache, createDebouncer, DEFAULT_DEBOUNCE_MS, type Debouncer } from './cache.js';
import { parseNote } from '../core/parse-note.js';
import { writeListItem } from './write-list.js';
import {
	subdomainIdOfPath,
	subdomainWeight,
	defaultDomain,
	parseDomainFrontmatter,
} from '../core/domain.js';
import { inheritNote, inheritListItem } from '../core/inheritance.js';
import { scoreTask } from '../core/scoring.js';
import { autoQuadrant, resolveQuadrant } from '../core/quadrant.js';
import { sortActive, sortCompleted, splitActiveCompleted } from '../core/sort.js';
import { today } from '../core/dates.js';
import type { Task, TaskMatrixSettings, DomainDef } from '../model/types.js';
import type { FileRef } from './write-note.js';

const DEBOUNCE_MS = DEFAULT_DEBOUNCE_MS;
const DOMAIN_FILE = '_domain.md';

type EventWire = {
	on(name: string, listener: (...args: unknown[]) => unknown): EventRef;
	off(name: string, listener: (...args: unknown[]) => unknown): void;
};

export interface CacheEntry {
	mtime: number;
	size: number;
	tasks: Task[];
}

export class TaskStore {
	private readonly cache = new ParseCache<Task[]>();
	private readonly listeners = new Set<() => void>();
	private readonly debouncer: Debouncer = createDebouncer(DEBOUNCE_MS, () => {
		// События хранилища: сброс кэша и перерисовка подписчиков (§7.12).
		this.invalidateAll();
		for (const listener of this.listeners) listener();
	});

	/**
	 * Собирает все задачи хранилища: сканирование + обогащение + сортировка.
	 * Результат: активные задачи (score↓, due↑, order↑, title), затем
	 * завершённые (completed↓, title).
	 */
	async buildTasks(
		app: App,
		settings: TaskMatrixSettings,
	): Promise<Task[]> {
		const root = normalizeRoot(settings.tasksRoot);
		const scan = await scanVault(app, settings.tasksRoot);
		const domains = loadDomainDefs(scan.files, root);
		const locale = resolveLocale(settings);
		const now = today();

		const allTasks: Task[] = [];

		for (const raw of scan.files) {
			if (fileName(raw.path) === DOMAIN_FILE) continue; // конфиг, не задача

			const stat = fileStat(app, raw.path);
			const cached = this.cache.get(raw.path, stat.mtime, stat.size);
			if (cached !== undefined) {
				allTasks.push(...cached);
				continue;
			}

			const relative = relativeToRoot(raw.path, root);
			let tasks: Task[];
			try {
				tasks = raw.type === 'list'
					? await buildListTasks(app, raw, relative, domains, settings, now)
					: [buildNoteTask(app, raw, relative, domains, settings, now)].filter(
						(task): task is Task => task !== undefined,
					);
			} catch (error) {
				// Битая запись не должна ронять вид (§7.13): файл пропускается.
				if (!reportedParseErrors.has(raw.path)) {
					reportedParseErrors.add(raw.path);
					console.error(`Auto Eisenhower Matrix: failed to parse ${raw.path}`, error);
				}
				continue;
			}

			this.cache.set(raw.path, stat.mtime, stat.size, tasks);
			allTasks.push(...tasks);
		}

		const { active, completed } = splitActiveCompleted(allTasks);
		const scoreOf = makeScoreOf(domains, settings, now, settings.view.manualOrder);
		return [...sortActive(active, locale, scoreOf), ...sortCompleted(completed, locale)];
	}

	/** Инвалидировать кэш отдельного файла (вызывается при записи/событии). */
	invalidateFile(path: string): void {
		this.cache.invalidate(path);
	}

	/** Инвалидировать весь кэш (вызывается при смене настроек/доменов). */
	invalidateAll(): void {
		this.cache.clear();
	}

	/**
	 * Подписка на обновления хранилища (хук для вида). Вызывается после
	 * дебаунса событий vault/metadataCache. Возвращает отписку.
	 */
	onUpdate(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	/**
	 * Вешает обработчики событий виртуального файлового хранилища с дебаунсом
	 * 250 мс (§7.12, FR-22). Возвращает функцию отписки.
	 */
	observe(app: App): () => void {
		const onEvent = (): void => this.debouncer.schedule();
		const vault = app.vault as unknown as EventWire;
		const cache = app.metadataCache as unknown as EventWire;

		vault.on('modify', onEvent);
		vault.on('delete', onEvent);
		vault.on('rename', onEvent);
		vault.on('create', onEvent);
		cache.on('changed', onEvent);

		return (): void => {
			vault.off('modify', onEvent);
			vault.off('delete', onEvent);
			vault.off('rename', onEvent);
			vault.off('create', onEvent);
			cache.off('changed', onEvent);
			this.debouncer.cancel();
		};
	}
}

/** Пути, по которым уже сообщили об ошибке разбора (без спама, §7.13). */
const reportedParseErrors = new Set<string>();

/* ------------------------------------------------------------------ */
/* Сборка задач одного файла                                          */
/* ------------------------------------------------------------------ */

async function buildListTasks(
	app: App,
	raw: RawFile,
	relative: string,
	domains: Map<string, DomainDef>,
	settings: TaskMatrixSettings,
	now: Date,
): Promise<Task[]> {
	const domainId = raw.domain;
	const domainDef = domains.get(domainId) ?? defaultDomain(domainId);
	const listWeight = listWeightOf(raw.frontmatter);
	const fileFrontmatter = raw.frontmatter;

	const tasks: Task[] = [];
	const toClean: Array<{ app: App; path: string; line: number }> = [];

	for (const item of raw.items ?? []) {
		const subdomain =
			item.subdomain ??
			asString(fileFrontmatter.subdomain) ??
			subdomainIdOfPath(relative) ??
			undefined;
		const inherited = inheritListItem(item, fileFrontmatter, domainDef.defaults);
		const manualQuadrant =
			item.manualQuadrant ?? asQuadrant(fileFrontmatter.quadrant);

		const task: Task = {
			id: `list:${raw.path}#${item.itemId ?? String(item.line)}`,
			source: 'list',
			filePath: raw.path,
			line: item.line,
			...(item.itemId !== undefined ? { itemId: item.itemId } : {}),
			title: item.title,
			displayTitle: item.displayTitle,
			...(item.linkTarget !== undefined ? { linkTarget: item.linkTarget } : {}),
			...(
				item.linkPath !== undefined && item.linkPath !== ''
					? { linkPath: item.linkPath }
					: {}
			),
			domain: domainDef.id,
			subdomain,
			listWeight,
			priority: inherited.priority,
			due: inherited.due,
			effort: inherited.effort,
			energy: inherited.energy,
			status: inherited.status,
			completed: inherited.completed,
			manualQuadrant,
			quadrant: 'q4',
			quadrantSource: 'auto',
			boost: inherited.boost,
			...(item.description !== undefined ? { description: item.description } : {}),
			subtasks: item.subtasks,
			order: item.order,
			...((item.invalidParams && item.invalidParams.length > 0) ? { _invalidParams: item.invalidParams } : {}),
		};

		resolveTaskQuadrant(task, settings, now);
		tasks.push(task);

		// Автоочистка дублей параметров в файле-списке при чтении/рендеринге дашборда.
		if (item.invalidParams && item.invalidParams.some((p) => p.startsWith('duplicate:'))) {
			toClean.push({ app, path: raw.path, line: item.line });
		}
	}

	// Перезаписываем файлы с дублями, чтобы write-list удалил лишние строки параметров.
	for (const { app, path, line } of toClean) {
		const file = app.vault.getAbstractFileByPath(path);
		if (file instanceof TFile) {
			await writeListItem(app, { path } as FileRef, line, {}, { force: true });
		}
	}

	return tasks;
}

function buildNoteTask(
	app: App,
	raw: RawFile,
	relative: string,
	domains: Map<string, DomainDef>,
	settings: TaskMatrixSettings,
	now: Date,
): Task | undefined {
	const note = parseNote(
		{
			path: raw.path,
			basename: fileName(raw.path),
			frontmatter: raw.frontmatter,
			body: raw.body,
		},
		makeLinkResolver(app, raw.path),
	);
	if (note === undefined) return undefined;

	const domainId = raw.domain;
	const domainDef = domains.get(domainId) ?? defaultDomain(domainId);
	const inherited = inheritNote(raw.frontmatter, domainDef.defaults);
	const pathSubdomain = subdomainIdOfPath(relative);

	const task: Task = {
		id: note.id,
		source: 'note',
		filePath: raw.path,
		title: note.title,
		displayTitle: note.displayTitle,
		...(note.linkTarget !== undefined ? { linkTarget: note.linkTarget } : {}),
		...(
			note.linkPath !== undefined && note.linkPath !== ''
				? { linkPath: note.linkPath }
				: {}
		),
		domain: domainDef.id,
		subdomain: note.subdomain ?? pathSubdomain ?? undefined,
		listWeight: 0,
		priority: note.priority ?? inherited.priority,
		due: note.due ?? inherited.due,
		effort: note.effort ?? inherited.effort,
		energy: note.energy ?? inherited.energy,
		status: inherited.status,
		completed: note.completed ?? inherited.completed,
		manualQuadrant: note.manualQuadrant,
		quadrant: 'q4',
		quadrantSource: 'auto',
		boost: inherited.boost,
		...(note.description !== undefined ? { description: note.description } : {}),
		subtasks: note.subtasks,
		order: 0,
	};

	resolveTaskQuadrant(task, settings, now);
	return task;
}

function resolveTaskQuadrant(
	task: Task,
	settings: TaskMatrixSettings,
	now: Date,
): void {
	const auto = autoQuadrant(
		task.priority,
		settings.importantPriorities,
		task.due,
		now,
		settings.urgentWithinDays,
	);
	// Авторежим показывает чистую автооценку; ручной квадрант остаётся в файле (§5.6 п. 3).
	if (!settings.view.manualOrder) {
		task.quadrant = auto;
		task.quadrantSource = 'auto';
		return;
	}
	const resolved = resolveQuadrant(auto, task.manualQuadrant);
	task.quadrant = resolved.quadrant;
	task.quadrantSource = resolved.source;
}

/* ------------------------------------------------------------------ */
/* Кэш и вспомогательные функции                                      */
/* ------------------------------------------------------------------ */

function makeScoreOf(
	domains: Map<string, DomainDef>,
	settings: TaskMatrixSettings,
	now: Date,
	manualOrder: boolean,
): (task: Task) => number {
	return (task: Task): number => {
		const domainDef = domains.get(task.domain) ?? defaultDomain(task.domain);
		return scoreTask(
			{
				priority: task.priority,
				due: task.due,
				effort: task.effort,
				energy: task.energy,
				boost: manualOrder ? task.boost : 0,
				domainWeight: domainDef.weight,
				subdomainWeight: subdomainWeight(domainDef, task.subdomain),
				listWeight: task.listWeight,
			},
			settings,
			now,
		).score;
	};
}

function loadDomainDefs(
	files: RawFile[],
	root: string,
): Map<string, DomainDef> {
	const domains = new Map<string, DomainDef>();
	for (const raw of files) {
		if (fileName(raw.path) !== DOMAIN_FILE) continue;
		const relative = relativeToRoot(raw.path, root);
		const segments = relative.split('/');
		// `_domain.md` не в папке домена (корень) — не конфиг домена.
		if (segments.length < 2) continue;
		const domainId = segments[0];
		if (domainId === undefined) continue;
		domains.set(domainId, parseDomainFrontmatter(raw.frontmatter, domainId));
	}
	return domains;
}

function fileStat(app: App, path: string): FileStats {
	const abstract = app.vault.getAbstractFileByPath(path);
	if (abstract instanceof TFile) return abstract.stat;
	return { size: 0, mtime: 0, ctime: 0 };
}

function normalizeRoot(tasksRoot: string): string {
	return tasksRoot.replace(/^\/+|\/+$/g, '');
}

function relativeToRoot(filePath: string, root: string): string {
	return filePath.slice(root.length + 1);
}

function fileName(filePath: string): string {
	return filePath.split('/').pop() ?? '';
}

function listWeightOf(frontmatter: Record<string, unknown>): number {
	const weight = frontmatter.weight;
	const number =
		typeof weight === 'number'
			? weight
			: typeof weight === 'string'
				? Number(weight)
				: NaN;
	return Number.isFinite(number) ? number : 0;
}

function asString(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined;
}

function asQuadrant(value: unknown): 'q1' | 'q2' | 'q3' | 'q4' | undefined {
	return value === 'q1' ||
		value === 'q2' ||
		value === 'q3' ||
		value === 'q4'
		? value
		: undefined;
}

function makeLinkResolver(
	app: App,
	sourcePath: string,
): (target: string) => string | undefined {
	return (target: string): string | undefined => {
		const dest = app.metadataCache.getFirstLinkpathDest(target, sourcePath);
		return dest?.path ?? undefined;
	};
}

function resolveLocale(settings: TaskMatrixSettings): string {
	if (settings.locale !== 'auto') return settings.locale;
	const language =
		typeof navigator !== 'undefined' && navigator.language
			? navigator.language
			: 'en';
	return language.startsWith('ru') ? 'ru' : 'en';
}
