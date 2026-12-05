/**
 * Наследование параметров задачи (§7.3, FR-6).
 * Чистые функции; не импортируют `obsidian`.
 *
 * Порядок приоритета (от сильного к слабому):
 *   значение параметра пункта > frontmatter файла > `defaults` домена > встроенные.
 * Встроенные: `status: todo`, `boost: 0`, остальные
 * (`priority`, `due`, `effort`, `energy`, `completed`) — не заданы.
 */

import type { Status } from '../model/types.js';

export interface InheritedParams {
	status: Status;
	priority?: string;
	due?: string;
	effort?: string;
	energy?: string;
	completed?: string;
	boost: number;
}

const BUILTIN: InheritedParams = {
	status: 'todo',
	boost: 0,
};

function asStatus(value: unknown): Status {
	if (
		value === 'todo' ||
		value === 'doing' ||
		value === 'done' ||
		value === 'canceled'
	) {
		return value;
	}
	return 'todo';
}

function asString(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined;
}

function asBoost(value: unknown): number | undefined {
	if (typeof value === 'number') {
		return Number.isFinite(value) ? value : undefined;
	}
	if (typeof value === 'string') {
		const number = Number(value);
		return Number.isFinite(number) ? number : undefined;
	}
	return undefined;
}

function firstDefined<T>(...values: Array<T | undefined>): T | undefined {
	for (const value of values) {
		if (value !== undefined) return value;
	}
	return undefined;
}

/**
 * Параметры заметки: frontmatter > `defaults` домена > встроенные (§7.3).
 */
export function inheritNote(
	frontmatter: Record<string, unknown>,
	defaults: Record<string, string>,
): InheritedParams {
	return {
		status: frontmatter.status !== undefined
			? asStatus(frontmatter.status)
			: firstDefined(asStatus(defaults.status), BUILTIN.status) ??
				BUILTIN.status,
		priority: firstDefined(
			asString(frontmatter.priority),
			defaults.priority,
		),
		due: firstDefined(asString(frontmatter.due), defaults.due),
		effort: firstDefined(asString(frontmatter.effort), defaults.effort),
		energy: firstDefined(asString(frontmatter.energy), defaults.energy),
		completed: firstDefined(
			asString(frontmatter.completed),
			defaults.completed,
		),
		boost:
			asBoost(frontmatter.boost) ??
			asBoost(defaults.boost) ??
			BUILTIN.boost,
	};
}

/**
 * Параметры пункта списка:
 * параметр пункта > frontmatter списка > `defaults` домена > встроенные (§7.3).
 */
export function inheritListItem(
	item: {
		priority?: string | undefined;
		due?: string | undefined;
		effort?: string | undefined;
		energy?: string | undefined;
		boost?: number | undefined;
		status?: Status | undefined;
		completed?: string | undefined;
	},
	fileFrontmatter: Record<string, unknown>,
	defaults: Record<string, string>,
): InheritedParams {
	return {
		status: item.status ?? BUILTIN.status,
		priority: firstDefined(
			item.priority,
			asString(fileFrontmatter.priority),
			defaults.priority,
		),
		due: firstDefined(item.due, asString(fileFrontmatter.due), defaults.due),
		effort: firstDefined(
			item.effort,
			asString(fileFrontmatter.effort),
			defaults.effort,
		),
		energy: firstDefined(
			item.energy,
			asString(fileFrontmatter.energy),
			defaults.energy,
		),
		completed: firstDefined(
			item.completed,
			asString(fileFrontmatter.completed),
			defaults.completed,
		),
		boost:
			firstDefined(
				asBoost(item.boost),
				asBoost(fileFrontmatter.boost),
				asBoost(defaults.boost),
			) ?? BUILTIN.boost,
	};
}
