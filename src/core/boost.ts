/**
 * Ручная поправка `boost` (§7.6, FR-10).
 * Чистые детерминированные функции; не импортируют `obsidian`.
 *
 * `target` — середина оценок соседей в текущей визуальной группе:
 *  - оба соседа: `(upper.score + lower.score) / 2`; при равенстве оценок — `score + 0.01`;
 *  - только верх (задача в начало группы): `score(верх) + max(1, |score(верх)| * 0.05)`;
 *  - только низ (задача в конец группы): `score(низ) - max(1, |score(низ)| * 0.05)`;
 *  - без соседей: `0`.
 *
 * `boost = target * effortFactor / energyFactor - baseValue`, округл. до 0.01.
 */

export interface Neighbor {
	score: number;
}

/**
 * Целевая оценка задачи, вставляемой между `upper` и `lower` (§7.6).
 * `upper` — сосед сверху (выше в группе), `lower` — сосед снизу.
 * Если соседа нет — `null` (задача ставится в начало/конец группы).
 */
export function targetScore(
	upper: Neighbor | null,
	lower: Neighbor | null,
): number {
	if (upper === null) {
		if (lower === null) return 0;
		return scoreBelow(lower.score);
	}
	if (lower === null) return scoreAbove(upper.score);
	if (upper.score === lower.score) return upper.score + 0.01;
	return (upper.score + lower.score) / 2;
}

/** Верх группы: цель чуть выше оценки соседа сверху (§7.6). */
function scoreAbove(upperScore: number): number {
	return upperScore + Math.max(1, Math.abs(upperScore) * 0.05);
}

/** Низ группы: цель чуть ниже оценки соседа снизу (§7.6). */
function scoreBelow(lowerScore: number): number {
	return lowerScore - Math.max(1, Math.abs(lowerScore) * 0.05);
}

/**
 * Поправка `boost`, которая ставит задачу на целевую оценку `target` (§7.6).
 * `boost = target * effortFactor / energyFactor - baseValue`, округл. до 0.01.
 */
export function computeBoost(
	target: number,
	baseValue: number,
	effortFactor: number,
	energyFactor: number,
): number {
	return Math.round((target * effortFactor / energyFactor - baseValue) * 100) / 100;
}
