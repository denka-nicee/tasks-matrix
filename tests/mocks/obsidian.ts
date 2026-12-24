/**
 * Mock of the Obsidian API used by Vitest.
 *
 * `src/model` never imports `obsidian` (NFR-9). This mock exists only so
 * tests (and future integration code) can import from `obsidian` without
 * loading the real Obsidian runtime, which is unavailable outside the app.
 *
 * The real `obsidian` types are used by `tsc --noEmit`; this file provides
 * the runtime shape for Vitest (alias in vitest.config.ts).
 */

export interface PluginManifest {
	id: string;
	name: string;
	version: string;
	minAppVersion?: string;
	isDesktopOnly?: boolean;
}

export class EventRef {}

export type IconName = string;

/** Minimal setIcon: appends an <svg> placeholder tagged with the icon id. */
export function setIcon(parent: HTMLElement, iconId: IconName): void {
	const svg = parent.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('data-icon', iconId);
	parent.appendChild(svg);
}

export class Component {
	protected app: App | null = null;

	setApp(app: App | null): void {
		this.app = app;
	}

	on(name: string, callback: (...data: unknown[]) => unknown): EventRef {
		return new EventRef();
	}

	off(name: string, callback: (...data: unknown[]) => unknown): void {
		// no-op
	}

	trigger(name: string, ...data: unknown[]): void {
		// no-op
	}
}

/**
 * Минимальный MarkdownRenderer: рендерит markdown текстом в `<p>`,
 * чтобы тесты видели содержимое без реального движка Obsidian.
 */
export class MarkdownRenderer {
	static async render(
		_app: App,
		markdown: string,
		el: HTMLElement,
		_sourcePath: string,
		_component: Component,
	): Promise<void> {
		const p = el.ownerDocument.createElement('p');
		p.textContent = markdown;
		el.appendChild(p);
	}
}

export interface Command {
	id: string;
	name: string;
	callback?: () => unknown;
}

/** Minimal EditorSuggest runtime for tests (editor suggestions are no-op). */
export class EditorSuggest<T> {
	app: unknown;
	context: unknown = null;

	constructor(app: unknown) {
		this.app = app;
	}

	close(): void {
		// no-op
	}
}

/**
 * Runtime base for settings tabs. The real editor types live in the `obsidian`
 * package; this class exists so tests can instantiate plugin setting tabs.
 */
export class SettingTab {
	app!: App;
	icon = '';
	containerEl: HTMLElement = document.createElement('div');
	settingItems: unknown[] = [];

	getSettingDefinitions(): unknown[] {
		return [];
	}

	update(): void {
		// no-op
	}

	getControlValue(_key: string): unknown {
		return undefined;
	}

	setControlValue(_key: string, _value: unknown): void {
		// no-op
	}

	refreshDomState(): void {
		// no-op
	}

	display(): void {
		// no-op
	}

	hide(): void {
		// no-op
	}
}

export class PluginSettingTab extends SettingTab {
	plugin: Plugin;

	constructor(app: App, plugin: Plugin) {
		super();
		this.app = app;
		this.plugin = plugin;
	}
}

/**
 * Runtime base for imperatively rendered settings sub-pages.
 * `containerEl` is where subclasses render their content from `display()`.
 */
export abstract class SettingPage {
	rootEl: HTMLElement = document.createElement('div');
	titlebarEl: HTMLElement = document.createElement('div');
	containerEl: HTMLElement = document.createElement('div');
	title = '';

	abstract display(): void;

	hide(): void {
		// no-op
	}
}

export interface HoverLinkSource {}
export interface ViewCreator {}
export interface CachedMetadata {
	frontmatter?: Record<string, unknown>;
	sections?: unknown[];
	links?: unknown[];
	embeds?: unknown[];
}

export class Plugin extends Component {
	readonly app: App;
	readonly manifest: PluginManifest;
	settings?: unknown;

	constructor(app: App, manifest: PluginManifest) {
		super();
		this.app = app;
		this.manifest = manifest;
	}

	onload(): Promise<void> | void {
		return undefined;
	}

	onunload(): void {
		// no-op
	}

	addRibbonIcon(_icon: IconName, _title: string, _callback: (evt: MouseEvent) => unknown): HTMLElement {
		return document.createElement('div');
	}

	addStatusBarItem(): HTMLElement {
		return document.createElement('div');
	}

	addCommand(command: Command): Command {
		return command;
	}

	removeCommand(_commandId: string): void {
		// no-op
	}

	addSettingTab(_settingTab: PluginSettingTab): void {
		// no-op
	}

	registerEditorSuggest(_suggest: unknown): void {
		// no-op
	}

	registerDomEvent(_el: unknown, _type: string, _callback: () => void, _options?: unknown): void {
		// no-op
	}

	registerView(_type: string, _viewCreator: ViewCreator): void {
		// no-op
	}

	registerHoverLinkSource(_id: string, _info: HoverLinkSource): void {
		// no-op
	}

	registerEditorExtension(_extension: unknown): void {
		// no-op
	}

	registerMarkdownPostProcessor(_postProcessor: unknown, _sortOrder?: number): unknown {
		return {};
	}
}

/** Заглушка StateField CodeMirror для редакторских расширений. */
export const editorInfoField: unknown = null;

/** Mock of `obsidian.getLanguage()`, controllable by tests (§5.14 п. 5). */
let mockLanguage = 'en';

export function setMockLanguage(language: string): void {
	mockLanguage = language;
}

export function getLanguage(): string {
	return mockLanguage;
}

export class MetadataCache extends Component {
	resolvedLinks: Record<string, Record<string, number>> = {};
	unresolvedLinks: Record<string, Record<string, number>> = {};

	getFirstLinkpathDest(_linkpath: string, _sourcePath: string): TFile | null {
		return null;
	}

	getFileCache(_file: TFile): CachedMetadata | null {
		return null;
	}

	getCache(_path: string): CachedMetadata | null {
		return null;
	}

	fileToLinktext(_file: TFile, _sourcePath: string, _omitMdExtension?: boolean): string {
		return '';
	}
}

export class Notice {
	constructor(_message: string, _timeoutSeconds?: number) {
		// no-op in tests
	}
}

/**
 * Runtime stand-in for Obsidian's modal. `open()` attaches the content to the
 * document so tests can query rendered forms; `close()` detaches it.
 */
export class Modal {
	app: App;
	contentEl: HTMLElement = document.createElement('div');
	containerEl: HTMLElement = document.createElement('div');
	titleEl: HTMLElement = document.createElement('div');

	constructor(app: App) {
		this.app = app;
	}

	open(): void {
		document.body.appendChild(this.contentEl);
	}

	close(): void {
		this.contentEl.remove();
	}

	onOpen(): void {
		// no-op
	}

	onClose(): void {
		// no-op
	}
}

export class TAbstractFile {
	readonly parent: TFolder | null;
	readonly path: string;

	constructor(path: string, parent: TFolder | null = null) {
		this.path = path;
		this.parent = parent;
	}
}

export class TFolder extends TAbstractFile {
	children: TAbstractFile[] = [];

	isRoot(): boolean {
		return this.path === '';
	}
}

export class TFile extends TAbstractFile {
	readonly stat: FileStats;
	readonly basename: string;
	readonly extension: string;

	constructor(path: string, parent: TFolder | null = null) {
		super(path, parent);
		const last = path.split('/').pop() ?? path;
		this.basename = last.replace(/\.md$/, '');
		const dot = last.lastIndexOf('.');
		this.extension = dot === -1 ? '' : last.slice(dot + 1);
		this.stat = { path, size: 0, mtime: 0, ctime: 0, parent: parent?.path ?? null };
	}
}

export interface FileStats {
	path: string;
	size: number;
	mtime: number;
	ctime: number;
	parent: string | null;
}

export class Vault extends Component {
	abstractFileByPath: Map<string, TAbstractFile> = new Map();
	allLoadedFiles: TFile[] = [];

	getAbstractFileByPath(path: string): TAbstractFile | null {
		return this.abstractFileByPath.get(path) ?? null;
	}

	getAllLoadedFiles(): TFile[] {
		return [...this.allLoadedFiles];
	}

	async read(_file: TFile | string): Promise<string> {
		return '';
	}

	async readBinary(_file: TFile | string): Promise<Uint8Array> {
		return new Uint8Array(0);
	}

	async modify(_file: TFile, _data: string): Promise<void> {
		// no-op
	}

	async create(_path: string, _data: string): Promise<TFile> {
		return new TFile(_path);
	}

	async delete(_file: TFile, _trashed?: boolean): Promise<void> {
		// no-op
	}

	async rename(_file: TFile, _newPath: string): Promise<void> {
		// no-op
	}

	async makeDir(_path: string): Promise<TFolder> {
		return new TFolder(_path);
	}

	async createFolder(path: string): Promise<TFolder> {
		const folder = new TFolder(path);
		this.abstractFileByPath.set(path, folder);
		return folder;
	}

	getFileByPath(path: string): TFile | null {
		const file = this.abstractFileByPath.get(path);
		return file instanceof TFile ? file : null;
	}

	exists(path: string): boolean {
		return this.abstractFileByPath.has(path);
	}

	adapter: unknown = null;
}

export interface WorkspaceContainer {}
export interface WorkspaceSplit {}
export interface WorkspaceItem {}
export interface WorkspaceParent {}

export class WorkspaceRibbon {}

export class WorkspaceLeaf extends Component {}

export class WorkspaceRoot extends Component {}

export class WorkspaceSidedock extends Component {}

export class WorkspaceMobileDrawer extends Component {}

export class Workspace extends Component {
	leftSplit: WorkspaceSidedock | WorkspaceMobileDrawer = new WorkspaceMobileDrawer();
	rightSplit: WorkspaceSidedock | WorkspaceMobileDrawer = new WorkspaceMobileDrawer();
	leftRibbon: WorkspaceRibbon = new WorkspaceRibbon();
	rightRibbon: WorkspaceRibbon = new WorkspaceRibbon();
	rootSplit: WorkspaceRoot = new WorkspaceRoot();
	activeLeaf: WorkspaceLeaf | null = null;
	containerEl: HTMLElement = document.createElement('div');
	layoutReady: boolean = false;
	requestSaveLayout: unknown = null;
	leaves: WorkspaceLeaf[] = [];

	iterateAllLeaves(callback: (leaf: WorkspaceLeaf) => void): void {
		for (const leaf of this.leaves) callback(leaf);
	}

	getLeavesOfType(type: string): WorkspaceLeaf[] {
		return this.leaves.filter((leaf) => {
			const view = (leaf as unknown as { view?: { getViewType?: () => string } }).view;
			return view?.getViewType?.() === type;
		});
	}

	detachLeavesOfType(_type: string): void {
		this.leaves = [];
	}
}

export class App {
	readonly keymap: unknown = null;
	readonly scope: unknown = null;
	readonly workspace: Workspace;
	readonly vault: Vault;
	readonly metadataCache: MetadataCache;
	readonly fileManager: unknown = null;
	lastEvent: unknown = null;

	constructor() {
		this.workspace = new Workspace();
		this.vault = new Vault();
		this.metadataCache = new MetadataCache();
		this.vault.setApp(this);
		this.workspace.setApp(this);
		this.metadataCache.setApp(this);
	}
}
