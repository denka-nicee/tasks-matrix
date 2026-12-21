/**
 * Формы: подписи связаны с полями (for/id), ошибка валидации объявлена один раз
 * и связана с полем через aria-describedby, у кнопок «+» — осмысленный
 * aria-label (T025, §4 P2-7/P2-8, §5 P3-9).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from 'obsidian';
import * as obsidian from 'obsidian';

import { renderTaskForm, type TaskFormController } from '../src/ui/task-form.js';
import { renderEditForm, type EditFormController } from '../src/ui/edit-form.js';
import { en, ru, setLocale, t } from '../src/i18n/index.js';
import type { DomainDef, Task, TaskMatrixSettings } from '../src/model/types.js';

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

function createSettings(overrides: Partial<TaskMatrixSettings> = {}): TaskMatrixSettings {
	return {
		tasksRoot: 'Tasks',
		defaultFormat: 'note',
		priorities: [{ id: 'high', score: 20, label: 'high' }],
		energies: [{ id: 'medium', value: 0.5, label: 'medium' }],
		...overrides,
	} as unknown as TaskMatrixSettings;
}

function makeTask(overrides: Partial<Task> = {}): Task {
	return {
		id: 'note:Tasks/Work/Old.md',
		source: 'note',
		filePath: 'Tasks/Work/Old.md',
		title: 'Old',
		displayTitle: 'Old',
		domain: 'Work',
		listWeight: 0,
		status: 'todo',
		quadrant: 'q4',
		quadrantSource: 'auto',
		subtasks: { total: 0, done: 0 },
		order: 0,
		...overrides,
	};
}

let notice: ReturnType<typeof vi.fn>;

beforeEach(() => {
	setLocale('en');
	notice = vi.spyOn(obsidian, 'Notice');
	notice.mockImplementation(class NoticeMock {});
});

afterEach(() => {
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

function renderCreateForm(): { container: HTMLElement; controller: TaskFormController } {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const controller = renderTaskForm(container, {
		app: new App(),
		settings: createSettings(),
		domains,
		listFiles: [],
		onSubmit: () => {},
	});
	return { container, controller };
}

function renderEdit(task: Task): { container: HTMLElement; controller: EditFormController } {
	const container = document.createElement('div');
	document.body.appendChild(container);
	const controller = renderEditForm(container, {
		app: new App(),
		settings: createSettings(),
		task,
	});
	return { container, controller };
}

/** Каждая подпись имеет for, цель существует; у каждого контрола есть подпись. */
function expectLabelsLinked(root: HTMLElement): void {
	const labels = Array.from(root.querySelectorAll('label'));
	expect(labels.length).toBeGreaterThan(0);
	for (const label of labels) {
		const forId = label.getAttribute('for');
		expect(forId, `подпись «${label.textContent}» без for`).toBeTruthy();
		const target = root.querySelector(`#${forId}`);
		expect(target, `нет элемента с id="${forId}"`).not.toBeNull();
		expect(target?.id).toBe(forId);
		// Связь должна быть нативной: for -> labelable-контрол (label.control), а не span.
		expect(label.control, `подпись не связана с контролом (control=null): ${label.textContent}`).not.toBeNull();
		expect(label.control).toBe(target);
	}
	const controls = Array.from(root.querySelectorAll('input, select, textarea'));
	expect(controls.length).toBeGreaterThan(0);
	for (const control of controls) {
		expect(control.id, `контрол без id: ${control.className}`).toBeTruthy();
		expect(
			labels.some((label) => label.getAttribute('for') === control.id),
			`нет подписи для поля #${control.id}`,
		).toBe(true);
	}
}

/** Текст ошибки встречается в форме ровно один раз, Notice его не дублирует. */
function expectErrorAnnouncedOnce(form: HTMLElement, errorEl: HTMLElement, field: HTMLElement): void {
	const message = t('form.error.emptyTitle');
	expect(errorEl.getAttribute('role')).toBe('alert');
	expect(errorEl.id).toBeTruthy();
	expect(errorEl.textContent).toBe(message);
	expect(field.getAttribute('aria-describedby')).toBe(errorEl.id);
	expect(field.getAttribute('aria-invalid')).toBe('true');
	expect((form.textContent ?? '').split(message)).toHaveLength(2);
	const noticeCalls = (notice.mock.calls as unknown[][]).map((call) => String(call[0]));
	expect(noticeCalls).not.toContain(message);
}

describe('T025 — подписи связаны с полями (P2-7)', () => {
	it('форма создания: у каждой подписи есть for, цель существует', () => {
		const { container } = renderCreateForm();
		expectLabelsLinked(container);
	});

	it('форма редактирования (заметка): у каждой подписи есть for, цель существует', () => {
		const { container } = renderEdit(makeTask());
		expectLabelsLinked(container);
	});

	it('форма редактирования (список): у каждой подписи есть for, цель существует', () => {
		const { container } = renderEdit(
			makeTask({ source: 'list', id: 'list:Tasks/List.md#tm-11111111', filePath: 'Tasks/List.md' }),
		);
		expectLabelsLinked(container);
	});

	it('формат в edit-form: не-редактируемое значение без label (control=null невозможен)', () => {
		const { container } = renderEdit(makeTask());
		// Нет label с for на формат: span не labelable, label.control был бы null.
		expect(container.querySelector('label[for$="-edit-format"]')).toBeNull();
		expect(container.querySelector('label.task-matrix-edit-label')?.textContent).not.toContain(
			t('form.field.format'),
		);
		// Подпись и значение — видимые span в том же field-wrap, значение не контрол.
		const caption = Array.from(container.querySelectorAll('.task-matrix-edit-label')).find(
			(el) => el.textContent === t('form.field.format'),
		);
		expect(caption?.tagName).toBe('SPAN');
		const value = container.querySelector('.task-matrix-edit-format');
		expect(value?.tagName).toBe('SPAN');
		expect(value?.textContent).toBe(t('settings.format.note'));
		expect(value?.id).toBeFalsy();
	});

	it('autofocus в формах не добавляется (начальный фокус — оверлей T023)', () => {
		const { container: createBox } = renderCreateForm();
		const { container: editBox } = renderEdit(makeTask());
		expect(createBox.querySelector('[autofocus]')).toBeNull();
		expect(editBox.querySelector('[autofocus]')).toBeNull();
	});

	it('клик по подписи активирует связанное поле', () => {
		const { container } = renderCreateForm();
		const label = container.querySelector('label[for="task-matrix-form-title"]') as HTMLLabelElement;
		const input = container.querySelector('.task-matrix-form-title-input') as HTMLInputElement;
		expect(label).not.toBeNull();
		expect(label.control).toBe(input);
		// jsdom не переносит фокус по клику на label, но пробрасывает активацию
		// на связанное поле — проверяем именно эту цепочку (фокус — human-кейс).
		let activated = false;
		input.addEventListener('click', () => {
			activated = true;
		}, { once: true });
		label.click();
		expect(activated).toBe(true);
	});
});

describe('T025 — ошибка валидации один раз и связана с полем (P2-8)', () => {
	it('форма создания: пустое название', async () => {
		const { container, controller } = renderCreateForm();
		const titleInput = container.querySelector('.task-matrix-form-title-input') as HTMLInputElement;
		const errorEl = container.querySelector('.task-matrix-form-error') as HTMLElement;
		titleInput.value = '   ';

		await controller.submit();

		expectErrorAnnouncedOnce(container, errorEl, titleInput);

		// Ошибка снимается при исправлении значения.
		titleInput.value = 'Новая задача';
		titleInput.dispatchEvent(new Event('input', { bubbles: true }));
		expect(errorEl.textContent).toBe('');
		expect(titleInput.getAttribute('aria-invalid')).toBeNull();
	});

	it('форма редактирования: пустое название', async () => {
		const { container, controller } = renderEdit(makeTask());
		const titleInput = container.querySelector('.task-matrix-edit-title-input') as HTMLInputElement;
		const errorEl = container.querySelector('.task-matrix-edit-error') as HTMLElement;
		titleInput.value = '';

		await controller.submit();

		expectErrorAnnouncedOnce(container, errorEl, titleInput);

		titleInput.value = 'Исправлено';
		titleInput.dispatchEvent(new Event('input', { bubbles: true }));
		expect(errorEl.textContent).toBe('');
		expect(titleInput.getAttribute('aria-invalid')).toBeNull();
	});
});

describe('T025 — кнопки «+» с осмысленным aria-label (P3-9)', () => {
	it('у каждой кнопки «+» формы создания своя подпись, а не "+"', () => {
		const { container } = renderCreateForm();
		const buttons = Array.from(container.querySelectorAll('.task-matrix-form-add'));
		expect(buttons.length).toBe(5);
		const ariaLabels = buttons.map((button) => button.getAttribute('aria-label'));
		for (const ariaLabel of ariaLabels) {
			expect(ariaLabel).toBeTruthy();
			expect(ariaLabel).not.toBe('+');
		}
		expect(new Set(ariaLabels).size).toBe(ariaLabels.length);
		expect(ariaLabels).toEqual(
			expect.arrayContaining([
				'Add domain',
				'Add subdomain',
				'Add list file',
				'Add priority',
				'Add energy',
			]),
		);
	});

	it('новые ключи i18n есть сразу в en и ru', () => {
		const enDict: Record<string, string> = en;
		const ruDict: Record<string, string> = ru;
		for (const key of [
			'form.button.addDomain',
			'form.button.addSubdomain',
			'form.button.addListFile',
			'form.button.addPriority',
			'form.button.addEnergy',
		]) {
			expect(enDict[key], `нет ключа ${key} в en`).toBeTruthy();
			expect(ruDict[key], `нет ключа ${key} в ru`).toBeTruthy();
			expect(enDict[key]).not.toBe('+');
			expect(ruDict[key]).not.toBe('+');
		}
	});
});
