import { describe, expect, it, vi } from 'vitest';
import { App, TFile, TFolder } from 'obsidian';

import { parseDomainFrontmatter } from '../src/core/domain.js';
import {
	addSubdomainToDomain,
	collectSubdomains,
	domainFilePath,
} from '../src/data/domains-ops.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import type { TaskMatrixSettings } from '../src/model/types.js';

const makeFolder = (path: string): TFolder =>
	new (TFolder as unknown as new (path: string) => TFolder)(path);

const makeFile = (path: string): TFile =>
	new (TFile as unknown as new (path: string) => TFile)(path);

function settingsWithRoot(tasksRoot: string): TaskMatrixSettings {
	return { ...DEFAULT_SETTINGS, tasksRoot };
}

function setLoadedFiles(app: App, entries: Array<TFile | TFolder>): void {
	(app.vault as unknown as { allLoadedFiles: Array<TFile | TFolder> }).allLoadedFiles = entries;
}

function setFrontmatter(
	app: App,
	path: string,
	frontmatter: Record<string, unknown>,
): void {
	const original = app.metadataCache.getCache.bind(app.metadataCache);
	app.metadataCache.getCache = (target: string) => {
		if (target === path) return { frontmatter };
		return original(target);
	};
}

describe('domain — строки и объекты subdomains (§4.1, §5.1)', () => {
	it('строки читаются как поддомены с весом 0, невалидные пропускаются', () => {
		const domain = parseDomainFrontmatter(
			{
				subdomains: [
					{ id: 'bpms', label: 'BPMS', weight: 2 },
					'legacy',
					'',
					42,
					null,
				],
			},
			'Work',
		);
		expect(domain.subdomains).toEqual([
			{ id: 'bpms', label: 'BPMS', weight: 2 },
			{ id: 'legacy', label: 'legacy', weight: 0 },
		]);
	});

	it('subdomainWeight ищет по полному id', () => {
		const domain = parseDomainFrontmatter(
			{
				subdomains: [
					{ id: 'repair', weight: 5 },
					{ id: 'repair/cost', weight: 1 },
				],
			},
			'Work',
		);
		expect(domain.subdomains.find((s) => s.id === 'repair/cost')?.weight).toBe(1);
	});
});

describe('collectSubdomains (§4.1, §5.1)', () => {
	it('объединяет папки любой глубины (включая пустые) и записи _domain.md', () => {
		const app = new App();
		const settings = settingsWithRoot('Tasks');
		setLoadedFiles(app, [
			makeFolder('Tasks'),
			makeFolder('Tasks/Work'),
			makeFolder('Tasks/Work/repair'),
			makeFolder('Tasks/Work/repair/cost'),
			makeFolder('Tasks/Work/empty'),
			makeFolder('Tasks/Other/ignored'),
			makeFile(domainFilePath(settings, 'Work')),
		]);
		setFrontmatter(app, domainFilePath(settings, 'Work'), {
			subdomains: [
				{ id: 'bpms', label: 'BPMS', weight: 3 },
				{ id: 'repair', weight: 2 },
				'legacy',
			],
		});

		const result = collectSubdomains(app, settings, 'Work');
		const ids = result.map((choice) => choice.id);

		expect(ids).toEqual(expect.arrayContaining(['bpms', 'repair', 'repair/cost', 'empty', 'legacy']));
		expect(ids).not.toContain('ignored');
		expect(new Set(ids).size).toBe(ids.length);
		expect(result[0]).toEqual({ id: 'bpms', label: 'bpms', weight: 3 });
		expect(result[1]).toEqual({ id: 'repair', label: 'repair', weight: 2 });
		expect(result.find((choice) => choice.id === 'repair/cost')).toEqual({
			id: 'repair/cost',
			label: 'repair / cost',
			weight: 0,
		});
		expect(result.find((choice) => choice.id === 'empty')).toEqual({
			id: 'empty',
			label: 'empty',
			weight: 0,
		});
		expect(result.find((choice) => choice.id === 'legacy')).toEqual({
			id: 'legacy',
			label: 'legacy',
			weight: 0,
		});
	});

	it('сортирует по весу убыв., затем по label', () => {
		const app = new App();
		const settings = settingsWithRoot('Tasks');
		setLoadedFiles(app, [
			makeFolder('Tasks/Work/a'),
			makeFolder('Tasks/Work/b'),
			makeFolder('Tasks/Work/c'),
		]);
		setFrontmatter(app, domainFilePath(settings, 'Work'), {
			subdomains: [{ id: 'c', weight: 5 }],
		});

		const result = collectSubdomains(app, settings, 'Work');
		expect(result.map((choice) => choice.id)).toEqual(['c', 'a', 'b']);
	});

	it('возвращает пустой список для домена без поддоменов', () => {
		const app = new App();
		const settings = settingsWithRoot('Tasks');
		expect(collectSubdomains(app, settings, 'Work')).toEqual([]);
	});
});

describe('addSubdomainToDomain (§5.1)', () => {
	it('нормализует сегменты и добавляет объект {id, label, weight: 0}', async () => {
		const app = new App();
		const settings = settingsWithRoot('Tasks');
		const config = makeFile(domainFilePath(settings, 'Work'));
		const frontmatter: Record<string, unknown> = {
			subdomains: ['legacy', { id: 'bpms', label: 'BPMS', weight: 2 }],
		};
		const processFrontMatter = vi.fn(
			async (
				_file: TFile,
				callback: (fm: Record<string, unknown>) => void,
			): Promise<void> => {
				callback(frontmatter);
			},
		);
		(app as unknown as { fileManager: unknown }).fileManager = { processFrontMatter };
		(
			app.vault as unknown as { abstractFileByPath: Map<string, unknown> }
		).abstractFileByPath.set(config.path, config);

		await addSubdomainToDomain(app, settings, 'Work', '  repair / cost /  ');
		await addSubdomainToDomain(app, settings, 'Work', 'repair/cost');

		expect(processFrontMatter).toHaveBeenCalled();
		expect(frontmatter.subdomains).toEqual([
			'legacy',
			{ id: 'bpms', label: 'BPMS', weight: 2 },
			{ id: 'repair/cost', label: 'repair/cost', weight: 0 },
		]);
	});

	it('не добавляет дубль существующего id', async () => {
		const app = new App();
		const settings = settingsWithRoot('Tasks');
		const config = makeFile(domainFilePath(settings, 'Work'));
		const frontmatter: Record<string, unknown> = {
			subdomains: [{ id: 'bpms', label: 'BPMS', weight: 2 }],
		};
		const processFrontMatter = vi.fn(
			async (
				_file: TFile,
				callback: (fm: Record<string, unknown>) => void,
			): Promise<void> => {
				callback(frontmatter);
			},
		);
		(app as unknown as { fileManager: unknown }).fileManager = { processFrontMatter };
		(
			app.vault as unknown as { abstractFileByPath: Map<string, unknown> }
		).abstractFileByPath.set(config.path, config);

		await addSubdomainToDomain(app, settings, 'Work', 'bpms');

		expect(frontmatter.subdomains).toEqual([{ id: 'bpms', label: 'BPMS', weight: 2 }]);
	});

	it('пустой после нормализации путь ничего не записывает', async () => {
		const app = new App();
		const settings = settingsWithRoot('Tasks');
		const processFrontMatter = vi.fn(async (): Promise<void> => undefined);
		(app as unknown as { fileManager: unknown }).fileManager = { processFrontMatter };

		await addSubdomainToDomain(app, settings, 'Work', ' /  ');

		expect(processFrontMatter).not.toHaveBeenCalled();
	});
});
