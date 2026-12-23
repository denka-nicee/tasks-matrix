/**
 * Модальная форма создания задачи (§7.10, FR-16).
 *
 * Поля: название, формат, домен, поддомен, файл-список, приоритет, срок,
 * трудозатраты, энергия, ссылка, описание. Селекты приоритета/трудозатрат/
 * энергии строятся из словарей настроек; «+» рядом с селектом добавляет
 * значение/домен/поддомен на месте. В формате «список» доступны только файлы
 * выбранного домена; при их отсутствии создаётся `<root>/<domain>/list.md`.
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

import { createDiv, createEl } from '../view/render.js';
import { promptText } from './prompt.js';
import { openOverlay } from './overlay.js';
import { openDictionaryEntryModal } from './dictionary-modal.js';
import { generateId } from '../core/ids.js';
import { t, type I18nKey } from '../i18n/index.js';
import { collectSubdomains, ensureDomainFolder } from '../data/domains-ops.js';
import { dictionaryEntryLabel as dictionaryLabel } from '../settings/dictionaries.js';
import type {
	DomainDef,
	EnergyDef,
	PriorityDef,
	TaskMatrixSettings,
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

export type TaskFormAddKind = 'priority' | 'energy' | 'domain' | 'subdomain';
export type TaskFormAddValue = string | PriorityDef | EnergyDef;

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
	/**
	 * «+» в форме: домен/поддомен — строкой, приоритет/энергия — готовой
	 * записью словаря (id, label и вес) (§5.1 п. 4, §5.2 п. 5).
	 */
	onAdd?: (
		kind: TaskFormAddKind,
		value: TaskFormAddValue,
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

/**
 * Путь нового файла-списка: пункт всегда остаётся в папке выбранного домена.
 * Голое имя дополняется `.md` и папкой домена, полный путь внутри домена — как есть.
 */
export function resolveListFilePath(input: string, domainFolder: string): string {
	const trimmed = input.trim().replace(/^\/+/, '');
	const withExt = trimmed.endsWith('.md') ? trimmed : `${trimmed}.md`;
	const prefix = `${domainFolder}/`;
	return withExt.startsWith(prefix) ? withExt : `${prefix}${withExt}`;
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
 * верхнего уровня (или в конец файла, если пунктов нет) — без пустой
 * строки-разделителя (§5.7 п. 2).
 */
function appendListItem(body: string, itemBlock: string, eol: string): string {
	const lines = body.split('\n').map((line) => line.replace(/\r$/, ''));
	const blockLines = itemBlock.split('\n');

	let lastItemLine = -1;
	for (let i = lines.length - 1; i >= 0; i--) {
		if (TOP_LEVEL_ITEM_RE.test(lines[i] ?? '')) {
			lastItemLine = i;
			break;
		}
	}

	if (lastItemLine === -1) {
		const base = body.replace(/(\r?\n)+$/, '');
		return base === '' ? blockLines.join(eol) : `${base}${eol}${blockLines.join(eol)}`;
	}

	let insertAt = lastItemLine + 1;
	while (insertAt < lines.length) {
		const line = lines[insertAt] ?? '';
		const indent = line.match(/^ */)?.[0].length ?? 0;
		if (indent === 0 || line.trim() === '') break;
		insertAt++;
	}

	const newLines = [
		...lines.slice(0, insertAt),
		...blockLines,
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
	const appendOption = (select: HTMLSelectElement, value: string, label?: string): void => {
		const existing = Array.from(select.options).find((option) => option.value === value);
		if (existing !== undefined) {
			select.value = value;
			return;
		}
		const option = createEl('option', {
			attr: { value },
			text: label ?? value,
		}) as HTMLOptionElement;
		select.appendChild(option);
		select.value = value;
	};

	const titleErrorId = `${PREFIX}-form-title-error`;
	const titleError = createDiv({
		cls: `${PREFIX}-form-error`,
		attr: { role: 'alert', id: titleErrorId },
	});
	let format = settings.defaultFormat ?? 'note';

	// --- Заголовок ---
	const header = createEl('h2', { cls: `${PREFIX}-form-title`, text: t('form.title') });
	form.appendChild(header);

	// --- Название ---
	const titleField = createDiv({ cls: `${PREFIX}-form-field` });
	const titleLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.title'),
		attr: { for: `${PREFIX}-form-title` },
	});
	const titleInput = createEl('input', {
		cls: `${PREFIX}-form-title-input`,
		attr: { id: `${PREFIX}-form-title`, type: 'text', 'aria-describedby': titleErrorId },
	}) as HTMLInputElement;
	titleField.appendChild(titleLabel);
	titleField.appendChild(titleInput);
	titleField.appendChild(titleError);
	form.appendChild(titleField);

	// Ошибка — только inline у поля (P2-8); снимается при исправлении значения.
	const showTitleError = (): void => {
		titleError.textContent = t('form.error.emptyTitle');
		titleInput.setAttribute('aria-invalid', 'true');
	};
	const clearTitleError = (): void => {
		titleError.textContent = '';
		titleInput.removeAttribute('aria-invalid');
	};
	titleInput.addEventListener('input', () => {
		if (titleInput.value.trim()) clearTitleError();
	});

	// --- Формат ---
	const formatField = createDiv({ cls: `${PREFIX}-form-field` });
	const formatLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('form.field.format'),
		attr: { for: `${PREFIX}-form-format` },
	});
	const formatSelect = createEl('select', {
		cls: `${PREFIX}-form-format-select`,
		attr: { id: `${PREFIX}-form-format` },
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
	const domainField = createDiv({ cls: `${PREFIX}-form-field` });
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
		attr: { type: 'button', 'aria-label': t('form.button.addDomain') },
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
	const subdomainField = createDiv({ cls: `${PREFIX}-form-field` });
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
		attr: { type: 'button', 'aria-label': t('form.button.addSubdomain') },
		text: t('panel.button.add'),
	});

	/** Путь поддомена: пустые сегменты и пробелы по краям отбрасываются (§5.1 п. 4). */
	const normalizeSubdomainPath = (value: string): string =>
		value
			.split('/')
			.map((segment) => segment.trim())
			.filter((segment) => segment !== '')
			.join('/');

	/**
	 * Поддомены домена: актуальные данные (`collectSubdomains` — папки любой
	 * глубины + `_domain.md`) плюс снимок `domains` для тестов/пустых кэшей (§5.1 п. 3).
	 */
	const refreshSubdomains = (): void => {
		const domainId = domainSelect.value;
		const domain = domains.find((d) => d.id === domainId);
		const merged = new Map<string, { id: string; label: string }>();
		for (const sub of domain?.subdomains ?? []) {
			merged.set(sub.id, { id: sub.id, label: sub.label ?? sub.id });
		}
		for (const sub of collectSubdomains(app, settings, domainId)) {
			merged.set(sub.id, { id: sub.id, label: sub.label });
		}
		const current = subdomainSelect.value;
		subdomainSelect.replaceChildren();
		subdomainSelect.appendChild(noneOption);
		for (const sub of merged.values()) {
			const option = createEl('option', {
				attr: { value: sub.id },
				text: sub.label,
			}) as HTMLOptionElement;
			subdomainSelect.appendChild(option);
		}
		if (current && Array.from(subdomainSelect.options).some((option) => option.value === current)) {
			subdomainSelect.value = current;
		}
	};

	domainSelect.addEventListener('change', refreshSubdomains);
	refreshSubdomains();

	subdomainAdd.addEventListener('click', () => {
		void (async () => {
			const domainId = domainSelect.value;
			const value = await promptText({ title: t('form.field.subdomain') });
			const normalized = normalizeSubdomainPath(value ?? '');
			if (normalized === '') return;
			try {
				await onAdd?.('subdomain', normalized, domainId);
			} catch {
				new Notice(t('notice.error'));
				return;
			}
			refreshSubdomains();
			appendOption(subdomainSelect, normalized, normalized.split('/').join(' / '));
			subdomainSelect.value = normalized;
		})();
	});

	subdomainField.appendChild(subdomainLabel);
	subdomainField.appendChild(subdomainSelect);
	subdomainField.appendChild(subdomainAdd);
	form.appendChild(subdomainField);

	// --- Файл списка (только список) ---
	const listFileField = createDiv({ cls: `${PREFIX}-form-field` });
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

	const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
	const domainFolder = (domainId: string): string => {
		if (domainId === 'inbox') return root;
		return root ? `${root}/${domainId}` : domainId;
	};

	/** Файл-список принадлежит домену, если лежит в его папке; файлы в корне — inbox. */
	const listBelongsToDomain = (path: string, domainId: string): boolean => {
		const relative = root ? (path.startsWith(`${root}/`) ? path.slice(root.length + 1) : '') : path;
		if (!relative) return false;
		const segments = relative.split('/');
		if (segments.length === 1) return domainId === 'inbox';
		return segments[0] === domainId;
	};

	// Файлы, известные форме: из опций плюс созданные «+» (переживают смену домена).
	const knownListFiles = [...listFiles];

	// Пункт всегда попадает в список выбранного домена, поэтому при смене домена
	// варианты пересобираются — иначе выбранным остаётся список другого домена.
	const populateListFiles = (): void => {
		const domainId = domainSelect.value || 'inbox';
		const folder = domainFolder(domainId);
		const fallback = `${folder}/list.md`;
		const owned = [...new Set(knownListFiles)].filter((path) => listBelongsToDomain(path, domainId));
		listFileSelect.replaceChildren();
		for (const path of owned) addListFileOption(path);
		if (owned.length === 0) addListFileOption(fallback);
		listFileSelect.value = owned.includes(fallback) ? fallback : (owned[0] ?? fallback);
	};
	domainSelect.addEventListener('change', populateListFiles);
	populateListFiles();

	/**
	 * «+» у файла списка: создаёт реальный `<root>/<domain>/<subdomain?>/<имя>.md`
	 * с `type: list`, папки и `_domain.md` по необходимости (§5.5).
	 */
	const createListFile = async (nameInput: string): Promise<string | null> => {
		const domainId = domainSelect.value || 'inbox';
		const baseFolder = domainFolder(domainId);
		const subdomain = normalizeSubdomainPath(subdomainSelect.value);
		const folder = subdomain ? `${baseFolder}/${subdomain}` : baseFolder;
		const stem = sanitizeFilename(nameInput.trim().replace(/\.md$/i, ''));
		if (stem === '') return null;
		try {
			if (domainId !== 'inbox') await ensureDomainFolder(app, settings, domainId);
			let current = '';
			for (const segment of folder.split('/').filter(Boolean)) {
				current = current ? `${current}/${segment}` : segment;
				if (!app.vault.getAbstractFileByPath(current)) {
					await app.vault.createFolder(current).catch(() => {});
				}
			}
			const base = folder ? `${folder}/${stem}.md` : `${stem}.md`;
			const path = uniquePath(base, app);
			await app.vault.create(path, '---\ntype: list\n---\n');
			invalidateFile?.(path);
			refresh?.();
			return path;
		} catch {
			new Notice(t('notice.error'));
			return null;
		}
	};

	const listFileAdd = createEl('button', { cls: `${PREFIX}-form-add`, attr: { type: 'button', 'aria-label': t('form.button.addListFile') }, text: t('panel.button.add') });
	listFileAdd.addEventListener('click', () => {
		void (async () => {
			const folder = domainFolder(domainSelect.value || 'inbox');
			const value = await promptText({ title: t('form.field.listFile'), placeholder: `${folder}/list.md` });
			if (!value) return;
			const created = await createListFile(value);
			if (created === null) return;
			knownListFiles.push(created);
			addListFileOption(created);
			listFileSelect.value = created;
		})();
	});
	listFileField.appendChild(listFileLabel);
	listFileField.appendChild(listFileSelect);
	listFileField.appendChild(listFileAdd);
	form.appendChild(listFileField);

	// --- Приоритет ---
	const priorityField = createDiv({ cls: `${PREFIX}-form-field` });
	const priorityLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('card.meta.priority'),
		attr: { for: `${PREFIX}-form-priority` },
	});
	const prioritySelect = createEl('select', {
		cls: `${PREFIX}-form-priority-select`,
		attr: { id: `${PREFIX}-form-priority` },
	}) as HTMLSelectElement;
	const priorityNone = createEl('option', { attr: { value: '' }, text: '—' }) as HTMLOptionElement;
	prioritySelect.appendChild(priorityNone);
	const priorityAdd = createEl('button', {
		cls: `${PREFIX}-form-add`,
		attr: { type: 'button', 'aria-label': t('form.button.addPriority') },
		text: t('panel.button.add'),
	});

	// Priorities come from settings (label → i18n builtin → id).
	const priorities: PriorityDef[] = settings.priorities ?? [];
	for (const p of priorities) {
		const option = createEl('option', {
			attr: { value: p.id },
			text: dictionaryLabel('priority', p),
		}) as HTMLOptionElement;
		prioritySelect.appendChild(option);
	}

	priorityAdd.addEventListener('click', () => {
		openDictionaryEntryModal({
			kind: 'priority',
			existing: priorities,
			onSubmit: (entry) => {
				void (async () => {
					try {
						await onAdd?.('priority', entry);
					} catch {
						new Notice(t('notice.error'));
						return;
					}
					appendOption(
						prioritySelect,
						entry.id,
						dictionaryLabel('priority', entry),
					);
					prioritySelect.value = entry.id;
				})();
			},
		});
	});

	priorityField.appendChild(priorityLabel);
	priorityField.appendChild(prioritySelect);
	priorityField.appendChild(priorityAdd);
	form.appendChild(priorityField);

	// --- Срок ---
	const dueField = createDiv({ cls: `${PREFIX}-form-field` });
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
	const effortField = createDiv({ cls: `${PREFIX}-form-field` });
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
	const energyField = createDiv({ cls: `${PREFIX}-form-field` });
	const energyLabel = createEl('label', {
		cls: `${PREFIX}-form-field-label`,
		text: t('card.meta.energy'),
		attr: { for: `${PREFIX}-form-energy` },
	});
	const energySelect = createEl('select', {
		cls: `${PREFIX}-form-energy-select`,
		attr: { id: `${PREFIX}-form-energy` },
	}) as HTMLSelectElement;
	const energyNone = createEl('option', { attr: { value: '' }, text: '—' }) as HTMLOptionElement;
	energySelect.appendChild(energyNone);
	const energyAdd = createEl('button', {
		cls: `${PREFIX}-form-add`,
		attr: { type: 'button', 'aria-label': t('form.button.addEnergy') },
		text: t('panel.button.add'),
	});

	const energies: EnergyDef[] = settings.energies ?? [];
	for (const en of energies) {
		const option = createEl('option', {
			attr: { value: en.id },
			text: dictionaryLabel('energy', en),
		}) as HTMLOptionElement;
		energySelect.appendChild(option);
	}

	energyAdd.addEventListener('click', () => {
		openDictionaryEntryModal({
			kind: 'energy',
			existing: energies,
			onSubmit: (entry) => {
				void (async () => {
					try {
						await onAdd?.('energy', entry);
					} catch {
						new Notice(t('notice.error'));
						return;
					}
					appendOption(
						energySelect,
						entry.id,
						dictionaryLabel('energy', entry),
					);
					energySelect.value = entry.id;
				})();
			},
		});
	});

	energyField.appendChild(energyLabel);
	energyField.appendChild(energySelect);
	energyField.appendChild(energyAdd);
	form.appendChild(energyField);

	// --- Ссылка ---
	const linkField = createDiv({ cls: `${PREFIX}-form-field` });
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
	const descField = createDiv({ cls: `${PREFIX}-form-field` });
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
	const buttons = createDiv({ cls: `${PREFIX}-form-buttons` });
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
			showTitleError();
			titleInput.focus();
			return;
		}
		clearTitleError();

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
				// Файл-список создаётся вместе с папкой своего домена; папка берётся
				// из выбранного домена, а путь списка всегда лежит внутри неё.
				// inbox не имеет своей папки: список и `_domain.md` — прямо в корне.
				const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
				const domainId = data.domain || 'inbox';
				const domainDir = domainId === 'inbox' ? root : domainFolder(domainId);
				const listPath = data.listFile ?? (domainDir ? `${domainDir}/list.md` : 'list.md');
				const segments = listPath.split('/').slice(0, -1).filter(Boolean);
				let current = '';
				for (const segment of segments) {
					current = current ? `${current}/${segment}` : segment;
					if (!app.vault.getAbstractFileByPath(current)) {
						await app.vault.createFolder(current).catch(() => {});
					}
				}
				if (domainId !== 'inbox') {
					const domainFile = `${domainDir}/_domain.md`;
					if (!app.vault.getAbstractFileByPath(domainFile)) {
						await app.vault.create(domainFile, `---\ntype: domain\nlabel: ${domainId}\nweight: 0\nsubdomains: []\n---\n`).catch(() => {});
					}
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
	const container = createDiv();
	let overlay: ReturnType<typeof openOverlay> | undefined;
	const controller = renderTaskForm(container, {
		...options,
		onClose: () => overlay?.close(),
	});
	overlay = openOverlay(controller.element);
	controller.close = () => overlay?.close();
}
