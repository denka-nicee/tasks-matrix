import { describe, expect, it } from 'vitest';
import type { Plugin } from 'obsidian';
import { loadSettings, saveSettings } from '../../src/data/settings.js';
import { DEFAULT_SETTINGS } from '../../src/model/defaults.js';
import type { TaskMatrixSettings } from '../../src/model/types.js';

function stubPlugin(stored: unknown): { plugin: Plugin; lastSaved: () => unknown } {
	let data = stored;
	const plugin: Plugin = {
		loadData: async () => data,
		saveData: async (next: unknown) => {
			data = next;
		},
	} as unknown as Plugin;
	return { plugin, lastSaved: () => data };
}

describe('settings — loadDefaults (§6.3)', () => {
	it('дефолты при пустых данных', async () => {
		const { plugin } = stubPlugin(undefined);
		const settings = await loadSettings(plugin);
		expect(settings).toEqual(DEFAULT_SETTINGS);
		expect(settings.schemaVersion).toBe(1);
	});

	it('null-данные тоже дают дефолты', async () => {
		const { plugin } = stubPlugin(null);
		expect(await loadSettings(plugin)).toEqual(DEFAULT_SETTINGS);
	});

	it('необъектные данные не ломают загрузку', async () => {
		const { plugin } = stubPlugin('broken');
		expect(await loadSettings(plugin)).toEqual(DEFAULT_SETTINGS);
	});
});

describe('settings — partial merge (§6.3)', () => {
	it('частичный объект дополняется дефолтами', async () => {
		const { plugin } = stubPlugin({
			tasksRoot: 'My Tasks',
			urgentWithinDays: 7,
			view: { showQuadrants: false },
		});
		const settings = await loadSettings(plugin);
		expect(settings.tasksRoot).toBe('My Tasks');
		expect(settings.urgentWithinDays).toBe(7);
		expect(settings.view).toEqual({
			showQuadrants: false,
			groupByDomain: false,
			activeTab: 'active',
			manualOrder: true,
		});
		expect(settings.locale).toBe('auto');
		expect(settings.schemaVersion).toBe(1);
	});

	it('вложенные объекты сливаются по ключам, а не заменяются', async () => {
		const { plugin } = stubPlugin({ scoring: { energyStrength: 0.5 } });
		const settings = await loadSettings(plugin);
		expect(settings.scoring).toEqual({
			priorityWeight: 1,
			urgencyWeight: 1,
			effortExponent: 0.25,
			energyDirection: 'preferHigh',
			energyStrength: 0.5,
		});
		expect(settings.view).toEqual(DEFAULT_SETTINGS.view);
	});
});

describe('settings — migration (§6.3)', () => {
	it('отсутствующая версия подтягивает дефолты недостающих полей', async () => {
		const { plugin } = stubPlugin({ tasksRoot: 'Old', locale: 'ru' });
		const settings = await loadSettings(plugin);
		expect(settings.tasksRoot).toBe('Old');
		expect(settings.locale).toBe('ru');
		expect(settings.urgentWithinDays).toBe(DEFAULT_SETTINGS.urgentWithinDays);
		expect(settings.priorities).toEqual(DEFAULT_SETTINGS.priorities);
		expect(settings.schemaVersion).toBe(1);
	});

	it('старая версия не теряет пользовательские поля', async () => {
		const { plugin } = stubPlugin({ schemaVersion: 0, tasksRoot: 'Legacy', legacyFlag: true });
		const settings = await loadSettings(plugin);
		expect(settings.tasksRoot).toBe('Legacy');
		expect(settings.schemaVersion).toBe(1);
		expect(settings.urgentWithinDays).toBe(DEFAULT_SETTINGS.urgentWithinDays);
	});
});

describe('settings — unknown fields (§6.3)', () => {
	it('неизвестные поля игнорируются и не ломают загрузку', async () => {
		const { plugin } = stubPlugin({
			tasksRoot: 'Tasks',
			weird: { nested: true },
			legacyScoring: { priorityWeight: 999 },
			schemaVersion: 99,
		});
		const settings = await loadSettings(plugin);
		expect(settings.tasksRoot).toBe('Tasks');
		expect(settings.schemaVersion).toBe(1);
		expect(settings.scoring).toEqual(DEFAULT_SETTINGS.scoring);
		expect((settings as unknown as Record<string, unknown>).weird).toBeUndefined();
		expect((settings as unknown as Record<string, unknown>).legacyScoring).toBeUndefined();
	});
});

describe('settings — save (§6.3)', () => {
	it('saveSettings пишет настройки через saveData', async () => {
		const { plugin, lastSaved } = stubPlugin(undefined);
		const settings: TaskMatrixSettings = { ...DEFAULT_SETTINGS, tasksRoot: 'Changed' };
		await saveSettings(plugin, settings);
		expect(lastSaved()).toBe(settings);
		expect((lastSaved() as TaskMatrixSettings).tasksRoot).toBe('Changed');
	});
});

describe('settings — edge cases (§6.3)', () => {
	it('массивы заменяются целиком, а не сливаются с дефолтами', async () => {
		const { plugin } = stubPlugin({
			priorities: [{ id: 'high', score: 50 }],
		});
		const settings = await loadSettings(plugin);
		expect(settings.priorities).toEqual([{ id: 'high', score: 50 }]);
		expect(settings.priorities).toHaveLength(1);
		expect(settings.energies).toEqual(DEFAULT_SETTINGS.energies);
	});

	it('неизвестные ключи внутри известного вложенного объекта отбрасываются', async () => {
		const { plugin } = stubPlugin({
			scoring: { priorityWeight: 2, fakeField: 'nope' },
			view: { activeTab: 'completed', bogus: 123 },
		});
		const settings = await loadSettings(plugin);
		expect(settings.scoring).toEqual({
			...DEFAULT_SETTINGS.scoring,
			priorityWeight: 2,
		});
		expect((settings.scoring as Record<string, unknown>).fakeField).toBeUndefined();
		expect(settings.view).toEqual({
			...DEFAULT_SETTINGS.view,
			activeTab: 'completed',
		});
		expect((settings.view as Record<string, unknown>).bogus).toBeUndefined();
	});

	it('loadSettings не мутирует DEFAULT_SETTINGS и исходные данные', async () => {
		const stored = { scoring: { energyStrength: 0.5 } };
		const { plugin } = stubPlugin(stored);
		const settings = await loadSettings(plugin);
		settings.scoring.energyStrength = 999;
		expect(DEFAULT_SETTINGS.scoring.energyStrength).toBe(0);
		expect(stored.scoring.energyStrength).toBe(0.5);
		const loadedAgain = await loadSettings(plugin);
		expect(loadedAgain.scoring.energyStrength).toBe(0.5);
	});

	it('цикл saveSettings → loadSettings сохраняет значения', async () => {
		const { plugin, lastSaved } = stubPlugin(undefined);
		const input: TaskMatrixSettings = { ...DEFAULT_SETTINGS, tasksRoot: 'New', locale: 'ru' };
		await saveSettings(plugin, input);
		const loaded = await loadSettings(plugin);
		expect(loaded.tasksRoot).toBe('New');
		expect(loaded.locale).toBe('ru');
		expect(lastSaved()).toBe(input);
	});
});
