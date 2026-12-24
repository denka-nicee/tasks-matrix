/**
 * Declarative plugin settings tab (§6.3, §7.14, FR-21).
 *
 * - `getSettingDefinitions()` describes General, Scoring, Dictionaries and the
 *   Domains page; it performs no vault I/O.
 * - `getControlValue`/`setControlValue` map dotted keys onto
 *   `TaskMatrixSettings` and persist through `saveSettings` (T003), refreshing
 *   open dashboard views (`settings-page.ts`).
 * - Dictionaries are `type: 'list'`; adding opens a modal, editing/deleting
 *   persist immediately; entries auto-sort by weight (§5.14).
 * - Domains are configured by folders and `_domain.md` in the vault; the
 *   settings tab does not create them.
 */

import { Notice, PluginSettingTab } from 'obsidian';
import type {
	App,
	Plugin,
	Setting,
	SettingDefinitionControl,
	SettingDefinitionItem,
	SettingDefinitionList,
	SettingDefinitionRender,
} from 'obsidian';

import type {
	EnergyDef,
	PriorityDef,
	Task,
	TaskMatrixSettings,
} from '../model/types.js';
import { t, type I18nKey } from '../i18n/index.js';
import { openOverlay } from '../ui/overlay.js';
import { openDictionaryEntryModal } from '../ui/dictionary-modal.js';
import { createDiv, createEl, createSpan } from '../view/render.js';
import {
	DEFAULT_ENERGIES,
	DEFAULT_PRIORITIES,
	dictionaryEntryLabel,
	nearestEntry,
	sortDictionaryEntries,
} from './dictionaries.js';
import { DEFAULT_SETTINGS } from '../model/defaults.js';
import { findTasksUsingValue, reassignTasks } from './dictionary-reassign.js';
import {
	persistSettings,
	readSettingValue,
	writeSettingValue,
	type SettingsPlugin,
} from './settings-page.js';

const PREFIX = 'task-matrix';
const SUPPORT_URL = 'https://dalink.to/denka_nicee';

export type DictionaryKind = 'priorities' | 'energies';
export type DictionaryEntry = PriorityDef | EnergyDef;
type DictionaryList = PriorityDef[] | EnergyDef[];

export interface DictionaryPatch {
	/** New label; an empty string clears it. */
	label?: string;
	/** New numeric value: `score` / `hours` / `value` depending on the list. */
	value?: number;
}

function dictionaryHeading(kind: DictionaryKind): string {
	if (kind === 'priorities') return t('card.meta.priority');
	return t('card.meta.energy');
}

function numericLabel(kind: DictionaryKind): string {
	if (kind === 'priorities') return t('settings.dictionary.weight');
	return t('settings.dictionary.value');
}

function numericValueOf(kind: DictionaryKind, entry: DictionaryEntry): number {
	if (kind === 'priorities') return (entry as PriorityDef).score;
	return (entry as EnergyDef).value;
}

function setNumericValue(
	kind: DictionaryKind,
	entry: DictionaryEntry,
	value: number,
): void {
	if (kind === 'priorities') (entry as PriorityDef).score = value;
	else (entry as EnergyDef).value = value;
}

function entryLabel(entry: DictionaryEntry): string {
	return entry.label ?? entry.id;
}

function dictionaryKindOf(kind: DictionaryKind): 'priority' | 'energy' {
	return kind === 'priorities' ? 'priority' : 'energy';
}

export class TaskMatrixSettingTab extends PluginSettingTab {
	private readonly settingsPlugin: SettingsPlugin;

	constructor(app: App, plugin: Plugin) {
		super(app, plugin);
		this.settingsPlugin = plugin as SettingsPlugin;
	}

	private get settings(): TaskMatrixSettings {
		return this.settingsPlugin.settings;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: 'group',
				heading: t('settings.section.general'),
				items: [
					{
						name: t('settings.tasks-root'),
						control: {
							type: 'folder',
							key: 'tasksRoot',
							defaultValue: 'Tasks',
							placeholder: 'Tasks',
						},
					},
					{
						name: t('settings.default-format'),
						control: {
							type: 'dropdown',
							key: 'defaultFormat',
							defaultValue: 'note',
							options: {
								note: t('settings.format.note'),
								list: t('settings.format.list'),
							},
						},
					},
					{
						name: t('settings.default-list-file'),
						control: {
							type: 'file',
							key: 'defaultListFile',
							defaultValue: '',
						},
					},
				],
			},
			{
				type: 'group',
				heading: t('settings.section.scoring'),
				items: [
					this.numberSetting('settings.priority-weight', 'scoring.priorityWeight', 1, 0.1),
					this.numberSetting('settings.urgency-weight', 'scoring.urgencyWeight', 1, 0.1),
					this.numberSetting('settings.urgent-within-days', 'urgentWithinDays', 3, 1),
					this.numberSetting('settings.urgency-horizon-days', 'urgencyHorizonDays', 14, 1),
					this.numberSetting('settings.effort-exponent', 'scoring.effortExponent', 0.25, 0.05),
					{
						name: t('settings.energy-direction'),
						control: {
							type: 'dropdown',
							key: 'scoring.energyDirection',
							defaultValue: 'preferHigh',
							options: {
								preferHigh: t('settings.energy-direction.prefer-high'),
								preferLow: t('settings.energy-direction.prefer-low'),
							},
						},
					},
					{
						name: t('settings.energy-strength'),
						control: {
							type: 'number',
							key: 'scoring.energyStrength',
							defaultValue: 0,
							min: 0,
							max: 1,
							step: 0.05,
						},
					},
				],
			},
			this.dictionaryList('priorities'),
			this.dictionaryResetAction('priorities'),
			this.dictionaryList('energies'),
			this.dictionaryResetAction('energies'),
			{
				type: 'group',
				heading: t('settings.section.reset'),
				items: [this.resetAllAction()],
			},
			{
				type: 'page',
				name: t('settings.section.guide'),
				desc: t('settings.guide.page-desc'),
				items: this.guideRows(),
			},
			{
				type: 'group',
				heading: t('settings.section.support'),
				cls: 'task-matrix-support-group',
				items: [
					{
						name: t('settings.support.name'),
						desc: t('settings.support.desc'),
						render: (setting: Setting) => {
							setting.setClass('task-matrix-support-row');
							setting.addButton((button) => {
								button.setButtonText(t('settings.support.button'));
								button.setCta();
								button.onClick(() => {
									window.open(SUPPORT_URL, '_blank', 'noopener');
								});
							});
						},
					},
				],
			},
		];
	}

	/** Строки справки в настройках: все правила без перехода в другой файл. */
	private guideRows(): Array<{
		name: string;
		desc: string;
		render: (setting: Setting) => void;
	}> {
		const ids = [
			'tasks',
			'domains',
			'quadrants',
			'fields',
			'note',
			'list',
			'scoring',
			'search',
			'order',
			'complete',
			'commands',
			'limits',
		] as const;
		return ids.map((id) => ({
			name: t(`settings.guide.${id}.name` as I18nKey),
			desc: t(`settings.guide.${id}.desc` as I18nKey),
			render: (setting: Setting) => {
				setting.setClass('task-matrix-guide-row');
			},
		}));
	}

	getControlValue(key: string): unknown {
		return readSettingValue(this.settings, key);
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		writeSettingValue(this.settings, key, value);
		// Порядок энергий зависит от направления (§5.14 п. 2).
		if (key === 'scoring.energyDirection') this.sortDictionary('energies');
		await persistSettings(this.settingsPlugin, this.app);
	}

	/**
	 * Appends a dictionary entry and persists. Returns `false` without writing
	 * when the id is empty or already used (duplicate ids are rejected).
	 */
	async addEntry(kind: DictionaryKind, entry: DictionaryEntry): Promise<boolean> {
		const list = this.dictionary(kind) as DictionaryEntry[];
		const id = entry.id.trim();
		if (id === '' || list.some((item) => item.id === id)) return false;
		entry.id = id;
		list.push(entry);
		this.sortDictionary(kind);
		await this.persistDictionary();
		this.update();
		return true;
	}

	/** Updates a dictionary entry's label/numeric value, re-sorts and persists. */
	async updateEntry(
		kind: DictionaryKind,
		index: number,
		patch: DictionaryPatch,
	): Promise<void> {
		const entry = (this.dictionary(kind) as DictionaryEntry[])[index];
		if (entry === undefined) return;
		if (patch.label !== undefined) {
			entry.label = patch.label === '' ? undefined : patch.label;
		}
		if (patch.value !== undefined) {
			setNumericValue(kind, entry, patch.value);
			this.sortDictionary(kind);
			await this.persistDictionary();
			// Вес меняет порядок → перерисовка в отсортированном виде (§5.14 п. 2).
			this.update();
			return;
		}
		// Переименование не меняет порядок: сохраняем без перерисовки, чтобы
		// фокус в поле не терялся (§5.2 п. 6).
		await this.persistDictionary();
	}

	/**
	 * Удаляет запись словаря (§5.2 п. 7, 9): если значение используется в
	 * задачах — диалог переназначения (авто/вручную); последняя запись
	 * очищает поле в задачах без диалога.
	 */
	async deleteEntry(kind: DictionaryKind, index: number): Promise<void> {
		const list = this.dictionary(kind) as DictionaryEntry[];
		const entry = list[index];
		if (entry === undefined) return;
		const dictKind = dictionaryKindOf(kind);
		const affected = await findTasksUsingValue(this.app, this.settings, dictKind, entry.id);
		if (affected.length === 0) {
			list.splice(index, 1);
			await this.persistDictionary();
			this.update();
			return;
		}
		const remaining = list.filter((_, i) => i !== index);
		if (remaining.length === 0) {
			await reassignTasks(this.app, affected, dictKind, '');
			list.splice(index, 1);
			await this.persistDictionary();
			this.update();
			return;
		}
		this.openDeleteDialog(kind, entry, remaining, affected);
	}

	/** Сброс словаря к дефолтным записям; задачи не переписываются (§5.2 п. 8). */
	async resetDictionary(kind: DictionaryKind): Promise<void> {
		const list = this.dictionary(kind) as DictionaryEntry[];
		const defaults = kind === 'priorities' ? DEFAULT_PRIORITIES : DEFAULT_ENERGIES;
		list.length = 0;
		for (const def of defaults) list.push({ ...def });
		this.sortDictionary(kind);
		await this.persistDictionary();
		this.update();
		new Notice(t('settings.dictionary.reset-done', { name: dictionaryHeading(kind) }));
	}

	/**
	 * «Сбросить всё» (§5.14 п. 4): глубокая копия DEFAULT_SETTINGS с
	 * сохранением schemaVersion, автоязык, сохранение и обновление дашборда.
	 */
	async resetAll(): Promise<void> {
		const schemaVersion = this.settings.schemaVersion;
		const defaults = structuredClone(DEFAULT_SETTINGS);
		Object.assign(this.settings, defaults);
		this.settings.schemaVersion = schemaVersion;
		this.sortDictionary('priorities');
		this.sortDictionary('energies');
		await this.persistDictionary();
		this.update();
		new Notice(t('settings.dictionary.reset-all-done'));
	}

	private dictionary(kind: DictionaryKind): DictionaryList {
		if (kind === 'priorities') return this.settings.priorities;
		return this.settings.energies;
	}

	/** Переупорядочивает словарь по весу (§5.14 п. 2): приоритеты/энергии по правилу energyDirection. */
	private sortDictionary(kind: DictionaryKind): void {
		if (kind === 'priorities') {
			this.settings.priorities = sortDictionaryEntries(
				[...this.settings.priorities],
				'preferHigh',
			);
			return;
		}
		const direction = this.settings.scoring.energyDirection;
		this.settings.energies = sortDictionaryEntries(
			[...this.settings.energies],
			direction,
		);
	}

	private async persistDictionary(): Promise<void> {
		await persistSettings(this.settingsPlugin, this.app);
	}

	/** Строка «Сбросить» под списком словаря (§5.2 п. 8). */
	private dictionaryResetAction(kind: DictionaryKind): SettingDefinitionRender {
		return {
			name: `${t('settings.dictionary.reset')}: ${dictionaryHeading(kind)}`,
			desc: t('settings.dictionary.reset-desc'),
			render: (setting: Setting) => {
				setting.setClass(`${PREFIX}-settings-reset-row`);
				setting.controlEl.appendChild(
					this.resetButton(t('settings.dictionary.reset'), () => {
						this.openResetConfirm(
							t('settings.dictionary.reset-confirm-title', {
								name: dictionaryHeading(kind),
							}),
							t('settings.dictionary.reset-confirm-text'),
							t('settings.dictionary.reset'),
							() => {
								void this.resetDictionary(kind);
							},
						);
					}),
				);
			},
		};
	}

	/** Строка «Сбросить всё» (§5.14 п. 4). */
	private resetAllAction(): SettingDefinitionRender {
		return {
			name: t('settings.dictionary.reset-all'),
			desc: t('settings.dictionary.reset-all-desc'),
			render: (setting: Setting) => {
				setting.setClass(`${PREFIX}-settings-reset-row`);
				setting.controlEl.appendChild(
					this.resetButton(t('settings.dictionary.reset-all'), () => {
						this.openResetConfirm(
							t('settings.dictionary.reset-all-confirm-title'),
							t('settings.dictionary.reset-all-confirm-text'),
							t('settings.dictionary.reset-all'),
							() => {
								void this.resetAll();
							},
						);
					}),
				);
			},
		};
	}

	/** Подтверждение сброса: отмена или сброс (UX T040: без мгновенной потери настроек). */
	private openResetConfirm(
		title: string,
		text: string,
		confirmText: string,
		onConfirm: () => void,
	): void {
		const modal = createDiv({ cls: `${PREFIX}-dictionary-reset` });
		modal.appendChild(createEl('h2', { cls: `${PREFIX}-modal-title`, text: title }));
		modal.appendChild(createEl('p', { cls: `${PREFIX}-modal-text`, text }));
		const actions = createDiv({ cls: `${PREFIX}-modal-buttons` });
		const cancel = createEl('button', {
			cls: `${PREFIX}-modal-cancel`,
			attr: { type: 'button' },
			text: t('form.button.cancel'),
		});
		const confirm = createEl('button', {
			cls: `${PREFIX}-modal-submit`,
			attr: { type: 'button' },
			text: confirmText,
		});
		const handle = openOverlay(modal);
		cancel.addEventListener('click', () => handle.close());
		confirm.addEventListener('click', () => {
			handle.close();
			onConfirm();
		});
		actions.appendChild(cancel);
		actions.appendChild(confirm);
		modal.appendChild(actions);
	}

	/** Единая вторичная кнопка сброса для настроек (§5.14 п. 3). */
	private resetButton(text: string, onClick: () => void): HTMLElement {
		const button = createEl('button', {
			cls: `${PREFIX}-settings-reset-button`,
			attr: { type: 'button' },
			text,
		});
		button.addEventListener('click', onClick);
		return button;
	}

	/** Диалог удаления используемой записи: авто/вручную/отмена (§5.2 п. 7). */
	private openDeleteDialog(
		kind: DictionaryKind,
		entry: DictionaryEntry,
		remaining: DictionaryEntry[],
		affected: Task[],
	): void {
		const dictKind = dictionaryKindOf(kind);
		const numeric = numericValueOf(kind, entry);
		const nearest = nearestEntry(remaining, numeric);
		const modal = createDiv({ cls: `${PREFIX}-dictionary-delete` });
		modal.appendChild(
			createEl('h2', {
				cls: `${PREFIX}-modal-title`,
				text: t('settings.dictionary.delete-title', { name: entryLabel(entry) }),
			}),
		);
		modal.appendChild(
			createEl('p', {
				cls: `${PREFIX}-modal-text`,
				text: t('settings.dictionary.delete-usage', { count: String(affected.length) }),
			}),
		);

		const handle = openOverlay(modal);
		const close = (): void => handle.close();

		const finish = async (values: string[]): Promise<void> => {
			for (let i = 0; i < affected.length; i++) {
				const task = affected[i];
				const value = values[i];
				if (task === undefined || value === undefined) continue;
				await reassignTasks(this.app, [task], dictKind, value);
			}
			const list = this.dictionary(kind) as DictionaryEntry[];
			const index = list.findIndex((item) => item.id === entry.id);
			if (index >= 0) list.splice(index, 1);
			await this.persistDictionary();
			this.update();
			close();
		};

		const actions = createDiv({ cls: `${PREFIX}-modal-buttons` });
		const cancel = createEl('button', {
			cls: `${PREFIX}-modal-cancel`,
			attr: { type: 'button' },
			text: t('form.button.cancel'),
		});
		const auto = createEl('button', {
			cls: `${PREFIX}-modal-auto`,
			attr: { type: 'button' },
			text: t('settings.dictionary.reassign-auto'),
		});
		const manual = createEl('button', {
			cls: `${PREFIX}-modal-manual`,
			attr: { type: 'button' },
			text: t('settings.dictionary.reassign-manual'),
		});
		cancel.addEventListener('click', close);
		auto.addEventListener('click', () => {
			if (nearest === undefined) return;
			void finish(affected.map(() => nearest.id));
		});
		manual.addEventListener('click', () => {
			actions.remove();
			const list = createDiv({ cls: `${PREFIX}-dictionary-reassign-list` });
			const selects: HTMLSelectElement[] = [];
			for (const task of affected) {
				const row = createDiv({ cls: `${PREFIX}-dictionary-reassign-row` });
				row.appendChild(
					createSpan({
						cls: `${PREFIX}-dictionary-reassign-task`,
						text: task.displayTitle,
					}),
				);
				const select = createEl('select', {
					cls: `${PREFIX}-dictionary-reassign-select`,
				}) as HTMLSelectElement;
				for (const item of remaining) {
					select.appendChild(
						createEl('option', {
							attr: { value: item.id },
							text: entryLabel(item),
						}) as HTMLOptionElement,
					);
				}
				select.value = nearest?.id ?? remaining[0]?.id ?? '';
				selects.push(select);
				row.appendChild(select);
				list.appendChild(row);
			}
			modal.appendChild(list);
			const confirm = createDiv({ cls: `${PREFIX}-modal-buttons` });
			const back = createEl('button', {
				cls: `${PREFIX}-modal-cancel`,
				attr: { type: 'button' },
				text: t('form.button.cancel'),
			});
			const apply = createEl('button', {
				cls: `${PREFIX}-modal-submit`,
				attr: { type: 'button' },
				text: t('settings.dictionary.reassign-confirm'),
			});
			back.addEventListener('click', close);
			apply.addEventListener('click', () => {
				void finish(selects.map((select) => select.value));
			});
			confirm.appendChild(back);
			confirm.appendChild(apply);
			modal.appendChild(confirm);
		});
		actions.appendChild(cancel);
		actions.appendChild(auto);
		actions.appendChild(manual);
		modal.appendChild(actions);
	}

	private numberSetting(
		labelKey:
			| 'settings.priority-weight'
			| 'settings.urgency-weight'
			| 'settings.urgent-within-days'
			| 'settings.urgency-horizon-days'
			| 'settings.effort-exponent',
		key: string,
		defaultValue: number,
		step: number,
	): SettingDefinitionControl {
		return {
			name: t(labelKey),
			control: {
				type: 'number',
				key,
				defaultValue,
				min: 0,
				step,
			},
		};
	}

	private dictionaryList(kind: DictionaryKind): SettingDefinitionList {
		// Порядок автоматический по весу (§5.14 п. 2); пересчёт при каждой сборке.
		this.sortDictionary(kind);
		const entries = this.dictionary(kind) as DictionaryEntry[];
		const items: SettingDefinitionRender[] = entries.map((entry, index) =>
			this.dictionaryRow(kind, entry, index),
		);

		return {
			type: 'list',
			heading: dictionaryHeading(kind),
			emptyState: '—',
			items,
			onDelete: (index) => {
				void this.deleteEntry(kind, index);
			},
			addItem: {
				name: `${t('panel.button.add')} ${dictionaryHeading(kind)}`,
				action: () => {
					openDictionaryEntryModal({
						kind: dictionaryKindOf(kind),
						existing: entries,
						onSubmit: (entry) => {
							void this.addEntry(kind, entry).then((added) => {
								if (!added) new Notice(t('notice.error'));
							});
						},
					});
				},
			},
		};
	}

	private dictionaryRow(
		kind: DictionaryKind,
		entry: DictionaryEntry,
		index: number,
	): SettingDefinitionRender {
		const numeric = numericValueOf(kind, entry);
		// Дефолтные записи показывают локализованное имя, а не пустое поле (UX T040).
		const displayName = entry.label ?? dictionaryEntryLabel(dictionaryKindOf(kind), entry);
		return {
			name: displayName,
			render: (setting: Setting) => {
				// Компактная строка из двух полей без левой подписи/сводки (§5.14 п. 1).
				setting.setClass(`${PREFIX}-dictionary-row`);
				setting.addText((text) => {
					text.setValue(displayName);
					text.setPlaceholder(t('settings.dictionary.label'));
					text.inputEl.setAttribute('aria-label', t('settings.dictionary.label'));
					text.onChange((value) => {
						void this.updateEntry(kind, index, { label: value.trim() });
					});
				});
				const label = createSpan({
					cls: `${PREFIX}-dictionary-weight-label`,
					text: numericLabel(kind),
				});
				setting.controlEl.appendChild(label);
				setting.addText((text) => {
					text.setValue(String(numeric));
					text.inputEl.type = 'number';
					text.inputEl.step = kind === 'energies' ? '0.05' : 'any';
					text.inputEl.setAttribute('aria-label', numericLabel(kind));
					// Вес применяется по commit/blur: onChange на каждый символ
					// перерисовывал вкладку и терял фокус (T040 tester D1, §5.2 п. 6).
					text.inputEl.addEventListener('change', () => {
						const parsed = Number(text.inputEl.value);
						if (Number.isFinite(parsed)) {
							void this.updateEntry(kind, index, { value: parsed });
						}
					});
				});
			},
		};
	}
}
