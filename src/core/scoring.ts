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
	EffortDef,
	PriorityDef,
	TaskMatrixSettings,
} from '../model/types.js';
import { urgencyScore } from './quadrant.js';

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
export function priorityScore(
	priority: string | null | undefined,
	priorities: readonly PriorityDef[],
): number {
	if (!priority) return 0;
	const found = priorities.find((def) => def.id === priority);
	return found ? found.score : 0;
}

/** Часы трудоёмкости по id из словаря настроек; отсутствует → `undefined`. */
export function effortHoursOf(
	effort: string | null | undefined,
	efforts: readonly EffortDef[],
): number | undefined {
	if (!effort) return undefined;
	const found = efforts.find((def) => def.id === effort);
	return found ? found.hours : undefined;
}

/** Значение энергии 0..1 по id из словаря настроек; отсутствует → `undefined`. */
export function energyValueOf(
	energy: string | null | undefined,
	energies: readonly EnergyDef[],
): number | undefined {
	if (!energy) return undefined;
	const found = energies.find((def) => def.id === energy);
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
	const effortHours =
		effortHoursOf(inputs.effort, settings.efforts) ?? MIN_EFFORT_HOURS;
	const ef = effortFactor(effortHours, scoring.effortExponent);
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
