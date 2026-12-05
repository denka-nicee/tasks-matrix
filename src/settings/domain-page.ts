/**
 * Domains settings page (§7.2, §7.14, FR-4, FR-21).
 *
 * Rendered imperatively through `SettingDefinitionPage.page` because it needs
 * vault reads/writes:
 * - lists first-level folders under `tasksRoot` plus `inbox` when files live in
 *   the root itself;
 * - label, icon and weight of each domain are editable;
 * - subdomains are listed with editable labels/weights;
 * - adding a domain creates `<root>/<id>/` and an `_domain.md`;
 * - adding/editing a subdomain (or weight/icon) writes the domain's
 *   `_domain.md`.
 *
 * `getSettingDefinitions()` only constructs the page factory; every vault read
 * happens in `display()`.
 */

import { SettingPage, TFile, TFolder, Notice } from 'obsidian';
import type { App } from 'obsidian';

import { parseDomainFrontmatter, sortDomains } from '../core/domain.js';
import type { DomainDef, SubdomainDef } from '../model/types.js';
import { createEl } from '../view/render.js';
import { promptText } from '../ui/prompt.js';
import { t } from '../i18n/index.js';

const DOMAIN_FILE = '_domain.md';
const PREFIX = 'task-matrix';
const INVALID_ID_CHARS = /[\\/:*?"<>|]/g;

export interface DomainsPageOptions {
	app: App;
	/** Current `tasksRoot`; read lazily so renames are picked up on redisplay. */
	getRoot: () => string;
	/** Called after a domain file/folder was written. */
	onChange?: () => void;
}

function normalizeRoot(root: string): string {
	return root.replace(/^\/+|\/+$/g, '');
}

function baseName(path: string): string {
	return path.split('/').pop() ?? path;
}

function sanitizeId(id: string): string {
	return id.trim().replace(INVALID_ID_CHARS, '-');
}

function domainFolderPath(root: string, id: string): string {
	return root ? `${root}/${id}` : id;
}

function domainFilePath(root: string, id: string): string {
	return `${domainFolderPath(root, id)}/${DOMAIN_FILE}`;
}

function quote(value: string): string {
	return JSON.stringify(value);
}

/** Serializes a domain to the `_domain.md` frontmatter shape (§6.2). */
export function serializeDomainFile(domain: DomainDef): string {
	const lines: string[] = ['---'];
	lines.push(`label: ${quote(domain.label)}`);
	if (domain.icon) lines.push(`icon: ${quote(domain.icon)}`);
	lines.push(`weight: ${domain.weight}`);

	if (domain.subdomains.length === 0) {
		lines.push('subdomains: []');
	} else {
		lines.push('subdomains:');
		for (const subdomain of domain.subdomains) {
			lines.push(`  - id: ${quote(subdomain.id)}`);
			lines.push(`    label: ${quote(subdomain.label)}`);
			lines.push(`    weight: ${subdomain.weight}`);
		}
	}

	const defaultKeys = Object.keys(domain.defaults);
	if (defaultKeys.length === 0) {
		lines.push('defaults: {}');
	} else {
		lines.push('defaults:');
		for (const key of defaultKeys) {
			lines.push(`  ${quote(key)}: ${quote(domain.defaults[key] ?? '')}`);
		}
	}

	lines.push('---', '');
	return lines.join('\n');
}

/** Domains under `tasksRoot`, sorted by weight; `inbox` for root-level files. */
export function listDomains(app: App, tasksRoot: string): DomainDef[] {
	const root = normalizeRoot(tasksRoot);
	const rootFile = app.vault.getAbstractFileByPath(root);
	if (!(rootFile instanceof TFolder)) return [];

	const domains: DomainDef[] = [];
	let hasRootFiles = false;

	for (const child of rootFile.children) {
		const name = baseName(child.path);
		if (child instanceof TFolder) {
			const frontmatter = app.metadataCache.getCache(
				domainFilePath(root, name),
			)?.frontmatter;
			domains.push(parseDomainFrontmatter(frontmatter ?? {}, name));
		} else if (child instanceof TFile) {
			hasRootFiles = true;
		}
	}

	if (hasRootFiles) {
		const frontmatter = app.metadataCache.getCache(
			domainFilePath(root, 'inbox'),
		)?.frontmatter;
		domains.push(parseDomainFrontmatter(frontmatter ?? {}, 'inbox'));
	}

	return sortDomains(domains);
}

async function ensureFolder(app: App, path: string): Promise<void> {
	if (!path) return;
	if (app.vault.getAbstractFileByPath(path)) return;
	await app.vault.createFolder(path);
}

function applyDomainToFrontmatter(
	frontmatter: Record<string, unknown>,
	domain: DomainDef,
): void {
	frontmatter.label = domain.label;
	frontmatter.weight = domain.weight;
	if (domain.icon) {
		frontmatter.icon = domain.icon;
	} else {
		delete frontmatter.icon;
	}
	frontmatter.subdomains = domain.subdomains.map((subdomain) => ({
		id: subdomain.id,
		label: subdomain.label,
		weight: subdomain.weight,
	}));
	frontmatter.defaults = { ...domain.defaults };
}

/** Writes `domain` to `<root>/<id>/_domain.md`, creating the folder/file. */
export async function saveDomain(
	app: App,
	tasksRoot: string,
	domain: DomainDef,
): Promise<void> {
	const root = normalizeRoot(tasksRoot);
	await ensureFolder(app, root);
	await ensureFolder(app, domainFolderPath(root, domain.id));

	const path = domainFilePath(root, domain.id);
	const existing = app.vault.getAbstractFileByPath(path);

	if (existing instanceof TFile && app.fileManager) {
		await app.fileManager.processFrontMatter(
			existing,
			(frontmatter: Record<string, unknown>) => {
				applyDomainToFrontmatter(frontmatter, domain);
			},
		);
		return;
	}

	const content = serializeDomainFile(domain);
	if (existing instanceof TFile) {
		await app.vault.modify(existing, content);
	} else {
		await app.vault.create(path, content);
	}
}

/**
 * Creates `<root>/<id>/` with an empty `_domain.md`.
 *
 * If a domain config already exists at that path, it is left untouched and
 * `null` is returned: re-adding an existing domain must never overwrite its
 * weight/subdomains/icon (data-loss guard).
 */
export async function addDomain(
	app: App,
	tasksRoot: string,
	id: string,
	label?: string,
): Promise<DomainDef | null> {
	const cleanId = sanitizeId(id);
	if (!cleanId) return null;

	const root = normalizeRoot(tasksRoot);
	if (app.vault.getAbstractFileByPath(domainFilePath(root, cleanId))) {
		return null;
	}

	const domain: DomainDef = {
		id: cleanId,
		label: label?.trim() || cleanId,
		weight: 0,
		subdomains: [],
		defaults: {},
	};
	await saveDomain(app, tasksRoot, domain);
	return domain;
}

function numberValue(input: HTMLInputElement, fallback: number): number {
	const parsed = Number(input.value);
	return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Imperative page registered as `type: 'page'` in the settings tab.
 */
export class DomainsPage extends SettingPage {
	private readonly options: DomainsPageOptions;

	constructor(options: DomainsPageOptions) {
		super();
		this.options = options;
		this.title = t('settings.section.domains');
	}

	display(): void {
		const { app, getRoot } = this.options;
		const root = normalizeRoot(getRoot());

		this.containerEl.replaceChildren();

		const domains = listDomains(app, root);
		if (domains.length === 0) {
			this.containerEl.appendChild(
				createEl('p', {
					cls: `${PREFIX}-settings-empty`,
					text: t('view.empty.title'),
				}),
			);
		}

		for (const domain of domains) {
			this.containerEl.appendChild(this.renderDomain(domain, root));
		}

		this.containerEl.appendChild(this.renderAddDomain(root));
	}

	private renderDomain(domain: DomainDef, root: string): HTMLElement {
		const { app, onChange } = this.options;
		const block = createEl('div', { cls: `${PREFIX}-settings-domain` });

		const header = createEl('div', { cls: `${PREFIX}-settings-domain-header` });
		header.appendChild(
			createEl('strong', {
				cls: `${PREFIX}-settings-domain-name`,
				text: domain.label,
			}),
		);
		header.appendChild(
			createEl('span', {
				cls: `${PREFIX}-settings-domain-id`,
				text: domain.id,
			}),
		);
		block.appendChild(header);

		const persist = async (): Promise<void> => {
			try {
				await saveDomain(app, root, domain);
				onChange?.();
			} catch (error) {
				console.error('[task-matrix] failed to save domain', error);
			}
		};

		// Icon.
		const iconInput = createEl('input', {
			cls: `${PREFIX}-settings-domain-icon`,
			attr: { type: 'text', placeholder: 'icon', 'aria-label': 'icon' },
		}) as HTMLInputElement;
		iconInput.value = domain.icon ?? '';
		iconInput.addEventListener('change', () => {
			const value = iconInput.value.trim();
			domain.icon = value === '' ? undefined : value;
			void persist();
		});
		block.appendChild(iconInput);

		// Weight.
		const weightInput = createEl('input', {
			cls: `${PREFIX}-settings-domain-weight`,
			attr: {
				type: 'number',
				step: '1',
				placeholder: 'weight',
				'aria-label': 'weight',
			},
		}) as HTMLInputElement;
		weightInput.value = String(domain.weight);
		weightInput.addEventListener('change', () => {
			domain.weight = numberValue(weightInput, domain.weight);
			void persist();
		});
		block.appendChild(weightInput);

		// Subdomains.
		const subList = createEl('div', { cls: `${PREFIX}-settings-subdomains` });
		for (const subdomain of domain.subdomains) {
			subList.appendChild(this.renderSubdomain(domain, subdomain, persist));
		}
		block.appendChild(subList);

		const addSubdomain = createEl('button', {
			cls: `${PREFIX}-settings-add-subdomain`,
			attr: { type: 'button' },
			text: `${t('panel.button.add')} ${t('form.field.subdomain')}`,
		});
		addSubdomain.addEventListener('click', () => {
			void (async () => {
				const value = await promptText({ title: t('form.field.subdomain') });
				const id = value ? sanitizeId(value) : '';
				if (!id || domain.subdomains.some((item) => item.id === id)) return;
				domain.subdomains.push({ id, label: id, weight: 0 });
				try {
					await persist();
					this.display();
				} catch (error) {
					console.error('[task-matrix] failed to add subdomain', error);
					new Notice(t('notice.error'));
				}
			})();
		});
		block.appendChild(addSubdomain);

		return block;
	}

	private renderSubdomain(
		domain: DomainDef,
		subdomain: SubdomainDef,
		persist: () => Promise<void>,
	): HTMLElement {
		const row = createEl('div', { cls: `${PREFIX}-settings-subdomain` });
		row.appendChild(
			createEl('span', {
				cls: `${PREFIX}-settings-subdomain-id`,
				text: subdomain.id,
			}),
		);

		const weightInput = createEl('input', {
			cls: `${PREFIX}-settings-subdomain-weight`,
			attr: {
				type: 'number',
				step: '1',
				placeholder: 'weight',
				'aria-label': 'subdomain weight',
			},
		}) as HTMLInputElement;
		weightInput.value = String(subdomain.weight);
		weightInput.addEventListener('change', () => {
			subdomain.weight = numberValue(weightInput, subdomain.weight);
			void persist();
		});
		row.appendChild(weightInput);

		return row;
	}

	private renderAddDomain(root: string): HTMLElement {
		const { app, onChange } = this.options;
		const button = createEl('button', {
			cls: `${PREFIX}-settings-add-domain`,
			attr: { type: 'button' },
			text: `${t('panel.button.add')} ${t('settings.section.domains')}`,
		});
		button.addEventListener('click', () => {
			void (async () => {
				const value = await promptText({ title: t('settings.section.domains') });
				const id = value ? sanitizeId(value) : '';
				if (!id) return;
				try {
					const created = await addDomain(app, root, id);
					if (created === null) {
						new Notice(t('notice.error'));
						return;
					}
					onChange?.();
					this.display();
				} catch (error) {
					console.error('[task-matrix] failed to add domain', error);
					new Notice(t('notice.error'));
				}
			})();
		});
		return button;
	}
}
