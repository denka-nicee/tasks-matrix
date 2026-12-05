/**
 * Модальная форма создания задачи (§7.10, FR-16).
 *
 * Поля: название, формат, домен, поддомен, файл-список, приоритет, срок,
 * трудозатраты, энергия, ссылка, описание. Селекты приоритета/трудозатрат/
 * энергии строятся из словарей настроек; «+» рядом с селектом добавляет
 * значение/домен/поддомен на месте. Если файлов-списков нет, формат «список»
 * недоступен.
 *
 * Заметка: путь `<root>/<domain>/<subdomain?>/<title>.md`, санитизация имени
 * (`\/:*?"<>|` → `-`), уникальность — суффикс ` (2)`.
 * Список: пункт после последнего пункта верхнего уровня; если пунктов нет —
 * в конец файла; пустая строка-разделитель сохраняется.
 * Ссылка: заметка — `link` во frontmatter; список — `[[target|alias]]` в
 * заголовке пункта.
 * Валидация: пустое название → ошибка, не создаём.
 * Запись: заметка — `vault.create` с frontmatter; список — `vault.read` +
 * `vault.modify` с добавлением пункта в тело файла.
 */

import { App, Notice, TFile } from 'obsidian';

import { createEl } from '../view/render.js';
import { promptText } from './prompt.js';
import { t, type I18nKey } from '../i18n/index.js';
import type {
	TaskMatrixSettings,
	DomainDef,
} from '../model/types.js';

const PREFIX = 'task-matrix';
const INVALID_FILENAME_CHARS = /[\\:*?"<>|/]/g;
const TOP_LEVEL_ITEM_RE = /^[-*+]\s+\[[ x/X/]\]/;

export interface TaskFormData {
	title: string;
	format: 'note' | 'list';
	domain: string;
	subdomain?: string;
	listFile?: string;
	priority?: string;
	due?: string;
	effort?: string;
	energy?: string;
	link?: string;
	description?: string;
}

export interface TaskFormOptions {
	app: App;
	settings: TaskMatrixSettings;
	domains: DomainDef[];
	listFiles: string[];
	invalidateFile?: (path: string) => void;
	refresh?: () => void;
	onSubmit: (data: TaskFormData) => void | Promise<void>;
	onCancel?: () => void;
	onAdd?: (
		kind: 'priority' | 'effort' | 'energy' | 'domain' | 'subdomain',
		value: string,
		domain?: string,
	) => void | Promise<void>;
}

export interface TaskFormController {
	element: HTMLElement;
	submit: () => void | Promise<void>;
	close: () => void;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                            */
/* ------------------------------------------------------------------ */

function sanitizeFilename(name: string): string {
	return name.replace(INVALID_FILENAME_CHARS, '-').trim();
}

function buildNotePath(data: TaskFormData, settings: TaskMatrixSettings): string {
	const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
	const parts: string[] = [];
	if (root) parts.push(root);
	if (data.domain && data.domain !== 'inbox') parts.push(data.domain);
	if (data.subdomain) parts.push(data.subdomain);
	parts.push(`${sanitizeFilename(data.title)}.md`);
	return parts.join('/');
}

function uniquePath(path: string, app: App): string {
	let next = path;
	let counter = 2;
	while (app.vault.getAbstractFileByPath(next)) {
		const base = path.replace(/\.md$/, '');
		next = `${base} (${counter}).md`;
		counter++;
	}
	return next;
}

function buildNoteContent(data: TaskFormData): string {
	const lines: string[] = ['---', 'type: task'];
	if (data.subdomain) lines.push(`subdomain: ${data.subdomain}`);
	if (data.priority) lines.push(`priority: ${data.priority}`);
	if (data.due) lines.push(`due: ${data.due}`);
	if (data.effort) lines.push(`effort: ${data.effort}`);
	if (data.energy) lines.push(`energy: ${data.energy}`);
	if (data.link) lines.push(`link: ${data.link}`);
	lines.push('status: todo');
	lines.push('---');
	lines.push('');
	if (data.description) lines.push(data.description);
	return lines.join('\n') + '\n';
}

function buildListItemBlock(data: TaskFormData): string {
	const lines: string[] = [];
	const title = data.link ? `[[${data.link}|${data.title}]]` : data.title;
	lines.push(`- [ ] ${title}`);
	if (data.priority) lines.push(`  - Priority: ${data.priority}`);
	if (data.due) lines.push(`  - Due: ${data.due}`);
	if (data.effort) lines.push(`  - Effort: ${data.effort}`);
	if (data.energy) lines.push(`  - Energy: ${data.energy}`);
	if (data.subdomain) lines.push(`  - Subdomain: ${data.subdomain}`);
	if (data.description) lines.push(`  - Description: ${data.description}`);
	return lines.join('\n');
}

/**
 * Вставляет блок пункта в тело файла-списка: после последнего пункта
 * верхнего уровня (или в конец файла, если пунктов нет); перед пунктом
 * ставится пустая строка-разделитель, если poprzedняя строка не пустая.
 */
function appendListItem(body: string, itemBlock: string, eol: string): string {
	const lines = body.split('\n').map((line) => line.replace(/\r$/, ''));

	let lastItemLine = -1;
	for (let i = lines.length - 1; i >= 0; i--) {
		if (TOP_LEVEL_ITEM_RE.test(lines[i] ?? '')) {
			lastItemLine = i;
			break;
		}
	}

	let insertAt: number;
	if (lastItemLine === -1) {
		insertAt = lines.length;
	} else {
		insertAt = lastItemLine + 1;
		while (insertAt < lines.length) {
			const indent = lines[insertAt]?.match(/^ */)?.[0].length ?? 0;
			if (indent === 0 || lines[insertAt]?.trim() === '') break;
			insertAt++;
		}
	}

	const toInsert: string[] = [];
	if (insertAt > 0 && lines[insertAt - 1]?.trim() !== '') {
		toInsert.push('');
	}
	toInsert.push(...itemBlock.split('\n'));

	const newLines = [
		...lines.slice(0, insertAt),
		...toInsert,
		...lines.slice(insertAt),
	];

	return newLines.join(eol);
}

/* ------------------------------------------------------------------ */
/* Rendering                                                          */
/* ------------------------------------------------------------------ */

export function renderTaskForm(container: HTMLElement, options: TaskFormOptions): TaskFormController {
	const { app, settings, domains, listFiles, invalidateFile, refresh, onSubmit, onCancel, onAdd } = options;

	const form = createEl('form', { cls: `${PREFIX}-form` });

	/**
	 * Добавляет значение в селект и выбирает его: после «+» новое значение
	 * сразу доступно в форме (§7.10, FR-16).
	 */
	const appendOption = (select: HTMLSelectElement, value: string): void => {
		const existing = Array.from(select.options).find((option) => option.value === value);
		if (existing !== undefined) {
			select.value = value;
			return;
		}
		const option = createEl('option', { attr: { value }, text: value }) as HTMLOptionElement;
		select.appendChild(option);
		select.value = value;
	};

	const titleError = createEl('div', {
		cls: `${PREFIX}-form-error`,
		attr: { role: 'alert' },
	});
	let format = settings.defaultFormat ?? 'note';
	const listAvailable = listFiles.length > 0;

	// --- Заголовок ---
	const header = createEl('h2', { cls: `${PREFIX}-form-title`, text: t('form.title') });
	form.appendChild(header);

	// --- Название ---
	const titleField = createEl('div', { cls: `${PREFIX}-form-field` });
	const titleLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.title'),
		attr: { for: `${PREFIX}-form-title` },
	});
	const titleInput = createEl('input', {
		cls: `${PREFIX}-form-title-input`,
		attr: { id: `${PREFIX}-form-title`, type: 'text' },
	}) as HTMLInputElement;
	titleField.appendChild(titleLabel);
	titleField.appendChild(titleInput);
	titleField.appendChild(titleError);
	form.appendChild(titleField);

	// --- Формат ---
	const formatField = createEl('div', { cls: `${PREFIX}-form-field` });
	const formatLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.format'),
	});
	const formatSelect = createEl('select', {
		cls: `${PREFIX}-form-format-select`,
	}) as HTMLSelectElement;

	const addFormatOption = (value: string, labelKey: I18nKey, disabled = false): void => {
		const attr: Record<string, string> = { value };
		if (disabled) attr.disabled = '';
		const option = createEl('option', {
			attr,
			text: t(labelKey),
		}) as HTMLOptionElement;
		formatSelect.appendChild(option);
	};

	addFormatOption('note', 'settings.format.note');
	if (listAvailable) {
		addFormatOption('list', 'settings.format.list');
	} else {
		addFormatOption('list', 'settings.format.list', true);
	}
	if (!listAvailable && format === 'list') format = 'note';
	formatSelect.value = format;

	formatSelect.addEventListener('change', () => {
		format = formatSelect.value as 'note' | 'list';
		updateVisibility();
	});

	formatField.appendChild(formatLabel);
	formatField.appendChild(formatSelect);
	form.appendChild(formatField);

	if (!listAvailable) {
		const hint = createEl('p', {
			cls: `${PREFIX}-form-hint`,
			text: t('form.error.listUnavailable'),
		});
		form.appendChild(hint);
	}

	// --- Домен (только заметка) ---
	const domainField = createEl('div', { cls: `${PREFIX}-form-field` });
	const domainLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.domain'),
		attr: { for: `${PREFIX}-form-domain` },
	});
	const domainSelect = createEl('select', {
		cls: `${PREFIX}-form-domain-select`,
		attr: { id: `${PREFIX}-form-domain` },
	}) as HTMLSelectElement;
	const domainAdd = createEl('button', {
		cls: `${PREFIX}-form-add`,
		attr: { type: 'button', 'aria-label': t('panel.button.add') },
		text: t('panel.button.add'),
	});

	for (const domain of domains) {
		const option = createEl('option', {
			attr: { value: domain.id },
			text: domain.label ?? domain.id,
		}) as HTMLOptionElement;
		domainSelect.appendChild(option);
	}
	const defaultDomain = domains.find((d) => d.id === 'inbox') ?? domains[0];
	if (defaultDomain) domainSelect.value = defaultDomain.id;

	domainAdd.addEventListener('click', () => {
		void (async () => {
			const value = await promptText({ title: t('form.field.domain') });
			if (!value) return;
			try {
				await onAdd?.('domain', value);
			} catch {
				new Notice(t('notice.error'));
				return;
			}
			appendOption(domainSelect, value);
			refreshSubdomains();
		})();
	});

	domainField.appendChild(domainLabel);
	domainField.appendChild(domainSelect);
	domainField.appendChild(domainAdd);
	form.appendChild(domainField);

	// --- Поддомен (только заметка) ---
	const subdomainField = createEl('div', { cls: `${PREFIX}-form-field` });
	const subdomainLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.subdomain'),
		attr: { for: `${PREFIX}-form-subdomain` },
	});
	const subdomainSelect = createEl('select', {
		cls: `${PREFIX}-form-subdomain-select`,
		attr: { id: `${PREFIX}-form-subdomain` },
	}) as HTMLSelectElement;
	const noneOption = createEl('option', { attr: { value: '' }, text: '—' }) as HTMLOptionElement;
	subdomainSelect.appendChild(noneOption);
	const subdomainAdd = createEl('button', {
		cls: `${PREFIX}-form-add`,
		attr: { type: 'button', 'aria-label': t('panel.button.add') },
		text: t('panel.button.add'),
	});

	const refreshSubdomains = (): void => {
		const domainId = domainSelect.value;
		const domain = domains.find((d) => d.id === domainId);
		const subs = domain?.subdomains ?? [];
		subdomainSelect.replaceChildren();
		subdomainSelect.appendChild(noneOption);
		for (const sub of subs) {
			const option = createEl('option', {
				attr: { value: sub.id },
				text: sub.label ?? sub.id,
			}) as HTMLOptionElement;
			subdomainSelect.appendChild(option);
		}
	};

	domainSelect.addEventListener('change', refreshSubdomains);
	refreshSubdomains();

	subdomainAdd.addEventListener('click', () => {
		void (async () => {
			const domainId = domainSelect.value;
			const value = await promptText({ title: t('form.field.subdomain') });
			if (!value) return;
			try {
				await onAdd?.('subdomain', value, domainId);
			} catch {
				new Notice(t('notice.error'));
				return;
			}
			appendOption(subdomainSelect, value);
		})();
	});

	subdomainField.appendChild(subdomainLabel);
	subdomainField.appendChild(subdomainSelect);
	subdomainField.appendChild(subdomainAdd);
	form.appendChild(subdomainField);

	// --- Файл списка (только список) ---
	const listFileField = createEl('div', { cls: `${PREFIX}-form-field` });
	const listFileLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.listFile'),
		attr: { for: `${PREFIX}-form-listfile` },
	});
	const listFileSelect = createEl('select', {
		cls: `${PREFIX}-form-listfile-select`,
		attr: { id: `${PREFIX}-form-listfile` },
	}) as HTMLSelectElement;

	for (const listFile of listFiles) {
		const option = createEl('option', {
			attr: { value: listFile },
			text: listFile.split('/').pop() ?? listFile,
		}) as HTMLOptionElement;
		listFileSelect.appendChild(option);
	}
	if (listFiles.length > 0) listFileSelect.value = listFiles[0] ?? '';

	listFileField.appendChild(listFileLabel);
	listFileField.appendChild(listFileSelect);
	form.appendChild(listFileField);

	// --- Приоритет ---
	const priorityField = createEl('div', { cls: `${PREFIX}-form-field` });
	const priorityLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('card.meta.priority'),
	});
	const prioritySelect = createEl('select', {
		cls: `${PREFIX}-form-priority-select`,
	}) as HTMLSelectElement;
	const priorityNone = createEl('option', { attr: { value: '' }, text: '—' }) as HTMLOptionElement;
	prioritySelect.appendChild(priorityNone);
	const priorityAdd = createEl('button', {
		cls: `${PREFIX}-form-add`,
		attr: { type: 'button', 'aria-label': t('panel.button.add') },
		text: t('panel.button.add'),
	});

	// Priorities come from settings; typed as PriorityDef[] but we only need id/label.
	const priorities: Array<{ id: string; label?: string }> = (settings as unknown as { priorities?: Array<{ id: string; label?: string }> }).priorities ?? [];
	for (const p of priorities) {
		const option = createEl('option', {
			attr: { value: p.id },
			text: p.label ?? p.id,
		}) as HTMLOptionElement;
		prioritySelect.appendChild(option);
	}

	priorityAdd.addEventListener('click', () => {
		void (async () => {
			const value = await promptText({ title: t('card.meta.priority') });
			if (!value) return;
			try {
				await onAdd?.('priority', value);
			} catch {
				new Notice(t('notice.error'));
				return;
			}
			appendOption(prioritySelect, value);
		})();
	});

	priorityField.appendChild(priorityLabel);
	priorityField.appendChild(prioritySelect);
	priorityField.appendChild(priorityAdd);
	form.appendChild(priorityField);

	// --- Срок ---
	const dueField = createEl('div', { cls: `${PREFIX}-form-field` });
	const dueLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('card.meta.due'),
		attr: { for: `${PREFIX}-form-due` },
	});
	const dueInput = createEl('input', {
		cls: `${PREFIX}-form-due-input`,
		attr: { id: `${PREFIX}-form-due`, type: 'date' },
	}) as HTMLInputElement;
	dueField.appendChild(dueLabel);
	dueField.appendChild(dueInput);
	form.appendChild(dueField);

	// --- Трудозатраты ---
	const effortField = createEl('div', { cls: `${PREFIX}-form-field` });
	const effortLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('card.meta.effort'),
	});
	const effortSelect = createEl('select', {
		cls: `${PREFIX}-form-effort-select`,
	}) as HTMLSelectElement;
	const effortNone = createEl('option', { attr: { value: '' }, text: '—' }) as HTMLOptionElement;
	effortSelect.appendChild(effortNone);
	const effortAdd = createEl('button', {
		cls: `${PREFIX}-form-add`,
		attr: { type: 'button', 'aria-label': t('panel.button.add') },
		text: t('panel.button.add'),
	});

	const efforts: Array<{ id: string; label?: string }> = (settings as unknown as { efforts?: Array<{ id: string; label?: string }> }).efforts ?? [];
	for (const e of efforts) {
		const option = createEl('option', {
			attr: { value: e.id },
			text: e.label ?? e.id,
		}) as HTMLOptionElement;
		effortSelect.appendChild(option);
	}

	effortAdd.addEventListener('click', () => {
		void (async () => {
			const value = await promptText({ title: t('card.meta.effort') });
			if (!value) return;
			try {
				await onAdd?.('effort', value);
			} catch {
				new Notice(t('notice.error'));
				return;
			}
			appendOption(effortSelect, value);
		})();
	});

	effortField.appendChild(effortLabel);
	effortField.appendChild(effortSelect);
	effortField.appendChild(effortAdd);
	form.appendChild(effortField);

	// --- Энергия ---
	const energyField = createEl('div', { cls: `${PREFIX}-form-field` });
	const energyLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('card.meta.energy'),
	});
	const energySelect = createEl('select', {
		cls: `${PREFIX}-form-energy-select`,
	}) as HTMLSelectElement;
	const energyNone = createEl('option', { attr: { value: '' }, text: '—' }) as HTMLOptionElement;
	energySelect.appendChild(energyNone);
	const energyAdd = createEl('button', {
		cls: `${PREFIX}-form-add`,
		attr: { type: 'button', 'aria-label': t('panel.button.add') },
		text: t('panel.button.add'),
	});

	const energies: Array<{ id: string; label?: string }> = (settings as unknown as { energies?: Array<{ id: string; label?: string }> }).energies ?? [];
	for (const en of energies) {
		const option = createEl('option', {
			attr: { value: en.id },
			text: en.label ?? en.id,
		}) as HTMLOptionElement;
		energySelect.appendChild(option);
	}

	energyAdd.addEventListener('click', () => {
		void (async () => {
			const value = await promptText({ title: t('card.meta.energy') });
			if (!value) return;
			try {
				await onAdd?.('energy', value);
			} catch {
				new Notice(t('notice.error'));
				return;
			}
			appendOption(energySelect, value);
		})();
	});

	energyField.appendChild(energyLabel);
	energyField.appendChild(energySelect);
	energyField.appendChild(energyAdd);
	form.appendChild(energyField);

	// --- Ссылка ---
	const linkField = createEl('div', { cls: `${PREFIX}-form-field` });
	const linkLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.link'),
		attr: { for: `${PREFIX}-form-link` },
	});
	const linkInput = createEl('input', {
		cls: `${PREFIX}-form-link-input`,
		attr: { id: `${PREFIX}-form-link`, type: 'text' },
	}) as HTMLInputElement;
	linkField.appendChild(linkLabel);
	linkField.appendChild(linkInput);
	form.appendChild(linkField);

	// --- Описание ---
	const descField = createEl('div', { cls: `${PREFIX}-form-field` });
	const descLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.description'),
		attr: { for: `${PREFIX}-form-description` },
	});
	const descInput = createEl('textarea', {
		cls: `${PREFIX}-form-description-input`,
		attr: { id: `${PREFIX}-form-description`, rows: '3' },
	}) as HTMLTextAreaElement;
	descField.appendChild(descLabel);
	descField.appendChild(descInput);
	form.appendChild(descField);

	// --- Кнопки ---
	const buttons = createEl('div', { cls: `${PREFIX}-form-buttons` });
	const cancelBtn = createEl('button', {
		cls: `${PREFIX}-form-cancel`,
		attr: { type: 'button' },
		text: t('form.button.cancel'),
	});
	const submitBtn = createEl('button', {
		cls: `${PREFIX}-form-submit`,
		attr: { type: 'submit' },
		text: t('form.button.submit'),
	});
	cancelBtn.addEventListener('click', () => {
		void onCancel?.();
		close();
	});
	buttons.appendChild(cancelBtn);
	buttons.appendChild(submitBtn);
	form.appendChild(buttons);

	container.appendChild(form);

	/* ------------------------------------------------------------------ */
	/* Visibility                                                         */
	/* ------------------------------------------------------------------ */

	function updateVisibility(): void {
		const isNote = format === 'note';
		domainField.classList.toggle('task-matrix-hidden', !isNote);
		subdomainField.classList.toggle('task-matrix-hidden', !isNote);
		listFileField.classList.toggle('task-matrix-hidden', isNote);
	}

	updateVisibility();

	/* ------------------------------------------------------------------ */
	/* Submit                                                             */
	/* ------------------------------------------------------------------ */

	async function handleSubmit(evt: Event): Promise<void> {
		evt.preventDefault();

		const title = titleInput.value.trim();
		if (!title) {
			titleError.textContent = t('form.error.emptyTitle');
			titleInput.focus();
			new Notice(t('form.error.emptyTitle'));
			return;
		}
		titleError.textContent = '';

		const data: TaskFormData = {
			title,
			format,
			domain: domainSelect.value || 'inbox',
			subdomain: subdomainSelect.value || undefined,
			listFile: listFileSelect.value || undefined,
			priority: prioritySelect.value || undefined,
			due: dueInput.value || undefined,
			effort: effortSelect.value || undefined,
			energy: energySelect.value || undefined,
			link: linkInput.value.trim() || undefined,
			description: descInput.value.trim() || undefined,
		};

		try {
			if (format === 'note') {
				await writeNote(app, data, settings, invalidateFile, refresh);
			} else {
				await writeListItem(app, data, invalidateFile, refresh);
			}
		} catch {
			new Notice(t('notice.error'));
			return;
		}

		await onSubmit(data);
		close();
	}

	form.addEventListener('submit', (evt) => {
		void handleSubmit(evt);
	});

	return {
		element: form,
		submit: () => handleSubmit(new Event('submit')),
		close: () => {
			form.remove();
		},
	};
}

/* ------------------------------------------------------------------ */
/* Writing                                                            */
/* ------------------------------------------------------------------ */

async function writeNote(
	app: App,
	data: TaskFormData,
	settings: TaskMatrixSettings,
	invalidateFile?: (path: string) => void,
	refresh?: () => void,
): Promise<void> {
	const path = uniquePath(buildNotePath(data, settings), app);
	const content = buildNoteContent(data);
	const file = await app.vault.create(path, content);
	invalidateFile?.(file.path);
	refresh?.();
}

async function writeListItem(
	app: App,
	data: TaskFormData,
	invalidateFile?: (path: string) => void,
	refresh?: () => void,
): Promise<void> {
	if (!data.listFile) throw new Error('List file is required');
	const file = app.vault.getAbstractFileByPath(data.listFile) as TFile | undefined;
	if (!file) throw new Error(`List file not found: ${data.listFile}`);
	const body = await app.vault.read(file);
	const eol = body.includes('\r\n') ? '\r\n' : '\n';
	const itemBlock = buildListItemBlock(data);
	const newBody = appendListItem(body, itemBlock, eol);
	await app.vault.modify(file, newBody);
	invalidateFile?.(file.path);
	refresh?.();
}

/* ------------------------------------------------------------------ */
/* Modal entry point                                                  */
/* ------------------------------------------------------------------ */

/**
 * Открывает форму в модальном окне Obsidian. Если `Modal` недоступен
 * (тесты), форма рендерится напрямую в `document.body`.
 */
export function openTaskForm(options: TaskFormOptions): void {
	const ModalCtor = (window as unknown as { Modal?: new (app: App) => { contentEl: HTMLElement; open(): void; close(): void } }).Modal;
	const container = document.createElement('div');
	document.body.appendChild(container);
	const controller = renderTaskForm(container, options);
	if (ModalCtor) {
		const modal = new ModalCtor(options.app);
		modal.contentEl.appendChild(controller.element);
		modal.open();
		controller.close = () => {
			modal.close();
			container.remove();
		};
	} else {
		controller.close = () => {
			container.remove();
		};
	}
}
