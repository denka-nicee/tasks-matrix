import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/model/defaults';
import type { Task, TaskMatrixSettings, DomainDef } from '../../src/model/types';

describe('smoke — test infrastructure and model', () => {
	it('DEFAULT_SETTINGS matches the spec (§6.3)', () => {
		expect(DEFAULT_SETTINGS.schemaVersion).toBe(1);
		expect(DEFAULT_SETTINGS.tasksRoot).toBe('Tasks');
		expect(DEFAULT_SETTINGS.locale).toBe('auto');
		expect(DEFAULT_SETTINGS.defaultFormat).toBe('note');
		expect(DEFAULT_SETTINGS.defaultListFile).toBeNull();
		expect(DEFAULT_SETTINGS.importantPriorities).toEqual(['high', 'medium']);
		expect(DEFAULT_SETTINGS.urgentWithinDays).toBe(3);
		expect(DEFAULT_SETTINGS.urgencyHorizonDays).toBe(14);

		expect(DEFAULT_SETTINGS.priorities).toEqual([
			{ id: 'high', score: 20 },
			{ id: 'medium', score: 12 },
			{ id: 'low', score: 5 },
		]);
		expect(DEFAULT_SETTINGS.efforts.map((e) => ({ id: e.id, hours: e.hours }))).toEqual([
			{ id: '5m', hours: 0.083 },
			{ id: '15m', hours: 0.25 },
			{ id: '30m', hours: 0.5 },
			{ id: '1h', hours: 1 },
			{ id: '2h', hours: 2 },
			{ id: '4h+', hours: 4 },
		]);
		expect(DEFAULT_SETTINGS.energies.map((e) => ({ id: e.id, value: e.value }))).toEqual([
			{ id: 'low', value: 0 },
			{ id: 'medium', value: 0.5 },
			{ id: 'high', value: 1 },
		]);

		expect(DEFAULT_SETTINGS.scoring).toEqual({
			priorityWeight: 1,
			urgencyWeight: 1,
			effortExponent: 0.25,
			energyDirection: 'preferHigh',
			energyStrength: 0,
		});

		expect(DEFAULT_SETTINGS.view).toEqual({
			showQuadrants: true,
			groupByDomain: false,
			activeTab: 'active',
		});
	});

	it('model types are importable and obsidian-free', () => {
		const settings: TaskMatrixSettings = DEFAULT_SETTINGS;
		expect(settings.schemaVersion).toBe(1);

		const domain: DomainDef = {
			id: 'inbox',
			label: 'Inbox',
			weight: 0,
			subdomains: [],
			defaults: {},
		};
		expect(domain.id).toBe('inbox');

		const task: Task = {
			id: 'note:Tasks/Inbox/Example.md',
			source: 'note',
			filePath: 'Tasks/Inbox/Example.md',
			title: 'Example',
			displayTitle: 'Example',
			domain: 'inbox',
			listWeight: 0,
			status: 'todo',
			quadrant: 'q4',
			quadrantSource: 'auto',
			subtasks: { total: 0, done: 0 },
			order: 0,
		};
		expect(task.status).toBe('todo');
		expect(task.quadrant).toBe('q4');
		expect(task.source).toBe('note');
	});
});
