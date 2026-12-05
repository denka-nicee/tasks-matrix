import { describe, expect, it, beforeEach, vi } from 'vitest';
import { computeBoost, targetScore, type Neighbor } from '../../src/core/boost.js';
import {
	calculateBoost,
	resetBoost,
	writeBoost,
	type BoostInputs,
} from '../../src/view/reorder.js';
import type { Task } from '../../src/model/types.js';

// src/view реorder.ts пишет через obsidian-слой; моки позволяют проверить
// запись/сброс boost без реального Obsidian (obsidianaliases → tests/mocks).
vi.mock('../../src/data/write-note.js', () => ({
	writeNote: vi.fn(),
}));
vi.mock('../../src/data/write-list.js', () => ({
	writeListItem: vi.fn(),
}));

import { writeNote } from '../../src/data/write-note.js';
import { writeListItem } from '../../src/data/write-list.js';
import { App, TFile } from 'obsidian';

const app = {} as App;
const file = {} as TFile;

const neighbor = (score: number): Neighbor => ({ score });

const defaultTask: Task = {
	id: 'note:Tasks/Inbox/Task.md',
	source: 'note',
	filePath: 'Tasks/Inbox/Task.md',
	title: 'Task',
	displayTitle: 'Task',
	domain: 'Inbox',
	listWeight: 0,
	status: 'todo',
	quadrant: 'q4',
	quadrantSource: 'auto',
	subtasks: { total: 0, done: 0 },
	order: 0,
};

const baseInputs = (overrides: Partial<BoostInputs> = {}): BoostInputs => ({
	task: defaultTask,
	baseValue: 30,
	effortFactor: 1,
	energyFactor: 1,
	upper: null,
	lower: null,
	...overrides,
});

describe('boost — targetScore (§7.6)', () => {
	it('середина: (upper + lower) / 2', () => {
		expect(targetScore(neighbor(100), neighbor(80))).toBe(90);
		expect(targetScore(neighbor(50), neighbor(70))).toBe(60);
	});

	it('верх: score(верх) + max(1, |score| * 0.05)', () => {
		expect(targetScore(neighbor(100), null)).toBe(105); // 100 + max(1, 5)
		expect(targetScore(neighbor(10), null)).toBe(11);   // 10 + max(1, 0.5)
		expect(targetScore(neighbor(0), null)).toBe(1);     // 0 + max(1, 0)
		expect(targetScore(neighbor(-20), null)).toBe(-19); // -20 + max(1, 1)
	});

	it('низ: score(низ) - max(1, |score| * 0.05)', () => {
		expect(targetScore(null, neighbor(80))).toBe(76);   // 80 - max(1, 4)
		expect(targetScore(null, neighbor(10))).toBe(9);    // 10 - max(1, 0.5)
		expect(targetScore(null, neighbor(0))).toBe(-1);    // 0 - max(1, 0)
	});

	it('равенство соседей → score + 0.01', () => {
		expect(targetScore(neighbor(100), neighbor(100))).toBe(100.01);
		expect(targetScore(neighbor(50), neighbor(50))).toBe(50.01);
	});

	it('без соседей → 0', () => {
		expect(targetScore(null, null)).toBe(0);
	});

	it('пересчёт после изменения соседей', () => {
		const before = targetScore(neighbor(100), neighbor(80)); // 90
		const after = targetScore(neighbor(200), neighbor(80));  // 140
		expect(after).toBe(140);
		expect(after).toBeGreaterThan(before);
	});
});

describe('boost — computeBoost (§7.6)', () => {
	it('boost = target * effortFactor / energyFactor - baseValue', () => {
		expect(computeBoost(90, 30, 1, 1)).toBe(60);
		expect(computeBoost(100, 33, 1, 1)).toBe(67);
	});

	it('округление до 0.01', () => {
		// 10/3 - 3 = 0.333... → 0.33
		expect(computeBoost(10, 3, 1, 3)).toBe(0.33);
		expect(computeBoost(7, 2, 1, 3)).toBe(0.33);
		expect(computeBoost(1, 0, 1, 3)).toBe(0.33);
	});

	it('учитывает effortFactor и energyFactor', () => {
		expect(computeBoost(100, 33, 2, 1)).toBe(167); // 200 - 33
		expect(computeBoost(100, 33, 1, 2)).toBe(17);  // 50 - 33
	});
});

describe('boost — запись и сброс (§7.6, §7.9)', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('записывает boost во frontmatter заметки', async () => {
		const inputs = baseInputs();
		await writeBoost(app, inputs.task, file, 12.5);
		expect(writeNote).toHaveBeenCalledTimes(1);
		expect(writeNote).toHaveBeenCalledWith(app, file, { boost: 12.5 });
		expect(writeListItem).not.toHaveBeenCalled();
	});

	it('сбрасывает boost заметки — удаление ключа frontmatter', async () => {
		const inputs = baseInputs();
		await resetBoost(app, inputs.task, file);
		expect(writeNote).toHaveBeenCalledWith(app, file, { boost: undefined });
		expect(writeListItem).not.toHaveBeenCalled();
	});

	it('записывает boost параметром пункта списка', async () => {
		const inputs = baseInputs({
			task: { ...defaultTask, source: 'list', itemId: 'tm-aaaaaaaa', line: 3 },
		});
		await writeBoost(app, inputs.task, file, 8);
		expect(writeListItem).toHaveBeenCalledWith(
			app,
			file,
			'tm-aaaaaaaa',
			{ boost: 8 },
		);
		expect(writeNote).not.toHaveBeenCalled();
	});

	it('сбрасывает boost пункта списка — удаление параметра', async () => {
		const inputs = baseInputs({
			task: { ...defaultTask, source: 'list', itemId: undefined, line: 3 },
		});
		await resetBoost(app, inputs.task, file);
		expect(writeListItem).toHaveBeenCalledWith(app, file, 3, {
			boost: '',
		});
		expect(writeNote).not.toHaveBeenCalled();
	});

	it('calculateBoost возвращает target и boost без записи', () => {
		const inputs = baseInputs({ upper: neighbor(100), lower: neighbor(80) });
		const result = calculateBoost(inputs);
		expect(result.target).toBe(90);
		expect(result.boost).toBe(60); // 90*1/1 - 30
		expect(writeNote).not.toHaveBeenCalled();
		expect(writeListItem).not.toHaveBeenCalled();
	});
});
