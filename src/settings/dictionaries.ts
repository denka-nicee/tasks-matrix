/**
 * Словари настроек: добавление значений «на месте» (§7.10, FR-16).
 *
 * Трудозатраты больше не словарь: это свободный ввод минут/часов.
 */

import type { TaskMatrixSettings } from '../model/types.js';

export type DictionaryKind = 'priority' | 'energy';

export function addDictionaryEntry(
	settings: TaskMatrixSettings,
	kind: DictionaryKind,
	value: string,
): void {
	if (kind === 'priority') {
		if (!settings.priorities.some((def) => def.id === value)) {
			settings.priorities.push({ id: value, score: 0, label: value });
		}
		return;
	}
	if (!settings.energies.some((def) => def.id === value)) {
		settings.energies.push({ id: value, value: 0.5, label: value });
	}
}
