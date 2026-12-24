/**
 * Точка входа плагина Auto Eisenhower Matrix (§6.5, FR-22, NFR-1, NFR-10).
 *
 * `onload`:
 *   - загружает настройки (`loadSettings`, T003);
 *   - инициализирует i18n (`setLocale`/`resolveLocale`, T002);
 *   - регистрирует вид `task-matrix-view` (`TaskMatrixView`, T009) с
 *     сохранением состояния вида через `saveData`;
 *   - добавляет ribbon-иконку `layout-grid` и команды `open-dashboard`,
 *     `add-task`, `open-completed`, `make-task`, `insert-properties`,
 *     `open-field-reference`;
 *   - подписывается на события хранилища через `TaskStore.observe`
 *     (дебаунс 250 мс, `change`/`delete`/`rename`, §7.12, FR-22).
 * `onunload`: отписка от событий + `detachLeavesOfType('task-matrix-view')`.
 */

import { Plugin, TFile } from 'obsidian';
import type { TaskMatrixSettings } from '../model/types.js';
import { TaskMatrixView } from '../view/task-matrix-view.js';
import { TaskStore } from '../data/task-store.js';
import { loadSettings } from '../data/settings.js';
import {
	addSubdomainToDomain,
	collectDomains,
	collectListFiles,
	ensureDomainFolder,
} from '../data/domains-ops.js';
import { addDictionaryEntry } from '../settings/dictionaries.js';
import { t } from '../i18n/index.js';
import { applyLocale } from '../settings/settings-page.js';
import { openDashboard } from '../commands/open-dashboard.js';
import { makeTask } from '../commands/make-task.js';
import { openFieldReference } from '../commands/open-field-reference.js';
import { insertProperties } from '../commands/insert-properties.js';
import {
	openTaskForm,
	type TaskFormAddKind,
	type TaskFormAddValue,
} from '../ui/task-form.js';
import { TaskMatrixSettingTab } from '../settings/task-matrix-tab.js';
import { applyTaskTemplate, isInsideTasksRoot } from '../data/template.js';
import { openGuide } from '../commands/open-guide.js';
import { TaskParamSuggest, currentLocale, defaultParamLines } from '../editor/param-suggest.js';
import { buildNewListItem, detectParamLocale, isTopLevelCheckboxLine } from '../editor/list-params.js';
import { boldScoringParamKeys, listParamKeysExtension } from '../editor/list-param-keys.js';

export default class TaskMatrixPlugin extends Plugin {
	settings!: TaskMatrixSettings;
	store!: TaskStore;

	/** Отписка от событий хранилища (`TaskStore.observe`). */
	private unsubscribeStore?: () => void;
	/** Обработчик создания файлов для автошаблона. */
		/** Apply task template for new notes, and create _domain.md for new domain folders. */
	private readonly onCreateFile = (file: unknown): void => {
		void this.handleCreate(file);
	};

	private async handleCreate(file: unknown): Promise<void> {
		await this.applyTemplate(file);
		await this.ensureDomainForNewFolder(file);
	}

	private async ensureDomainForNewFolder(file: unknown): Promise<void> {
		// When a folder is created inside tasksRoot, create _domain.md inside it.
		const anyFile = file as { path?: string; children?: unknown; extension?: string };
		const path = typeof anyFile?.path === 'string' ? anyFile.path : '';
		if (!path) return;
		const isFolder = Array.isArray(anyFile.children) && !('extension' in (anyFile as object));
		if (!isFolder) return;
		const root = this.settings.tasksRoot.replace(/^\/+|\/+$/g, '');
		if (!root) return;
		const rel = path.startsWith(`${root}/`) ? path.slice(root.length + 1) : '';
		if (!rel || rel.includes('/')) return; // only direct child domain folders
		const name = rel.split('/').pop() ?? rel;
		if (name.startsWith('_')) return;
		const domainFile = `${path}/_domain.md`;
		if (this.app.vault.getAbstractFileByPath(domainFile)) return;
		try {
			await this.app.vault.create(domainFile, `---\ntype: domain\nlabel: ${name}\nweight: 0\nsubdomains: []\n---\n`);
			this.store.invalidateAll();
			this.refreshViews();
		} catch {
			// ignore (may already exist due to race)
		}
	}

	/**
	 * Enter в конце пункта файла-списка создаёт новый пункт с параметрами.
	 * Работает только внутри корня задач и только для `type: list`.
	 */
	private readonly onEditorKeydown = (event: KeyboardEvent): void => {
		if (
			event.key !== 'Enter' ||
			event.shiftKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.altKey ||
			event.isComposing ||
			event.defaultPrevented
		) {
			return;
		}
		const editor = this.app.workspace.activeEditor?.editor;
		const file = this.app.workspace.getActiveFile();
		if (editor === undefined || file === null) return;
		if (!isInsideTasksRoot(file.path, this.settings.tasksRoot)) return;
		if (this.app.metadataCache.getCache(file.path)?.frontmatter?.type !== 'list') return;

		const cursor = editor.getCursor();
		const line = editor.getLine(cursor.line);
		const item = isTopLevelCheckboxLine(line);
		if (item === null || cursor.ch < line.length) return;

		event.preventDefault();
		const locale = detectParamLocale(editor.getValue(), currentLocale());
		const built = buildNewListItem(item.indent, item.marker, locale);
		editor.replaceRange(built.text, { line: cursor.line, ch: line.length });
		editor.setCursor({
			line: cursor.line + built.lineDelta,
			ch: built.cursorCh,
		});
	};

	async onload(): Promise<void> {
		this.settings = await loadSettings(this);
		this.store = new TaskStore();

		// Язык инициализируется через общий путь настроек, чтобы последующая
		// смена языка показывала Notice (§7.11).
		applyLocale(this.settings);

		this.registerView('task-matrix-view', (leaf) => {
			return new TaskMatrixView(leaf, this.settings, this.store, () => {
				void this.saveData(this.settings);
			});
		});

		// Жирные ключи оценки в файле-списке: редактор/Live Preview и режим чтения (§5.12).
		this.registerEditorExtension(listParamKeysExtension);
		this.registerMarkdownPostProcessor((el, ctx) => {
			boldScoringParamKeys(el, ctx.sourcePath, this.app);
		});

		this.addRibbonIcon('layout-grid', t('ribbon.dashboard'), () => {
			void openDashboard(this.app);
		});

		this.addCommand({
			id: 'open-dashboard',
			name: t('cmd.open-dashboard'),
			callback: () => {
				void openDashboard(this.app);
			},
		});

		this.addCommand({
			id: 'add-task',
			name: t('cmd.add-task'),
			callback: () => this.openCreateTaskForm(),
		});

		this.addCommand({
			id: 'open-completed',
			name: t('cmd.open-completed'),
			callback: () => {
				void this.openCompletedTab();
			},
		});

		this.addSettingTab(new TaskMatrixSettingTab(this.app, this));

		// «Сделать задачей»: домен — папка файла внутри корня, иначе inbox.
		this.addCommand({
			id: 'make-task',
			name: t('cmd.make-task'),
			checkCallback: (checking: boolean) => {
				const file = this.app.workspace.getActiveFile();
				if (!(file instanceof TFile)) return false;
				if (!checking) void this.runMakeTask(file);
				return true;
			},
		});

		this.addCommand({
			id: 'open-field-reference',
			name: t('cmd.open-field-reference'),
			callback: () => {
				void openFieldReference(this.app, this.settings).then(() => this.refreshViews());
			},
		});

		this.addCommand({
			id: 'insert-properties',
			name: t('cmd.insert-properties'),
			callback: () => {
				void insertProperties(this.app, null, {
					invalidateFile: (path) => this.store.invalidateFile(path),
					refresh: () => this.refreshViews(),
					settings: this.settings,
				});
			},
		});

		this.addCommand({
			id: 'open-guide',
			name: t('cmd.open-guide'),
			callback: () => {
				void openGuide(this.app, this.settings).then(() => this.refreshViews());
			},
		});

		this.addCommand({
			id: 'insert-list-item',
			name: t('cmd.insert-list-item'),
			editorCallback: (editor) => {
				const lines = [
					`- [ ] ${t('cmd.new-task-title')}`,
					...defaultParamLines(currentLocale()),
				];
				editor.replaceSelection(`${lines.join('\n')}\n`);
			},
		});

		this.registerEditorSuggest(new TaskParamSuggest(this.app, () => this.settings));
		this.registerDomEvent(document, 'keydown', this.onEditorKeydown, true);

		// События хранилища: дебаунс 250 мс, инвалидация кэша + перерисовка (§7.12, FR-22).
		this.unsubscribeStore = this.store.observe(this.app);
		this.app.vault.on('create', this.onCreateFile);
	}

	/** Автошаблон для новых заметок внутри корня задач (§7.10). */
	private async applyTemplate(file: unknown): Promise<void> {
		if (!(file instanceof TFile)) return;
		if (!isInsideTasksRoot(file.path, this.settings.tasksRoot)) return;
		try {
			const changed = await applyTaskTemplate(this.app, file);
			if (changed) {
				this.store.invalidateFile(file.path);
				this.refreshViews();
			}
		} catch (error) {
			console.error(`Auto Eisenhower Matrix: failed to apply template to ${file.path}`, error);
		}
	}

	/* ------------------------------------------------------------------ */
	/* Команды                                                            */
	/* ------------------------------------------------------------------ */

	/** «Добавить задачу» из палитры команд: та же форма, что и «+» в виде. */
	private openCreateTaskForm(): void {
		openTaskForm({
			app: this.app,
			settings: this.settings,
			domains: collectDomains(this.app, this.settings),
			listFiles: collectListFiles(this.app, this.settings),
			invalidateFile: (path) => this.store.invalidateFile(path),
			refresh: () => this.refreshViews(),
			onSubmit: () => {
				this.store.invalidateAll();
				this.refreshViews();
			},
			onAdd: (kind, value, domain) => this.addDictionaryValue(kind, value, domain),
		});
	}

	/** «+» в форме: значение сразу попадает в настройки/домены (§7.10). */
	private async addDictionaryValue(
		kind: TaskFormAddKind,
		value: TaskFormAddValue,
		domain?: string,
	): Promise<void> {
		if (kind === 'domain' && typeof value === 'string') {
			await ensureDomainFolder(this.app, this.settings, value);
			this.store.invalidateAll();
		} else if (kind === 'subdomain' && domain && typeof value === 'string') {
			await addSubdomainToDomain(this.app, this.settings, domain, value);
			this.store.invalidateAll();
		} else if (kind === 'priority' || kind === 'energy') {
			if (typeof value !== 'string') addDictionaryEntry(this.settings, kind, value);
		}
		await this.saveData(this.settings);
		this.refreshViews();
	}

	/** «Открыть завершённые»: открывает дашборд на вкладке `completed`. */
	private async openCompletedTab(): Promise<void> {
		const view = await openDashboard(this.app);
		view?.setTab('completed');
	}

	/** Домен файла по пути внутри корня задач; вне корня — `inbox`. */
	private domainOf(file: TFile): string {
		const root = this.settings.tasksRoot.replace(/^\/+|\/+$/g, '');
		if (!root || !file.path.startsWith(`${root}/`)) return 'inbox';
		const relative = file.path.slice(root.length + 1);
		const domain = relative.split('/')[0];
		return relative.includes('/') && domain ? domain : 'inbox';
	}

	private async runMakeTask(file: TFile): Promise<void> {
		await makeTask(this.app, this.settings, {
			domain: this.domainOf(file),
			invalidateFile: (path) => this.store.invalidateFile(path),
			refresh: () => this.refreshViews(),
		});
	}

	/** Перерисовка всех открытых видов плагина. */
	private refreshViews(): void {
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (leaf.view instanceof TaskMatrixView) {
				leaf.view.refresh();
			}
		});
	}

	onunload(): void {
		this.app.vault.off('create', this.onCreateFile);
		this.unsubscribeStore?.();
		this.unsubscribeStore = undefined;
		this.detachViewLeaves();
	}

	/**
	 * Открепляет листы вида плагина при выгрузке.
	 * Спека требует `detachLeavesOfType` в `onunload` (§6.5, DoD T010), поэтому
	 * вызов оставлен явно, несмотря на правило `obsidianmd/detach-leaves`
	 * (оно советует не сбрасывать позицию листов при перезагрузке плагина).
	 */
	private detachViewLeaves(): void {
		this.app.workspace.detachLeavesOfType('task-matrix-view');
	}
}
