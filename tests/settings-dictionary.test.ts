/**
 * Диалог добавления записи в словарь настроек (T024, §3 P1-1, §4 P2-7):
 * создаётся в активном документе окна настроек, а не в `document.body`
 * главного окна; подписи связаны с полями через `for`/`id`.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App, type Plugin } from 'obsidian';

import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import type { TaskMatrixSettings } from '../src/model/types.js';
import { setLocale, t } from '../src/i18n/index.js';
import { TaskMatrixSettingTab } from '../src/settings/task-matrix-tab.js';

let settingsDoc: Document | null = null;

function createTab(): { tab: TaskMatrixSettingTab; plugin: Plugin & { settings: TaskMatrixSettings } } {
	const plugin = {
		settings: structuredClone(DEFAULT_SETTINGS),
		saveData: async (): Promise<void> => undefined,
	} as unknown as Plugin & { settings: TaskMatrixSettings };
	return { tab: new TaskMatrixSettingTab(new App(), plugin), plugin };
}

/** Открывает диалог словаря через addItem соответствующей секции настроек. */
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

beforeEach(() => setLocale('en'));

afterEach(() => {
	closeOpenDialog();
	(window as unknown as { activeDocument?: Document }).activeDocument = undefined;
	document.body.replaceChildren();
	settingsDoc = null;
	setLocale('en');
});

describe('диалог словаря настроек (T024)', () => {
	it('создаётся в активном документе, а не в document.body главного окна', () => {
		const { tab } = createTab();
		settingsDoc = document.implementation.createHTMLDocument('settings');
		(window as unknown as { activeDocument?: Document }).activeDocument = settingsDoc;

		openDictionary(tab, 'priorities');

		expect(settingsDoc.querySelector('.task-matrix-overlay')).not.toBeNull();
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
		// Панель диалога (.task-matrix-modal из openOverlay) ограничивает ширину.
		expect(settingsDoc.querySelector('.task-matrix-modal')).not.toBeNull();
	});

	it('подписи связаны с полями через for/id, клик по подписи активирует поле', () => {
		const { tab } = createTab();
		openDictionary(tab, 'energies');

		const labels = Array.from(
			document.querySelectorAll<HTMLLabelElement>('label.task-matrix-modal-label'),
		);
		expect(labels).toHaveLength(2);
		const ids = new Set<string>();
		for (const label of labels) {
			const input = document.getElementById(label.htmlFor) as HTMLInputElement | null;
			expect(input).not.toBeNull();
			expect(input?.tagName).toBe('INPUT');
			// Нативная связка: браузер по ней переносит фокус на поле при клике.
			expect(label.control).toBe(input);
			ids.add(input!.id);
			// jsdom не переносит фокус по клику на label, но пробрасывает
			// активацию на связанное поле — проверяем эту цепочку.
			let activated = false;
			input!.addEventListener('click', () => {
				activated = true;
			}, { once: true });
			label.click();
			expect(activated).toBe(true);
		}
		expect(ids.size).toBe(2);
	});

	it('Escape закрывает диалог и возвращает фокус на кнопку «+»', () => {
		const { tab } = createTab();
		const addButton = document.createElement('button');
		addButton.type = 'button';
		addButton.textContent = '+';
		document.body.appendChild(addButton);
		addButton.focus();

		openDictionary(tab, 'priorities');
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();

		document.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
		);

		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
		expect(document.activeElement).toBe(addButton);
	});

	it('submit добавляет запись в словарь и закрывает диалог', async () => {
		const { tab, plugin } = createTab();
		const before = plugin.settings.priorities.length;
		openDictionary(tab, 'priorities');

		const byId = (suffix: string): HTMLInputElement =>
			document.getElementById(`task-matrix-dictionary-priorities-${suffix}`) as HTMLInputElement;
		byId('value').value = '30';
		byId('label').value = 'Critical';
		(document.querySelector('.task-matrix-modal-submit') as HTMLElement).click();

		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
		expect(plugin.settings.priorities).toHaveLength(before + 1);
		// Автосортировка по весу: 30 — первая запись (§5.14 п. 2).
		expect(plugin.settings.priorities[0]).toEqual({
			id: 'critical',
			score: 30,
			label: 'Critical',
		});
	});
});
