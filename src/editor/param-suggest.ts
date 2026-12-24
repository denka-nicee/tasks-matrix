/**
 * Suggests parameter values for list items (FR-16).
 * Triggers after known keys like Priority/Effort/Energy/Status/Quadrant/Subdomain/Type.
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
import { collectDomains } from '../data/domains-ops.js';

export interface ParamSuggestion {
	value: string;
	label: string;
}

// Matches list params ("  - Key: value") and frontmatter ("key: value").
const PARAM_RE = /^(\s*(?:[-*+]\s+)?)([A-Za-z\u0410-\u042f\u0430-\u044f\u0401\u0451][^:]*):\s*(.*)$/;

type ParamKey = 'priority' | 'effort' | 'energy' | 'status' | 'quadrant' | 'subdomain' | 'type' | 'due';

function normalizeKey(key: string): ParamKey | null {
	const text = key.trim().toLowerCase();
	if (text === 'priority' || text === '\u043f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442') return 'priority';
	if (text === 'effort' || text === '\u0442\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b') return 'effort';
	if (text === 'energy' || text === '\u044d\u043d\u0435\u0440\u0433\u0438\u044f') return 'energy';
	if (text === 'status' || text === '\u0441\u0442\u0430\u0442\u0443\u0441') return 'status';
	if (text === 'quadrant' || text === '\u043a\u0432\u0430\u0434\u0440\u0430\u043d\u0442') return 'quadrant';
	if (text === 'subdomain' || text === '\u043f\u043e\u0434\u0434\u043e\u043c\u0435\u043d') return 'subdomain';
	if (text === 'type' || text === '\u0442\u0438\u043f') return 'type';
	if (text === 'due' || text === '\u0441\u0440\u043e\u043a') return 'due';
	return null;
}

function isoDate(offsetDays: number): string {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	d.setDate(d.getDate() + offsetDays);
	const y = d.getFullYear();
	const m = String(d.getMonth() + 1).padStart(2, '0');
	const day = String(d.getDate()).padStart(2, '0');
	return `${y}-${m}-${day}`;
}

export class TaskParamSuggest extends EditorSuggest<ParamSuggestion> {
	private readonly getSettings: () => TaskMatrixSettings;

	constructor(app: App, getSettings: () => TaskMatrixSettings) {
		super(app);
		this.getSettings = getSettings;
	}

	private values(key: ParamKey, file: TFile | null): ParamSuggestion[] {
		const settings = this.getSettings();
		if (key === 'priority') {
			return settings.priorities.map((def) => ({ value: def.id, label: def.label ?? def.id }));
		}
		if (key === 'energy') {
			return settings.energies.map((def) => ({ value: def.id, label: def.label ?? def.id }));
		}
		if (key === 'status') {
			return [
				{ value: 'todo', label: 'todo' },
				{ value: 'doing', label: 'doing' },
				{ value: 'done', label: 'done' },
				{ value: 'canceled', label: 'canceled' },
			];
		}
		if (key === 'quadrant') {
			return [
				{ value: 'q1', label: 'q1' },
				{ value: 'q2', label: 'q2' },
				{ value: 'q3', label: 'q3' },
				{ value: 'q4', label: 'q4' },
			];
		}
		if (key === 'type') {
			return [
				{ value: 'task', label: 'task' },
				{ value: 'list', label: 'list' },
			];
		}
		if (key === 'due') {
			return [
				{ value: isoDate(0), label: `${isoDate(0)} (today)` },
				{ value: isoDate(1), label: `${isoDate(1)} (tomorrow)` },
				{ value: isoDate(7), label: `${isoDate(7)} (+7 days)` },
			];
		}
		if (key === 'subdomain') {
			const domains = collectDomains(this.app, settings);
			const path = file?.path ?? '';
			const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
			const relative = root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
			const domainId = relative.includes('/') ? relative.split('/')[0] : '';
			const domain = domains.find((d) => d.id === domainId) ?? domains[0];
			const subs = domain?.subdomains ?? [];
			const seen = new Set<string>();
			const out: ParamSuggestion[] = [];
			for (const sub of subs) {
				if (seen.has(sub.id)) continue;
				seen.add(sub.id);
				out.push({ value: sub.id, label: sub.label ?? sub.id });
			}
			// also include subdomains from all domains as fallback
			for (const d of domains) {
				for (const sub of d.subdomains) {
					if (seen.has(sub.id)) continue;
					seen.add(sub.id);
					out.push({ value: sub.id, label: `${sub.label ?? sub.id} (${d.id})` });
				}
			}
			return out;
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
		return this.values(key, context.file).filter(
			(item) => query === '' || item.value.toLowerCase().includes(query) || item.label.toLowerCase().includes(query),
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

/** Default param template lines for a new list item (English keys only). */
export function defaultParamLines(_locale: 'ru' | 'en'): string[] {
	return [
		'  - Priority: ',
		'  - Due: ',
		'  - Effort: ',
		'  - Energy: ',
		'  - Description: ',
		'  - Id: ',
	];
}

/** Locale for editor helpers. */
export function currentLocale(): 'ru' | 'en' {
	return getLocale();
}
