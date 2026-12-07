/**
 * Автоскоринг задач (§7.5, FR-8).
 * Чистая детерминированная формула; не импортирует `obsidian`.
 *
 * score = (baseValue + boost) / effortFactor * energyFactor
 * baseValue = priorityWeight * P + urgencyWeight * U + Wd + Ws + Wl
 *   P = priorityScore(priority)        // high 20, medium 12, low 5, нет 0
 *   U = urgencyScore(due)              // 0..20 (§7.5; делегировано в quadrant.ts)
 *   Wd, Ws, Wl = веса домена, поддомена, списка (по умолчанию 0)
 * effortFactor = max(0.083, effortHours) ^ effortExponent
 *   effort не задан → 0.083 ч (нижняя guarding-граница формулы)
 * energyFactor = 1 + energyStrength * energySignal
 *   energySignal = (energyValue - 0.5) * 2 (preferHigh; preferLow — знак инвертируется)
 *   energy не задана → 0.5 (нейтрально: energyFactor = 1)
 * При effortExponent = 0 и energyStrength = 0 формула сводится к baseValue + boost.
 */

import type {
	EnergyDef,
	PriorityDef,
	TaskMatrixSettings,
} from '../model/types.js';
import { urgencyScore } from './quadrant.js';
import { parseEffortMinutes } from './effort.js';

const MIN_EFFORT_HOURS = 0.083;
const NEUTRAL_ENERGY = 0.5;

export interface ScoreInputs {
	priority?: string | null;
	due?: string | null;
	effort?: string | null;
	energy?: string | null;
	boost?: number | null;
	domainWeight: number;
	subdomainWeight: number;
	listWeight: number;
}

export interface ScoreComponents {
	priorityPoints: number;
	urgencyPoints: number;
	weights: number;
	baseValue: number;
	effortFactor: number;
	energyFactor: number;
	boost: number;
}

export interface ScoreResult {
	score: number;
	components: ScoreComponents;
}

/** Oчки приоритета по словарю настроек; неизвестный/отсутствует → 0. */
/** Resolve a priority value to a configured id (case-insensitive, supports common ru/en aliases). */
export function resolvePriorityId(
	priority: string | null | undefined,
	priorities: readonly PriorityDef[],
): string | undefined {
	if (!priority) return undefined;
	const raw = priority.trim();
	if (!raw) return undefined;
	const lower = raw.toLowerCase();
	const direct = priorities.find((def) => def.id.toLowerCase() === lower);
	if (direct) return direct.id;
	const alias: Record<string, string> = {
		'high': 'high', '\u0432\u044b\u0441\u043e\u043a\u0438\u0439': 'high', '\u0432\u044b\u0441\u043e\u043a\u0430\u044f': 'high', '\u0432\u044b\u0441\u043e\u043a\u043e\u0435': 'high',
		'medium': 'medium', '\u0441\u0440\u0435\u0434\u043d\u0438\u0439': 'medium', '\u0441\u0440\u0435\u0434\u043d\u044f\u044f': 'medium', '\u0441\u0440\u0435\u0434\u043d\u0435\u0435': 'medium',
		'low': 'low', '\u043d\u0438\u0437\u043a\u0438\u0439': 'low', '\u043d\u0438\u0437\u043a\u0430\u044f': 'low', '\u043d\u0438\u0437\u043a\u043e\u0435': 'low',
	};
	const mapped = alias[lower];
	if (mapped && priorities.some((def) => def.id === mapped)) return mapped;
	return undefined;
}

/** Points by configured priority; unknown/missing -> 0. */
export function priorityScore(
	priority: string | null | undefined,
	priorities: readonly PriorityDef[],
): number {
	const id = resolvePriorityId(priority, priorities);
	if (!id) return 0;
	const found = priorities.find((def) => def.id === id);
	return found ? found.score : 0;
}

/** Resolve an energy value to a configured id (case-insensitive, supports common ru/en aliases). */
export function resolveEnergyId(
	energy: string | null | undefined,
	energies: readonly EnergyDef[],
): string | undefined {
	if (!energy) return undefined;
	const raw = energy.trim();
	if (!raw) return undefined;
	const lower = raw.toLowerCase();
	const direct = energies.find((def) => def.id.toLowerCase() === lower);
	if (direct) return direct.id;
	const alias: Record<string, string> = {
		'high': 'high', '\u0432\u044b\u0441\u043e\u043a\u0430\u044f': 'high', '\u0432\u044b\u0441\u043e\u043a\u0438\u0439': 'high', '\u0432\u044b\u0441\u043e\u043a\u043e\u0435': 'high',
		'medium': 'medium', '\u0441\u0440\u0435\u0434\u043d\u044f\u044f': 'medium', '\u0441\u0440\u0435\u0434\u043d\u0438\u0439': 'medium', '\u0441\u0440\u0435\u0434\u043d\u0435\u0435': 'medium',
		'low': 'low', '\u043d\u0438\u0437\u043a\u0430\u044f': 'low', '\u043d\u0438\u0437\u043a\u0438\u0439': 'low', '\u043d\u0438\u0437\u043a\u043e\u0435': 'low',
	};
	const mapped = alias[lower];
	if (mapped && energies.some((def) => def.id === mapped)) return mapped;
	return undefined;
}

/** Energy value 0..1 by configured id; missing/unknown -> undefined. */
export function energyValueOf(
	energy: string | null | undefined,
	energies: readonly EnergyDef[],
): number | undefined {
	const id = resolveEnergyId(energy, energies);
	if (!id) return undefined;
	const found = energies.find((def) => def.id === id);
	return found ? found.value : undefined;
}

/** effortFactor = max(0.083, effortHours) ^ effortExponent. */
export function effortFactor(hours: number, exponent: number): number {
	return Math.pow(Math.max(MIN_EFFORT_HOURS, hours), exponent);
}

/**
 * energyFactor = 1 + strength * signal.
 * Сигнал: (value - 0.5) * 2 для preferHigh, инвертирован для preferLow.
 */
export function energyFactor(
	value: number,
	direction: 'preferHigh' | 'preferLow',
	strength: number,
): number {
	const signal =
		direction === 'preferLow' ? (0.5 - value) * 2 : (value - 0.5) * 2;
	return 1 + strength * signal;
}

export function scoreTask(
	inputs: ScoreInputs,
	settings: TaskMatrixSettings,
	today: Date,
): ScoreResult {
	const { scoring } = settings;

	const P = priorityScore(inputs.priority, settings.priorities);
	const U = urgencyScore(inputs.due ?? null, today, settings.urgencyHorizonDays);
	const weights =
		inputs.domainWeight + inputs.subdomainWeight + inputs.listWeight;
	const baseValue =
		scoring.priorityWeight * P +
		scoring.urgencyWeight * U +
		weights;

	const boost = inputs.boost ?? 0;
	const effortMinutes = parseEffortMinutes(inputs.effort);
	const effortHours =
		effortMinutes !== undefined ? effortMinutes / 60 : MIN_EFFORT_HOURS;
	const ef = effortFactor(Math.max(MIN_EFFORT_HOURS, effortHours), scoring.effortExponent);
	const energyValue =
		energyValueOf(inputs.energy, settings.energies) ?? NEUTRAL_ENERGY;
	const en = energyFactor(
		energyValue,
		scoring.energyDirection,
		scoring.energyStrength,
	);

	const score = ((baseValue + boost) / ef) * en;

	return {
		score,
		components: {
			priorityPoints: P,
			urgencyPoints: U,
			weights,
			baseValue,
			effortFactor: ef,
			energyFactor: en,
			boost,
		},
	};
}
