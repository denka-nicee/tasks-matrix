/**
 * Declarative plugin settings tab (§6.3, §7.14, FR-21).
 *
 * - `getSettingDefinitions()` describes General, Scoring, Dictionaries and the
 *   Domains page; it performs no vault I/O.
 * - `getControlValue`/`setControlValue` map dotted keys onto
 *   `TaskMatrixSettings` and persist through `saveSettings` (T003), refreshing
 *   open dashboard views (`settings-page.ts`).
 * - Dictionaries are `type: 'list'`; adding opens a modal, editing/deleting/
 *   reordering persist immediately.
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
	TaskMatrixSettings,
} from '../model/types.js';
import { t } from '../i18n/index.js';
import { openOverlay } from '../ui/overlay.js';
import { createDiv, createEl } from '../view/render.js';
import {
	persistSettings,
	readSettingValue,
	writeSettingValue,
	type SettingsPlugin,
} from './settings-page.js';

const PREFIX = 'task-matrix';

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
	if (kind === 'priorities') return t('settings.dictionary.score');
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

function buildEntry(
	kind: DictionaryKind,
	id: string,
	value: number,
	label?: string,
): DictionaryEntry {
	if (kind === 'priorities') return { id, score: value, label };
	return { id, value, label };
}

/**
 * Modal form for adding a dictionary entry: `id`, numeric value
 * (`score`/`hours`/`value`) and an optional label.
 *
 * Rendered through `openOverlay` (T024, §3 P1-1): the dialog is created in
 * the **active** document (the settings popout window), not in the main
 * window's `document.body`, and gets focus trapping/Escape/focus return
 * from the shared overlay (T023). Each label is bound to its field via
 * `for`/`id` (§4 P2-7), so clicking the label focuses the field.
 */
function openDictionaryEntryModal(
	kind: DictionaryKind,
	onSubmit: (entry: DictionaryEntry) => void,
): void {
	const modal = createDiv({ cls: `${PREFIX}-dictionary-modal` });
	modal.appendChild(
		createEl('h2', { cls: `${PREFIX}-modal-title`, text: dictionaryHeading(kind) }),
	);

	const field = (label: string, type: string, key: string): HTMLInputElement => {
		const inputId = `${PREFIX}-dictionary-${kind}-${key}`;
		const wrap = createDiv({ cls: `${PREFIX}-modal-field` });
		wrap.appendChild(
			createEl('label', {
				cls: `${PREFIX}-modal-label`,
				text: label,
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

	const idInput = field('id', 'text', 'id');
	const valueInput = field(numericLabel(kind), 'number', 'value');
	const labelInput = field('label', 'text', 'label');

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
		const id = idInput.value.trim();
		const numeric = Number(valueInput.value);
		if (!id) {
			error.textContent = t('form.error.emptyTitle');
			idInput.focus();
			return;
		}
		if (!Number.isFinite(numeric)) {
			error.textContent = t('notice.error');
			valueInput.focus();
			return;
		}
		onSubmit(buildEntry(kind, id, numeric, labelInput.value.trim() || undefined));
		close();
	});

	handle = openOverlay(modal);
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
						name: t('settings.locale'),
						control: {
							type: 'dropdown',
							key: 'locale',
							defaultValue: 'auto',
							options: {
								auto: t('settings.locale.auto'),
								en: t('settings.locale.en'),
								ru: t('settings.locale.ru'),
							},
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
			this.dictionaryList('energies'),
		];
	}

	getControlValue(key: string): unknown {
		return readSettingValue(this.settings, key);
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		writeSettingValue(this.settings, key, value);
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
		await this.persistDictionary();
		this.update();
		return true;
	}

	/** Updates a dictionary entry's label/numeric value and persists. */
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
		if (patch.value !== undefined) setNumericValue(kind, entry, patch.value);
		// Inline edits persist without re-rendering: rebuilding the list on every
		// keystroke would drop focus from the active input.
		await this.persistDictionary();
	}

	/** Removes a dictionary entry and persists. */
	async deleteEntry(kind: DictionaryKind, index: number): Promise<void> {
		const list = this.dictionary(kind) as DictionaryEntry[];
		if (index < 0 || index >= list.length) return;
		list.splice(index, 1);
		await this.persistDictionary();
		this.update();
	}

	/** Moves a dictionary entry and persists. */
	async reorderEntry(
		kind: DictionaryKind,
		oldIndex: number,
		newIndex: number,
	): Promise<void> {
		const list = this.dictionary(kind) as DictionaryEntry[];
		if (
			oldIndex < 0 ||
			oldIndex >= list.length ||
			newIndex < 0 ||
			newIndex >= list.length ||
			oldIndex === newIndex
		) {
			return;
		}
		const [moved] = list.splice(oldIndex, 1);
		if (moved === undefined) return;
		list.splice(newIndex, 0, moved);
		await this.persistDictionary();
		this.update();
	}

	private dictionary(kind: DictionaryKind): DictionaryList {
		if (kind === 'priorities') return this.settings.priorities;
		return this.settings.energies;
	}

	private async persistDictionary(): Promise<void> {
		await persistSettings(this.settingsPlugin, this.app);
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
			onReorder: (oldIndex, newIndex) => {
				void this.reorderEntry(kind, oldIndex, newIndex);
			},
			addItem: {
				name: `${t('panel.button.add')} ${dictionaryHeading(kind)}`,
				action: () => {
					openDictionaryEntryModal(kind, (entry) => {
						void this.addEntry(kind, entry).then((added) => {
							if (!added) new Notice(t('notice.error'));
						});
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
		return {
			name: entry.label ?? entry.id,
			desc: `${numericLabel(kind)}: ${numeric}`,
			render: (setting: Setting) => {
				setting.addText((text) => {
					text.setValue(entry.label ?? '');
					text.setPlaceholder(t('settings.dictionary.label'));
					text.onChange((value) => {
						void this.updateEntry(kind, index, { label: value.trim() });
					});
				});
				setting.addText((text) => {
					text.setValue(String(numeric));
					text.inputEl.type = 'number';
					text.onChange((value) => {
						const parsed = Number(value);
						if (Number.isFinite(parsed)) {
							void this.updateEntry(kind, index, { value: parsed });
						}
					});
				});
			},
		};
	}
}
