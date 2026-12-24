/**
 * T036 (повторная проверка): включение ручного режима перетаскиванием должно
 * пересобирать раскладку — ручные квадранты всех задач учитываются (§5.6 п. 2–3).
 * Сейчас `enableManualMode()` не инвалидирует кэш `TaskStore` (в отличие от
 * переключателя «Авто»/«Ручной» в панели), поэтому чужие ручные квадранты
 * остаются из авторежима.
 */

import { vi } from 'vitest';

vi.mock('obsidian', async (importOriginal) => {
	const actual = await importOriginal<Record<string, unknown>>();
	class View {
		app: unknown = null;
		containerEl: HTMLElement = document.createElement('div');
		constructor(leaf: { app?: unknown }) {
			this.app = leaf.app ?? null;
		}
	}
	class ItemView extends View {
		contentEl: HTMLElement = document.createElement('div');
	}
	return { ...actual, View, ItemView };
});

import { describe, expect, it } from 'vitest';
import { App, TFile, TFolder } from 'obsidian';

import { TaskMatrixView } from '../src/view/task-matrix-view.js';
import { TaskStore } from '../src/data/task-store.js';
import { DEFAULT_SETTINGS } from '../src/model/defaults.js';
import { setLocale } from '../src/i18n/index.js';
import type { Task, TaskMatrixSettings } from '../src/model/types.js';

setLocale('en');
const TFileCtor = TFile as unknown as new (p: string) => TFile;
const TFolderCtor = TFolder as unknown as new (p: string, parent?: TFolder | null) => TFolder;

function iso(days: number): string {
	const d = new Date();
	d.setDate(d.getDate() + days);
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

describe('T036: drag включает ручной режим и пересобирает раскладку', () => {
	it('ручной квадрант другой задачи учитывается сразу после drop в авторежиме', async () => {
		const app = new App();
		const vault = app.vault as unknown as {
			abstractFileByPath: Map<string, unknown>;
			allLoadedFiles: TFile[];
		};
		const root = new TFolderCtor('Tasks');
		const work = new TFolderCtor('Tasks/Work', root);
		root.children = [work];
		const fa = new TFileCtor('Tasks/Work/A.md');
		const fb = new TFileCtor('Tasks/Work/B.md');
		work.children = [fa, fb];
		vault.abstractFileByPath.set('Tasks', root);
		vault.abstractFileByPath.set('Tasks/Work', work);
		vault.abstractFileByPath.set(fa.path, fa);
		vault.abstractFileByPath.set(fb.path, fb);
		vault.allLoadedFiles = [fa, fb];

		// A: high + due today → авто q1. B: low → авто q4, ручной квадрант q2 в файле.
		const fms: Record<string, Record<string, unknown>> = {
			'Tasks/Work/A.md': { type: 'task', priority: 'high', due: iso(0) },
			'Tasks/Work/B.md': { type: 'task', priority: 'low', quadrant: 'q2' },
		};
		(app.metadataCache as unknown as { getCache: (p: string) => unknown }).getCache = (p: string) =>
			fms[p] ? { frontmatter: fms[p] } : null;
		(app.vault as unknown as { read: (f: unknown) => Promise<string> }).read = async () => '';
		(app as unknown as { fileManager: unknown }).fileManager = {
			processFrontMatter: async (file: TFile, cb: (fm: Record<string, unknown>) => void): Promise<void> => {
				cb(fms[file.path]!);
			},
		};

		const settings: TaskMatrixSettings = {
			...structuredClone(DEFAULT_SETTINGS),
			tasksRoot: 'Tasks',
			view: { showQuadrants: true, groupByDomain: false, activeTab: 'active', manualOrder: false },
		};
		const store = new TaskStore();
		const view = new TaskMatrixView({ app } as never, settings, store);
		await (view as unknown as { onOpen: () => Promise<void> }).onOpen();
		await new Promise((r) => setTimeout(r, 0));

		const before = (view as unknown as { tasks: Task[] }).tasks;
		const a = before.find((t) => t.id === 'note:Tasks/Work/A.md')!;
		const b = before.find((t) => t.id === 'note:Tasks/Work/B.md')!;
		expect(a.quadrant).toBe('q1');
		expect(b.quadrant).toBe('q4'); // авторежим: ручной q2 игнорируется при отображении

		await (view as unknown as {
			dropTask: (id: string, target: Task, before: boolean) => Promise<void>;
		}).dropTask(a.id, b, true);
		await new Promise((r) => setTimeout(r, 10));
		await new Promise((r) => setTimeout(r, 10));

		const state = view as unknown as { state: { manualOrder: boolean }; tasks: Task[] };
		const bAfter = state.tasks.find((t) => t.id === 'note:Tasks/Work/B.md')!;
		expect(state.state.manualOrder).toBe(true);
		// Ручной режим включён → B должен отображаться в своём ручном квадранте q2.
		expect(bAfter.quadrant).toBe('q2');
		expect(bAfter.quadrantSource).toBe('manual');
	});
});
