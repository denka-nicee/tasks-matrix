import { describe, expect, it } from 'vitest';

import {
	createDictionaryEntry,
	DEFAULT_ENERGIES,
	DEFAULT_PRIORITIES,
	nearestEntry,
	sortDictionaryEntries,
} from '../src/settings/dictionaries.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import type { EnergyDef, PriorityDef } from '../src/model/types.js';

describe('словари — дефолты (§4.2)', () => {
	it('DEFAULT_PRIORITIES: high 20, medium 12, low 5', () => {
		expect(DEFAULT_PRIORITIES).toEqual([
			{ id: 'high', score: 20 },
			{ id: 'medium', score: 12 },
			{ id: 'low', score: 5 },
		]);
		expect(DEFAULT_SETTINGS.priorities).toEqual(DEFAULT_PRIORITIES);
	});

	it('DEFAULT_ENERGIES: low 0, medium 0.5, high 1', () => {
		expect(DEFAULT_ENERGIES).toEqual([
			{ id: 'low', value: 0 },
			{ id: 'medium', value: 0.5 },
			{ id: 'high', value: 1 },
		]);
		expect(DEFAULT_SETTINGS.energies).toEqual(DEFAULT_ENERGIES);
	});
});

describe('createDictionaryEntry (§4.2)', () => {
	const priorities: PriorityDef[] = [{ id: 'high', score: 20 }];

	it('генерирует id из латинского label в нижнем регистре', () => {
		expect(createDictionaryEntry('priority', 'Critical', 30, priorities)).toEqual({
			id: 'critical',
			label: 'Critical',
			score: 30,
		});
	});

	it('транслитерирует кириллицу', () => {
		expect(createDictionaryEntry('priority', 'Высокий', 15, [])).toEqual({
			id: 'vysokiy',
			label: 'Высокий',
			score: 15,
		});
		expect(createDictionaryEntry('energy', 'Средняя энергия', 0.7, [])).toEqual({
			id: 'srednyaya-energiya',
			label: 'Средняя энергия',
			value: 0.7,
		});
	});

	it('не-буквы и не-цифры заменяются на дефис, пробелы и края сжимаются', () => {
		expect(createDictionaryEntry('priority', '  Very  Important! ', 1, []).id).toBe(
			'very-important',
		);
	});

	it('пустой слаг даёт p-<n> / e-<n> с учётом занятых', () => {
		expect(createDictionaryEntry('priority', '!!!', 1, []).id).toBe('p-1');
		expect(
			createDictionaryEntry('priority', '???', 1, [{ id: 'p-1' }]).id,
		).toBe('p-2');
		expect(createDictionaryEntry('energy', '   ', 0.2, []).id).toBe('e-1');
		expect(
			createDictionaryEntry('energy', '', 0.2, [{ id: 'e-1' }, { id: 'e-2' }]).id,
		).toBe('e-3');
	});

	it('коллизия по id получает суффикс -2, -3', () => {
		expect(createDictionaryEntry('priority', 'Critical', 10, [{ id: 'critical' }]).id).toBe(
			'critical-2',
		);
		expect(
			createDictionaryEntry('priority', 'Critical', 10, [
				{ id: 'critical' },
				{ id: 'critical-2' },
			]).id,
		).toBe('critical-3');
	});

	it('label сохраняется как передан', () => {
		const entry = createDictionaryEntry('energy', 'Мой  уровень', 0.3, []);
		expect(entry.label).toBe('Мой  уровень');
		expect(entry.value).toBe(0.3);
	});
});

describe('nearestEntry (§4.2)', () => {
	const priorities: PriorityDef[] = [
		{ id: 'high', score: 20 },
		{ id: 'medium', score: 12 },
		{ id: 'low', score: 5 },
	];

	it('выбирает запись с минимальной разницей веса', () => {
		expect(nearestEntry(priorities, 14)?.id).toBe('medium');
		expect(nearestEntry(priorities, 8)?.id).toBe('low');
		expect(nearestEntry(priorities, 100)?.id).toBe('high');
	});

	it('при равенстве — запись с большим весом', () => {
		// |20-16| = 4 и |12-16| = 4 → high
		expect(nearestEntry(priorities, 16)?.id).toBe('high');
		const energies: EnergyDef[] = [
			{ id: 'low', value: 0 },
			{ id: 'medium', value: 0.5 },
			{ id: 'high', value: 1 },
		];
		expect(nearestEntry(energies, 0.75)?.id).toBe('high');
	});

	it('работает с score и value; пустой список → undefined', () => {
		expect(nearestEntry([{ value: 2 }, { value: 4 }], 3.2)?.value).toBe(4);
		expect(nearestEntry([], 10)).toBeUndefined();
	});
});

describe('sortDictionaryEntries (§5.14 п. 2)', () => {
	it('приоритеты по score убыв., равные — по id', () => {
		const sorted = sortDictionaryEntries(
			[
				{ id: 'low', score: 5 },
				{ id: 'z', score: 10 },
				{ id: 'a', score: 10 },
			],
			'preferHigh',
		);
		expect(sorted.map((entry) => entry.id)).toEqual(['a', 'z', 'low']);
	});

	it('энергии: preferHigh — убыв., preferLow — возр.', () => {
		const energies: EnergyDef[] = [
			{ id: 'mid', value: 0.5 },
			{ id: 'high', value: 1 },
			{ id: 'low', value: 0 },
		];
		expect(sortDictionaryEntries(energies, 'preferHigh').map((entry) => entry.id)).toEqual([
			'high',
			'mid',
			'low',
		]);
		expect(sortDictionaryEntries(energies, 'preferLow').map((entry) => entry.id)).toEqual([
			'low',
			'mid',
			'high',
		]);
	});

	it('не мутирует исходный массив', () => {
		const input: PriorityDef[] = [
			{ id: 'low', score: 1 },
			{ id: 'high', score: 2 },
		];
		sortDictionaryEntries(input, 'preferHigh');
		expect(input.map((entry) => entry.id)).toEqual(['low', 'high']);
	});
});
