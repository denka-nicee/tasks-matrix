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
import { openOverlay } from './overlay.js';
import { generateId } from '../core/ids.js';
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
	/** Вызывается при любом закрытии формы (для оверлея). */
	onClose?: () => void;
	onAdd?: (
		kind: 'priority' | 'energy' | 'domain' | 'subdomain',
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
	// Все базовые параметры пишутся всегда — даже пустые, чтобы пункт можно было
	// позже доредактировать и чтобы он участвовал в сортировке/квадрантах.
	lines.push(`  - Priority: ${data.priority || ''}`);
	lines.push(`  - Due: ${data.due || ''}`);
	lines.push(`  - Effort: ${data.effort || ''}`);
	lines.push(`  - Energy: ${data.energy || ''}`);
	lines.push(`  - Id: ${generateId()}`);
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
	const { app, settings, domains, listFiles, invalidateFile, refresh, onSubmit, onCancel, onAdd, onClose } = options;

	/** Закрывает форму: оверлей, если он есть, иначе сам элемент формы. */
	const close = (): void => {
		if (onClose !== undefined) {
			onClose();
			return;
		}
		form.remove();
	};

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
	const listAvailable = true; // allow creating a list file from the form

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
	addFormatOption('list', 'settings.format.list');
	// list format is always available; file will be created if needed
	formatSelect.value = format;

	formatSelect.addEventListener('change', () => {
		format = formatSelect.value as 'note' | 'list';
		updateVisibility();
	});

	formatField.appendChild(formatLabel);
	formatField.appendChild(formatSelect);
	form.appendChild(formatField);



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

	const addListFileOption = (value: string): void => {
		if (Array.from(listFileSelect.options).some((o) => o.value === value)) return;
		const option = createEl('option', { attr: { value }, text: value.split('/').pop() ?? value }) as HTMLOptionElement;
		listFileSelect.appendChild(option);
	};
	for (const listFile of [...new Set(listFiles)]) addListFileOption(listFile);
	if (listFiles.length === 0) {
		const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
		const defaultDomain = (domains.find((d) => d.id === 'inbox') ?? domains[0])?.id ?? 'Inbox';
		const defaultPath = root ? `${root}/${defaultDomain}/list.md` : `${defaultDomain}/list.md`;
		addListFileOption(defaultPath);
	}
	if (listFileSelect.options.length > 0) listFileSelect.value = listFileSelect.options[0]!.value;

	// Keep default list file in sync with selected domain when no existing list files were found.
	const syncDefaultListFile = (): void => {
		if (listFiles.length > 0) return;
		const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
		const domainId = domainSelect.value || 'Inbox';
		const candidate = root ? `${root}/${domainId}/list.md` : `${domainId}/list.md`;
		const current = listFileSelect.value;
		const currentIsDefault = /(^|\/)list\.md$/.test(current);
		const hasCandidate = Array.from(listFileSelect.options).some((o) => o.value === candidate);
		if (!hasCandidate) {
			const option = createEl('option', { attr: { value: candidate }, text: 'list.md' }) as HTMLOptionElement;
			listFileSelect.appendChild(option);
		}
		if (!current || currentIsDefault) listFileSelect.value = candidate;
	};
	domainSelect.addEventListener('change', syncDefaultListFile);
	syncDefaultListFile();

	const listFileAdd = createEl('button', { cls: `${PREFIX}-form-add`, attr: { type: 'button', 'aria-label': t('panel.button.add') }, text: t('panel.button.add') });
	listFileAdd.addEventListener('click', () => {
		void (async () => {
			const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
			const domainId = domainSelect.value || 'Inbox';
			const suggested = root ? `${root}/${domainId}/list.md` : `${domainId}/list.md`;
			const value = await promptText({ title: t('form.field.listFile'), placeholder: suggested });
			if (!value) return;
			const normalized = value.endsWith('.md') ? value : `${value}.md`;
			if (!Array.from(listFileSelect.options).some((o) => o.value === normalized)) {
				const option = createEl('option', { attr: { value: normalized }, text: normalized.split('/').pop() ?? normalized }) as HTMLOptionElement;
				listFileSelect.appendChild(option);
			}
			listFileSelect.value = normalized;
		})();
	});
	listFileField.appendChild(listFileLabel);
	listFileField.appendChild(listFileSelect);
	listFileField.appendChild(listFileAdd);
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

	// --- Трудозатраты: свободный ввод минут/часов ---
	const effortField = createEl('div', { cls: `${PREFIX}-form-field` });
	const effortLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('card.meta.effort'),
		attr: { for: `${PREFIX}-form-effort` },
	});
	const effortInput = createEl('input', {
		cls: `${PREFIX}-form-effort-input`,
		attr: {
			id: `${PREFIX}-form-effort`,
			type: 'text',
			placeholder: t('form.effort.placeholder'),
		},
	}) as HTMLInputElement;
	effortField.appendChild(effortLabel);
	effortField.appendChild(effortInput);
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
		// Show domain/subdomain for both modes (note path uses them; list mode uses them to place default list file).
		domainField.classList.toggle('task-matrix-hidden', false);
		subdomainField.classList.toggle('task-matrix-hidden', false);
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
			effort: effortInput.value.trim() || undefined,
			energy: energySelect.value || undefined,
			link: linkInput.value.trim() || undefined,
			description: descInput.value.trim() || undefined,
		};

		try {
			if (format === 'note') {
				await writeNote(app, data, settings, invalidateFile, refresh);
			} else {
				// Ensure selected/default list file exists (create domain folder + _domain.md + list.md as needed).
				const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
				const domain = (data.domain && data.domain !== 'inbox') ? data.domain : 'Inbox';
				const folder = root ? `${root}/${domain}` : domain;
				const listPath = data.listFile || (root ? `${root}/${domain}/list.md` : `${domain}/list.md`);
				const existingFolder = app.vault.getAbstractFileByPath(folder);
				if (!existingFolder) {
					await app.vault.createFolder(folder).catch(() => {});
				}
				const domainFile = `${folder}/_domain.md`;
				if (!app.vault.getAbstractFileByPath(domainFile)) {
					await app.vault.create(domainFile, `---\ntype: domain\nlabel: ${domain}\nweight: 0\nsubdomains: []\n---\n`).catch(() => {});
				}
				const existingList = app.vault.getAbstractFileByPath(listPath);
				if (!existingList) {
					await app.vault.create(listPath, `---\ntype: list\n---\n`).catch(() => {});
				}
				data.listFile = listPath;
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
	const container = document.createElement('div');
	let overlay: ReturnType<typeof openOverlay> | undefined;
	const controller = renderTaskForm(container, {
		...options,
		onClose: () => overlay?.close(),
	});
	overlay = openOverlay(controller.element);
	controller.close = () => overlay?.close();
}
