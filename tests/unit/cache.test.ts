import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	DEFAULT_DEBOUNCE_MS,
	MAX_PARALLEL_READS,
	ParseCache,
	createDebouncer,
	mapLimit,
} from '../../src/data/cache.js';

describe('ParseCache (§7.12)', () => {
	it('хранит значение и отдаёт его только при совпадении mtime и size', () => {
		const cache = new ParseCache<string[]>();
		cache.set('Tasks/A.md', 100, 10, ['a']);

		expect(cache.get('Tasks/A.md', 100, 10)).toEqual(['a']);
		expect(cache.get('Tasks/A.md', 101, 10)).toBeUndefined();
		expect(cache.get('Tasks/A.md', 100, 11)).toBeUndefined();
		expect(cache.get('Tasks/B.md', 100, 10)).toBeUndefined();
	});

	it('invalidate удаляет один файл, clear — все', () => {
		const cache = new ParseCache<number>();
		cache.set('A', 1, 1, 1);
		cache.set('B', 1, 1, 2);
		expect(cache.size).toBe(2);

		cache.invalidate('A');
		expect(cache.get('A', 1, 1)).toBeUndefined();
		expect(cache.get('B', 1, 1)).toBe(2);

		cache.clear();
		expect(cache.size).toBe(0);
	});
});

describe('createDebouncer (§7.12)', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('серия вызовов даёт один вызов через 250 мс', () => {
		vi.useFakeTimers();
		const onFire = vi.fn();
		const debouncer = createDebouncer(DEFAULT_DEBOUNCE_MS, onFire);

		debouncer.schedule();
		vi.advanceTimersByTime(100);
		debouncer.schedule();
		vi.advanceTimersByTime(100);
		debouncer.schedule();
		expect(onFire).not.toHaveBeenCalled();

		vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS);
		expect(onFire).toHaveBeenCalledTimes(1);
	});

	it('cancel отменяет запланированный вызов', () => {
		vi.useFakeTimers();
		const onFire = vi.fn();
		const debouncer = createDebouncer(DEFAULT_DEBOUNCE_MS, onFire);

		debouncer.schedule();
		debouncer.cancel();
		vi.advanceTimersByTime(DEFAULT_DEBOUNCE_MS * 2);
		expect(onFire).not.toHaveBeenCalled();
	});
});

describe('mapLimit (§7.12)', () => {
	it('ограничивает параллелизм и сохраняет порядок', async () => {
		let active = 0;
		let peak = 0;
		const items = Array.from({ length: 20 }, (_, index) => index);

		const results = await mapLimit(items, 4, async (item) => {
			active++;
			peak = Math.max(peak, active);
			await Promise.resolve();
			active--;
			return item * 2;
		});

		expect(peak).toBeLessThanOrEqual(4);
		expect(results).toEqual(items.map((item) => item * 2));
	});

	it('пустой массив и лимит больше длины', async () => {
		expect(await mapLimit([], 4, async (item) => item)).toEqual([]);
		expect(await mapLimit([1, 2], MAX_PARALLEL_READS, async (item) => item + 1)).toEqual([2, 3]);
	});

	it('пробрасывает ошибку элемента', async () => {
		await expect(
			mapLimit([1, 2, 3], 2, async (item) => {
				if (item === 2) throw new Error('boom');
				return item;
			}),
		).rejects.toThrow('boom');
	});
});
