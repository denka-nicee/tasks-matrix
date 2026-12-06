/**
 * Command `insert-properties` (FR-20).
 * Inserts missing template keys into frontmatter without overwriting existing values.
 * Works for note/task files and list files (type: list).
 */

import { App, Notice, TFile } from 'obsidian';

import { t } from '../i18n/index.js';
import { collectDomains } from '../data/domains-ops.js';
import type { TaskMatrixSettings } from '../model/types.js';

const NOTE_KEYS = [
	'type',
	'subdomain',
	'priority',
	'due',
	'effort',
	'energy',
	'status',
	'completed',
	'quadrant',
	'boost',
	'link',
] as const;

const LIST_KEYS = ['type', 'weight', 'subdomain'] as const;

const DOMAIN_KEYS = ['type', 'label', 'weight', 'subdomains', 'defaults'] as const;

export interface InsertPropertiesOptions {
	invalidateFile?: (path: string) => void;
	refresh?: () => void;
	/** Settings used to suggest a real subdomain value. */
	settings?: TaskMatrixSettings;
}

function stripCr(line: string | undefined): string {
	return (line ?? '').replace(/\r$/, '');
}

function eolOf(body: string): string {
	return body.includes('\r\n') ? '\r\n' : '\n';
}

function detectType(app: App, file: TFile, body: string): 'list' | 'note' | 'domain' {
	const cached = app.metadataCache.getCache(file.path)?.frontmatter as Record<string, unknown> | undefined;
	const cachedType: unknown = cached?.type;
	if (file.basename === '_domain' || cachedType === 'domain') return 'domain';
	if (typeof cachedType === 'string') {
		return cachedType === 'list' ? 'list' : 'note';
	}

	const lines = body.split('\n');
	if (stripCr(lines[0]) !== '---') return 'note';
	for (let i = 1; i < lines.length; i++) {
		if (stripCr(lines[i]) === '---') break;
		const match = stripCr(lines[i]).match(/^type\s*:\s*(.*)$/);
		if (match !== null) {
			const v = (match[1] ?? '').trim();
			if (v === 'list') return 'list';
			if (v === 'domain') return 'domain';
			return 'note';
		}
	}
	return 'note';
}

function suggestedSubdomain(app: App, file: TFile, settings?: TaskMatrixSettings): string | undefined {
	if (!settings) return undefined;
	const root = settings.tasksRoot.replace(/^\/+|\/+$/g, '');
	const relative = root && file.path.startsWith(`${root}/`) ? file.path.slice(root.length + 1) : file.path;
	const domainId = relative.includes('/') ? relative.split('/')[0] : '';
	if (!domainId) return undefined;
	const domain = collectDomains(app, settings).find((d) => d.id === domainId);
	const first = domain?.subdomains?.[0];
	return first?.id;
}

function defaultValue(key: string, type: 'list' | 'note' | 'domain', subdomainHint?: string): string {
	if (key === 'type') return type === 'domain' ? 'domain' : type === 'list' ? 'list' : 'task';
	if (key === 'status') return 'todo';
	if (key === 'weight') return '0';
	if (key === 'subdomains') return '[]';
	if (key === 'defaults') return '{}';
	if (key === 'subdomain') return subdomainHint ?? '';
	return '';
}

function addMissingKeys(
	body: string,
	templateKeys: readonly string[],
	type: 'list' | 'note' | 'domain',
	subdomainHint?: string,
): string {
	const eol = eolOf(body);
	const suffix = eol === '\r\n' ? '\r' : '';
	const lines = body.split('\n');

	if (stripCr(lines[0]) !== '---') {
		const block = ['---', ...templateKeys.map((key) => {
			const val = defaultValue(key, type, subdomainHint);
			return val ? `${key}: ${val}` : `${key}:`;
		}), '---', ''].join(eol);
		return block + body;
	}

	let closing = -1;
	for (let i = 1; i < lines.length; i++) {
		if (stripCr(lines[i]) === '---') {
			closing = i;
			break;
		}
	}
	if (closing === -1) return body;

	const existing = new Set<string>();
	for (let i = 1; i < closing; i++) {
		const match = stripCr(lines[i]).match(/^([A-Za-z0-9_-]+)\s*:/);
		if (match !== null && match[1] !== undefined) existing.add(match[1]);
	}

	const missing = templateKeys.filter((key) => !existing.has(key));
	if (missing.length === 0) return body;

	const inserted = missing.map((key) => {
		const val = key === 'type'
			? (type === 'domain' ? 'domain' : type === 'list' ? 'list' : 'task')
			: defaultValue(key, type, subdomainHint);
		return `${key}:${val ? ' ' + val : ''}${suffix}`;
	});
	const nextLines = [
		...lines.slice(0, closing),
		...inserted,
		...lines.slice(closing),
	];
	return nextLines.join('\n');
}

/**
 * Insert missing template properties into the active (or given) file.
 * Existing values are never overwritten.
 */
export async function insertProperties(
	app: App,
	file?: TFile | null,
	options: InsertPropertiesOptions = {},
): Promise<void> {
	const { invalidateFile, refresh, settings } = options;
	const target = file ?? app.workspace.getActiveFile();
	if (!(target instanceof TFile)) return;

	if (!app.vault.getAbstractFileByPath(target.path)) {
		new Notice(t('notice.conflict', { name: target.basename }));
		invalidateFile?.(target.path);
		return;
	}

	const body = await app.vault.read(target);
	const type = detectType(app, target, body);
	const keys = type === 'domain' ? DOMAIN_KEYS : type === 'list' ? LIST_KEYS : NOTE_KEYS;
	const subHint = type === 'note' || type === 'list' ? suggestedSubdomain(app, target, settings) : undefined;
	const next = addMissingKeys(body, keys, type, subHint);
	if (next === body) return;

	await app.vault.modify(target, next);
	invalidateFile?.(target.path);
	refresh?.();
}
