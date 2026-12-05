/**
 * Подсказки значений параметров пункта списка (§7.10, FR-16).
 *
 * Когда курсор стоит после `Priority:`, `Effort:`, `Energy:` (или русских
 * алиасов), Obsidian предлагает допустимые значения из настроек. Выбор
 * заменяет значение в строке, не трогая остальной файл.
 */

import {
	EditorSuggest,
	type App,
	type Editor,
	type EditorPosition,
	type EditorSuggestContext,
	type EditorSuggestTriggerInfo,
	type TFile,
} from 'obsidian';

import type { TaskMatrixSettings } from '../model/types.js';
import { getLocale } from '../i18n/index.js';

export interface ParamSuggestion {
	value: string;
	label: string;
}

const PARAM_RE = /^(\s*[-*+]\s+)([^:]+):\s*(.*)$/;

function normalizeKey(key: string): 'priority' | 'effort' | 'energy' | null {
	const text = key.trim().toLowerCase();
	if (text === 'priority' || text === '\u043f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442') {
		return 'priority';
	}
	if (text === 'effort' || text === '\u0442\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b') {
		return 'effort';
	}
	if (text === 'energy' || text === '\u044d\u043d\u0435\u0440\u0433\u0438\u044f') {
		return 'energy';
	}
	return null;
}

export class TaskParamSuggest extends EditorSuggest<ParamSuggestion> {
	private readonly getSettings: () => TaskMatrixSettings;

	constructor(app: App, getSettings: () => TaskMatrixSettings) {
		super(app);
		this.getSettings = getSettings;
	}

	private values(key: 'priority' | 'effort' | 'energy'): ParamSuggestion[] {
		const settings = this.getSettings();
		if (key === 'priority') {
			return settings.priorities.map((def) => ({
				value: def.id,
				label: def.label ?? def.id,
			}));
		}
		if (key === 'energy') {
			return settings.energies.map((def) => ({
				value: def.id,
				label: def.label ?? def.id,
			}));
		}
		return ['15m', '30m', '1h', '2h', '4h'].map((value) => ({ value, label: value }));
	}

	onTrigger(
		cursor: EditorPosition,
		editor: Editor,
		_file: TFile | null,
	): EditorSuggestTriggerInfo | null {
		const line = editor.getLine(cursor.line);
		const match = PARAM_RE.exec(line);
		if (match === null) return null;
		const key = normalizeKey(match[2] ?? '');
		if (key === null) return null;
		const valueStart = (match[1]?.length ?? 0) + (match[2]?.length ?? 0) + 2;
		if (cursor.ch < valueStart) return null;
		return {
			start: { line: cursor.line, ch: valueStart },
			end: cursor,
			query: match[3] ?? '',
		};
	}

	getSuggestions(context: EditorSuggestContext): ParamSuggestion[] {
		const line = context.editor.getLine(context.start.line);
		const match = PARAM_RE.exec(line);
		const key = match ? normalizeKey(match[2] ?? '') : null;
		if (key === null) return [];
		const query = context.query.trim().toLowerCase();
		return this.values(key).filter(
			(item) =>
				query === '' ||
				item.value.toLowerCase().includes(query) ||
				item.label.toLowerCase().includes(query),
		);
	}

	renderSuggestion(item: ParamSuggestion, el: HTMLElement): void {
		el.setText(item.label === item.value ? item.value : `${item.label} (${item.value})`);
	}

	selectSuggestion(item: ParamSuggestion): void {
		const context = this.context;
		if (context === null) return;
		const lineNo = context.start.line;
		const line = context.editor.getLine(lineNo);
		const match = PARAM_RE.exec(line);
		if (match === null) return;
		const nextLine = `${match[1] ?? ''}${match[2] ?? ''}: ${item.value}`;
		context.editor.setLine(lineNo, nextLine);
		context.editor.setCursor({ line: lineNo, ch: nextLine.length });
		this.close();
	}
}

/** Значения по умолчанию для команды вставки пункта. */
export function defaultParamLines(locale: 'ru' | 'en'): string[] {
	const ru = locale === 'ru';
	return [
		ru ? '  - \u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442: ' : '  - Priority: ',
		ru ? '  - \u0421\u0440\u043e\u043a: ' : '  - Due: ',
		ru ? '  - \u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b: ' : '  - Effort: ',
		ru ? '  - \u042d\u043d\u0435\u0440\u0433\u0438\u044f: ' : '  - Energy: ',
	];
}

/** Локаль интерфейса для шаблонов команд. */
export function currentLocale(): 'ru' | 'en' {
	return getLocale();
}
