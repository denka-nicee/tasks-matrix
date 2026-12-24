import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(
	fs.readFileSync(path.join(__dirname, '..', '..', 'manifest.json'), 'utf8'),
) as { description: string; fundingUrl?: string };

describe('manifest (catalog page)', () => {
	it('links the support button to Donation Alerts', () => {
		expect(manifest.fundingUrl).toBe('https://dalink.to/denka_nicee');
	});

	it('keeps the catalog description short and without the word Obsidian', () => {
		expect(manifest.description).not.toMatch(/obsidian/i);
		expect(manifest.description.length).toBeLessThan(120);
	});
});
