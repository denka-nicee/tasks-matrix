import type { TaskMatrixSettings } from './types.js';

export const DEFAULT_SETTINGS: TaskMatrixSettings = {
	schemaVersion: 1,
	tasksRoot: 'Tasks',
	locale: 'auto',
	defaultFormat: 'note',
	defaultListFile: null,
	importantPriorities: ['high', 'medium'],
	urgentWithinDays: 3,
	urgencyHorizonDays: 14,
	priorities: [
		{ id: 'high', score: 20 },
		{ id: 'medium', score: 12 },
		{ id: 'low', score: 5 },
	],
	efforts: [
		{ id: '5m', hours: 0.083 },
		{ id: '15m', hours: 0.25 },
		{ id: '30m', hours: 0.5 },
		{ id: '1h', hours: 1 },
		{ id: '2h', hours: 2 },
		{ id: '4h+', hours: 4 },
	],
	energies: [
		{ id: 'low', value: 0 },
		{ id: 'medium', value: 0.5 },
		{ id: 'high', value: 1 },
	],
	scoring: {
		priorityWeight: 1,
		urgencyWeight: 1,
		effortExponent: 0.25,
		energyDirection: 'preferHigh',
		energyStrength: 0,
	},
	view: {
		showQuadrants: true,
		groupByDomain: false,
		activeTab: 'active',
	},
};
