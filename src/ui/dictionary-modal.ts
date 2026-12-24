/**
 * Общий модал добавления записи словаря (T034, §4.2, §5.2 п. 4–5).
 *
 * Используется в настройках и в форме задачи: поля «Название» и
 * «Оценка»/«Значение»; `id` генерируется из названия (`createDictionaryEntry`).
 * Пустое название/число и дубль названия — ошибка в `role="alert"`.
 */

import { createDiv, createEl } from '../view/render.js';
import { openOverlay } from './overlay.js';
import { t } from '../i18n/index.js';
import { createDictionaryEntry, type DictionaryKind } from '../settings/dictionaries.js';
import type { EnergyDef, PriorityDef } from '../model/types.js';

const PREFIX = 'task-matrix';

export interface DictionaryModalOptions {
	kind: DictionaryKind;
	existing: ReadonlyArray<{ id: string; label?: string }>;
	onSubmit: (entry: PriorityDef | EnergyDef) => void | Promise<void>;
}

export function openDictionaryEntryModal(options: DictionaryModalOptions): void {
	const { kind, existing, onSubmit } = options;
	const listKind = kind === 'priority' ? 'priorities' : 'energies';
	const modal = createDiv({ cls: `${PREFIX}-dictionary-modal` });
	modal.appendChild(
		createEl('h2', {
			cls: `${PREFIX}-modal-title`,
			text: t(kind === 'priority' ? 'card.meta.priority' : 'card.meta.energy'),
		}),
	);

	const field = (labelText: string, type: string, key: string): HTMLInputElement => {
		const inputId = `${PREFIX}-dictionary-${listKind}-${key}`;
		const wrap = createDiv({ cls: `${PREFIX}-modal-field` });
		wrap.appendChild(
			createEl('label', {
				cls: `${PREFIX}-modal-label`,
				text: labelText,
				attr: { for: inputId },
			}),
		);
		const input = createEl('input', {
			cls: `${PREFIX}-modal-input`,
			attr: { id: inputId, type },
		}) as HTMLInputElement;
		wrap.appendChild(input);
		modal.appendChild(wrap);
		return input;
	};

	const labelInput = field(t('settings.dictionary.label'), 'text', 'label');
	const valueInput = field(
		t(kind === 'priority' ? 'settings.dictionary.weight' : 'settings.dictionary.value'),
		'number',
		'value',
	);
	valueInput.step = 'any';

	const error = createDiv({
		cls: `${PREFIX}-modal-error`,
		attr: { role: 'alert' },
	});
	modal.appendChild(error);

	const buttons = createDiv({ cls: `${PREFIX}-modal-buttons` });
	const cancelButton = createEl('button', {
		cls: `${PREFIX}-modal-cancel`,
		attr: { type: 'button' },
		text: t('form.button.cancel'),
	});
	const submitButton = createEl('button', {
		cls: `${PREFIX}-modal-submit`,
		attr: { type: 'button' },
		text: t('form.button.submit'),
	});
	buttons.appendChild(cancelButton);
	buttons.appendChild(submitButton);
	modal.appendChild(buttons);

	let handle: ReturnType<typeof openOverlay> | undefined;
	const close = (): void => {
		handle?.close();
	};

	cancelButton.addEventListener('click', close);
	submitButton.addEventListener('click', () => {
		const label = labelInput.value.trim();
		if (label === '') {
			error.textContent = t('settings.dictionary.error.name');
			labelInput.focus();
			return;
		}
		const lower = label.toLowerCase();
		const duplicate = existing.some(
			(entry) => (entry.label ?? entry.id).toLowerCase() === lower,
		);
		if (duplicate) {
			error.textContent = t('settings.dictionary.error.duplicate');
			labelInput.focus();
			return;
		}
		const raw = valueInput.value.trim();
		const numeric = Number(raw);
		if (raw === '' || !Number.isFinite(numeric)) {
			error.textContent = t('settings.dictionary.error.value');
			valueInput.focus();
			return;
		}
		const created = createDictionaryEntry(kind, label, numeric, existing);
		const entry: PriorityDef | EnergyDef =
			kind === 'priority'
				? { id: created.id, label: created.label, score: created.score ?? numeric }
				: { id: created.id, label: created.label, value: created.value ?? numeric };
		void onSubmit(entry);
		close();
	});

	handle = openOverlay(modal);
	labelInput.focus();
}
