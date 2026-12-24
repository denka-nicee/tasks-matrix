/**
 * T040: независимая проверка (tester) — автосортировка словарей, строка
 * настроек, сброс всего, автоязык через getLanguage() (§5.2, §5.14).
 * Повторный проход после фиксов D1 (commit веса) и UX high/medium/low.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App, type Plugin, type WorkspaceLeaf } from 'obsidian';

import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import type { TaskMatrixSettings } from '../src/model/types.js';
import { en, getLocale, ru, setLocale, t } from '../src/i18n/index.js';
import { applyLocale, detectedLanguage } from '../src/settings/settings-page.js';
import {
	dictionaryEntryLabel,
	sortDictionaryEntries,
} from '../src/settings/dictionaries.js';
import {
	TaskMatrixSettingTab,
	type DictionaryEntry,
} from '../src/settings/task-matrix-tab.js';
import { setMockLanguage } from './mocks/obsidian.js';

const css = readFileSync(join(process.cwd(), 'styles.css'), 'utf8');

interface Harness {
	app: App;
	plugin: Plugin & { settings: TaskMatrixSettings };
	tab: TaskMatrixSettingTab;
	saves: TaskMatrixSettings[];
}

function createHarness(
	initial: TaskMatrixSettings = structuredClone(DEFAULT_SETTINGS),
): Harness {
	const saves: TaskMatrixSettings[] = [];
	const plugin = {
		settings: initial,
		saveData: async (data: TaskMatrixSettings): Promise<void> => {
			saves.push(data);
		},
	} as unknown as Plugin & { settings: TaskMatrixSettings };
	const app = new App();
	const tab = new TaskMatrixSettingTab(app, plugin);
	return { app, plugin, tab, saves };
}

function addDashboardLeaf(app: App): ReturnType<typeof vi.fn> {
	const refresh = vi.fn();
	(app.workspace as unknown as { leaves: WorkspaceLeaf[] }).leaves.push({
		view: { getViewType: () => 'task-matrix-view', refresh },
	} as unknown as WorkspaceLeaf);
	return refresh;
}

interface AnyDef {
	type?: string;
	heading?: string;
	name?: string;
	items?: AnyDef[];
	desc?: unknown;
	render?: (setting: unknown) => void;
	onReorder?: unknown;
}

/** Разворачивает группы/списки definitions в плоский список (включая вложенные). */
function flattenDefinitions(defs: unknown[]): AnyDef[] {
	const out: AnyDef[] = [];
	for (const raw of defs) {
		const def = raw as AnyDef;
		out.push(def);
		if (Array.isArray(def.items)) out.push(...flattenDefinitions(def.items));
	}
	return out;
}

interface FakeText {
	inputEl: HTMLInputElement;
	setValue: (value: string) => void;
	setPlaceholder: (value: string) => void;
	onChange: (cb: (value: string) => void) => void;
}

interface RenderedRow {
	classes: string[];
	controlEl: HTMLElement;
	inputs: HTMLInputElement[];
	onChanges: Array<Array<(value: string) => void>>;
}

function renderRow(row: { render?: (setting: unknown) => void }): RenderedRow {
	const classes: string[] = [];
	const inputs: HTMLInputElement[] = [];
	const onChanges: Array<Array<(value: string) => void>> = [];
	const controlEl = document.createElement('div');
	row.render?.({
		setClass: (cls: string) => classes.push(cls),
		controlEl,
		addText: (cb: (text: FakeText) => void) => {
			const input = document.createElement('input');
			inputs.push(input);
			const cbs: Array<(value: string) => void> = [];
			onChanges.push(cbs);
			controlEl.appendChild(input);
			cb({
				inputEl: input,
				setValue: (value: string) => {
					input.value = value;
				},
				setPlaceholder: (value: string) => {
					input.placeholder = value;
				},
				onChange: (listener: (value: string) => void) => {
					cbs.push(listener);
				},
			});
		},
	});
	return { classes, controlEl, inputs, onChanges };
}

function listDef(tab: TaskMatrixSettingTab, heading: string): AnyDef {
	return tab
		.getSettingDefinitions()
		.find(
			(definition) =>
				(definition as AnyDef).type === 'list' &&
				(definition as AnyDef).heading === heading,
		) as AnyDef;
}

function defsByName(tab: TaskMatrixSettingTab, name: string): AnyDef[] {
	return flattenDefinitions(tab.getSettingDefinitions()).filter(
		(d) => d.name === name,
	);
}

function clickButton(tab: TaskMatrixSettingTab, name: string): HTMLButtonElement {
	const def = defsByName(tab, name)[0];
	expect(def).toBeDefined();
	const controlEl = document.createElement('div');
	def?.render?.({ setClass: () => undefined, controlEl, addText: () => undefined });
	const button = controlEl.querySelector('button') as HTMLButtonElement;
	expect(button).not.toBeNull();
	button.click();
	return button;
}

const wait = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const settle = async (): Promise<void> => {
	await wait();
	await wait();
	await wait();
};

function overlay(): HTMLElement | null {
	return document.querySelector('.task-matrix-overlay');
}

beforeEach(() => {
	setLocale('en');
	setMockLanguage('en');
	document.body.replaceChildren();
});
afterEach(() => {
	setLocale('en');
	setMockLanguage('en');
	document.body.replaceChildren();
});

describe('T040: i18n — подписи и отсутствие удалённых ключей', () => {
	it('«Вес»/«Weight», «Значение»/«Value» с заглавной', () => {
		expect(en['settings.dictionary.weight']).toBe('Weight');
		expect(en['settings.dictionary.value']).toBe('Value');
		expect(ru['settings.dictionary.weight']).toBe('Вес');
		expect(ru['settings.dictionary.value']).toBe('Значение');
		setLocale('ru');
		expect(t('settings.dictionary.weight')).toBe('Вес');
		expect(t('settings.dictionary.value')).toBe('Значение');
		setLocale('en');
		expect(t('settings.dictionary.weight')).toBe('Weight');
	});

	it('нет locale-UI и notice.language-changed / старого score', () => {
		for (const dict of [en, ru] as Array<Record<string, string>>) {
			expect('notice.language-changed' in dict).toBe(false);
			expect('settings.locale' in dict).toBe(false);
			expect('settings.locale.auto' in dict).toBe(false);
			expect('settings.locale.en' in dict).toBe(false);
			expect('settings.locale.ru' in dict).toBe(false);
			expect('settings.dictionary.score' in dict).toBe(false);
			expect('settings.dictionary.reset-all' in dict).toBe(true);
		}
	});

	it('ключи группы «Сброс» и подтверждения/уведомления сброса', () => {
		for (const dict of [en, ru] as Array<Record<string, string>>) {
			expect(dict['settings.section.reset']?.trim()).not.toBe('');
			expect(dict['settings.dictionary.reset-confirm-title']).toContain('{name}');
			expect(dict['settings.dictionary.reset-confirm-text']?.trim()).not.toBe('');
			expect(dict['settings.dictionary.reset-all-confirm-title']?.trim()).not.toBe('');
			expect(dict['settings.dictionary.reset-all-confirm-text']?.trim()).not.toBe('');
			expect(dict['settings.dictionary.reset-done']).toContain('{name}');
			expect(dict['settings.dictionary.reset-all-done']?.trim()).not.toBe('');
		}
	});

	it('дефолтные названия приоритетов/энергий локализованы, label переопределяет', () => {
		setLocale('ru');
		expect(dictionaryEntryLabel('priority', { id: 'high' })).toBe('Высокий');
		expect(dictionaryEntryLabel('energy', { id: 'low' })).toBe('Низкая');
		expect(dictionaryEntryLabel('priority', { id: 'high', label: 'Крит' })).toBe('Крит');
		expect(dictionaryEntryLabel('priority', { id: 'custom' })).toBe('custom');
		setLocale('en');
		expect(dictionaryEntryLabel('priority', { id: 'medium' })).toBe('Medium');
		expect(dictionaryEntryLabel('energy', { id: 'high' })).toBe('High');
	});
});

describe('T040: автоязык через obsidian getLanguage()', () => {
	it('applyLocale берёт ru/en из getLanguage', () => {
		const settings = structuredClone(DEFAULT_SETTINGS);
		setMockLanguage('ru-RU');
		applyLocale(settings);
		expect(getLocale()).toBe('ru');
		setMockLanguage('en-US');
		applyLocale(settings);
		expect(getLocale()).toBe('en');
		setMockLanguage('fr-FR');
		applyLocale(settings);
		expect(getLocale()).toBe('en');
	});

	it('settings.locale игнорируется UI-локалью', () => {
		const settings = structuredClone(DEFAULT_SETTINGS);
		settings.locale = 'en';
		setMockLanguage('ru');
		applyLocale(settings);
		expect(getLocale()).toBe('ru');

		settings.locale = 'ru';
		setMockLanguage('en');
		applyLocale(settings);
		expect(getLocale()).toBe('en');
	});

	it('fallback на navigator.language при пустом getLanguage()', () => {
		const original = Object.getOwnPropertyDescriptor(navigator, 'language');
		try {
			Object.defineProperty(navigator, 'language', {
				value: 'ru-RU',
				configurable: true,
			});
			setMockLanguage('');
			expect(detectedLanguage()).toBe('ru-RU');
			applyLocale(structuredClone(DEFAULT_SETTINGS));
			expect(getLocale()).toBe('ru');
		} finally {
			if (original) Object.defineProperty(navigator, 'language', original);
			else {
				try {
					delete (navigator as unknown as Record<string, unknown>).language;
				} catch {
					Object.defineProperty(navigator, 'language', {
						value: 'en-US',
						configurable: true,
					});
				}
			}
		}
	});

	it('смена языка через applyLocale не создаёт уведомлений/ошибок', () => {
		const settings = structuredClone(DEFAULT_SETTINGS);
		const errorSpy = vi.spyOn(console, 'error');
		setMockLanguage('ru');
		applyLocale(settings);
		setMockLanguage('en');
		applyLocale(settings);
		setMockLanguage('ru');
		applyLocale(settings);
		expect(errorSpy).not.toHaveBeenCalled();
		expect(getLocale()).toBe('ru');
		errorSpy.mockRestore();
	});
});

describe('T040: настройки — нет выбора языка и onReorder', () => {
	it('getSettingDefinitions не содержит locale-контрола и onReorder', () => {
		const { tab } = createHarness();
		const json = JSON.stringify(tab.getSettingDefinitions());
		expect(json).not.toContain('"key":"locale"');
		expect(json).not.toContain('onReorder');
		expect((tab as unknown as Record<string, unknown>).reorderEntry).toBeUndefined();
		const priorities = listDef(tab, t('card.meta.priority'));
		const energies = listDef(tab, t('card.meta.energy'));
		expect(priorities.onReorder).toBeUndefined();
		expect(energies.onReorder).toBeUndefined();
	});

	it('«Сбросить всё» — отдельная группа «Сброс»', () => {
		const { tab } = createHarness();
		const top = tab.getSettingDefinitions() as AnyDef[];
		const resetGroups = top.filter(
			(d) => d.type === 'group' && d.heading === t('settings.section.reset'),
		);
		expect(resetGroups).toHaveLength(1);
		expect(resetGroups[0]?.items?.map((d) => d.name)).toEqual([
			t('settings.dictionary.reset-all'),
		]);
		// Не лежит на верхнем уровне рядом со строками словарей.
		expect(
			top.some((d) => d.name === t('settings.dictionary.reset-all')),
		).toBe(false);
	});

	it('кнопки «Сбросить» (оба словаря) и «Сбросить всё» — единый класс', () => {
		const { tab } = createHarness();
		const names = [
			`${t('settings.dictionary.reset')}: ${t('card.meta.priority')}`,
			`${t('settings.dictionary.reset')}: ${t('card.meta.energy')}`,
			t('settings.dictionary.reset-all'),
		];
		for (const name of names) {
			const defs = defsByName(tab, name);
			expect(defs).toHaveLength(1);
			const controlEl = document.createElement('div');
			defs[0]?.render?.({
				setClass: () => undefined,
				controlEl,
				addText: () => undefined,
			});
			const button = controlEl.querySelector('button') as HTMLButtonElement;
			expect(button).not.toBeNull();
			expect(button.classList.contains('task-matrix-settings-reset-button')).toBe(true);
			expect(button.getAttribute('type')).toBe('button');
			expect(button.textContent?.trim()).not.toBe('');
		}
	});

	it('стили: скрыт info строки словаря, контраст placeholder и вторичная кнопка', () => {
		expect(css).toMatch(
			/\.task-matrix-dictionary-row \.setting-item-info\s*\{[^}]*display:\s*none/,
		);
		expect(css).toMatch(
			/\.task-matrix-dictionary-row input::placeholder\s*\{[^}]*var\(--text-muted\)/,
		);
		expect(css).toMatch(/\.task-matrix-settings-reset-button\s*\{/);
		expect(css).toMatch(
			/\.task-matrix-settings-reset-button\s*\{[^}]*border:\s*1px solid/,
		);
		expect(css).toMatch(/\.task-matrix-settings-reset-button:hover\s*\{/);
		expect(css).toMatch(/\.task-matrix-settings-reset-button:focus-visible\s*\{/);
	});

	it('styles: touch-цель кнопок сброса ≥44px на pointer: coarse', () => {
		expect(css).toMatch(
			/@media \(pointer: coarse\)[\s\S]*?\.task-matrix-settings-reset-button\s*\{[^}]*min-height:\s*44px/,
		);
	});
});

describe('T040: строка словаря — два поля без сводки', () => {
	it('строка приоритета: локализованное имя, без desc, два поля, «Weight», step=any', () => {
		const { tab } = createHarness();
		const list = listDef(tab, t('card.meta.priority'));
		const row = list.items?.[0] ?? {};
		expect(row.desc).toBeUndefined();
		expect(row.name).toBe('High');
		const { classes, controlEl, inputs } = renderRow(row);
		expect(classes).toContain('task-matrix-dictionary-row');
		expect(inputs).toHaveLength(2);
		expect(inputs[0]?.type).toBe('text');
		expect(inputs[1]?.type).toBe('number');
		expect(inputs[0]?.value).toBe('High');
		expect(inputs[0]?.placeholder).toBe('Name');
		expect(inputs[0]?.getAttribute('aria-label')).toBe('Name');
		expect(inputs[1]?.getAttribute('aria-label')).toBe('Weight');
		expect(inputs[1]?.value).toBe('20');
		expect(inputs[1]?.step).toBe('any');
		expect(controlEl.querySelector('.task-matrix-dictionary-weight-label')?.textContent).toBe(
			'Weight',
		);
	});

	it('строка энергии: «Value», имя Medium, step=0.05; ru — имена и метки', () => {
		const { tab } = createHarness();
		const energyRow = listDef(tab, t('card.meta.energy')).items?.[1] ?? {};
		expect(energyRow.desc).toBeUndefined();
		const enRow = renderRow(energyRow);
		expect(enRow.inputs).toHaveLength(2);
		expect(enRow.inputs[0]?.value).toBe('Medium');
		expect(enRow.inputs[1]?.value).toBe('0.5');
		expect(enRow.inputs[1]?.step).toBe('0.05');
		expect(enRow.controlEl.querySelector('.task-matrix-dictionary-weight-label')?.textContent).toBe(
			'Value',
		);

		setLocale('ru');
		const ruTab = createHarness().tab;
		const priorityRow = listDef(ruTab, t('card.meta.priority')).items?.[0] ?? {};
		expect(priorityRow.name).toBe('Высокий');
		const ruRow = renderRow(priorityRow);
		expect(ruRow.inputs[0]?.value).toBe('Высокий');
		expect(ruRow.controlEl.querySelector('.task-matrix-dictionary-weight-label')?.textContent).toBe(
			'Вес',
		);
		expect(ruRow.inputs[1]?.getAttribute('aria-label')).toBe('Вес');
		expect(ruRow.inputs[0]?.placeholder).toBe('Название');
		const ruEnergy = listDef(ruTab, t('card.meta.energy')).items?.[0] ?? {};
		expect(ruEnergy.name).toBe('Высокая');
	});

	it('пользовательская запись показывает свой label, пустой label — локализованное имя', () => {
		const { tab } = createHarness({
			...structuredClone(DEFAULT_SETTINGS),
			priorities: [
				{ id: 'high', score: 20, label: 'Critical' },
				{ id: 'custom', score: 3 },
			],
		});
		const items = listDef(tab, t('card.meta.priority')).items ?? [];
		expect(items[0]?.name).toBe('Critical');
		expect(renderRow(items[0] ?? {}).inputs[0]?.value).toBe('Critical');
		expect(items[1]?.name).toBe('custom');
		expect(renderRow(items[1] ?? {}).inputs[0]?.value).toBe('custom');
	});
});

describe('T040: автосортировка словарей', () => {
	it('sortDictionaryEntries: приоритеты по score убыв., равные — по id', () => {
		expect(
			sortDictionaryEntries([
				{ id: 'b', score: 10 },
				{ id: 'z', score: 5 },
				{ id: 'a', score: 10 },
			]).map((entry) => entry.id),
		).toEqual(['a', 'b', 'z']);
		expect(
			sortDictionaryEntries(
				[
					{ id: 'b', score: 10 },
					{ id: 'a', score: 10 },
				],
				'preferHigh',
			).map((entry) => entry.id),
		).toEqual(['a', 'b']);
	});

	it('sortDictionaryEntries: энергии по направлению, равные — по id', () => {
		const energies = [
			{ id: 'c', value: 0.5 },
			{ id: 'b', value: 0.5 },
			{ id: 'a', value: 0 },
			{ id: 'd', value: 1 },
		];
		expect(sortDictionaryEntries(energies, 'preferHigh').map((e) => e.id)).toEqual([
			'd',
			'b',
			'c',
			'a',
		]);
		expect(sortDictionaryEntries(energies, 'preferLow').map((e) => e.id)).toEqual([
			'a',
			'b',
			'c',
			'd',
		]);
	});

	it('загрузка настроек: getSettingDefinitions сортирует без записи', () => {
		const { tab, plugin, saves } = createHarness({
			...structuredClone(DEFAULT_SETTINGS),
			priorities: [
				{ id: 'low', score: 5 },
				{ id: 'z', score: 12 },
				{ id: 'a', score: 12 },
				{ id: 'high', score: 20 },
			],
			energies: [
				{ id: 'mid', value: 0.5 },
				{ id: 'high', value: 1 },
				{ id: 'low', value: 0 },
				{ id: 'mid2', value: 0.5 },
			],
		});
		tab.getSettingDefinitions();
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'a',
			'z',
			'low',
		]);
		expect(plugin.settings.energies.map((e) => e.id)).toEqual([
			'high',
			'mid',
			'mid2',
			'low',
		]);
		expect(saves).toHaveLength(0);
	});

	it('смена energyDirection пересортировывает энергии и сохраняет', async () => {
		const { tab, plugin, saves } = createHarness();
		await tab.setControlValue('scoring.energyDirection', 'preferLow');
		expect(plugin.settings.energies.map((e) => e.id)).toEqual([
			'low',
			'medium',
			'high',
		]);
		expect(saves).toHaveLength(1);

		await tab.setControlValue('scoring.energyDirection', 'preferHigh');
		expect(plugin.settings.energies.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		expect(saves).toHaveLength(2);
	});

	it('addEntry сортирует: priority по score, energy по preferLow', async () => {
		const { tab, plugin } = createHarness();
		await tab.addEntry('priorities', { id: 'critical', score: 30 });
		await tab.addEntry('priorities', { id: 'aaa', score: 20 });
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'critical',
			'aaa',
			'high',
			'medium',
			'low',
		]);

		await tab.setControlValue('scoring.energyDirection', 'preferLow');
		await tab.addEntry('energies', { id: 'calm', value: 0.25 });
		expect(plugin.settings.energies.map((e) => e.id)).toEqual([
			'low',
			'calm',
			'medium',
			'high',
		]);
	});

	it('updateEntry по весу: пересортировка, индексы актуальные, persist', async () => {
		const { tab, plugin, saves } = createHarness();
		await tab.updateEntry('priorities', 2, { value: 30 });
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'low',
			'high',
			'medium',
		]);
		expect(plugin.settings.priorities[0]).toMatchObject({ id: 'low', score: 30 });

		await tab.updateEntry('priorities', 1, { value: 40 });
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'low',
			'medium',
		]);

		// Переименование по текущему индексу [high, low, medium].
		await tab.updateEntry('priorities', 2, { label: 'Mid' });
		expect(plugin.settings.priorities[2]).toMatchObject({ id: 'medium', label: 'Mid' });
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'low',
			'medium',
		]);
		expect(saves).toHaveLength(3);
	});

	it('updateEntry равного веса: порядок по id', async () => {
		const { tab, plugin } = createHarness({
			...structuredClone(DEFAULT_SETTINGS),
			priorities: [
				{ id: 'z', score: 10 },
				{ id: 'a', score: 10 },
			],
		});
		await tab.updateEntry('priorities', 0, { value: 10 });
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual(['a', 'z']);
	});

	it('resetDictionary сортирует дефолты по текущему direction', async () => {
		const { tab, plugin } = createHarness();
		plugin.settings.priorities = [{ id: 'custom', score: 3 }];
		await tab.resetDictionary('priorities');
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		plugin.settings.energies = [{ id: 'custom', value: 3 }];
		await tab.resetDictionary('energies');
		expect(plugin.settings.energies.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		await tab.setControlValue('scoring.energyDirection', 'preferLow');
		plugin.settings.energies = [{ id: 'custom', value: 3 }];
		await tab.resetDictionary('energies');
		expect(plugin.settings.energies.map((e) => e.id)).toEqual([
			'low',
			'medium',
			'high',
		]);
	});

	it('deleteEntry удаляет запись по актуальному отсортированному индексу', async () => {
		const { tab, plugin } = createHarness();
		await tab.updateEntry('priorities', 2, { value: 30 });
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'low',
			'high',
			'medium',
		]);
		await tab.deleteEntry('priorities', 0);
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual(['high', 'medium']);
	});
});

describe('T040 (D1 фикс): правка веса — commit по change, без перерисовки на ввод', () => {
	it('вес применяется только по событию change; input не запускает пересортировку/сохранение', async () => {
		const { tab, plugin, saves } = createHarness();
		const row = listDef(tab, t('card.meta.priority')).items?.[2] ?? {};
		const update = vi.spyOn(tab, 'update');
		const { inputs, onChanges } = renderRow(row);
		const weight = inputs[1] as HTMLInputElement;
		expect(onChanges[1]).toHaveLength(0);
		expect(update).not.toHaveBeenCalled();

		weight.value = '30';
		weight.dispatchEvent(new Event('input', { bubbles: true }));
		await settle();
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		expect(saves).toHaveLength(0);
		expect(update).not.toHaveBeenCalled();

		weight.dispatchEvent(new Event('change', { bubbles: true }));
		await settle();
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'low',
			'high',
			'medium',
		]);
		expect(plugin.settings.priorities[0]).toMatchObject({ id: 'low', score: 30 });
		expect(saves).toHaveLength(1);
		expect(update).toHaveBeenCalledTimes(1);
	});

	it('переименование идёт через onChange без пересортировки и без update()', async () => {
		const { tab, plugin, saves } = createHarness();
		const row = listDef(tab, t('card.meta.priority')).items?.[0] ?? {};
		const update = vi.spyOn(tab, 'update');
		const { inputs, onChanges } = renderRow(row);
		expect(onChanges[0]).toHaveLength(1);
		expect(inputs[0]?.value).toBe('High');

		onChanges[0]?.[0]?.('  Critical  ');
		await settle();
		expect(plugin.settings.priorities[0]).toMatchObject({
			id: 'high',
			label: 'Critical',
			score: 20,
		});
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		expect(saves).toHaveLength(1);
		expect(update).not.toHaveBeenCalled();
	});

	it('опустошение поля «Название» снимает label (возвращается дефолтное имя)', async () => {
		const { tab, plugin } = createHarness({
			...structuredClone(DEFAULT_SETTINGS),
			priorities: [{ id: 'high', score: 20, label: 'Critical' }],
		});
		const row = listDef(tab, t('card.meta.priority')).items?.[0] ?? {};
		const { onChanges } = renderRow(row);
		onChanges[0]?.[0]?.('');
		await settle();
		expect(plugin.settings.priorities[0]?.label).toBeUndefined();
		expect(plugin.settings.priorities[0]?.id).toBe('high');
	});
});

describe('T040: подтверждение сброса (UX high2)', () => {
	const PRIORITY_RESET_NAME = (): string =>
		`${t('settings.dictionary.reset')}: ${t('card.meta.priority')}`;

	it('«Сбросить всё» сначала спрашивает; отмена не меняет настройки', async () => {
		const { tab, plugin, saves } = createHarness();
		plugin.settings.tasksRoot = 'Work';

		clickButton(tab, t('settings.dictionary.reset-all'));
		expect(overlay()).not.toBeNull();
		expect(document.querySelector('.task-matrix-modal-title')?.textContent).toBe(
			t('settings.dictionary.reset-all-confirm-title'),
		);
		expect(document.querySelector('.task-matrix-modal-text')?.textContent).toBe(
			t('settings.dictionary.reset-all-confirm-text'),
		);
		expect(plugin.settings.tasksRoot).toBe('Work');
		expect(saves).toHaveLength(0);

		(document.querySelector('.task-matrix-modal-cancel') as HTMLElement).click();
		await settle();
		expect(overlay()).toBeNull();
		expect(plugin.settings.tasksRoot).toBe('Work');
		expect(saves).toHaveLength(0);
	});

	it('«Сбросить всё»: подтверждение применяет сброс и закрывает диалог', async () => {
		const { tab, plugin, saves } = createHarness();
		plugin.settings.tasksRoot = 'Work';
		plugin.settings.priorities = [{ id: 'custom', score: 3 }];

		clickButton(tab, t('settings.dictionary.reset-all'));
		expect(overlay()).not.toBeNull();
		(document.querySelector('.task-matrix-modal-submit') as HTMLElement).click();
		await settle();
		expect(overlay()).toBeNull();
		expect(plugin.settings.tasksRoot).toBe('Tasks');
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		expect(saves).toHaveLength(1);
	});

	it('«Сбросить: Приоритет» спрашивает, отмена сохраняет, подтверждение сбрасывает', async () => {
		const { tab, plugin, saves } = createHarness();
		plugin.settings.priorities = [{ id: 'custom', score: 3 }];

		clickButton(tab, PRIORITY_RESET_NAME());
		expect(overlay()).not.toBeNull();
		expect(document.querySelector('.task-matrix-modal-title')?.textContent).toBe(
			t('settings.dictionary.reset-confirm-title', { name: t('card.meta.priority') }),
		);
		expect(document.querySelector('.task-matrix-modal-text')?.textContent).toBe(
			t('settings.dictionary.reset-confirm-text'),
		);
		expect(plugin.settings.priorities).toEqual([{ id: 'custom', score: 3 }]);
		expect(saves).toHaveLength(0);

		(document.querySelector('.task-matrix-modal-cancel') as HTMLElement).click();
		await settle();
		expect(overlay()).toBeNull();
		expect(plugin.settings.priorities).toEqual([{ id: 'custom', score: 3 }]);
		expect(saves).toHaveLength(0);

		clickButton(tab, PRIORITY_RESET_NAME());
		(document.querySelector('.task-matrix-modal-submit') as HTMLElement).click();
		await settle();
		expect(overlay()).toBeNull();
		expect(plugin.settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		expect(plugin.settings.priorities[0]?.score).toBe(20);
		expect(saves).toHaveLength(1);
	});
});

describe('T040: глобальный сброс «Сбросить всё»', () => {
	it('возвращает DEFAULT_SETTINGS глубокой копией, сохраняет schemaVersion', async () => {
		const { tab, plugin, saves } = createHarness();
		const settings = plugin.settings;
		settings.tasksRoot = 'Work';
		settings.defaultFormat = 'list';
		settings.defaultListFile = 'Tasks/inbox.md';
		settings.importantPriorities = ['low'];
		settings.urgentWithinDays = 9;
		settings.urgencyHorizonDays = 30;
		settings.locale = 'ru';
		settings.scoring.priorityWeight = 5;
		settings.scoring.energyDirection = 'preferLow';
		settings.view.showQuadrants = false;
		settings.view.activeTab = 'completed';
		settings.priorities = [{ id: 'custom', score: 3 }];
		settings.energies = [{ id: 'custom', value: 2 }];
		(settings as { schemaVersion: number }).schemaVersion = 7;

		await tab.resetAll();

		expect(settings.schemaVersion).toBe(7);
		expect(DEFAULT_SETTINGS.schemaVersion).toBe(1);
		expect(settings.tasksRoot).toBe(DEFAULT_SETTINGS.tasksRoot);
		expect(settings.defaultFormat).toBe(DEFAULT_SETTINGS.defaultFormat);
		expect(settings.defaultListFile).toBeNull();
		expect(settings.importantPriorities).toEqual(DEFAULT_SETTINGS.importantPriorities);
		expect(settings.urgentWithinDays).toBe(DEFAULT_SETTINGS.urgentWithinDays);
		expect(settings.urgencyHorizonDays).toBe(DEFAULT_SETTINGS.urgencyHorizonDays);
		expect(settings.locale).toBe('auto');
		expect(settings.scoring).toEqual(DEFAULT_SETTINGS.scoring);
		expect(settings.view).toEqual(DEFAULT_SETTINGS.view);
		expect(settings.scoring).not.toBe(DEFAULT_SETTINGS.scoring);
		expect(settings.view).not.toBe(DEFAULT_SETTINGS.view);
		expect(settings.priorities.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		expect(settings.energies.map((e) => e.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		// Глубокая копия: правка после сброса не меняет DEFAULT_SETTINGS.
		settings.priorities[0]!.score = 999;
		settings.scoring.priorityWeight = 9;
		settings.view.activeTab = 'completed';
		expect(DEFAULT_SETTINGS.priorities[0]?.score).toBe(20);
		expect(DEFAULT_SETTINGS.scoring.priorityWeight).toBe(1);
		expect(DEFAULT_SETTINGS.view.activeTab).toBe('active');
		expect(saves).toHaveLength(1);
		expect(saves[0]).toBe(settings);
	});

	it('применяет автоязык, обновляет дашборд и не переписывает задачи', async () => {
		const { app, tab, plugin, saves } = createHarness();
		const refresh = addDashboardLeaf(app);
		const vault = app.vault;
		const modify = vi.spyOn(vault, 'modify');
		const create = vi.spyOn(vault, 'create');
		const createFolder = vi.spyOn(vault, 'createFolder');
		setMockLanguage('ru');
		plugin.settings.locale = 'en';
		plugin.settings.tasksRoot = 'Work';

		await tab.resetAll();

		expect(getLocale()).toBe('ru');
		expect(refresh).toHaveBeenCalledTimes(1);
		expect(saves).toHaveLength(1);
		expect(modify).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
		expect(createFolder).not.toHaveBeenCalled();
	});
});
