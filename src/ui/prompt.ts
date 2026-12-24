/**
 * Ввод строки в модальном оверлее (§7.10, FR-16, NFR-6).
 *
 * `window.prompt` в Electron/Obsidian не поддерживается, поэтому «+» в формах
 * использует этот DOM-диалог. Оверлей создаётся в **активном** документе:
 * настройки Obsidian открываются отдельным окном, и диалог должен появляться
 * в том же окне, а не под ним.
 */

import { t } from '../i18n/index.js';
import { bindDialog, bindVisualViewport } from './overlay.js';

const PREFIX = 'task-matrix';
const XHTML = 'http://www.w3.org/1999/xhtml';

export interface PromptOptions {
	title: string;
	initial?: string;
	placeholder?: string;
}

function activeDocument(): Document {
	const candidate = (window as unknown as { activeDocument?: Document }).activeDocument;
	return candidate ?? document;
}

/** Возвращает введённую строку (trim) или `null`, если ввод отменён. */
export function promptText(options: PromptOptions): Promise<string | null> {
	return new Promise((resolve) => {
		const doc = activeDocument();
		const make = <K extends keyof HTMLElementTagNameMap>(
			tag: K,
			cls: string,
			text?: string,
		): HTMLElementTagNameMap[K] => {
			const el = doc.createElementNS(XHTML, tag) as HTMLElementTagNameMap[K];
			el.className = cls;
			if (text !== undefined) el.textContent = text;
			return el;
		};

		const overlay = make('div', `${PREFIX}-prompt`);
		overlay.setAttribute('role', 'dialog');
		overlay.setAttribute('aria-modal', 'true');
		overlay.setAttribute('aria-label', options.title);

		const form = make('form', `${PREFIX}-prompt-form`);
		const label = make('label', `${PREFIX}-prompt-label`, options.title);
		const input = make('input', `${PREFIX}-prompt-input`);
		input.type = 'text';
		input.setAttribute('aria-label', options.title);
		if (options.placeholder !== undefined) input.placeholder = options.placeholder;
		input.value = options.initial ?? '';

		const buttons = make('div', `${PREFIX}-prompt-buttons`);
		const cancel = make('button', `${PREFIX}-prompt-cancel`, t('form.button.cancel'));
		cancel.type = 'button';
		const submit = make('button', `${PREFIX}-prompt-submit`, t('form.button.submit'));
		submit.type = 'submit';
		buttons.append(cancel, submit);

		form.append(label, input, buttons);
		overlay.append(form);

		let closed = false;
		let detach: () => void = () => undefined;
		let unbindViewport: () => void = () => undefined;
		function close(value: string | null): void {
			if (closed) return;
			closed = true;
			unbindViewport();
			detach();
			overlay.remove();
			resolve(value);
		}
		// Ловушка Tab, Escape только для верхнего диалога, возврат фокуса
		// инициатору (T023): prompt открывается поверх формы в том же стеке.
		detach = bindDialog(doc, overlay, () => close(null));
		unbindViewport = bindVisualViewport(overlay, form, doc);

		form.addEventListener('submit', (event) => {
			event.preventDefault();
			const value = input.value.trim();
			close(value === '' ? null : value);
		});
		cancel.addEventListener('click', () => close(null));

		doc.body.appendChild(overlay);
		input.focus();
		input.select();
	});
}
