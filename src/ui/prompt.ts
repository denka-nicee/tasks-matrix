/**
 * Ввод строки в модальном оверлее (§7.10, FR-16, NFR-6).
 *
 * `window.prompt` в Electron/Obsidian не поддерживается (бросает исключение),
 * поэтому «+» в формах использует этот DOM-диалог: без `innerHTML`, с
 * `aria`-атрибутами, Enter подтверждает, Escape и «Отмена» закрывают.
 */

import { createEl } from '../view/render.js';
import { t } from '../i18n/index.js';

const PREFIX = 'task-matrix';

export interface PromptOptions {
	title: string;
	initial?: string;
	placeholder?: string;
}

/** Возвращает введённую строку (trim) или `null`, если ввод отменён. */
export function promptText(options: PromptOptions): Promise<string | null> {
	return new Promise((resolve) => {
		const overlay = createEl('div', {
			cls: `${PREFIX}-prompt`,
			attr: { role: 'dialog', 'aria-modal': 'true', 'aria-label': options.title },
		});
		const form = createEl('form', { cls: `${PREFIX}-prompt-form` });

		const label = createEl('label', {
			cls: `${PREFIX}-prompt-label`,
			text: options.title,
		});
		const input = createEl('input', {
			cls: `${PREFIX}-prompt-input`,
			attr: {
				type: 'text',
				'aria-label': options.title,
				...(options.placeholder !== undefined ? { placeholder: options.placeholder } : {}),
			},
		}) as HTMLInputElement;
		input.value = options.initial ?? '';

		const buttons = createEl('div', { cls: `${PREFIX}-prompt-buttons` });
		const cancel = createEl('button', {
			cls: `${PREFIX}-prompt-cancel`,
			attr: { type: 'button' },
			text: t('form.button.cancel'),
		});
		const submit = createEl('button', {
			cls: `${PREFIX}-prompt-submit`,
			attr: { type: 'submit' },
			text: t('form.button.submit'),
		});
		buttons.appendChild(cancel);
		buttons.appendChild(submit);

		form.appendChild(label);
		form.appendChild(input);
		form.appendChild(buttons);
		overlay.appendChild(form);

		const onKey = (event: KeyboardEvent): void => {
			if (event.key === 'Escape') {
				event.preventDefault();
				close(null);
			}
		};

		function close(value: string | null): void {
			document.removeEventListener('keydown', onKey, true);
			overlay.remove();
			resolve(value);
		}

		form.addEventListener('submit', (event) => {
			event.preventDefault();
			const value = input.value.trim();
			close(value === '' ? null : value);
		});
		cancel.addEventListener('click', () => close(null));
		document.addEventListener('keydown', onKey, true);

		document.body.appendChild(overlay);
		input.focus();
		input.select();
	});
}
