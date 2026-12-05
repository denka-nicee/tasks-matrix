import { describe, expect, it } from 'vitest';
import { App, TFile, TFolder, type TAbstractFile } from 'obsidian';
import { scanVault } from '../../src/data/scan.js';
import type { RawFile } from '../../src/data/scan.js';

// members, которых нет в реальных типах Vault, но есть в тестовом моке
interface MockVault {
	abstractFileByPath: Map<string, TAbstractFile>;
	allLoadedFiles: TFile[];
}

function asMockVault(vault: App['vault']): MockVault {
	return vault as unknown as MockVault;
}

// конструкторы мока принимают путь; в реальных типах — нет, поэтому приведение
const TFileCtor = TFile as unknown as { new (path: string): TFile };
const TFolderCtor = TFolder as unknown as {
	new (path: string, parent?: TFolder | null): TFolder;
};

function file(path: string, parent?: TFolder | null): TFile {
	return new TFileCtor(path);
}

function folder(path: string, parent?: TFolder | null): TFolder {
	return new TFolderCtor(path, parent);
}

function setupVault(): App {
	const app = new App();
	const vault = asMockVault(app.vault);

	const root = folder('Tasks');
	vault.abstractFileByPath.set('Tasks', root);

	const work = folder('Tasks/Work');
	root.children.push(work);
	vault.abstractFileByPath.set('Tasks/Work', work);

	const archive = folder('Tasks/_Archive');
	root.children.push(archive);
	vault.abstractFileByPath.set('Tasks/_Archive', archive);

	const add = (file: TFile, parent: TFolder | null = null): void => {
		if (parent) parent.children.push(file);
		vault.abstractFileByPath.set(file.path, file);
		vault.allLoadedFiles.push(file);
	};

	// заметки и список внутри корня
	add(file('Tasks/Work/_domain.md'), work);
	add(file('Tasks/Work/Report.md'), work);
	add(file('Tasks/Work/Plan.md'), work);
	add(file('Tasks/Inbox Note.md'), root);
	// пропускаемые: `_`-файл и `_`-папка
	add(file('Tasks/_draft.md'), root);
	add(file('Tasks/_Archive/Old.md'), archive);
	// вне корня — не должно попасть в результаты
	add(file('Other/Outside.md'));

	const frontmatter: Record<string, Record<string, unknown>> = {
		'Tasks/Work/_domain.md': { label: 'Work', weight: 2 },
		'Tasks/Work/Report.md': { type: 'task', priority: 'high' },
		'Tasks/Work/Plan.md': { type: 'list', weight: 3 },
		'Tasks/Inbox Note.md': {},
	};
	app.metadataCache.getCache = (path: string) => {
		const data = frontmatter[path];
		return data ? { frontmatter: data } : null;
	};

	const bodies: Record<string, string> = {
		'Tasks/Work/Plan.md': '- [ ] [[Book]]\n  - Priority: high\n- [/] Doing item',
	};
	app.vault.read = async (file: TFile | string) => {
		const path = typeof file === 'string' ? file : file.path;
		return bodies[path] ?? '';
	};

	return app;
}

function byPath(files: RawFile[]): Record<string, RawFile> {
	return Object.fromEntries(files.map((file) => [file.path, file]));
}

describe('scanVault — обход хранилища (§7.1, FR-1…FR-3)', () => {
	it('отсутствующий корень → пустой результат, hasRoot = false', async () => {
		const app = new App();
		const result = await scanVault(app, 'NoSuchFolder');
		expect(result).toEqual({ files: [], hasRoot: false });
	});

	it('пустой корень после нормализации → hasRoot = false', async () => {
		const app = new App();
		const result = await scanVault(app, '');
		expect(result).toEqual({ files: [], hasRoot: false });
	});

	it('ведущий и замыкающий `/` нормализуются', async () => {
		const app = setupVault();
		const plain = await scanVault(app, 'Tasks');
		const withSlashes = await scanVault(app, '/Tasks/');
		expect(withSlashes).toEqual(plain);
		expect(withSlashes.hasRoot).toBe(true);
	});

	it('находит заметки и списки, пропускает `_`-файлы/папки, игнорирует вне корня', async () => {
		const app = setupVault();
		const result = await scanVault(app, 'Tasks');

		expect(result.hasRoot).toBe(true);
		expect(result.files).toHaveLength(4);

		const files = byPath(result.files);

		// доменная заметка
		const report = files['Tasks/Work/Report.md'];
		expect(report?.type).toBe('note');
		expect(report?.domain).toBe('Work');
		expect(report?.subdomain).toBeUndefined();
		expect(report?.frontmatter).toEqual({ type: 'task', priority: 'high' });
		expect(report?.body).toBeUndefined();

		// файл-список: тело и пункты прочитаны
		const plan = files['Tasks/Work/Plan.md'];
		expect(plan?.type).toBe('list');
		expect(plan?.domain).toBe('Work');
		expect(plan?.body).toContain('[ ] [[Book]]');
		expect(plan?.items).toHaveLength(2);
		expect(plan!.items![0]!.status).toBe('todo');
		expect(plan!.items![0]!.displayTitle).toBe('Book');
		expect(plan!.items![1]!.status).toBe('doing');
		expect(plan!.items![1]!.title).toBe('Doing item');

		// заметка в корне → inbox, поддомена нет
		const inbox = files['Tasks/Inbox Note.md'];
		expect(inbox?.type).toBe('note');
		expect(inbox?.domain).toBe('inbox');
		expect(inbox?.subdomain).toBeUndefined();
		expect(inbox?.frontmatter).toEqual({});

		// `_domain.md` не пропускается (конфиг домена), попадает в результаты
		const domainFile = files['Tasks/Work/_domain.md'];
		expect(domainFile?.type).toBe('note');
		expect(domainFile?.domain).toBe('Work');
		expect(domainFile?.frontmatter).toEqual({ label: 'Work', weight: 2 });

		// пропускаются
		expect(files['Tasks/_draft.md']).toBeUndefined();
		expect(files['Tasks/_Archive/Old.md']).toBeUndefined();
		// вне корня не читаются
		expect(files['Other/Outside.md']).toBeUndefined();
	});
});
