/**
 * Автошаблон заметки-задачи (§7.10, FR-16).
 *
 * При создании `.md` внутри `tasksRoot` (кроме `_`-файлов и файлов-списков)
 * в frontmatter добавляются отсутствующие ключи задачи. Существующие значения
 * не перезаписываются. Тело файла не меняется.
 */

import { TFile } from 'obsidian';
import type { App } from 'obsidian';

const TASK_KEYS = ['priority', 'due', 'effort', 'energy', 'subdomain'] as const;

export function isInsideTasksRoot(path: string, tasksRoot: string): boolean {
	const root = tasksRoot.replace(/^\/+|\/+$/g, '');
	if (!root) return false;
	return path.startsWith(`${root}/`);
}

function fileName(path: string): string {
	return path.split('/').pop() ?? path;
}

/** Добавляет шаблон свойств; возвращает `true`, если файл изменён. */
export async function applyTaskTemplate(app: App, file: TFile): Promise<boolean> {
	if (!(file instanceof TFile)) return false;
	if (file.extension !== 'md') return false;
	if (fileName(file.path).startsWith('_')) return false;

	const fileManager = app.fileManager as unknown as {
		processFrontMatter: (
			file: TFile,
			callback: (frontmatter: Record<string, unknown>) => void,
		) => Promise<void>;
	};

	let changed = false;
	await fileManager.processFrontMatter(file, (frontmatter) => {
		if (frontmatter.type === 'list') return;
		if (frontmatter.type === undefined) {
			frontmatter.type = 'task';
			changed = true;
		}
		if (frontmatter.status === undefined) {
			frontmatter.status = 'todo';
			changed = true;
		}
		for (const key of TASK_KEYS) {
			if (frontmatter[key] === undefined) {
				frontmatter[key] = '';
				changed = true;
			}
		}
	});
	return changed;
}
