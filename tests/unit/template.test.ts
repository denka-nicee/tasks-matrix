import { describe, expect, it, vi } from 'vitest';

import { applyTaskTemplate, isInsideTasksRoot } from '../../src/data/template.js';
import { TFile } from 'obsidian';
import type { App } from 'obsidian';

function makeApp(frontmatter: Record<string, unknown>): {
	app: App;
	written: Record<string, unknown>[];
} {
	const written: Record<string, unknown>[] = [];
	const app = {
		fileManager: {
			processFrontMatter: async (
				_file: TFile,
				callback: (fm: Record<string, unknown>) => void,
			): Promise<void> => {
				const fm = { ...frontmatter };
				callback(fm);
				written.push(fm);
			},
		},
	} as unknown as App;
	return { app, written };
}

function makeFile(path: string): TFile {
	return new (TFile as unknown as new (p: string) => TFile)(path);
}

describe('applyTaskTemplate (§7.10)', () => {
	it('добавляет type/status и пустые ключи задачи', async () => {
		const { app, written } = makeApp({});
		const changed = await applyTaskTemplate(app, makeFile('Tasks/Work/New.md'));

		expect(changed).toBe(true);
		expect(written[0]).toMatchObject({
			type: 'task',
			status: 'todo',
			priority: '',
			due: '',
			effort: '',
			energy: '',
		});
	});

	it('не трогает файл-список и существующие значения', async () => {
		const list = makeApp({ type: 'list' });
		expect(await applyTaskTemplate(list.app, makeFile('Tasks/Work/List.md'))).toBe(false);
		expect(list.written[0]).toEqual({ type: 'list' });

		const filled = makeApp({ type: 'task', priority: 'high', status: 'doing' });
		await applyTaskTemplate(filled.app, makeFile('Tasks/Work/Task.md'));
		expect(filled.written[0]).toMatchObject({ priority: 'high', status: 'doing' });
	});

	it('пропускает `_`-файлы, не-`md` и файлы вне корня', async () => {
		const { app, written } = makeApp({});
		expect(await applyTaskTemplate(app, makeFile('Tasks/_domain.md'))).toBe(false);
		expect(await applyTaskTemplate(app, makeFile('Tasks/Work/Note.txt'))).toBe(false);
		expect(written).toHaveLength(0);
	});

	it('isInsideTasksRoot учитывает слэши по краям', () => {
		expect(isInsideTasksRoot('Tasks/Work/A.md', '/Tasks/')).toBe(true);
		expect(isInsideTasksRoot('Other/A.md', 'Tasks')).toBe(false);
		expect(isInsideTasksRoot('Tasks/A.md', '')).toBe(false);
	});
});
