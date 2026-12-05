import { describe, expect, it } from 'vitest';
import {
	energyFactor,
	effortFactor,
	energyValueOf,
	priorityScore,
	scoreTask,
	type ScoreInputs,
} from '../../src/core/scoring.js';
import { parseEffortMinutes } from '../../src/core/effort.js';
import { DEFAULT_SETTINGS } from '../../src/model/defaults.js';
import type { TaskMatrixSettings } from '../../src/model/types.js';

const TODAY = new Date(2026, 11, 15); // 2026-12-15

const settings = (overrides: Partial<TaskMatrixSettings['scoring']> = {}): TaskMatrixSettings =>
	({
		...DEFAULT_SETTINGS,
		scoring: { ...DEFAULT_SETTINGS.scoring, ...overrides },
	} as unknown as TaskMatrixSettings);

const scoreWith = (
	overrides: Partial<ScoreInputs>,
	s: TaskMatrixSettings = settings(),
): number =>
	scoreTask(
		{ domainWeight: 0, subdomainWeight: 0, listWeight: 0, ...overrides },
		s,
		TODAY,
	).score;

describe('scoring — словари (§7.5)', () => {
	it('priorityScore: high 20, medium 12, low 5, неизвестный/отсутствует → 0', () => {
		expect(priorityScore('high', DEFAULT_SETTINGS.priorities)).toBe(20);
		expect(priorityScore('medium', DEFAULT_SETTINGS.priorities)).toBe(12);
		expect(priorityScore('low', DEFAULT_SETTINGS.priorities)).toBe(5);
		expect(priorityScore('urgent', DEFAULT_SETTINGS.priorities)).toBe(0);
		expect(priorityScore(undefined, DEFAULT_SETTINGS.priorities)).toBe(0);
		expect(priorityScore(null, DEFAULT_SETTINGS.priorities)).toBe(0);
	});

	it('parseEffortMinutes / energyValueOf', () => {
		expect(parseEffortMinutes('30m')).toBe(30);
		expect(parseEffortMinutes('1h')).toBe(60);
		expect(parseEffortMinutes('1h30m')).toBe(90);
		expect(parseEffortMinutes('1.5h')).toBe(90);
		expect(parseEffortMinutes('45')).toBe(45);
		expect(parseEffortMinutes('nope')).toBeUndefined();
		expect(parseEffortMinutes(undefined)).toBeUndefined();

		expect(energyValueOf('high', DEFAULT_SETTINGS.energies)).toBe(1);
		expect(energyValueOf('low', DEFAULT_SETTINGS.energies)).toBe(0);
		expect(energyValueOf('nope', DEFAULT_SETTINGS.energies)).toBeUndefined();
	});
});

describe('scoring — urgency (§7.5, через scoreTask)', () => {
	it('нет срока → 0; просрочено → 20; в горизонте → 20*(H-d)/H', () => {
		const ef = 0.083 ** 0.25; // effort не задан → lower bound
		expect(scoreWith({ priority: 'high', due: undefined })).toBeCloseTo(20 / ef);
		expect(scoreWith({ priority: 'high', due: '2026-12-14' })).toBeCloseTo(
			40 / ef,
		); // overdue: U = 20
		expect(scoreWith({ priority: 'high', due: '2026-12-22' })).toBeCloseTo(
			30 / ef,
		); // d = 7: U = 10
		expect(scoreWith({ priority: 'high', due: '2026-12-29' })).toBeCloseTo(
			20 / ef,
		); // d = 14 → U = 0
	});
});

describe('scoring — веса (§7.5)', () => {
	it('Wd + Ws + Wl суммируются в baseValue', () => {
		const make = (domain = 0, sub = 0, list = 0) =>
			scoreWith({ domainWeight: domain, subdomainWeight: sub, listWeight: list });
		expect(make(5, 0, 0) - make(0, 0, 0)).toBeCloseTo(5 / (0.083 ** 0.25));
		expect(make(0, 3, 2) - make(0, 0, 0)).toBeCloseTo(5 / (0.083 ** 0.25));
	});
});

describe('scoring — effort (§7.5)', () => {
	it('effortFactor = max(0.083, hours) ^ exponent; exponent 0 → 1', () => {
		expect(effortFactor(1, 0.25)).toBeCloseTo(1);
		expect(effortFactor(0.5, 0.25)).toBeCloseTo(0.5 ** 0.25);
		expect(effortFactor(0.01, 0.25)).toBeCloseTo(0.083 ** 0.25); // пол
		expect(effortFactor(4, 0)).toBe(1);
		expect(effortFactor(0.083, 0)).toBe(1);
	});

	it('отсутствующий effort → нижняя граница 0.083 ч', () => {
		const without = scoreWith({ domainWeight: 10 });
		expect(without).toBeCloseTo(10 / (0.083 ** 0.25));
		const fiveMinutes = scoreWith({ effort: '5m', domainWeight: 10 });
		expect(fiveMinutes).toBeCloseTo(10 / ((5 / 60) ** 0.25));
	});

	it('больше трудоёмкости — ниже оценка (деление)', () => {
		const light = scoreWith({ effort: '5m', domainWeight: 10 });
		const heavy = scoreWith({ effort: '4h+', domainWeight: 10 });
		expect(light).toBeGreaterThan(heavy);
	});
});

describe('scoring — energy (§7.5)', () => {
	it('energyStrength 0 → множитель 1', () => {
		const base = scoreWith({ domainWeight: 10 });
		expect(
			scoreWith(
				{ energy: 'low', domainWeight: 10 },
				settings({ energyStrength: 1 }),
			),
		).toBeCloseTo(base * (1 + 1 * ((0 - 0.5) * 2)));
		expect(
			scoreWith(
				{ energy: 'high', domainWeight: 10 },
				settings({ energyStrength: 1 }),
			),
		).toBeCloseTo(base * (1 + 1 * ((1 - 0.5) * 2)));
	});

	it('preferLow инвертирует знак энергии', () => {
		const s = settings({ energyDirection: 'preferLow', energyStrength: 1 });
		const high = scoreWith({ energy: 'high', domainWeight: 10 }, s);
		const low = scoreWith({ energy: 'low', domainWeight: 10 }, s);
		expect(low).toBeGreaterThan(high);
	});

	it('отсутствующая энергия — нейтрально (0.5 → множитель 1)', () => {
		const withEnergy = scoreWith(
			{ energy: 'medium', domainWeight: 10 },
			settings({ energyStrength: 2 }),
		);
		const without = scoreWith({ domainWeight: 10 }, settings({ energyStrength: 2 }));
		expect(without).toBe(withEnergy);
	});
});

describe('scoring — полная формула и детерминизм (§7.5)', () => {
	it('score = (baseValue + boost) / effortFactor * energyFactor', () => {
		// P=20 (high), U=10 (дср 2026-12-22, d=7), веса 2+1+0=3 → baseValue = 33
		// effort 1h → factor 1; energy neutral → 1; boost 0 → score 33
		const result = scoreTask(
			{
				priority: 'high',
				due: '2026-12-22',
				effort: '1h',
				domainWeight: 2,
				subdomainWeight: 1,
				listWeight: 0,
			},
			settings(),
			TODAY,
		);
		expect(result.score).toBeCloseTo(33);
		expect(result.components.baseValue).toBeCloseTo(33);
		expect(result.components.weights).toBe(3);
	});

	it('boost прибавляется к baseValue', () => {
		// effort 1h → фактор 1, поэтому boost прибавляется как есть
		const base = scoreWith({ priority: 'high', effort: '1h' });
		const withBoost = scoreWith({ priority: 'high', effort: '1h', boost: 7 });
		expect(withBoost).toBeCloseTo(base + 7);
	});

	it('при exponent 0 и strength 0 формула = baseValue + boost', () => {
		const s = settings({ effortExponent: 0, energyStrength: 0 });
		const result = scoreTask(
			{
				priority: 'medium',
				due: '2026-12-22',
				boost: 2.5,
				domainWeight: 1,
				subdomainWeight: 2,
				listWeight: 3,
			},
			s,
			TODAY,
		);
		// P=12, U=10, веса 6 → baseValue = 28; + boost 2.5 = 30.5
		expect(result.score).toBeCloseTo(30.5);
	});

	it('детерминированно: одинаковые входы → одинаковая оценка', () => {
		const inputs: ScoreInputs = {
			priority: 'low',
			due: '2026-12-18',
			effort: '2h',
			energy: 'high',
			boost: 1.25,
			domainWeight: 2,
			subdomainWeight: 1,
			listWeight: 0,
		};
		expect(scoreTask(inputs, settings(), TODAY).score).toBe(
			scoreTask(inputs, settings(), TODAY).score,
		);
	});
});
