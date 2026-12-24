/**
 * Persistence and view-refresh helpers for the settings tab (§6.3, §7.14, FR-21).
 *
 * Keeps the declarative tab free of I/O concerns:
 * - `readSettingValue`/`writeSettingValue` map dotted control keys
 *   (`scoring.priorityWeight`) onto `TaskMatrixSettings`;
 * - `persistSettings` re-applies the locale, saves through `saveSettings`
 *   (T003) and refreshes every open dashboard view.
 */

import type { App, Plugin } from 'obsidian';
import { getLanguage } from 'obsidian';

import type { TaskMatrixSettings } from '../model/types.js';
import { saveSettings } from '../data/settings.js';
import { resolveLocale, setLocale } from '../i18n/index.js';

/** View type of the dashboard (`TaskMatrixView.getViewType`, §6.5). */
const DASHBOARD_VIEW_TYPE = 'task-matrix-view';

/** Plugin shape the settings tab relies on. */
export type SettingsPlugin = Plugin & { settings: TaskMatrixSettings };

function pathParts(key: string): string[] {
	return key.split('.').filter((part) => part !== '');
}

/**
 * Reads a (possibly dotted) settings key. Missing paths yield `undefined`.
 */
export function readSettingValue(
	settings: TaskMatrixSettings,
	key: string,
): unknown {
	let current: unknown = settings;
	for (const part of pathParts(key)) {
		if (typeof current !== 'object' || current === null) return undefined;
		current = (current as Record<string, unknown>)[part];
	}
	return current;
}

/**
 * Writes a (possibly dotted) settings key. Creates missing intermediate
 * objects. An empty file path is stored as `null` (`defaultListFile`).
 */
export function writeSettingValue(
	settings: TaskMatrixSettings,
	key: string,
	value: unknown,
): void {
	const parts = pathParts(key);
	const last = parts[parts.length - 1];
	if (last === undefined) return;

	let current = settings as unknown as Record<string, unknown>;
	for (const part of parts.slice(0, -1)) {
		const next = current[part];
		if (typeof next !== 'object' || next === null || Array.isArray(next)) {
			current[part] = {};
		}
		current = current[part] as Record<string, unknown>;
	}

	current[last] =
		key === 'defaultListFile' && (value === '' || value === undefined)
			? null
			: value;
}

/** Re-applies the locale from Obsidian `getLanguage()` (§5.14 п. 5). */
export function applyLocale(_settings: TaskMatrixSettings): void {
	// `settings.locale` is kept for back-compat only; the UI language always
	// follows Obsidian's `getLanguage()` (§5.14 п. 5).
	setLocale(resolveLocale(() => detectedLanguage()));
}

/** Язык интерфейса по Obsidian: `getLanguage()`, fallback `navigator.language`. */
export function detectedLanguage(): string {
	const obsidianLanguage = getLanguage();
	if (obsidianLanguage) return obsidianLanguage;
	return typeof navigator !== 'undefined' && navigator.language
		? navigator.language
		: 'en';
}

/**
 * Refreshes every open dashboard view. Detects the view by its type to avoid a
 * hard dependency on `TaskMatrixView`; silently no-ops when the workspace lacks
 * `iterateAllLeaves` (tests/minimal mocks).
 */
export function refreshDashboard(app: App): void {
	const workspace = app.workspace as unknown as {
		iterateAllLeaves?: (callback: (leaf: unknown) => void) => void;
	};
	if (typeof workspace.iterateAllLeaves !== 'function') return;

	workspace.iterateAllLeaves((leaf) => {
		const view = (
			leaf as {
				view?: { getViewType?: () => string; refresh?: () => void };
			}
		).view;
		if (
			view !== undefined &&
			typeof view.getViewType === 'function' &&
			view.getViewType() === DASHBOARD_VIEW_TYPE &&
			typeof view.refresh === 'function'
		) {
			view.refresh();
		}
	});
}

/**
 * Persists the current settings through `saveSettings` and refreshes open
 * dashboard views. Locale is applied before saving so labels update (§7.11).
 */
export async function persistSettings(
	plugin: SettingsPlugin,
	app: App,
): Promise<void> {
	applyLocale(plugin.settings);
	await saveSettings(plugin, plugin.settings);
	refreshDashboard(app);
}
