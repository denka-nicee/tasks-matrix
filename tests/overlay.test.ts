/**
 * Модалки: начальный фокус, ловушка Tab, возврат фокуса, имя диалога,
 * защита ввода по клику на фон, Escape на вложенных оверлеях (T023, §3 P1-2/P1-3).
 */

import { afterEach, describe, expect, it } from 'vitest';

import { openOverlay, type OverlayHandle } from '../src/ui/overlay.js';
import { promptText } from '../src/ui/prompt.js';
import { setLocale } from '../src/i18n/index.js';

setLocale('en');

const handles: OverlayHandle[] = [];

afterEach(() => {
	for (const handle of handles.splice(0)) handle.close();
	document.body.replaceChildren();
});

function open(content: HTMLElement, options?: Parameters<typeof openOverlay>[1]): OverlayHandle {
	const handle = openOverlay(content, options);
	handles.push(handle);
	return handle;
}

function makeButton(text: string): HTMLButtonElement {
	const button = document.createElement('button');
	button.type = 'button';
	button.textContent = text;
	return button;
}

function overlayEl(): HTMLElement {
	const el = document.querySelector('.task-matrix-overlay');
	if (el === null) throw new Error('overlay not found');
	return el as HTMLElement;
}

function keydown(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
	const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
	target.dispatchEvent(event);
	return event;
}

describe('openOverlay — фокус (T023, P1-2)', () => {
	it('при открытии фокус переходит на первый элемент ввода внутри панели', () => {
		const initiator = makeButton('New task');
		document.body.appendChild(initiator);
		initiator.focus();

		const content = document.createElement('div');
		const input = document.createElement('input');
		content.append(document.createElement('h2'), input, makeButton('Cancel'));
		open(content);

		expect(document.activeElement).toBe(input);
		expect(overlayEl().contains(document.activeElement)).toBe(true);
	});

	it('Tab на последнем элементе и Shift+Tab на первом циклически остаются в панели', () => {
		const outside = makeButton('Outside');
		document.body.appendChild(outside);

		const content = document.createElement('div');
		const first = document.createElement('input');
		const second = document.createElement('input');
		const third = makeButton('Submit');
		content.append(first, second, third);
		open(content);

		third.focus();
		keydown(third, { key: 'Tab' });
		expect(document.activeElement).toBe(first);

		keydown(first, { key: 'Tab', shiftKey: true });
		expect(document.activeElement).toBe(third);

		// Фокус не уходит на кнопку вида под оверлеем.
		expect(document.activeElement).not.toBe(outside);
		expect(overlayEl().contains(document.activeElement)).toBe(true);
	});

	it('при закрытии фокус возвращается на инициатора', () => {
		const initiator = makeButton('New task');
		document.body.appendChild(initiator);
		initiator.focus();

		const handle = open(document.createElement('div'));
		handle.close();
		handles.splice(handles.indexOf(handle), 1);

		expect(document.activeElement).toBe(initiator);
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
	});

	it('инициатор удалён из DOM — фокус уходит на контейнер вида, а не остаётся потерянным', () => {
		const view = document.createElement('div');
		view.className = 'task-matrix-view';
		const initiator = makeButton('Edit');
		view.appendChild(initiator);
		document.body.appendChild(view);
		initiator.focus();

		const handle = open(document.createElement('div'));
		initiator.remove();
		handle.close();
		handles.splice(handles.indexOf(handle), 1);

		expect(document.activeElement).toBe(view);
	});
});

describe('openOverlay — доступное имя диалога (T023, P1-2)', () => {
	it('aria-labelledby указывает на заголовок; отсутствующий id генерируется', () => {
		const content = document.createElement('div');
		const heading = document.createElement('h2');
		heading.textContent = 'Create task';
		content.appendChild(heading);
		open(content);

		const dialog = overlayEl();
		expect(dialog.getAttribute('role')).toBe('dialog');
		expect(dialog.getAttribute('aria-modal')).toBe('true');
		expect(heading.id).not.toBe('');
		expect(dialog.getAttribute('aria-labelledby')).toBe(heading.id);
	});

	it('существующий id заголовка сохраняется', () => {
		const content = document.createElement('div');
		const heading = document.createElement('h2');
		heading.id = 'my-title';
		content.appendChild(heading);
		open(content);

		expect(overlayEl().getAttribute('aria-labelledby')).toBe('my-title');
	});

	it('без заголовка имя берётся из опции label', () => {
		const content = document.createElement('div');
		content.appendChild(document.createElement('input'));
		open(content, { label: 'New task' });

		expect(overlayEl().getAttribute('aria-label')).toBe('New task');
	});
});

describe('openOverlay — защита ввода и Escape (T023, P1-3)', () => {
	it('клик по фону не закрывает оверлей по умолчанию', () => {
		const handle = open(document.createElement('div'));
		const dialog = overlayEl();

		dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();

		handle.close();
		handles.splice(handles.indexOf(handle), 1);
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
	});

	it('closeOnBackdrop: true — клик по фону закрывает, клик внутри панели нет', () => {
		open(document.createElement('div'), { closeOnBackdrop: true });
		const dialog = overlayEl();
		const panel = dialog.querySelector('.task-matrix-modal') as HTMLElement;

		panel.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();

		dialog.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
	});

	it('Escape закрывает оверлей', () => {
		open(document.createElement('div'));

		keydown(document, { key: 'Escape' });
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
	});
});

describe('promptText поверх формы (T023)', () => {
	it('фокус в поле с выделением; Escape закрывает только prompt, фокус возвращается в форму', async () => {
		const initiator = makeButton('New task');
		document.body.appendChild(initiator);
		initiator.focus();

		const content = document.createElement('div');
		const field = document.createElement('input');
		const plus = makeButton('+');
		content.append(field, plus);
		open(content);
		plus.focus();

		const result = promptText({ title: 'Domain', initial: 'Work' });
		const prompt = document.querySelector('.task-matrix-prompt') as HTMLElement;
		const input = prompt.querySelector('.task-matrix-prompt-input') as HTMLInputElement;

		expect(prompt.getAttribute('aria-label')).toBe('Domain');
		expect(document.activeElement).toBe(input);
		expect(input.selectionStart).toBe(0);
		expect(input.selectionEnd).toBe(4);

		keydown(input, { key: 'Escape' });
		await expect(result).resolves.toBeNull();

		// Форма под prompt не закрылась, фокус вернулся на её кнопку «+».
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();
		expect(document.querySelector('.task-matrix-prompt')).toBeNull();
		expect(document.activeElement).toBe(plus);

		// Второй Escape закрывает уже форму и возвращает фокус инициатору.
		keydown(document, { key: 'Escape' });
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
		expect(document.activeElement).toBe(initiator);
	});

	it('Tab в prompt циклически обходит только его элементы', async () => {
		const result = promptText({ title: 'Domain' });
		const prompt = document.querySelector('.task-matrix-prompt') as HTMLElement;
		const input = prompt.querySelector('.task-matrix-prompt-input') as HTMLInputElement;
		const submit = prompt.querySelector('.task-matrix-prompt-submit') as HTMLButtonElement;

		submit.focus();
		keydown(submit, { key: 'Tab' });
		expect(document.activeElement).toBe(input);

		keydown(input, { key: 'Escape' });
		await expect(result).resolves.toBeNull();
	});
});
