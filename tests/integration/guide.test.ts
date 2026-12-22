import { describe, expect, it } from 'vitest';

import { App } from 'obsidian';

import { openGuide } from '../../src/commands/open-guide.js';
import { DEFAULT_SETTINGS } from '../../src/model/defaults.js';
import { setLocale } from '../../src/i18n/index.js';

describe('openGuide (§7.10)', () => {
	it('создаёт инструкцию в корне задач', async () => {
		setLocale('en');
		const app = new App();
		let created: { path: string; content: string } | undefined;
		(app.vault as unknown as { create: (path: string, content: string) => Promise<unknown> }).create = async (
			path: string,
			content: string,
		) => {
			created = { path, content };
			return { path };
		};

		await openGuide(app, { ...DEFAULT_SETTINGS, tasksRoot: 'Tasks' });

		expect(created?.path).toBe('Tasks/_Auto Eisenhower Matrix.md');
		expect(created?.content).toContain('# Auto Eisenhower Matrix — guide');
		expect(created?.content).toContain('## Quadrants');
		expect(created?.content).toContain('## Manual order');
	});
});
