/**
 * Словари настроек: добавление значений «на месте» (§7.10, FR-16).
 *
 * Новые записи получают нейтральные значения (score 0, hours 1, value 0.5),
 * чтобы сразу участвовать в форме и настройках; пользователь правит их в
 * вкладке настроек.
 */

import type { TaskMatrixSettings } from '../model/types.js';

export type DictionaryKind = 'priority' | 'effort' | 'energy';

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
	if (kind === 'effort') {
		if (!settings.efforts.some((def) => def.id === value)) {
			settings.efforts.push({ id: value, hours: 1, label: value });
		}
		return;
	}
	if (!settings.energies.some((def) => def.id === value)) {
		settings.energies.push({ id: value, value: 0.5, label: value });
	}
}
