import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	App,
	TFile,
	TFolder,
	type Plugin,
	type WorkspaceLeaf,
} from 'obsidian';

import { DEFAULT_SETTINGS } from '../../src/model/defaults.js';
import type { DomainDef, TaskMatrixSettings } from '../../src/model/types.js';
import { setLocale, t } from '../../src/i18n/index.js';
import {
	DomainsPage,
	addDomain,
	listDomains,
	saveDomain,
	serializeDomainFile,
} from '../../src/settings/domain-page.js';
import {
	TaskMatrixSettingTab,
	type DictionaryEntry,
} from '../../src/settings/task-matrix-tab.js';

interface Harness {
	app: App;
	plugin: Plugin & { settings: TaskMatrixSettings };
	tab: TaskMatrixSettingTab;
	saves: TaskMatrixSettings[];
}

function createHarness(
	initial: TaskMatrixSettings = structuredClone(DEFAULT_SETTINGS),
): Harness {
	const saves: TaskMatrixSettings[] = [];
	const plugin = {
		settings: initial,
		saveData: async (data: TaskMatrixSettings): Promise<void> => {
			saves.push(data);
		},
	} as unknown as Plugin & { settings: TaskMatrixSettings };
	const app = new App();
	const tab = new TaskMatrixSettingTab(app, plugin);
	return { app, plugin, tab, saves };
}

function addDashboardLeaf(app: App): ReturnType<typeof vi.fn> {
	const refresh = vi.fn();
	(app.workspace as unknown as { leaves: WorkspaceLeaf[] }).leaves.push({
		view: { getViewType: () => 'task-matrix-view', refresh },
	} as unknown as WorkspaceLeaf);
	return refresh;
}

describe('TaskMatrixSettingTab — defaults (§6.3, §7.14)', () => {
	beforeEach(() => setLocale('en'));
	afterEach(() => setLocale('en'));

	it('reads default values through control keys', () => {
		const { tab } = createHarness();

		expect(tab.getControlValue('tasksRoot')).toBe('Tasks');
		expect(tab.getControlValue('defaultFormat')).toBe('note');
		expect(tab.getControlValue('defaultListFile')).toBeNull();
		expect(tab.getControlValue('urgentWithinDays')).toBe(3);
		expect(tab.getControlValue('urgencyHorizonDays')).toBe(14);
		expect(tab.getControlValue('scoring.priorityWeight')).toBe(1);
		expect(tab.getControlValue('scoring.energyDirection')).toBe('preferHigh');
		expect(tab.getControlValue('scoring.missing')).toBeUndefined();
	});

	it('builds declarative definitions: groups, dictionary lists and guide page', () => {
		const { tab } = createHarness();
		const definitions = tab.getSettingDefinitions();

		const groups = definitions.filter(
			(definition) => (definition as { type?: string }).type === 'group',
		);
		expect(groups.map((group) => (group as { heading?: string }).heading)).toEqual([
			t('settings.section.general'),
			t('settings.section.scoring'),
			t('settings.section.reset'),
			t('settings.section.support'),
		]);

		const lists = definitions.filter(
			(definition) => (definition as { type?: string }).type === 'list',
		);
		expect(lists.map((list) => (list as { heading?: string }).heading)).toEqual([
			t('card.meta.priority'),
			t('card.meta.energy'),
		]);
		for (const list of lists) {
			const items = (list as { items?: unknown[] }).items ?? [];
			expect(items.length).toBeGreaterThan(0);
			expect((list as { addItem?: unknown }).addItem).toBeDefined();
			expect((list as { onDelete?: unknown }).onDelete).toBeDefined();
			// Ручная сортировка убрана: порядок автоматический по весу (§5.14 п. 2).
			expect((list as { onReorder?: unknown }).onReorder).toBeUndefined();
		}

		// Выбора языка в настройках нет: язык следует за Obsidian (§5.14 п. 5).
		const texts = JSON.stringify(definitions);
		expect(texts).not.toContain('"key":"locale"');

		// Есть общая строка «Сбросить всё» в отдельной группе «Сброс» (§5.14 п. 4).
		const resetGroup = groups.find(
			(group) => (group as { heading?: string }).heading === t('settings.section.reset'),
		) as { items?: Array<{ name?: string }> } | undefined;
		expect(
			resetGroup?.items?.some((item) => item.name === t('settings.dictionary.reset-all')),
		).toBe(true);

		// Домены задаются папками и `_domain.md`; в настройках есть только страница «Справка».
		const pages = definitions.filter(
			(definition) => (definition as { type?: string }).type === 'page',
		);
		expect(pages.map((page) => (page as { name?: string }).name)).toEqual([
			t('settings.section.guide'),
		]);
	});

	it('includes the in-settings guide and the Donation Alerts support link', () => {
		const { tab } = createHarness();
		const definitions = tab.getSettingDefinitions();

		const guide = definitions.find(
			(definition) => (definition as { type?: string }).type === 'page',
		) as { items?: Array<{ name: string; desc?: string }> } | undefined;
		expect(guide?.items?.length).toBe(12);
		for (const row of guide?.items ?? []) {
			expect(row.name).not.toBe('');
			expect(row.desc ?? '').not.toBe('');
		}

		const support = definitions.find(
			(definition) =>
				(definition as { heading?: string }).heading === t('settings.section.support'),
		) as { items?: Array<{ desc?: string; render?: unknown }> } | undefined;
		const supportRow = support?.items?.[0];
		expect(supportRow?.desc).toContain('dalink.to/denka_nicee');
		expect(supportRow?.render).toBeTypeOf('function');
	});
});

describe('TaskMatrixSettingTab — persistence (§6.3, §7.14)', () => {
	beforeEach(() => setLocale('en'));
	afterEach(() => setLocale('en'));

	it('writes changes into settings and persists through saveData', async () => {
		const { tab, plugin, saves } = createHarness();

		await tab.setControlValue('tasksRoot', 'Work');
		await tab.setControlValue('scoring.effortExponent', 0.5);
		await tab.setControlValue('scoring.energyStrength', 0.75);

		expect(plugin.settings.tasksRoot).toBe('Work');
		expect(plugin.settings.scoring.effortExponent).toBe(0.5);
		expect(plugin.settings.scoring.energyStrength).toBe(0.75);
		expect(saves).toHaveLength(3);
		expect(saves.at(-1)).toBe(plugin.settings);
	});

	it('normalizes an empty default list file to null', async () => {
		const { tab, plugin } = createHarness({
			...structuredClone(DEFAULT_SETTINGS),
			defaultListFile: 'Tasks/inbox.md',
		});

		expect(tab.getControlValue('defaultListFile')).toBe('Tasks/inbox.md');
		await tab.setControlValue('defaultListFile', '');
		expect(plugin.settings.defaultListFile).toBeNull();
	});

	it('refreshes open dashboard views on change', async () => {
		const { app, tab } = createHarness();
		const refresh = addDashboardLeaf(app);

		await tab.setControlValue('scoring.priorityWeight', 2);

		expect(refresh).toHaveBeenCalledTimes(1);
	});
});

describe('TaskMatrixSettingTab — dictionaries (§7.14)', () => {
	beforeEach(() => setLocale('en'));
	afterEach(() => setLocale('en'));

	it('adds, edits and deletes entries with auto-sort by weight, persisting each change', async () => {
		const { tab, plugin, saves } = createHarness();
		const priorityCount = plugin.settings.priorities.length;

		const critical: DictionaryEntry = {
			id: 'critical',
			score: 30,
			label: 'Critical',
		};
		await tab.addEntry('priorities', critical);
		expect(plugin.settings.priorities).toHaveLength(priorityCount + 1);
		// Автосортировка: вес 30 — первый (§5.14 п. 2).
		expect(plugin.settings.priorities[0]).toEqual(critical);

		await tab.updateEntry('priorities', 0, {
			label: 'Urgent',
			value: 40,
		});
		expect(plugin.settings.priorities[0]).toMatchObject({
			id: 'critical',
			label: 'Urgent',
			score: 40,
		});

		await tab.updateEntry('priorities', 0, { label: '' });
		expect(plugin.settings.priorities[0]).toEqual({
			id: 'critical',
			score: 40,
			label: undefined,
		});

		await tab.deleteEntry('priorities', 0);
		expect(plugin.settings.priorities[0]?.id).toBe(DEFAULT_SETTINGS.priorities[0]?.id);

		const peak: DictionaryEntry = { id: 'peak', value: 0.75, label: 'Peak' };
		await tab.addEntry('energies', peak);
		// preferHigh: энергии по убыванию веса — peak между high(1) и medium(0.5).
		expect(plugin.settings.energies.map((entry) => entry.id)).toEqual([
			'high',
			'peak',
			'medium',
			'low',
		]);

		expect(saves).toHaveLength(5);
		expect(saves.at(-1)).toBe(plugin.settings);
	});

	it('ignores out-of-range mutations', async () => {
		const { tab, plugin, saves } = createHarness();

		await tab.deleteEntry('priorities', 999);
		await tab.updateEntry('priorities', -1, { value: 1 });

		expect(plugin.settings.priorities).toEqual(DEFAULT_SETTINGS.priorities);
		expect(saves).toHaveLength(0);
	});

	it('maps the numeric field per dictionary: score and value', async () => {
		const { tab, plugin } = createHarness();

		await tab.updateEntry('priorities', 0, { value: 21 });
		await tab.updateEntry('energies', 0, { value: 0.25 });

		expect(plugin.settings.priorities[0]?.score).toBe(21);
		expect(plugin.settings.energies.find((entry) => entry.id === 'low')?.value).toBe(
			0.25,
		);
	});

	it('sorts priorities descending and energies by energyDirection', async () => {
		const { tab, plugin } = createHarness({
			...structuredClone(DEFAULT_SETTINGS),
			priorities: [
				{ id: 'low', score: 1 },
				{ id: 'high', score: 10 },
				{ id: 'mid', score: 5 },
			],
			energies: [
				{ id: 'a', value: 0.1 },
				{ id: 'b', value: 0.9 },
			],
		});

		tab.getSettingDefinitions();
		expect(plugin.settings.priorities.map((entry) => entry.id)).toEqual([
			'high',
			'mid',
			'low',
		]);
		expect(plugin.settings.energies.map((entry) => entry.id)).toEqual(['b', 'a']);

		await tab.setControlValue('scoring.energyDirection', 'preferLow');
		expect(plugin.settings.energies.map((entry) => entry.id)).toEqual(['a', 'b']);
	});

	it('resetAll restores DEFAULT_SETTINGS, keeps schemaVersion and persists', async () => {
		const { app, tab, plugin, saves } = createHarness();
		const refresh = addDashboardLeaf(app);
		plugin.settings.tasksRoot = 'Work';
		(plugin.settings as { schemaVersion: number }).schemaVersion = 7;
		plugin.settings.priorities = [{ id: 'custom', score: 3 }];
		plugin.settings.scoring.priorityWeight = 5;

		await tab.resetAll();

		expect(plugin.settings.tasksRoot).toBe(DEFAULT_SETTINGS.tasksRoot);
		expect(plugin.settings.scoring.priorityWeight).toBe(1);
		expect(plugin.settings.schemaVersion).toBe(7);
		expect(plugin.settings.priorities.map((entry) => entry.id)).toEqual([
			'high',
			'medium',
			'low',
		]);
		expect(saves).toHaveLength(1);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('dictionary row renders only name and weight fields, no summary', () => {
		const { tab } = createHarness();
		const list = tab
			.getSettingDefinitions()
			.find(
				(definition) =>
					(definition as { type?: string }).type === 'list' &&
					(definition as { heading?: string }).heading === t('card.meta.priority'),
			) as { items: Array<{ name: string; desc?: unknown; render?: (s: unknown) => void }> };
		const row = list.items[0]!;
		expect(row.desc).toBeUndefined();
		const inputs: HTMLInputElement[] = [];
		const classes: string[] = [];
		const controlEl = document.createElement('div');
		const fakeSetting = {
			setClass: (cls: string) => {
				classes.push(cls);
			},
			controlEl,
			addText: (cb: (text: unknown) => void) => {
				const input = document.createElement('input');
				inputs.push(input);
				cb({
					inputEl: input,
					setValue: (value: string) => {
						input.value = value;
					},
					setPlaceholder: (value: string) => {
						input.placeholder = value;
					},
					onChange: () => undefined,
				});
			},
		};
		row.render?.(fakeSetting);

		expect(classes).toContain('task-matrix-dictionary-row');
		expect(inputs).toHaveLength(2);
		// Дефолтная запись показывает локализованное имя, а не пустое поле (UX T040).
		expect(inputs[0]?.value).toBe(t('value.priority.high'));
		expect(inputs[1]?.type).toBe('number');
		expect(inputs[1]?.step).toBe('any');
		expect(inputs.every((input) => (input.getAttribute('aria-label') ?? '') !== '')).toBe(
			true,
		);
		const label = controlEl.querySelector('.task-matrix-dictionary-weight-label');
		expect(label?.textContent).toBe(t('settings.dictionary.weight'));
	});

	it('rejects adding an entry whose id is already used', async () => {
		const { tab, plugin, saves } = createHarness();
		const existingId = plugin.settings.priorities[0]?.id ?? '';
		const counts = {
			priorities: plugin.settings.priorities.length,
			energies: plugin.settings.energies.length,
		};

		const addedPriority = await tab.addEntry('priorities', {
			id: existingId,
			score: 99,
		});
		const addedEnergy = await tab.addEntry('energies', {
			id: plugin.settings.energies[0]?.id ?? '',
			value: 99,
		});

		expect(addedPriority).toBe(false);
		expect(addedEnergy).toBe(false);
		expect(plugin.settings.priorities).toHaveLength(counts.priorities);
		expect(plugin.settings.energies).toHaveLength(counts.energies);
		expect(saves).toHaveLength(0);
	});

	it('rejects an entry with a blank id', async () => {
		const { tab, plugin, saves } = createHarness();

		const added = await tab.addEntry('priorities', { id: '  ', score: 1 });

		expect(added).toBe(false);
		expect(plugin.settings.priorities).toEqual(DEFAULT_SETTINGS.priorities);
		expect(saves).toHaveLength(0);
	});
});

describe('TaskMatrixSettingTab — no I/O in definitions (§7.14)', () => {
	beforeEach(() => setLocale('en'));
	afterEach(() => setLocale('en'));

	it('getSettingDefinitions reads no vault and writes nothing', () => {
		const { app, tab } = createHarness();
		const vault = app.vault;
		const read = vi.spyOn(vault, 'getAbstractFileByPath');
		const readFile = vi.spyOn(vault, 'read');
		const createFolder = vi.spyOn(vault, 'createFolder');
		const create = vi.spyOn(vault, 'create');
		const modify = vi.spyOn(vault, 'modify');

		tab.getSettingDefinitions();

		expect(read).not.toHaveBeenCalled();
		expect(readFile).not.toHaveBeenCalled();
		expect(createFolder).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
		expect(modify).not.toHaveBeenCalled();
	});
});

describe('Domains page — vault writes (§7.14, §6.2)', () => {
	function makeApp(): App {
		return new App();
	}

	// Runtime classes come from the Vitest Obsidian mock (aliased); the real
	// `obsidian` types declare these constructors without arguments.
	const makeFolder = (path: string): TFolder =>
		new (TFolder as unknown as new (path: string) => TFolder)(path);
	const makeFile = (path: string): TFile =>
		new (TFile as unknown as new (path: string) => TFile)(path);

	function seedRoot(app: App, children: TFolder[] = []): TFolder {
		const root = makeFolder('Tasks');
		root.children = children;
		(
			app.vault as unknown as { abstractFileByPath: Map<string, TFolder> }
		).abstractFileByPath.set('Tasks', root);
		return root;
	}

	it('lists first-level folders and root files as inbox', () => {
		const app = makeApp();
		const work = makeFolder('Tasks/work');
		seedRoot(app, [work, makeFile('Tasks/inbox.md') as unknown as TFolder]);

		const domains = listDomains(app, 'Tasks');

		expect(domains.map((domain) => domain.id).sort()).toEqual(['inbox', 'work']);
	});

	it('addDomain creates the folder and writes _domain.md', async () => {
		const app = makeApp();
		const createFolder = vi.spyOn(app.vault, 'createFolder');
		const create = vi.spyOn(app.vault, 'create');

		const domain = await addDomain(app, 'Tasks', 'work', 'Work');

		expect(domain).toMatchObject({ id: 'work', label: 'Work', weight: 0 });
		expect(createFolder).toHaveBeenCalledWith('Tasks');
		expect(createFolder).toHaveBeenCalledWith('Tasks/work');
		expect(create).toHaveBeenCalledWith(
			'Tasks/work/_domain.md',
			expect.stringContaining('weight: 0'),
		);
	});

	it('adding a subdomain persists it into _domain.md', async () => {
		const app = makeApp();
		const create = vi.spyOn(app.vault, 'create');
		const domain: DomainDef = {
			id: 'work',
			label: 'Work',
			weight: 2,
			subdomains: [{ id: 'bpms', label: 'BPMS', weight: 1 }],
			defaults: {},
		};

		await saveDomain(app, 'Tasks', domain);

		const written = create.mock.calls[0]?.[1] ?? '';
		expect(written).toContain('subdomains:');
		expect(written).toContain('id: "bpms"');
		expect(written).toContain('weight: 1');
	});

	it('serializes an empty domain with explicit empty collections', () => {
		const content = serializeDomainFile({
			id: 'work',
			label: 'Work',
			weight: 0,
			subdomains: [],
			defaults: {},
		});

		expect(content).toContain('subdomains: []');
		expect(content).toContain('defaults: {}');
	});

	it('does not overwrite an existing _domain.md when re-adding its id', async () => {
		const app = makeApp();
		const existing = makeFile('Tasks/work/_domain.md');
		(
			app.vault as unknown as { abstractFileByPath: Map<string, unknown> }
		).abstractFileByPath.set(existing.path, existing);
		const create = vi.spyOn(app.vault, 'create');
		const modify = vi.spyOn(app.vault, 'modify');

		const domain = await addDomain(app, 'Tasks', 'work', 'Other');

		expect(domain).toBeNull();
		expect(create).not.toHaveBeenCalled();
		expect(modify).not.toHaveBeenCalled();
	});
});
