/**
 * Словари настроек: дефолты, создание записей, ближайший по весу (§4.2, FR-02).
 *
 * Трудозатраты больше не словарь: это свободный ввод минут/часов.
 */

import type { EnergyDef, PriorityDef, TaskMatrixSettings } from '../model/types.js';

export type DictionaryKind = 'priority' | 'energy';

export const DEFAULT_PRIORITIES: ReadonlyArray<PriorityDef> = [
	{ id: 'high', score: 20 },
	{ id: 'medium', score: 12 },
	{ id: 'low', score: 5 },
];

export const DEFAULT_ENERGIES: ReadonlyArray<EnergyDef> = [
	{ id: 'low', value: 0 },
	{ id: 'medium', value: 0.5 },
	{ id: 'high', value: 1 },
];

const TRANSLIT: Record<string, string> = {
	'\u0430': 'a',
	'\u0431': 'b',
	'\u0432': 'v',
	'\u0433': 'g',
	'\u0434': 'd',
	'\u0435': 'e',
	'\u0451': 'e',
	'\u0436': 'zh',
	'\u0437': 'z',
	'\u0438': 'i',
	'\u0439': 'y',
	'\u043a': 'k',
	'\u043b': 'l',
	'\u043c': 'm',
	'\u043d': 'n',
	'\u043e': 'o',
	'\u043f': 'p',
	'\u0440': 'r',
	'\u0441': 's',
	'\u0442': 't',
	'\u0443': 'u',
	'\u0444': 'f',
	'\u0445': 'kh',
	'\u0446': 'ts',
	'\u0447': 'ch',
	'\u0448': 'sh',
	'\u0449': 'shch',
	'\u044a': '',
	'\u044b': 'y',
	'\u044c': '',
	'\u044d': 'e',
	'\u044e': 'yu',
	'\u044f': 'ya',
};

function slugifyLabel(label: string): string {
	let slug = '';
	for (const char of label.toLowerCase()) {
		if ((char >= 'a' && char <= 'z') || (char >= '0' && char <= '9')) {
			slug += char;
			continue;
		}
		slug += TRANSLIT[char] ?? '-';
	}
	return slug.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Создаёт запись словаря: `id` генерируется из `label` и уникален среди `existing`.
 * Пустой слаг даёт `p-<n>` / `e-<n>`; коллизия — суффикс `-2`, `-3`, …
 */
export function createDictionaryEntry(
	kind: 'priority' | 'energy',
	label: string,
	value: number,
	existing: ReadonlyArray<{ id: string; label?: string }>,
): { id: string; label: string; score?: number; value?: number } {
	const ids = new Set(existing.map((entry) => entry.id));
	const prefix = kind === 'priority' ? 'p' : 'e';
	const slug = slugifyLabel(label);
	let id: string;
	if (slug === '') {
		let n = 1;
		while (ids.has(`${prefix}-${n}`)) n += 1;
		id = `${prefix}-${n}`;
	} else {
		id = slug;
		let suffix = 2;
		while (ids.has(id)) {
			id = `${slug}-${suffix}`;
			suffix += 1;
		}
	}
	if (kind === 'priority') return { id, label, score: value };
	return { id, label, value };
}

/**
 * Ближайшая по весу запись словаря: минимальное `|вес − numeric|`,
 * при равенстве — запись с большим весом.
 */
export function nearestEntry<T extends { score?: number; value?: number }>(
	entries: readonly T[],
	numeric: number,
): T | undefined {
	let best: T | undefined;
	let bestWeight = 0;
	let bestDiff = Number.POSITIVE_INFINITY;
	for (const entry of entries) {
		const weight =
			typeof entry.score === 'number'
				? entry.score
				: typeof entry.value === 'number'
					? entry.value
					: 0;
		if (!Number.isFinite(weight)) continue;
		const diff = Math.abs(weight - numeric);
		if (diff < bestDiff || (diff === bestDiff && weight > bestWeight)) {
			best = entry;
			bestWeight = weight;
			bestDiff = diff;
		}
	}
	return best;
}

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
