import { describe, expect, it } from 'vitest';
import {
	defaultDomain,
	domainIdOfPath,
	parseDomainFrontmatter,
	sortDomains,
	subdomainIdOfPath,
	subdomainWeight,
} from '../../src/core/domain.js';
import type { DomainDef } from '../../src/model/types.js';

describe('domain — parseDomainFrontmatter (§7.2)', () => {
	it('разбирает полный frontmatter `_domain.md`', () => {
		const domain = parseDomainFrontmatter(
			{
				label: 'Reading',
				icon: 'book',
				weight: 3,
				subdomains: [
					{ id: 'specialty', label: 'Specialty', weight: 3 },
					{ id: 'fiction', label: 'Fiction', weight: 1 },
				],
				defaults: { priority: 'medium', effort: '30m', energy: 'low' },
			},
			'Reading',
		);
		expect(domain).toEqual({
			id: 'Reading',
			label: 'Reading',
			icon: 'book',
			weight: 3,
			subdomains: [
				{ id: 'specialty', label: 'Specialty', weight: 3 },
				{ id: 'fiction', label: 'Fiction', weight: 1 },
			],
			defaults: { priority: 'medium', effort: '30m', energy: 'low' },
		});
	});

	it('отсутствующий frontmatter — дефолты: label = id, вес 0', () => {
		const domain = parseDomainFrontmatter({}, 'Work');
		expect(domain).toEqual({
			id: 'Work',
			label: 'Work',
			icon: undefined,
			weight: 0,
			subdomains: [],
			defaults: {},
		});
	});

	it('вес коerce: строка parsing, не число → 0', () => {
		expect(parseDomainFrontmatter({ weight: '2' }, 'A').weight).toBe(2);
		expect(parseDomainFrontmatter({ weight: 'heavy' }, 'A').weight).toBe(0);
		expect(parseDomainFrontmatter({ weight: -1 }, 'A').weight).toBe(-1);
		expect(parseDomainFrontmatter({ weight: undefined }, 'A').weight).toBe(0);
	});

	it('subdomains: метка по умолчанию = id, строки читаются, невалидные пропускаются', () => {
		const domain = parseDomainFrontmatter(
			{
				subdomains: [
					{ id: 'a', weight: 1 },
					{ weight: 2 }, // без id — пропускается
					{ id: 'b', label: 'B', weight: 'x' }, // нечисловой вес → 0
					'legacy/plain', // строка → {id, label, weight: 0}
					42, // не объект и не строка — пропускается
				],
			},
			'D',
		);
		expect(domain.subdomains).toEqual([
			{ id: 'a', label: 'a', weight: 1 },
			{ id: 'b', label: 'B', weight: 0 },
			{ id: 'legacy/plain', label: 'legacy/plain', weight: 0 },
		]);
	});

	it('defaults: только строковые значения', () => {
		const domain = parseDomainFrontmatter(
			{ defaults: { priority: 'high', count: 5, flag: true } },
			'D',
		);
		expect(domain.defaults).toEqual({ priority: 'high' });
	});
});

describe('domain — поддомены и веса (§7.2)', () => {
	const work: DomainDef = {
		id: 'Work',
		label: 'Work',
		weight: 2,
		subdomains: [
			{ id: 'bpms', label: 'BPMS', weight: 3 },
			{ id: 'fiction', label: 'Fiction', weight: 1 },
		],
		defaults: {},
	};

	it('известный поддомен — вес из `_domain.md`', () => {
		expect(subdomainWeight(work, 'bpms')).toBe(3);
		expect(subdomainWeight(work, 'fiction')).toBe(1);
	});

	it('неизвестный поддомен — вес 0', () => {
		expect(subdomainWeight(work, 'unknown')).toBe(0);
		expect(subdomainWeight(work, undefined)).toBe(0);
	});
});

describe('domain — пути (§7.2)', () => {
	it('домен: первый сегмент, корень → inbox', () => {
		expect(domainIdOfPath('Work/Report.md')).toBe('Work');
		expect(domainIdOfPath('Work/Sub/Deep.md')).toBe('Work');
		expect(domainIdOfPath('Note.md')).toBe('inbox');
		expect(domainIdOfPath('Tasks/Note.md')).toBe('Tasks');
	});

	it('поддомен: весь путь папок внутри домена', () => {
		expect(subdomainIdOfPath('Work/BPMS/Report.md')).toBe('BPMS');
		expect(subdomainIdOfPath('Work/repair/cost/t.md')).toBe('repair/cost');
		expect(subdomainIdOfPath('Work/Report.md')).toBeUndefined();
		expect(subdomainIdOfPath('Note.md')).toBeUndefined();
		expect(subdomainIdOfPath('A/B/C/D.md')).toBe('B/C');
	});

	it('defaultDomain', () => {
		const domain = defaultDomain('Archive');
		expect(domain).toEqual({
			id: 'Archive',
			label: 'Archive',
			icon: undefined,
			weight: 0,
			subdomains: [],
			defaults: {},
		});
	});
});

describe('domain — порядок доменов (§7.2)', () => {
	it('вес убыв., затем label возраст.', () => {
		const domains: DomainDef[] = [
			{ id: 'c', label: 'C', weight: 1, subdomains: [], defaults: {} },
			{ id: 'a', label: 'A', weight: 3, subdomains: [], defaults: {} },
			{ id: 'b', label: 'B', weight: 3, subdomains: [], defaults: {} },
			{ id: 'd', label: 'D', weight: 2, subdomains: [], defaults: {} },
		];
		const ordered = sortDomains(domains);
		expect(ordered.map((d) => d.id)).toEqual(['a', 'b', 'd', 'c']);
		// оригинал не мутируется
		expect(domains.map((d) => d.id)).toEqual(['c', 'a', 'b', 'd']);
	});
});
