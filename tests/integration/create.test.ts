import { describe, expect, it, beforeEach, afterEach, vi, type Mock } from 'vitest';
import { App, Notice, TFile, type TAbstractFile } from 'obsidian';
import * as obsidian from 'obsidian';
import { renderTaskForm, resolveListFilePath, type TaskFormData } from '../../src/ui/task-form.js';
import type { TaskMatrixSettings, DomainDef } from '../../src/model/types.js';

vi.mock('../../src/core/ids.js', () => ({
	generateId: () => 'tm-00000000',
}));

// В одном jsdom-окружении Vitest `document` разделяется между всеми тестами одного
// файла. Переустанавливаем свежий фейковый документ перед каждым тестом, чтобы
// состояние DOM не просачивалось между тестами и не ломало их изоляцию.
function installDocument(): void {
	function makeEl(tagName?: string): any {
		const children: any[] = [];
		const attrs: Record<string, string> = {};
		const el: any = {
			tagName: tagName ? tagName.toUpperCase() : undefined,
			get classList() {
				return {
					add: (c: string) => { attrs['class'] = (attrs['class'] ? attrs['class'] + ' ' : '') + c; },
					remove: (c: string) => { attrs['class'] = (attrs['class'] || '').split(/\s+/).filter((x) => x !== c).join(' '); },
					contains: (c: string) => (attrs['class'] || '').split(/\s+/).includes(c),
					toggle: (c: string, force?: boolean) => {
						const arr = (attrs['class'] || '').split(/\s+/);
						const has = arr.includes(c);
						if (force === undefined) {
							if (has) arr.splice(arr.indexOf(c), 1);
							else arr.push(c);
						} else if (force) {
							if (!has) arr.push(c);
						} else {
							if (has) arr.splice(arr.indexOf(c), 1);
						}
						attrs['class'] = arr.join(' ');
					},
				};
			},
			setAttribute: (k: string, v: string) => { attrs[k] = v; },
			addEventListener: function (this: any, _type: string, listener: EventListener) {
				(this._listeners || (this._listeners = new Map())).set(_type, listener);
			},
			removeEventListener: function (this: any, _type: string) {
				this._listeners?.delete(_type);
			},
			dispatchEvent: function (this: any, event: Event): boolean {
				const listener = this._listeners?.get(event.type);
				if (listener) listener.call(this, event);
				return true;
			},
			removeAttribute: (k: string) => { delete attrs[k]; },
			getAttribute: (k: string) => attrs[k],
			textContent: '',
			get value(): string {
				return el._value ?? attrs.value ?? '';
			},
			set value(v: string) {
				el._value = v;
			},
			_value: undefined,
			children,
			appendChild: function (this: any, child: any) {
				children.push(child);
				child.parentNode = this;
				return child;
			},
			removeChild: function (this: any, child: any) {
				const i = children.indexOf(child);
				if (i >= 0) children.splice(i, 1);
				child.parentNode = null;
				return child;
			},
			replaceChildren: function (this: any, ...nodes: any[]) {
				children.length = 0;
				for (const node of nodes) {
					children.push(node);
					node.parentNode = this;
				}
			},
			remove: function (this: any) {
				const p = this.parentNode;
				if (p) p.removeChild(this);
			},
			parentNode: null,
			style: {},
			querySelector: function (this: any, selector: string): any {
				if (selector.startsWith('.')) {
					const name = selector.slice(1);
					const cls = el.getAttribute('class') || '';
					if (cls.split(/\s+/).includes(name)) return el;
					for (const child of children) {
						const found = child.querySelector(selector);
						if (found) return found;
					}
				}
				return null;
			},
			querySelectorAll: function (): any[] {
				return [];
			},
			focus: () => {},
			blur: () => {},
			get disabled(): boolean {
				return attrs.disabled !== undefined;
			},
			set disabled(v: boolean) {
				if (v) attrs.disabled = '';
				else delete attrs.disabled;
			},
			get options(): any[] {
				return children.filter((c) => c.tagName === 'OPTION');
			},
		};
		el.setAttribute('class', el.tagName ? '' : '');
		el.setText = (v: string) => { el.textContent = v; };
		return el;
	}
	Object.defineProperty(globalThis, 'document', {
		value: {
			createElement: (tagName?: string) => makeEl(tagName),
			body: makeEl(),
			createDocumentFragment: () => makeEl(),
			createTextNode: (text: string) => ({ ...makeEl(), textContent: text }),
		},
		writable: true,
		configurable: true,
	});
	Object.defineProperty((globalThis as any), 'window', {
		value: { document: (globalThis as any).document },
		writable: true,
		configurable: true,
	});
}

beforeEach(() => {
	installDocument();
});

afterEach(() => {
	// Оборонительная очистка тела документа: не допускаем утечки DOM между тестами.
	const body = (globalThis as any).document?.body;
	if (body && Array.isArray(body.children)) {
		body.children = [];
	}
});

interface MockVault {
	abstractFileByPath: Map<string, TAbstractFile>;
	read: (file: TFile | string) => Promise<string>;
	modify: (file: TFile, data: string) => Promise<void>;
	create: (path: string, data: string) => Promise<TFile>;
}

function asMockVault(vault: App['vault']): MockVault {
	return vault as unknown as MockVault;
}

const TFileCtor = TFile as unknown as { new (path: string): TFile };
function file(path: string): TFile {
	return new TFileCtor(path);
}

function settings(overrides: Partial<TaskMatrixSettings> = {}): TaskMatrixSettings {
	return {
		tasksRoot: 'Tasks',
		defaultFormat: 'note',
		priorities: [{ id: 'high', score: 20 }],
		energies: [{ id: 'medium', value: 0.5, label: 'medium' }],
		...overrides,
	} as unknown as TaskMatrixSettings;
}

const domains: DomainDef[] = [
	{ id: 'inbox', label: 'Inbox', weight: 0, subdomains: [], defaults: {} },
	{
		id: 'Work',
		label: 'Work',
		weight: 2,
		subdomains: [{ id: 'personal', label: 'Personal', weight: 1 }],
		defaults: {},
	},
];

let createdPath: string | undefined;
let createdContent: string | undefined;
let modifiedPath: string | undefined;
let modifiedBody: string | undefined;
let readBody: string | undefined;
let notice: ReturnType<typeof vi.fn>;

function createHarness(
	listFiles: string[] = [],
	existingFiles: string[] = [],
): App {
	const app = new App();
	const vault = asMockVault(app.vault);

	createdPath = undefined;
	createdContent = undefined;
	modifiedPath = undefined;
	modifiedBody = undefined;
	readBody = undefined;

	for (const path of existingFiles) {
		vault.abstractFileByPath.set(path, file(path));
	}

	vault.create = async (path: string, data: string) => {
		createdPath = path;
		createdContent = data;
		return new TFileCtor(path);
	};
	vault.modify = async (_file: TFile, data: string) => {
		modifiedPath = _file.path;
		modifiedBody = data;
	};
	vault.read = async (_file: TFile | string) => {
		const path = typeof _file === 'string' ? _file : _file.path;
		return readBody ?? '';
	};

	notice = vi.spyOn(obsidian, 'Notice');
	notice.mockImplementation(class NoticeMock {});

	return app;
}

function renderForm(app: App, opts: {
	listFiles?: string[];
	onSubmit?: (data: TaskFormData) => void;
	onCancel?: () => void;
} = {}): { container: HTMLElement; submitForm: () => Promise<void>; submitted: TaskFormData | undefined } {
	const container = document.createElement('div');
	let submitted: TaskFormData | undefined;

	const controller = renderTaskForm(container, {
		app,
		settings: settings({ defaultFormat: 'note' }),
		domains,
		listFiles: opts.listFiles ?? [],
		onSubmit: (data) => {
			submitted = data;
			void opts.onSubmit?.(data);
		},
		onCancel: opts.onCancel,
		invalidateFile: vi.fn(),
		refresh: vi.fn(),
	});

	return {
		container,
		get submitted() { return submitted; },
		submitForm: async () => {
			await controller.submit();
		},
	};
}

function setInput(container: HTMLElement, selector: string, value: string): void {
	const el = container.querySelector(selector) as HTMLInputElement | null;
	if (el) {
		el.value = value;
		el.dispatchEvent(new Event('input', { bubbles: true }));
	}
}

function setSelect(container: HTMLElement, selector: string, value: string): void {
	const el = container.querySelector(selector) as HTMLSelectElement | null;
	if (el) {
		el.value = value;
		el.dispatchEvent(new Event('change', { bubbles: true }));
	}
}

describe('create form — создание заметки (§7.10, FR-16)', () => {
	it('создаёт заметку с frontmatter и путем <root>/<domain>/<subdomain>/<title>.md', async () => {
		const app = createHarness();
		const result = renderForm(app);

		setInput(result.container, '.task-matrix-form-title-input', 'Отчёт');
		setSelect(result.container, '.task-matrix-form-domain-select', 'Work');
		setSelect(result.container, '.task-matrix-form-subdomain-select', 'personal');
		setSelect(result.container, '.task-matrix-form-priority-select', 'high');
		setInput(result.container, '.task-matrix-form-due-input', '2026-12-20');
		setInput(result.container, '.task-matrix-form-effort-input', '30m');
		setSelect(result.container, '.task-matrix-form-energy-select', 'medium');
		setInput(result.container, '.task-matrix-form-link-input', 'https://example.com');
		setInput(result.container, '.task-matrix-form-description-input', 'Описание задачи');

		await result.submitForm();

		expect(createdPath).toBe('Tasks/Work/personal/Отчёт.md');
		expect(createdContent).toContain('type: task');
		expect(createdContent).toContain('subdomain: personal');
		expect(createdContent).toContain('priority: high');
		expect(createdContent).toContain('due: 2026-12-20');
		expect(createdContent).toContain('effort: 30m');
		expect(createdContent).toContain('energy: medium');
		expect(createdContent).toContain('link: https://example.com');
		expect(createdContent).toContain('status: todo');
		expect(createdContent).toContain('Описание задачи');
		expect(result.submitted?.title).toBe('Отчёт');
		expect(result.submitted?.format).toBe('note');
		expect(result.submitted?.domain).toBe('Work');
		expect(result.submitted?.subdomain).toBe('personal');
		expect(notice).not.toHaveBeenCalled();
	});

	it('домен inbox → файл прямо в корне, без папки домена', async () => {
		const app = createHarness();
		const { container, submitForm } = renderForm(app);

		setInput(container, '.task-matrix-form-title-input', 'Входящая');
		setSelect(container, '.task-matrix-form-domain-select', 'inbox');
		setSelect(container, '.task-matrix-form-priority-select', 'high');

		await submitForm();

		expect(createdPath).toBe('Tasks/Входящая.md');
		expect(createdContent).toContain('type: task');
	});

	it('без поддомена — путь без сегмента поддомена', async () => {
		const app = createHarness();
		const { container, submitForm } = renderForm(app);

		setInput(container, '.task-matrix-form-title-input', 'Задача');
		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-priority-select', 'high');

		await submitForm();

		expect(createdPath).toBe('Tasks/Work/Задача.md');
	});

	it('пустое название → ошибка, файл не создаётся', async () => {
		const app = createHarness();
		const { container, submitForm } = renderForm(app);

		setInput(container, '.task-matrix-form-title-input', '   ');
		setSelect(container, '.task-matrix-form-domain-select', 'Work');

		await submitForm();

		expect(createdPath).toBeUndefined();
		// Ошибка — только inline у поля (P2-8, T025), без дублирующего Notice.
		expect(notice).not.toHaveBeenCalled();
	});

	it('санитизация имени: \\/:*?"<>| → -', async () => {
		const app = createHarness();
		const { container, submitForm } = renderForm(app);

		setInput(container, '.task-matrix-form-title-input', 'Задач/а\\ь:я"т<е>р|?');
		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-priority-select', 'high');

		await submitForm();

		expect(createdPath).toBe('Tasks/Work/Задач-а-ь-я-т-е-р--.md');
		expect(createdContent).toContain('type: task');
	});

	it('уникальность: существующий файл получает суффикс (2)', async () => {
		const app = createHarness([], ['Tasks/Work/Отчёт.md']);
		const { container, submitForm } = renderForm(app);

		setInput(container, '.task-matrix-form-title-input', 'Отчёт');
		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-priority-select', 'high');

		await submitForm();

		expect(createdPath).toBe('Tasks/Work/Отчёт (2).md');
		expect(createdContent).toContain('type: task');
	});

	it('уникальность: два существующих файла → суффикс (3)', async () => {
		const app = createHarness([], ['Tasks/Work/Отчёт.md', 'Tasks/Work/Отчёт (2).md']);
		const { container, submitForm } = renderForm(app);

		setInput(container, '.task-matrix-form-title-input', 'Отчёт');
		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-priority-select', 'high');

		await submitForm();

		expect(createdPath).toBe('Tasks/Work/Отчёт (3).md');
	});
});

describe('create form — создание пункта списка (§7.10, FR-16)', () => {
	it('добавляет пункт после последнего пункта верхнего уровня', async () => {
		const app = createHarness([], ['Tasks/Work/Plan.md']);
		const { container, submitForm } = renderForm(app, {
			listFiles: ['Tasks/Work/Plan.md'],
		});
		readBody = '- [ ] First item\n  - Priority: high\n- [ ] Second item\n';

		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-format-select', 'list');
		setSelect(container, '.task-matrix-form-listfile-select', 'Tasks/Work/Plan.md');
		setInput(container, '.task-matrix-form-title-input', 'New item');
		setSelect(container, '.task-matrix-form-priority-select', 'high');
		setInput(container, '.task-matrix-form-due-input', '2026-12-20');
		setInput(container, '.task-matrix-form-link-input', 'https://example.com');
		setInput(container, '.task-matrix-form-description-input', 'Описание пункта');

		await submitForm();

		expect(modifiedPath).toBe('Tasks/Work/Plan.md');
		expect(modifiedBody).toBe(
			'- [ ] First item\n  - Priority: high\n- [ ] Second item\n- [ ] [[https://example.com|New item]]\n  - Priority: high\n  - Due: 2026-12-20\n  - Effort: \n  - Energy: \n  - Description: Описание пункта\n  - Id: tm-00000000\n',
		);
		expect(notice).not.toHaveBeenCalled();
	});

	it('если пунктов нет — добавляет в конец файла', async () => {
		const app = createHarness([], ['Tasks/Work/Plan.md']);
		const { container, submitForm } = renderForm(app, {
			listFiles: ['Tasks/Work/Plan.md'],
		});
		readBody = '---\ntype: list\n---\n';

		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-format-select', 'list');
		setSelect(container, '.task-matrix-form-listfile-select', 'Tasks/Work/Plan.md');
		setInput(container, '.task-matrix-form-title-input', 'Only item');
		setSelect(container, '.task-matrix-form-priority-select', 'high');

		await submitForm();

		expect(modifiedBody).toBe('---\ntype: list\n---\n- [ ] Only item\n  - Priority: high\n  - Due: \n  - Effort: \n  - Energy: \n  - Description: \n  - Id: tm-00000000');
	});

	it('сохраняет пустую строку-разделитель между пунктами', async () => {
		const app = createHarness([], ['Tasks/Work/Plan.md']);
		const { container, submitForm } = renderForm(app, {
			listFiles: ['Tasks/Work/Plan.md'],
		});
		readBody = '- [ ] First item\n\n- [ ] Second item\n';

		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-format-select', 'list');
		setSelect(container, '.task-matrix-form-listfile-select', 'Tasks/Work/Plan.md');
		setInput(container, '.task-matrix-form-title-input', 'Third item');
		setSelect(container, '.task-matrix-form-priority-select', 'high');

		await submitForm();

		expect(modifiedBody).toBe(
			'- [ ] First item\n\n- [ ] Second item\n- [ ] Third item\n  - Priority: high\n  - Due: \n  - Effort: \n  - Energy: \n  - Description: \n  - Id: tm-00000000\n',
		);
	});

	it('сохраняет CRLF переносы строк', async () => {
		const app = createHarness([], ['Tasks/Work/Plan.md']);
		const { container, submitForm } = renderForm(app, {
			listFiles: ['Tasks/Work/Plan.md'],
		});
		readBody = '- [ ] First item\r\n  - Priority: high\r\n- [ ] Second item\r\n';

		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-format-select', 'list');
		setSelect(container, '.task-matrix-form-listfile-select', 'Tasks/Work/Plan.md');
		setInput(container, '.task-matrix-form-title-input', 'New item');
		setSelect(container, '.task-matrix-form-priority-select', 'high');

		await submitForm();

		expect(modifiedBody).toBe(
			'- [ ] First item\r\n  - Priority: high\r\n- [ ] Second item\r\n- [ ] New item\r\n  - Priority: high\r\n  - Due: \r\n  - Effort: \r\n  - Energy: \r\n  - Description: \r\n  - Id: tm-00000000\r\n',
		);
	});

	it('без ссылки — заголовок пункта без wiki-ссылки', async () => {
		const app = createHarness([], ['Tasks/Work/Plan.md']);
		const { container, submitForm } = renderForm(app, {
			listFiles: ['Tasks/Work/Plan.md'],
		});
		readBody = '';

		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-format-select', 'list');
		setSelect(container, '.task-matrix-form-listfile-select', 'Tasks/Work/Plan.md');
		setInput(container, '.task-matrix-form-title-input', 'Plain item');

		await submitForm();

		expect(modifiedBody).toBe('- [ ] Plain item\n  - Priority: \n  - Due: \n  - Effort: \n  - Energy: \n  - Description: \n  - Id: tm-00000000');
	});
});

describe('create form — формат списка доступен всегда (файл создаётся при необходимости)', () => {
	it('опция «список» доступна в селекте формата даже без файлов-списков', async () => {
		const app = createHarness([]);
		const { container } = renderForm(app);

		const formatSelect = container.querySelector('.task-matrix-form-format-select') as HTMLSelectElement;
		const listOption = Array.from(formatSelect.options).find((o) => o.value === 'list');
		expect(listOption).toBeDefined();
		expect(listOption?.disabled).toBe(false);

		// по умолчанию выбран «заметка»
		expect(formatSelect.value).toBe('note');
	});
});

describe('create form — файл-список следует за выбранным доменом', () => {
	it('при смене домена предлагает и выбирает список этого домена', () => {
		const app = createHarness([], ['Tasks/Other/Plan.md']);
		const { container } = renderForm(app, { listFiles: ['Tasks/Other/Plan.md'] });

		setSelect(container, '.task-matrix-form-domain-select', 'Work');

		const listSelect = container.querySelector('.task-matrix-form-listfile-select') as HTMLSelectElement;
		expect(listSelect.value).toBe('Tasks/Work/list.md');
		expect(Array.from(listSelect.options).map((o) => o.value)).toEqual(['Tasks/Work/list.md']);
	});

	it('пункт записывается в список выбранного домена, а не в список другого', async () => {
		const app = createHarness([], ['Tasks/Other/Plan.md', 'Tasks/Work/list.md']);
		const { container, submitForm } = renderForm(app, {
			listFiles: ['Tasks/Other/Plan.md', 'Tasks/Work/list.md'],
		});
		readBody = '- [ ] Existing\n';

		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-format-select', 'list');
		setInput(container, '.task-matrix-form-title-input', 'Тест');

		await submitForm();

		expect(modifiedPath).toBe('Tasks/Work/list.md');
		expect(app.vault.getAbstractFileByPath('Tasks/Other/_domain.md')).toBeNull();
	});

	it('новый файл-список создаётся в папке выбранного домена', async () => {
		const app = createHarness([], ['Tasks/Other/Plan.md']);
		const { container, submitForm } = renderForm(app, { listFiles: ['Tasks/Other/Plan.md'] });

		setSelect(container, '.task-matrix-form-domain-select', 'Work');
		setSelect(container, '.task-matrix-form-format-select', 'list');
		setInput(container, '.task-matrix-form-title-input', 'Тест');

		await submitForm();

		expect(createdPath).toBe('Tasks/Work/list.md');
		expect(app.vault.getAbstractFileByPath('Tasks/Other')).toBeNull();
	});
});

describe('resolveListFilePath — путь нового списка всегда внутри домена', () => {
	it('голое имя получает папку домена и расширение .md', () => {
		expect(resolveListFilePath('Планы', 'Tasks/Work')).toBe('Tasks/Work/Планы.md');
	});

	it('путь внутри домена сохраняется как есть', () => {
		expect(resolveListFilePath('Tasks/Work/projects/Планы', 'Tasks/Work')).toBe('Tasks/Work/projects/Планы.md');
	});

	it('относительный путь уходит в папку домена', () => {
		expect(resolveListFilePath('projects/Планы.md', 'Tasks/Work')).toBe('Tasks/Work/projects/Планы.md');
	});
});
