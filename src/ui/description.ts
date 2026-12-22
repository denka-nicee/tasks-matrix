/**
 * Ленивое описание заметки (§7.12, NFR-2).
 *
 * Тело заметки не читается при сканировании; оно подгружается при наведении
 * или раскрытии карточки и кэшируется до изменения файла (`mtime`).
 * Первый непустой абзац тела используется как подсказка карточки.
 *
 * `src/data` может импортировать `obsidian`.
 */

import { TFile } from 'obsidian';
import type { App } from 'obsidian';

const DEFAULT_MAX_LENGTH = 200;

export interface DescriptionLoader {
	/** Уже загруженное описание без I/O. */
	peek(path: string): string | undefined;
	/** Загрузить описание (с кэшем); `undefined`, если файл недоступен. */
	load(path: string): Promise<string | undefined>;
	/** Сбросить кэш файла после записи. */
	invalidate(path: string): void;
}

/** Первый непустой абзац тела без frontmatter, сжатый до одной строки. */
export function summarizeBody(body: string, maxLength = DEFAULT_MAX_LENGTH): string {
	const withoutFrontmatter = body.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
	const paragraphs = withoutFrontmatter.split(/\r?\n\s*\r?\n/);
	for (const paragraph of paragraphs) {
		const text = paragraph
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter((line) => line !== '' && !line.startsWith('#'))
			.join(' ')
			.replace(/\s+/g, ' ')
			.trim();
		if (text !== '') {
			return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
		}
	}
	return '';
}

type ReadableVault = {
	cachedRead?: (file: TFile) => Promise<string>;
	read: (file: TFile) => Promise<string>;
};

export function createDescriptionLoader(
	app: App,
	maxLength = DEFAULT_MAX_LENGTH,
): DescriptionLoader {
	const cache = new Map<string, { mtime: number; text: string }>();
	const pending = new Map<string, Promise<string | undefined>>();
	const vault = app.vault as unknown as ReadableVault;

	const read = async (file: TFile): Promise<string> => {
		return typeof vault.cachedRead === 'function'
			? vault.cachedRead(file)
			: vault.read(file);
	};

	return {
		peek(path: string): string | undefined {
			return cache.get(path)?.text;
		},

		load(path: string): Promise<string | undefined> {
			const file = app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile)) return Promise.resolve(undefined);

			const cached = cache.get(path);
			if (cached !== undefined && cached.mtime === file.stat.mtime) {
				return Promise.resolve(cached.text);
			}

			const inFlight = pending.get(path);
			if (inFlight !== undefined) return inFlight;

			const request = read(file)
				.then((body) => {
					const text = summarizeBody(body, maxLength);
					cache.set(path, { mtime: file.stat.mtime, text });
					return text;
				})
				.catch((error: unknown) => {
					console.error(`Auto Eisenhower Matrix: failed to read description ${path}`, error);
					return undefined;
				})
				.finally(() => {
					pending.delete(path);
				});

			pending.set(path, request);
			return request;
		},

		invalidate(path: string): void {
			cache.delete(path);
		},
	};
}
