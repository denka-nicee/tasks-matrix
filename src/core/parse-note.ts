/**
 * Pure parser for `type: task` notes (§6.1, §6.4, §7.1, FR-2).
 *
 * Turns a note file (frontmatter + body) into a raw `Task` with
 * `source: 'note'`. Imports nothing from Obsidian or Node.
 *
 * - `frontmatter.type === 'list'` → `undefined` (файл-списка, не заметка).
 * - `title` = `basename` без `.md`.
 * - `displayTitle` = `frontmatter.link`, иначе алиас/цель первой ссылки
 *   `[[target|alias]]` в теле, иначе `title`.
 * - Поля из frontmatter: `subdomain`, `priority`, `due`, `effort`,
 *   `energy`, `status`, `completed`, `quadrant`, `boost`, `link`.
 * - `description` = тело целиком (если передано).
 * - Прогресс подзадач по всем чекбоксам тела.
 * - Битые значения игнорируются/приводятся к дефолтам, никогда не бросает.
 */

import type { Quadrant, Status, Task } from '../model/types.js';

export interface NoteInput {
	path: string;
	basename: string;
	frontmatter: Record<string, unknown>;
	body?: string;
}

const LINK_RE = /\[\[([^|\]]+)(?:\|([^\]]*))?\]\]/;
const CHECKBOX_RE = /^[ \t]*[-*+]\s+\[(.)\]/;

const STATUS_BY_VALUE: Record<string, Status> = {
	todo: 'todo',
	doing: 'doing',
	done: 'done',
	canceled: 'canceled',
};

function asString(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined;
}

function statusOf(value: unknown): Status {
	if (typeof value === 'string') {
		const status = STATUS_BY_VALUE[value];
		if (status !== undefined) return status;
	}
	return 'todo';
}

function manualQuadrantOf(value: unknown): Quadrant | undefined {
	if (
		value === 'q1' ||
		value === 'q2' ||
		value === 'q3' ||
		value === 'q4'
	) {
		return value;
	}
	return undefined;
}

function boostOf(value: unknown): number | undefined {
	if (typeof value === 'string') {
		const number = Number(value);
		if (Number.isFinite(number)) return number;
		return undefined;
	}
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	return undefined;
}

function progressOf(body: string | undefined): { total: number; done: number } {
	let total = 0;
	let done = 0;
	if (body !== undefined) {
		for (const line of body.split('\n')) {
			const match = line.match(CHECKBOX_RE);
			if (match === null) continue;
			total += 1;
			if (match[1] === 'x' || match[1] === 'X') done += 1;
		}
	}
	return { total, done };
}

/**
 * Разбирает заметку-задачу в сырую задачу модели.
 * Возвращает `undefined` для файлов-списков (`type: list`).
 */
export function parseNote(
	{ path, basename, frontmatter, body }: NoteInput,
	resolveLink: (target: string) => string | undefined,
): Task | undefined {
	// §7.1 п.4: `type: list` — файл-списка, не заметка-задача.
	if (frontmatter.type === 'list') return undefined;

	const title = basename.endsWith('.md') ? basename.slice(0, -3) : basename;

	// displayTitle: frontmatter.link → [[alias|target]] в теле → имя файла.
	// linkTarget/linkPath берутся только из frontmatter.link (связанная заметка).
	let displayTitle = title;
	let linkTarget: string | undefined;
	let linkPath: string | undefined;

	const link = asString(frontmatter.link);
	if (link !== undefined && link !== '') {
		linkTarget = link;
		displayTitle = link;
		const resolved = resolveLink(link);
		if (resolved !== undefined && resolved !== '') {
			linkPath = resolved;
		}
	} else if (body !== undefined) {
		const match = body.match(LINK_RE);
		if (match !== null) {
			const target = match[1] ?? '';
			const alias = match[2];
			displayTitle = alias !== undefined && alias !== '' ? alias : target;
		}
	}

	const { total, done } = progressOf(body);
	const manualQuadrant = manualQuadrantOf(frontmatter.quadrant);

	const task: Task = {
		id: `note:${path}`,
		source: 'note',
		filePath: path,
		title,
		displayTitle,
		...(linkTarget !== undefined ? { linkTarget } : {}),
		...(linkPath !== undefined && linkPath !== '' ? { linkPath } : {}),
		domain: 'inbox',
		subdomain: asString(frontmatter.subdomain),
		listWeight: 0,
		priority: asString(frontmatter.priority),
		due: asString(frontmatter.due),
		effort: asString(frontmatter.effort),
		energy: asString(frontmatter.energy),
		status: statusOf(frontmatter.status),
		completed: asString(frontmatter.completed),
		manualQuadrant,
		quadrant: manualQuadrant ?? 'q4',
		quadrantSource: manualQuadrant !== undefined ? 'manual' : 'auto',
		boost: boostOf(frontmatter.boost),
		...(body !== undefined ? { description: body } : {}),
		subtasks: { total, done },
		order: 0,
	};
	return task;
}
