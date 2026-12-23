/**
 * Модальная форма редактирования задачи (§7.10, FR-17).
 *
 * - Формат задачи не меняется: формы/поля выбора формата нет, `type`
 *   во frontmatter не трогается.
 * - Заметка: смена названия → файл переименовывается через
 *   `fileManager.renameFile` (Obsidian обновляет ссылки); путь остаётся в той
 *   же папке, имя санитизируется, при конфликте — суффикс ` (2)`.
 * - Список: правка текста пункта с проверкой конфликта (заголовок пункта
 *   должен совпасть с задачей), затем точечная запись параметров через
 *   `writeListItem` (T012).
 * - Запись frontmatter заметки — через `writeNote` (T011).
 * - Правка не дублирует логику записи: вся работа с полями/чекбоксом/
 *   параметрами делегирована `writeNote`/`writeListItem`.
 */

import { App, Notice, TFile } from 'obsidian';

import { createDiv, createEl, createSpan } from '../view/render.js';
import { openOverlay } from './overlay.js';
import { t, type I18nKey } from '../i18n/index.js';
import type { Status, Task, TaskMatrixSettings } from '../model/types.js';
import { writeNote, type TaskFields } from '../data/write-note.js';
import { writeListItem, type ListItemChanges } from '../data/write-list.js';
import { collectSubdomains } from '../data/domains-ops.js';
import { dictionaryEntryLabel } from '../settings/dictionaries.js';
import { parseList } from '../core/parse-list.js';
import type { ListItem } from '../core/parse-list.js';

const PREFIX = 'task-matrix';
const INVALID_FILENAME_CHARS = /[\\:*?"<>|/]/g;
const ITEM_LINE_RE = /^(\s*[-*+]\s+\[[^\]]\]\s+)(.*)$/;
const LINK_RE = /\[\[([^|\]]+)(?:\|([^\]]*))?\]\]/;
const STATUSES: Array<{ value: Status; labelKey: I18nKey }> = [
	{ value: 'todo', labelKey: 'status.todo' },
	{ value: 'doing', labelKey: 'status.doing' },
	{ value: 'done', labelKey: 'status.done' },
	{ value: 'canceled', labelKey: 'status.canceled' },
];

type FileManager = {
	renameFile(file: TFile, newPath: string): Promise<void>;
};

type VaultWithProcess = {
	process?: (file: TFile, callback: (data: string) => string) => Promise<string>;
};

export interface EditTaskChanges {
	title: string;
	subdomain?: string;
	priority?: string;
	due?: string;
	effort?: string;
	energy?: string;
	status?: Status;
	link?: string;
	description?: string;
}

export interface EditFormOptions {
	app: App;
	settings: TaskMatrixSettings;
	task: Task;
	invalidateFile?: (path: string) => void;
	refresh?: () => void;
	onSubmit?: (changes: EditTaskChanges) => void | Promise<void>;
	onCancel?: () => void;
	/** Вызывается при любом закрытии формы (для оверлея). */
	onClose?: () => void;
}

export interface EditFormController {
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

function basenameOf(path: string): string {
	return path.split('/').pop() ?? path;
}

/** Имя файла без `.md` — то, что редактируется в поле «Название» заметки. */
function fileStem(path: string): string {
	const name = basenameOf(path);
	return name.endsWith('.md') ? name.slice(0, -3) : name;
}

function fileNameOf(file: TFile): string {
	return fileStem(file.path);
}

/** Путь после переименования: та же папка, санитизированное название. */
function renamedPath(filePath: string, title: string): string {
	const slash = filePath.lastIndexOf('/');
	const dir = slash === -1 ? '' : filePath.slice(0, slash + 1);
	return `${dir}${sanitizeFilename(title)}.md`;
}

/** Первое свободное имя: ` (2)`, ` (3)` …, исключая текущий файл. */
function uniquePath(app: App, candidate: string, currentPath: string): string {
	const base = candidate.replace(/\.md$/, '');
	let next = candidate;
	let counter = 2;
	for (;;) {
		const existing = app.vault.getAbstractFileByPath(next);
		if (existing === null || next === currentPath) return next;
		next = `${base} (${counter}).md`;
		counter++;
	}
}

/** Файл задачи из хранилища; `null`, если его уже нет (конфликт). */
function resolveFile(app: App, task: Task): TFile | null {
	const abstract = app.vault.getAbstractFileByPath(task.filePath);
	return abstract instanceof TFile ? abstract : null;
}

function noticeConflict(task: Task): void {
	new Notice(t('notice.conflict', { name: basenameOf(task.filePath) }));
}

async function writeBody(app: App, file: TFile, content: string): Promise<void> {
	const vault = app.vault as unknown as VaultWithProcess;
	if (typeof vault.process === 'function') {
		await vault.process(file, () => content);
		return;
	}
	await app.vault.modify(file, content);
}

/* ------------------------------------------------------------------ */
/* List item title editing                                            */
/* ------------------------------------------------------------------ */

interface LocatedItem {
	item: ListItem;
	line: number;
}

function normalizeEol(body: string): string {
	return body.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function locateItem(body: string, task: Task): LocatedItem | null {
	const items = parseList(normalizeEol(body), () => undefined);
	const item =
		task.itemId !== undefined
			? items.find((candidate) => candidate.itemId === task.itemId)
			: task.line !== undefined
				? items.find((candidate) => candidate.line === task.line)
				: undefined;
	if (item === undefined) return null;
	return { item, line: item.line };
}

/** Заменяет только видимый текст пункта, сохраняя чекбокс и wiki-ссылку. */
function replaceItemTitle(body: string, line: number, newTitle: string): string {
	const lines = body.split('\n');
	const original = lines[line];
	if (original === undefined) return body;

	const suffix = original.endsWith('\r') ? '\r' : '';
	const rawLine = suffix ? original.slice(0, -1) : original;
	const match = rawLine.match(ITEM_LINE_RE);
	if (match === null) return body;

	const prefix = match[1] ?? '';
	const rest = match[2] ?? '';
	const link = rest.match(LINK_RE);

	let nextRest: string;
	if (link !== null && link.index !== undefined) {
		const target = link[1] ?? '';
		nextRest =
			rest.slice(0, link.index) +
			`[[${target}|${newTitle}]]` +
			rest.slice(link.index + link[0].length);
	} else {
		nextRest = newTitle;
	}

	lines[line] = `${prefix}${nextRest}${suffix}`;
	return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* Applying edits                                                     */
/* ------------------------------------------------------------------ */

/**
 * Применяет правку к задаче. Возвращает `true`, если запись выполнена,
 * и `false` при конфликте/отсутствии файла (тогда показан `Notice`).
 */
export async function applyTaskEdit(
	app: App,
	task: Task,
	changes: EditTaskChanges,
	options: Pick<EditFormOptions, 'invalidateFile' | 'refresh'> = {},
): Promise<boolean> {
	const { invalidateFile, refresh } = options;
	const title = changes.title.trim();
	if (!title) {
		new Notice(t('form.error.emptyTitle'));
		return false;
	}

	const file = resolveFile(app, task);
	if (file === null) {
		noticeConflict(task);
		invalidateFile?.(task.filePath);
		return false;
	}

	return task.source === 'note'
		? applyNoteEdit(app, file, task, changes, { invalidateFile, refresh })
		: applyListEdit(app, file, task, changes, { invalidateFile, refresh });
}

async function applyNoteEdit(
	app: App,
	file: TFile,
	task: Task,
	changes: EditTaskChanges,
	options: Pick<EditFormOptions, 'invalidateFile' | 'refresh'>,
): Promise<boolean> {
	const { invalidateFile, refresh } = options;
	const changesForNote: Partial<TaskFields> = {};

	const fieldKeys = [
		'subdomain',
		'priority',
		'due',
		'effort',
		'energy',
		'link',
		'description',
	] as const;
	for (const key of fieldKeys) {
		if (key in changes) changesForNote[key] = changes[key];
	}
	if ('status' in changes && changes.status !== undefined && changes.status !== task.status) {
		changesForNote.status = changes.status;
	}

	await writeNote(app, file, changesForNote, { invalidateFile, refresh });

	const title = changes.title.trim();
	if (sanitizeFilename(title) !== fileNameOf(file)) {
		const target = uniquePath(app, renamedPath(file.path, title), file.path);
		if (target !== file.path) {
			const fileManager = app.fileManager as unknown as FileManager;
			await fileManager.renameFile(file, target);
			invalidateFile?.(target);
		}
	}

	return true;
}

async function applyListEdit(
	app: App,
	file: TFile,
	task: Task,
	changes: EditTaskChanges,
	options: Pick<EditFormOptions, 'invalidateFile' | 'refresh'>,
): Promise<boolean> {
	const { invalidateFile, refresh } = options;
	const body = await app.vault.read(file);

	const located = locateItem(body, task);
	if (located === null || located.item.displayTitle !== task.displayTitle) {
		noticeConflict(task);
		invalidateFile?.(file.path);
		return false;
	}

	const title = changes.title.trim();
	let currentBody = body;
	if (title !== located.item.displayTitle) {
		currentBody = replaceItemTitle(body, located.line, title);
		await writeBody(app, file, currentBody);
	}

	const after = locateItem(currentBody, task);
	if (after === null) {
		noticeConflict(task);
		invalidateFile?.(file.path);
		return false;
	}

	const paramChanges: ListItemChanges = {};
	const paramKeys = [
		'subdomain',
		'priority',
		'due',
		'effort',
		'energy',
		'description',
	] as const;
	for (const key of paramKeys) {
		if (key in changes) paramChanges[key] = changes[key] ?? '';
	}
	if ('status' in changes && changes.status !== undefined && changes.status !== task.status) {
		paramChanges.status = changes.status;
	}

	if (task.itemId !== undefined) {
		await writeListItem(app, file, task.itemId, paramChanges, {
			invalidateFile,
			refresh,
		});
	} else {
		await writeListItem(
			app,
			file,
			after.item.line,
			{ ...paramChanges, title: after.item.title },
			{ invalidateFile, refresh },
		);
	}

	return true;
}

/* ------------------------------------------------------------------ */
/* Rendering                                                          */
/* ------------------------------------------------------------------ */

function textInput(cls: string, type: string, value?: string): HTMLInputElement {
	const input = createEl('input', { cls, attr: { type } }) as HTMLInputElement;
	input.value = value ?? '';
	return input;
}

function selectEl(
	cls: string,
	items: Array<{ value: string; label: string }>,
	current?: string,
): HTMLSelectElement {
	const select = createEl('select', { cls }) as HTMLSelectElement;
	for (const item of items) {
		const option = createEl('option', {
			attr: { value: item.value },
			text: item.label,
		}) as HTMLOptionElement;
		select.appendChild(option);
	}
	select.value = current ?? '';
	return select;
}

export function renderEditForm(
	container: HTMLElement,
	options: EditFormOptions,
): EditFormController {
	const { app, settings, task, invalidateFile, refresh, onSubmit, onCancel, onClose } = options;
	const isNote = task.source === 'note';

	const form = createEl('form', { cls: `${PREFIX}-edit-form` });
	const errorId = `${PREFIX}-edit-title-error`;
	const error = createDiv({
		cls: `${PREFIX}-edit-error`,
		attr: { role: 'alert', id: errorId },
	});

	form.appendChild(createEl('h2', { cls: `${PREFIX}-edit-title`, text: t('menu.edit') }));

	const field = (label: string, control: HTMLElement, id: string): void => {
		const wrap = createDiv({ cls: `${PREFIX}-edit-field` });
		control.id = `${PREFIX}-edit-${id}`;
		wrap.appendChild(
			createEl('label', {
				cls: `${PREFIX}-edit-label`,
				text: label,
				attr: { for: control.id },
			}),
		);
		wrap.appendChild(control);
		form.appendChild(wrap);
	};

	// --- Название ---
	// Заметку идентифицирует имя файла, а не `displayTitle` (он может быть
	// алиасом ссылки/`link`), иначе сохранение без правок переименует файл.
	const initialTitle = isNote ? fileStem(task.filePath) : task.displayTitle;
	const titleInput = textInput(`${PREFIX}-edit-title-input`, 'text', initialTitle);
	field(t('form.field.title'), titleInput, 'title');
	form.appendChild(error);

	titleInput.setAttribute('aria-describedby', errorId);
	// Ошибка — только inline у поля (P2-8); снимается при исправлении значения.
	const showTitleError = (): void => {
		error.textContent = t('form.error.emptyTitle');
		titleInput.setAttribute('aria-invalid', 'true');
	};
	const clearTitleError = (): void => {
		error.textContent = '';
		titleInput.removeAttribute('aria-invalid');
	};
	titleInput.addEventListener('input', () => {
		if (titleInput.value.trim()) clearTitleError();
	});

	// --- Формат (только отображение, изменить нельзя) ---
	// Не `field()`: значение — span, не labelable-контрол, поэтому подпись —
	// обычный span без `for` (иначе `label.control === null`).
	const formatValue = createSpan({
		cls: `${PREFIX}-edit-format`,
		text: isNote ? t('settings.format.note') : t('settings.format.list'),
	});
	const formatField = createDiv({ cls: `${PREFIX}-edit-field` });
	formatField.appendChild(
		createSpan({
			cls: `${PREFIX}-edit-label`,
			text: t('form.field.format'),
		}),
	);
	formatField.appendChild(formatValue);
	form.appendChild(formatField);

	// --- Поддомен: существующие поддомены домена задачи (§5.1 п. 3) ---
	const subdomainChoices = new Map<string, string>();
	for (const sub of collectSubdomains(app, settings, task.domain)) {
		subdomainChoices.set(sub.id, sub.label);
	}
	if (task.subdomain && !subdomainChoices.has(task.subdomain)) {
		subdomainChoices.set(task.subdomain, task.subdomain.split('/').join(' / '));
	}
	const subdomainInput = selectEl(
		`${PREFIX}-edit-subdomain-input`,
		[
			{ value: '', label: '—' },
			...Array.from(subdomainChoices, ([value, label]) => ({ value, label })),
		],
		task.subdomain ?? '',
	);
	field(t('form.field.subdomain'), subdomainInput, 'subdomain');

	// --- Приоритет ---
	const prioritySelect = selectEl(
		`${PREFIX}-edit-priority-select`,
		[
			{ value: '', label: '—' },
			...settings.priorities.map((p) => ({
				value: p.id,
				label: dictionaryEntryLabel('priority', p),
			})),
		],
		task.priority,
	);
	field(t('card.meta.priority'), prioritySelect, 'priority');

	// --- Срок ---
	const dueInput = textInput(`${PREFIX}-edit-due-input`, 'date', task.due);
	field(t('card.meta.due'), dueInput, 'due');

	// --- Трудозатраты: свободный ввод ---
	const effortInput = textInput(`${PREFIX}-edit-effort-input`, 'text', task.effort);
	effortInput.placeholder = t('form.effort.placeholder');
	effortInput.setAttribute('list', `${PREFIX}-edit-effort-options`);
	const effortList = createEl('datalist') as HTMLDataListElement;
	effortList.id = `${PREFIX}-edit-effort-options`;
	['15m','30m','45m','1h','2h','4h'].forEach((v) => {
		const opt = createEl('option') as HTMLOptionElement;
		opt.value = v;
		effortList.appendChild(opt);
	});
	field(t('card.meta.effort'), effortInput, 'effort');
	form.appendChild(effortList);

	// --- Энергия ---
	const energySelect = selectEl(
		`${PREFIX}-edit-energy-select`,
		[
			{ value: '', label: '—' },
			...settings.energies.map((e) => ({
				value: e.id,
				label: dictionaryEntryLabel('energy', e),
			})),
		],
		task.energy,
	);
	field(t('card.meta.energy'), energySelect, 'energy');

	// --- Ссылка (заметка) / Описание (список) ---
	let linkInput: HTMLInputElement | undefined;
	let descInput: HTMLTextAreaElement | undefined;
	if (isNote) {
		linkInput = textInput(`${PREFIX}-edit-link-input`, 'text', task.linkTarget);
		field(t('form.field.link'), linkInput, 'link');
	} else {
		descInput = createEl('textarea', {
			cls: `${PREFIX}-edit-description-input`,
			attr: { rows: '3' },
		}) as HTMLTextAreaElement;
		descInput.value = task.description ?? '';
		field(t('form.field.description'), descInput, 'description');
	}

	// --- Статус ---
	const statusSelect = selectEl(
		`${PREFIX}-edit-status-select`,
		STATUSES.map(({ value, labelKey }) => ({ value, label: t(labelKey) })),
		task.status,
	);
	field(t('menu.status'), statusSelect, 'status');

	// --- Кнопки ---
	const buttons = createDiv({ cls: `${PREFIX}-edit-buttons` });
	const cancelButton = createEl('button', {
		cls: `${PREFIX}-edit-cancel`,
		attr: { type: 'button' },
		text: t('form.button.cancel'),
	});
	const submitButton = createEl('button', {
		cls: `${PREFIX}-edit-submit`,
		attr: { type: 'submit' },
		text: t('menu.edit'),
	});
	cancelButton.addEventListener('click', () => {
		void onCancel?.();
		close();
		onClose?.();
	});
	buttons.appendChild(cancelButton);
	buttons.appendChild(submitButton);
	form.appendChild(buttons);

	container.appendChild(form);

	/* ------------------------------------------------------------------ */
	/* Submit                                                             */
	/* ------------------------------------------------------------------ */

	function collectChanges(): EditTaskChanges {
		const changes: EditTaskChanges = {
			title: titleInput.value.trim(),
			subdomain: subdomainInput.value.trim() || undefined,
			priority: prioritySelect.value || undefined,
			due: dueInput.value || undefined,
			effort: effortInput.value.trim() || undefined,
			energy: energySelect.value || undefined,
			status: statusSelect.value as Status,
		};
		if (isNote) {
			changes.link = linkInput?.value.trim() || undefined;
		} else {
			changes.description = descInput?.value.trim() || undefined;
		}
		return changes;
	}

	async function handleSubmit(event?: Event): Promise<void> {
		event?.preventDefault();

		if (!titleInput.value.trim()) {
			showTitleError();
			titleInput.focus();
			return;
		}
		clearTitleError();

		const changes = collectChanges();
		try {
			const written = await applyTaskEdit(app, task, changes, {
				invalidateFile,
				refresh,
			});
			if (!written) return;
		} catch {
			new Notice(t('notice.error'));
			return;
		}

		await onSubmit?.(changes);
		close();
		onClose?.();
	}

	form.addEventListener('submit', (event) => {
		void handleSubmit(event);
	});

	function close(): void {
		form.remove();
	}

	return {
		element: form,
		submit: () => handleSubmit(new Event('submit')),
		close,
	};
}

/* ------------------------------------------------------------------ */
/* Modal entry point                                                  */
/* ------------------------------------------------------------------ */

/**
 * Открывает форму правки в модальном оверлее активного окна.
 */
export function openEditForm(options: EditFormOptions): void {
	const container = createDiv();
	let overlay: ReturnType<typeof openOverlay> | undefined;
	const controller = renderEditForm(container, {
		...options,
		onClose: () => overlay?.close(),
	});
	overlay = openOverlay(controller.element);
	controller.close = () => overlay?.close();
}
