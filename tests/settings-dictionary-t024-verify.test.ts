/**
 * Независимые проверки T024 (tester): диалог словаря настроек в активном
 * документе окна настроек, семантика/имя диалога, ловушка Tab, защита от
 * клика по фону, роль alert при ошибке, submit/cancel для priorities/energies
 * в том числе из отдельного документа (поп-аут окна настроек).
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App, type Plugin } from 'obsidian';

import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import type { TaskMatrixSettings } from '../src/model/types.js';
import { setLocale, t } from '../src/i18n/index.js';
import { TaskMatrixSettingTab } from '../src/settings/task-matrix-tab.js';

let settingsDoc: Document | null = null;

function createTab(): {
	tab: TaskMatrixSettingTab;
	plugin: Plugin & { settings: TaskMatrixSettings };
} {
	const plugin = {
		settings: structuredClone(DEFAULT_SETTINGS),
		saveData: async (): Promise<void> => undefined,
	} as unknown as Plugin & { settings: TaskMatrixSettings };
	return { tab: new TaskMatrixSettingTab(new App(), plugin), plugin };
}

function openDictionary(tab: TaskMatrixSettingTab, kind: 'priorities' | 'energies'): void {
	const heading = kind === 'priorities' ? t('card.meta.priority') : t('card.meta.energy');
	const list = tab
		.getSettingDefinitions()
		.find(
			(definition) =>
				(definition as { type?: string }).type === 'list' &&
				(definition as { heading?: string }).heading === heading,
		) as { addItem: { action: () => void } } | undefined;
	if (list === undefined) throw new Error(`dictionary list not found: ${kind}`);
	list.addItem.action();
}

function closeOpenDialog(): void {
	for (const doc of [document, settingsDoc]) {
		const cancel = doc?.querySelector('.task-matrix-modal-cancel') as HTMLElement | null;
		cancel?.click();
	}
}

function activeWindowDocument(): Document {
	return (window as unknown as { activeDocument?: Document }).activeDocument ?? document;
}

beforeEach(() => setLocale('en'));

afterEach(() => {
	closeOpenDialog();
	(window as unknown as { activeDocument?: Document }).activeDocument = undefined;
	document.body.replaceChildren();
	settingsDoc = null;
	setLocale('en');
});

describe('T024 verify: словарь настроек', () => {
	it('поп-аут: диалог, фокус, Escape и submit работают в activeDocument', async () => {
		const { tab, plugin } = createTab();
		settingsDoc = document.implementation.createHTMLDocument('settings');
		(window as unknown as { activeDocument?: Document }).activeDocument = settingsDoc;
		const plus = settingsDoc.createElement('button');
		plus.textContent = '+';
		settingsDoc.body.appendChild(plus);
		plus.focus();

		openDictionary(tab, 'priorities');

		const doc = settingsDoc;
		const overlay = doc.querySelector('.task-matrix-overlay');
		expect(overlay).not.toBeNull();
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
		// Начальный фокус проверяется в главном документе (тест Tab/Escape ниже);
		// у jsdom-документа createHTMLDocument hasFocus() === false и .focus() — no-op.

		// Поля доступны из документа окна настроек после кросс-документного appendChild.
		const byId = (suffix: string): HTMLInputElement => {
			const el = doc.getElementById(`task-matrix-dictionary-priorities-${suffix}`);
			expect(el).not.toBeNull();
			return el as HTMLInputElement;
		};
		byId('value').value = '10';
		byId('label').value = 'High2';
		(doc.querySelector('.task-matrix-modal-submit') as HTMLElement).click();

		expect(doc.querySelector('.task-matrix-overlay')).toBeNull();
		expect(plugin.settings.priorities.find((entry) => entry.id === 'high2')).toEqual({
			id: 'high2',
			score: 10,
			label: 'High2',
		});
		// Автосортировка: high 20 → medium 12 → high2 10 → low 5.
		expect(plugin.settings.priorities.map((entry) => entry.id)).toEqual([
			'high',
			'medium',
			'high2',
			'low',
		]);
	});

	it('поп-аут: Escape в документе настроек закрывает диалог', () => {
		const { tab } = createTab();
		settingsDoc = document.implementation.createHTMLDocument('settings');
		(window as unknown as { activeDocument?: Document }).activeDocument = settingsDoc;

		openDictionary(tab, 'energies');
		expect(settingsDoc.querySelector('.task-matrix-overlay')).not.toBeNull();
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();

		settingsDoc.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
		);
		expect(settingsDoc.querySelector('.task-matrix-overlay')).toBeNull();
	});

	it('семантика: role=dialog, aria-modal, имя по заголовку; классы оверлея/панели', () => {
		const { tab } = createTab();
		openDictionary(tab, 'energies');

		const overlay = document.querySelector('.task-matrix-overlay');
		expect(overlay?.getAttribute('role')).toBe('dialog');
		expect(overlay?.getAttribute('aria-modal')).toBe('true');
		const labelledBy = overlay?.getAttribute('aria-labelledby') ?? '';
		expect(labelledBy).not.toBe('');
		expect(document.getElementById(labelledBy)?.textContent).toBe(t('card.meta.energy'));
		// Видимость по CSS: .task-matrix-overlay (fixed/inset/cover/центровка)
		// и .task-matrix-modal (max-width) — классы на месте.
		expect(overlay?.classList.contains('task-matrix-overlay')).toBe(true);
		expect(document.querySelector('.task-matrix-modal')).not.toBeNull();
	});

	it('подписи в energies: for/id на месте для обоих полей', () => {
		const { tab } = createTab();
		openDictionary(tab, 'energies');

		for (const suffix of ['label', 'value']) {
			const expectedId = `task-matrix-dictionary-energies-${suffix}`;
			const input = document.getElementById(expectedId);
			expect(input?.tagName).toBe('INPUT');
			const label = document.querySelector(`label[for="${expectedId}"]`);
			expect(label).not.toBeNull();
			expect((label as HTMLLabelElement).control).toBe(input);
		}
	});

	it('ошибка: пустое название — role=alert с текстом, диалог открыт, фокус на поле названия', () => {
		const { tab, plugin } = createTab();
		const before = plugin.settings.priorities.length;
		openDictionary(tab, 'priorities');

		const labelInput = document.getElementById(
			'task-matrix-dictionary-priorities-label',
		) as HTMLInputElement;
		(document.querySelector('.task-matrix-modal-submit') as HTMLElement).click();

		const error = document.querySelector('.task-matrix-modal-error');
		expect(error?.getAttribute('role')).toBe('alert');
		expect(error?.textContent?.trim()).not.toBe('');
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();
		expect(document.activeElement).toBe(labelInput);
		expect(plugin.settings.priorities).toHaveLength(before);
	});

	it('Tab на последнем элементе циклически уходит на первое поле', () => {
		const { tab } = createTab();
		openDictionary(tab, 'priorities');

		const first = document.getElementById(
			'task-matrix-dictionary-priorities-label',
		) as HTMLInputElement;
		const submit = document.querySelector('.task-matrix-modal-submit') as HTMLElement;
		submit.focus();
		expect(document.activeElement).toBe(submit);

		document.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
		);
		expect(document.activeElement).toBe(first);
	});

	it('клик по затемнению не закрывает диалог (closeOnBackdrop по умолчанию false)', () => {
		const { tab } = createTab();
		openDictionary(tab, 'priorities');

		const overlay = document.querySelector('.task-matrix-overlay') as HTMLElement;
		overlay.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();
	});

	it('Cancel закрывает без добавления; energies submit строит {id,value,label}', () => {
		const { tab, plugin } = createTab();
		const beforeEnergies = plugin.settings.energies.length;

		openDictionary(tab, 'energies');
		(document.querySelector('.task-matrix-modal-cancel') as HTMLElement).click();
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
		expect(plugin.settings.energies).toHaveLength(beforeEnergies);

		openDictionary(tab, 'energies');
		const byId = (suffix: string): HTMLInputElement =>
			document.getElementById(`task-matrix-dictionary-energies-${suffix}`) as HTMLInputElement;
		byId('value').value = '5';
		byId('label').value = 'Focus';
		(document.querySelector('.task-matrix-modal-submit') as HTMLElement).click();

		expect(plugin.settings.energies).toHaveLength(beforeEnergies + 1);
		// preferHigh: энергия 5 — первая запись.
		expect(plugin.settings.energies[0]).toEqual({ id: 'focus', value: 5, label: 'Focus' });
	});

	it('activeWindowDocument: без activeDocument диалог в главном документе', () => {
		const { tab } = createTab();
		expect(activeWindowDocument()).toBe(document);
		openDictionary(tab, 'priorities');
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();
	});
});
