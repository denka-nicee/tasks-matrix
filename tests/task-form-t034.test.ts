/**
 * T034: форма создания — поддомены из актуальных данных, путь «+»,
 * создание файла-списка «+», отсутствие пустой строки у новой заметки
 * (§5.1 п. 3–4, 6, §5.5, §5.7 п. 1–2).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App, TFile, TFolder } from 'obsidian';

import { renderTaskForm, type TaskFormOptions } from '../src/ui/task-form.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import type { DomainDef, TaskMatrixSettings } from '../src/model/types.js';
import { setLocale } from '../src/i18n/index.js';

const TFileCtor = TFile as unknown as new (path: string) => TFile;
const TFolderCtor = TFolder as unknown as new (path: string) => TFolder;

interface Harness {
	app: App;
	files: Map<string, string>;
}

function createApp(): Harness {
	const app = new App();
	const files = new Map<string, string>();
	const vault = app.vault as unknown as {
		abstractFileByPath: Map<string, unknown>;
		getAbstractFileByPath: (path: string) => unknown;
		read: (file: TFile | string) => Promise<string>;
		modify: (file: TFile, data: string) => Promise<void>;
		create: (path: string, data: string) => Promise<TFile>;
		createFolder: (path: string) => Promise<TFolder>;
	};
	vault.getAbstractFileByPath = (path: string) => vault.abstractFileByPath.get(path) ?? null;
	vault.create = async (path: string, data: string) => {
		const file = new TFileCtor(path);
		vault.abstractFileByPath.set(path, file);
		files.set(path, data);
		return file;
	};
	vault.createFolder = async (path: string) => {
		const folder = new TFolderCtor(path);
		vault.abstractFileByPath.set(path, folder);
		return folder;
	};
	vault.read = async (file: TFile | string) => files.get(typeof file === 'string' ? file : file.path) ?? '';
	vault.modify = async (file: TFile, data: string) => {
		files.set(file.path, data);
	};
	return { app, files };
}

const domains: DomainDef[] = [
	{ id: 'inbox', label: 'Inbox', weight: 0, subdomains: [], defaults: {} },
	{
		id: 'Work',
		label: 'Work',
		weight: 1,
		subdomains: [{ id: 'repair/cost', label: 'repair / cost', weight: 0 }],
		defaults: {},
	},
];

function renderForm(
	app: App,
	opts: { onAdd?: TaskFormOptions['onAdd']; listFiles?: string[]; settings?: TaskMatrixSettings } = {},
): HTMLElement {
	const container = document.createElement('div');
	document.body.appendChild(container);
	renderTaskForm(container, {
		app,
		settings: opts.settings ?? structuredClone(DEFAULT_SETTINGS),
		domains,
		listFiles: opts.listFiles ?? [],
		onAdd: opts.onAdd,
		onSubmit: vi.fn(),
	});
	return container;
}

function fieldOf(container: HTMLElement, selectCls: string): HTMLElement {
	const select = container.querySelector(`.${selectCls}`) as HTMLElement;
	return select.closest('.task-matrix-form-field') as HTMLElement;
}

async function answerPrompt(value: string): Promise<void> {
	const prompt = document.querySelector('.task-matrix-prompt') as HTMLElement;
	const input = prompt.querySelector('.task-matrix-prompt-input') as HTMLInputElement;
	input.value = value;
	prompt.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
	await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
	setLocale('en');
	document.body.replaceChildren();
});

afterEach(() => {
	document.body.replaceChildren();
	setLocale('en');
});

describe('T034: поддомены в форме создания', () => {
	it('селект показывает существующие вложенные поддомены с подписью «a / b»', () => {
		const { app } = createApp();
		const container = renderForm(app);
		const select = container.querySelector('.task-matrix-form-domain-select') as HTMLSelectElement;
		select.value = 'Work';
		select.dispatchEvent(new Event('change', { bubbles: true }));

		const subdomainSelect = container.querySelector(
			'.task-matrix-form-subdomain-select',
		) as HTMLSelectElement;
		const option = Array.from(subdomainSelect.options).find((o) => o.value === 'repair/cost');
		expect(option).toBeDefined();
		expect(option?.textContent).toBe('repair / cost');
	});

	it('«+» поддомена принимает путь, нормализует и выбирает его', async () => {
		const { app } = createApp();
		const onAdd = vi.fn();
		const container = renderForm(app, { onAdd });
		const domainSelect = container.querySelector('.task-matrix-form-domain-select') as HTMLSelectElement;
		domainSelect.value = 'Work';
		domainSelect.dispatchEvent(new Event('change', { bubbles: true }));

		const addButton = fieldOf(container, 'task-matrix-form-subdomain-select').querySelector(
			'.task-matrix-form-add',
		) as HTMLButtonElement;
		addButton.click();
		await answerPrompt('  parent / child  ');

		expect(onAdd).toHaveBeenCalledWith('subdomain', 'parent/child', 'Work');
		const subdomainSelect = container.querySelector(
			'.task-matrix-form-subdomain-select',
		) as HTMLSelectElement;
		expect(subdomainSelect.value).toBe('parent/child');
		const option = Array.from(subdomainSelect.options).find((o) => o.value === 'parent/child');
		expect(option?.textContent).toBe('parent / child');
	});
});

describe('T034: «+» у файла списка создаёт файл', () => {
	it('создаёт <root>/<domain>/<subdomain?>/<имя>.md с type: list и выбирает его', async () => {
		const { app, files } = createApp();
		const container = renderForm(app);
		const domainSelect = container.querySelector('.task-matrix-form-domain-select') as HTMLSelectElement;
		domainSelect.value = 'Work';
		domainSelect.dispatchEvent(new Event('change', { bubbles: true }));
		const formatSelect = container.querySelector('.task-matrix-form-format-select') as HTMLSelectElement;
		formatSelect.value = 'list';
		formatSelect.dispatchEvent(new Event('change', { bubbles: true }));

		const addButton = fieldOf(container, 'task-matrix-form-listfile-select').querySelector(
			'.task-matrix-form-add',
		) as HTMLButtonElement;
		addButton.click();
		await answerPrompt('Plans');

		const path = 'Tasks/Work/Plans.md';
		expect(files.get(path)).toContain('type: list');
		const listSelect = container.querySelector(
			'.task-matrix-form-listfile-select',
		) as HTMLSelectElement;
		expect(listSelect.value).toBe(path);
		expect(Array.from(listSelect.options).some((o) => o.value === path)).toBe(true);
	});

	it('учитывает поддомен и уникальность имени (суффикс (2))', async () => {
		const { app, files } = createApp();
		const container = renderForm(app);
		const domainSelect = container.querySelector('.task-matrix-form-domain-select') as HTMLSelectElement;
		domainSelect.value = 'Work';
		domainSelect.dispatchEvent(new Event('change', { bubbles: true }));
		const subdomainSelect = container.querySelector(
			'.task-matrix-form-subdomain-select',
		) as HTMLSelectElement;
		subdomainSelect.value = 'repair/cost';
		const formatSelect = container.querySelector('.task-matrix-form-format-select') as HTMLSelectElement;
		formatSelect.value = 'list';
		formatSelect.dispatchEvent(new Event('change', { bubbles: true }));

		const addButton = fieldOf(container, 'task-matrix-form-listfile-select').querySelector(
			'.task-matrix-form-add',
		) as HTMLButtonElement;
		addButton.click();
		await answerPrompt('Plans');
		addButton.click();
		await answerPrompt('Plans');

		expect(files.has('Tasks/Work/repair/cost/Plans.md')).toBe(true);
		expect(files.has('Tasks/Work/repair/cost/Plans (2).md')).toBe(true);
	});

	it('отправка формы после «+» пишет пункт в созданный список', async () => {
		const { app, files } = createApp();
		const container = renderForm(app);
		const domainSelect = container.querySelector('.task-matrix-form-domain-select') as HTMLSelectElement;
		domainSelect.value = 'Work';
		domainSelect.dispatchEvent(new Event('change', { bubbles: true }));
		const formatSelect = container.querySelector('.task-matrix-form-format-select') as HTMLSelectElement;
		formatSelect.value = 'list';
		formatSelect.dispatchEvent(new Event('change', { bubbles: true }));

		const addButton = fieldOf(container, 'task-matrix-form-listfile-select').querySelector(
			'.task-matrix-form-add',
		) as HTMLButtonElement;
		addButton.click();
		await answerPrompt('Plans');

		const title = container.querySelector('.task-matrix-form-title-input') as HTMLInputElement;
		title.value = 'Item';
		const form = container.querySelector('.task-matrix-form') as HTMLFormElement;
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await new Promise((resolve) => setTimeout(resolve, 20));

		const body = files.get('Tasks/Work/Plans.md') ?? '';
		expect(body).toContain('- [ ] Item');
		expect(body).not.toContain('---\n\n- [ ]');
	});
});

describe('T034: новая заметка без пустой строки после frontmatter', () => {
	it('заметка с описанием: описание сразу после закрывающего ---', async () => {
		const { app, files } = createApp();
		const container = renderForm(app);
		const title = container.querySelector('.task-matrix-form-title-input') as HTMLInputElement;
		title.value = 'Note';
		const desc = container.querySelector(
			'.task-matrix-form-description-input',
		) as HTMLTextAreaElement;
		desc.value = 'Body text';
		const form = container.querySelector('.task-matrix-form') as HTMLFormElement;
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await new Promise((resolve) => setTimeout(resolve, 20));

		const content = files.get('Tasks/Note.md') ?? '';
		expect(content).toContain('status: todo\n---\nBody text\n');
		expect(content).not.toContain('---\n\n');
	});

	it('заметка без описания заканчивается закрывающим --- и переводом строки', async () => {
		const { app, files } = createApp();
		const container = renderForm(app);
		const title = container.querySelector('.task-matrix-form-title-input') as HTMLInputElement;
		title.value = 'Empty';
		const form = container.querySelector('.task-matrix-form') as HTMLFormElement;
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await new Promise((resolve) => setTimeout(resolve, 20));

		const content = files.get('Tasks/Empty.md') ?? '';
		expect(content.endsWith('status: todo\n---\n')).toBe(true);
	});
});
