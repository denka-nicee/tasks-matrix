export type TaskSource = 'note' | 'list';
export type Status = 'todo' | 'doing' | 'done' | 'canceled';
export type Quadrant = 'q1' | 'q2' | 'q3' | 'q4';

export interface SubdomainDef {
	id: string;
	label: string;
	weight: number;
}

export interface DomainDef {
	id: string;
	label: string;
	icon?: string;
	weight: number;
	subdomains: SubdomainDef[];
	defaults: Record<string, string>;
}

export interface PriorityDef {
	id: string;
	score: number;
	label?: string;
}

export interface EnergyDef {
	id: string;
	value: number;
	label?: string;
}

export interface TaskMatrixSettings {
	schemaVersion: 1;
	tasksRoot: string;
	locale: 'auto' | 'en' | 'ru';
	defaultFormat: 'note' | 'list';
	defaultListFile: string | null;
	importantPriorities: string[];
	urgentWithinDays: number;
	urgencyHorizonDays: number;
	priorities: PriorityDef[];
	energies: EnergyDef[];
	scoring: {
		priorityWeight: number;
		urgencyWeight: number;
		effortExponent: number;
		energyDirection: 'preferHigh' | 'preferLow';
		energyStrength: number;
	};
	view: {
		showQuadrants: boolean;
		groupByDomain: boolean;
		activeTab: 'active' | 'completed';
		/** Учитывать ручной порядок (`boost`); иначе — только автоскоринг. */
		manualOrder: boolean;
	};
}

export interface Task {
	id: string;
	source: TaskSource;
	filePath: string;
	line?: number;
	itemId?: string;
	title: string;
	displayTitle: string;
	linkTarget?: string;
	linkPath?: string;
	domain: string;
	subdomain?: string;
	listWeight: number;
	priority?: string;
	due?: string;
	effort?: string;
	energy?: string;
	status: Status;
	completed?: string;
	manualQuadrant?: Quadrant;
	quadrant: Quadrant;
	quadrantSource: 'auto' | 'manual';
	boost?: number;
	description?: string;
	subtasks: { total: number; done: number };
	order: number;
	/** Invalid/missing list params detected during parse (UI warning only). */
	_invalidParams?: string[];
}
