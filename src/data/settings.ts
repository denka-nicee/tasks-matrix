import type { Plugin } from 'obsidian';
import type { TaskMatrixSettings } from '../model/types.js';
import { DEFAULT_SETTINGS } from '../model/defaults.js';

const SCHEMA_VERSION = 1;

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepClone(value: unknown): unknown {
	if (isPlainObject(value)) {
		const cloned: Record<string, unknown> = {};
		for (const [key, child] of Object.entries(value)) {
			cloned[key] = deepClone(child);
		}
		return cloned;
	}
	if (Array.isArray(value)) {
		return value.map((child) => deepClone(child));
	}
	return value;
}

/**
 * Рекурсивно сливает пользовательские настройки с дефолтами (§6.3):
 * - неизвестные поля отбрасываются (не ломают загрузку);
 * - отсутствующие поля дописываются из дефолтов (миграция);
 * - вложенные объекты (`scoring`, `view`) сливаются по ключам;
 * - массивы заменяются целиком.
 * schemaVersion на этом уровне не проставляется — только в mergeWithDefaults.
 */
function mergeObjects(
	user: unknown,
	defaults: Record<string, unknown>,
): Record<string, unknown> {
	const merged: Record<string, unknown> = {};
	for (const [key, defaultValue] of Object.entries(defaults)) {
		const userValue = isPlainObject(user) ? user[key] : undefined;
		if (userValue === undefined) {
			merged[key] = deepClone(defaultValue);
		} else if (isPlainObject(defaultValue) && isPlainObject(userValue)) {
			merged[key] = mergeObjects(userValue, defaultValue);
		} else {
			merged[key] = userValue;
		}
	}
	return merged;
}

/**
 * Сливает сохранённые настройки с дефолтами (§6.3) и принудительно ставит
 * текущий schemaVersion. дефолтный объект не мутирует.
 */
function mergeWithDefaults(user: unknown, defaults: TaskMatrixSettings): TaskMatrixSettings {
	return {
		...mergeObjects(user, defaults as unknown as Record<string, unknown>),
		schemaVersion: SCHEMA_VERSION,
	} as unknown as TaskMatrixSettings;
}

/**
 * Загружает настройки плагина через `loadData()`, дополняет дефолтами и
 * мигрирует отсутствующие/старые поля.
 */
export async function loadSettings(plugin: Plugin): Promise<TaskMatrixSettings> {
	const raw: unknown = await plugin.loadData();
	return mergeWithDefaults(raw, DEFAULT_SETTINGS);
}

/** Сохраняет настройки плагина через `saveData()`. */
export async function saveSettings(plugin: Plugin, settings: TaskMatrixSettings): Promise<void> {
	await plugin.saveData(settings);
}
