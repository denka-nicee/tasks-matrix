/**
 * Домены и поддомены (§7.2, FR-4, FR-5).
 * Чистые функции над путями и frontmatter `_domain.md`; не импортируют `obsidian`.
 *
 * - Домен = первый сегмент пути относительно корня; файлы в корне → `inbox`.
 * - Поддомен по пути = весь путь папок внутри домена (`repair/cost`).
 * - `_domain.md` задаёт `label`, `icon`, `weight`, `subdomains[]`, `defaults`;
   отсутствие файла — домен с дефолтами.
 * - Неизвестный поддомен — вес 0.
 * - Порядок доменов: вес убыв., затем label.
 */

import type { DomainDef, SubdomainDef } from '../model/types.js';

export interface SubdomainChoice {
	id: string;     // путь относительно папки домена, сегменты через '/'
	label: string;  // подпись для селекта: сегменты через ' / '
	weight: number; // вес из _domain.md, иначе 0
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
	return typeof value === 'string' && value !== '' ? value : undefined;
}

function coerceWeight(value: unknown): number | undefined {
	if (value === undefined || value === null) return undefined;
	const number = Number(value);
	return Number.isFinite(number) ? number : undefined;
}

/**
 * Разбирает frontmatter `_domain.md` в `DomainDef` (§6.2).
 * Непригодные значения заменяются дефолтами, никогда не бросает.
 */
export function parseDomainFrontmatter(
	frontmatter: Record<string, unknown>,
	domainId: string,
): DomainDef {
	const label = asNonEmptyString(frontmatter.label) ?? domainId;
	const icon = asNonEmptyString(frontmatter.icon) ?? undefined;
	const weight = coerceWeight(frontmatter.weight) ?? 0;
	const subdomains = parseSubdomains(frontmatter.subdomains);
	const defaults = parseDefaults(frontmatter.defaults);
	return { id: domainId, label, icon, weight, subdomains, defaults };
}

function parseSubdomains(value: unknown): SubdomainDef[] {
	if (!Array.isArray(value)) return [];

	const result: SubdomainDef[] = [];
	for (const entry of value) {
		if (typeof entry === 'string') {
			const id = asNonEmptyString(entry);
			if (id === undefined) continue;
			result.push({ id, label: id, weight: 0 });
			continue;
		}
		if (!isPlainObject(entry)) continue;
		const id = asNonEmptyString(entry.id);
		if (id === undefined) continue;
		result.push({
			id,
			label: asNonEmptyString(entry.label) ?? id,
			weight: coerceWeight(entry.weight) ?? 0,
		});
	}
	return result;
}

function parseDefaults(value: unknown): Record<string, string> {
	if (!isPlainObject(value)) return {};

	const defaults: Record<string, string> = {};
	for (const [key, val] of Object.entries(value)) {
		if (typeof val === 'string') defaults[key] = val;
	}
	return defaults;
}

/** Домен файла: первый сегмент пути относительно корня, иначе `inbox`. */
export function domainIdOfPath(relativePath: string): string {
	const folders = relativePath.split('/').slice(0, -1);
	const first = folders[0];
	return first !== undefined ? first : 'inbox';
}

/** Поддомен по пути: весь путь папок внутри домена (`repair/cost`), иначе `undefined`. */
export function subdomainIdOfPath(
	relativePath: string,
): string | undefined {
	const folders = relativePath.split('/').slice(0, -1);
	return folders.length >= 2 ? folders.slice(1).join('/') : undefined;
}

/**
 * Вес поддомена по `_domain.md` домена. Неизвестный поддомен — вес 0 (§7.2).
 */
export function subdomainWeight(
	domain: DomainDef,
	subdomainId: string | undefined,
): number {
	if (subdomainId === undefined) return 0;
	const found = domain.subdomains.find(
		(subdomain) => subdomain.id === subdomainId,
	);
	return found ? found.weight : 0;
}

/** Домен без `_domain.md`: дефолтные значения. */
export function defaultDomain(domainId: string): DomainDef {
	return {
		id: domainId,
		label: domainId,
		icon: undefined,
		weight: 0,
		subdomains: [],
		defaults: {},
	};
}

/**
 * Порядок доменов: вес по убыванию, затем label по возрастанию (§7.2).
 */
export function sortDomains(domains: readonly DomainDef[]): DomainDef[] {
	return [...domains].sort((a, b) => {
		if (b.weight !== a.weight) return b.weight - a.weight;
		return a.label.localeCompare(b.label);
	});
}
