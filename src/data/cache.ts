/**
 * Кэш разбора и вспомогательные примитивы производительности (§7.12, NFR-2).
 *
 * - `ParseCache<T>`: `path → { mtime, size, value }`; попадание — только при
 *   совпадении `mtime` и `size`, иначе запись перечитывается.
 * - `createDebouncer`: склеивает серию событий в один вызов через `delayMs`.
 * - `mapLimit`: выполняет асинхронные задачи с ограничением параллелизма,
 *   сохраняя порядок результатов.
 *
 * Чистый модуль без `obsidian`.
 */

export const DEFAULT_DEBOUNCE_MS = 250;
export const MAX_PARALLEL_READS = 8;

export interface CacheEntry<T> {
	mtime: number;
	size: number;
	value: T;
}

export class ParseCache<T> {
	private readonly entries = new Map<string, CacheEntry<T>>();

	/** Значение из кэша, если файл не изменился (`mtime` и `size` совпали). */
	get(path: string, mtime: number, size: number): T | undefined {
		const entry = this.entries.get(path);
		if (entry === undefined) return undefined;
		return entry.mtime === mtime && entry.size === size ? entry.value : undefined;
	}

	set(path: string, mtime: number, size: number, value: T): void {
		this.entries.set(path, { mtime, size, value });
	}

	invalidate(path: string): void {
		this.entries.delete(path);
	}

	clear(): void {
		this.entries.clear();
	}

	get size(): number {
		return this.entries.size;
	}
}

export interface Debouncer {
	schedule(): void;
	cancel(): void;
}

/** Один вызов `onFire` через `delayMs` после последнего `schedule()` (§7.12). */
export function createDebouncer(
	delayMs: number,
	onFire: () => void,
): Debouncer {
	let timer: number | undefined;
	const cancel = (): void => {
		if (timer !== undefined) {
			window.clearTimeout(timer);
			timer = undefined;
		}
	};
	return {
		schedule: () => {
			cancel();
			timer = window.setTimeout(() => {
				timer = undefined;
				onFire();
			}, delayMs);
		},
		cancel,
	};
}

/**
 * `fn` для каждого элемента, не более `limit` одновременно; результат —
 * в порядке исходного массива. Ошибка элемента пробрасывается наверх.
 */
export async function mapLimit<T, R>(
	items: readonly T[],
	limit: number,
	fn: (item: T) => Promise<R>,
): Promise<R[]> {
	const results = new Array<R>(items.length);
	let next = 0;
	const workerCount = Math.max(1, Math.min(limit, items.length));
	const workers: Promise<void>[] = [];

	for (let worker = 0; worker < workerCount; worker++) {
		workers.push(
			(async (): Promise<void> => {
				while (true) {
					const index = next++;
					if (index >= items.length) return;
					results[index] = await fn(items[index] as T);
				}
			})(),
		);
	}

	await Promise.all(workers);
	return results;
}
