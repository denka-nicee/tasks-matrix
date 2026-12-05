import { describe, expect, it, vi } from 'vitest';
import { App, Notice, TFile, type TAbstractFile } from 'obsidian';
import * as obsidian from 'obsidian';
import { writeListItem } from '../../src/data/write-list.js';
import { today, isoToday } from '../../src/core/dates.js';

interface MockVault {
	abstractFileByPath: Map<string, TAbstractFile>;
	read: (file: TFile | string) => Promise<string>;
	modify: (file: TFile, data: string) => Promise<void>;
}

function asMockVault(vault: App['vault']): MockVault {
	return vault as unknown as MockVault;
}

const TFileCtor = TFile as unknown as { new (path: string): TFile };
function file(path: string): TFile {
	return new TFileCtor(path);
}

const idRegex = / - Id: (tm-[0-9a-f]{8})/;
const expectedCompleted = isoToday(today());

let modifiedBody: string | undefined;
let modifyCalled = false;
let notice: ReturnType<typeof vi.fn>;

function createHarness(body: string, withFile = true): App {
	const app = new App();
	const vault = asMockVault(app.vault);
	if (withFile) {
		vault.abstractFileByPath.set('Tasks/List.md', file('Tasks/List.md'));
	}
	modifiedBody = undefined;
	modifyCalled = false;
	vault.read = async () => body;
	vault.modify = async (_file: TFile, data: string) => {
		modifyCalled = true;
		modifiedBody = data;
	};
	notice = vi.spyOn(obsidian, 'Notice');
	notice.mockImplementation(class NoticeMock {});
	return app;
}

function options(invalidateFile = vi.fn(), refresh = vi.fn()) {
	return { invalidateFile, refresh };
}

describe('writeListItem — точечная запись пункта списка (§7.9)', () => {
	it('сохраняет CRLF и добавляет параметр после существующих с отступом +2', async () => {
		const app = createHarness('- [ ] Read book\r\n  - Id: tm-11111111\r\n- [ ] Write code\r\n');
		const { invalidateFile, refresh } = options();

		await writeListItem(
			app,
			file('Tasks/List.md'),
			0,
			{ title: 'Read book', priority: 'high' },
			{ invalidateFile, refresh },
		);

		expect(modifyCalled).toBe(true);
		expect(modifiedBody).toBe(
			'- [ ] Read book\r\n  - Id: tm-11111111\r\n  - Priority: high\r\n- [ ] Write code\r\n',
		);
		expect(notice).not.toHaveBeenCalled();
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/List.md');
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('сохраняет LF и обновляет значение параметра на месте', async () => {
		const app = createHarness(
			'- [ ] Read book\n  - Id: tm-11111111\n  - Priority: high\n- [ ] Write code\n',
		);
		const { invalidateFile, refresh } = options();

		await writeListItem(
			app,
			file('Tasks/List.md'),
			0,
			{ title: 'Read book', priority: 'medium' },
			{ invalidateFile, refresh },
		);

		expect(modifyCalled).toBe(true);
		expect(modifiedBody).toBe(
			'- [ ] Read book\n  - Id: tm-11111111\n  - Priority: medium\n- [ ] Write code\n',
		);
		expect(notice).not.toHaveBeenCalled();
		expect(invalidateFile).toHaveBeenCalledTimes(1);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('удаляет параметр с его многострочными продолжениями', async () => {
		const app = createHarness(
			'- [ ] Read book\n  - Id: tm-11111111\n  - Due: 2026-12-15\n    продолжение срока\n- [ ] Write code\n',
		);

		await writeListItem(app, file('Tasks/List.md'), 0, { title: 'Read book', due: '' });

		expect(modifyCalled).toBe(true);
		expect(modifiedBody).toBe(
			'- [ ] Read book\n  - Id: tm-11111111\n- [ ] Write code\n',
		);
		expect(notice).not.toHaveBeenCalled();
	});

	it('добавляет id при первой записи', async () => {
		const app = createHarness('- [ ] Read book\n- [ ] Write code\n');

		await writeListItem(app, file('Tasks/List.md'), 0, {
			title: 'Read book',
			priority: 'high',
		});

		expect(modifyCalled).toBe(true);
		expect(modifiedBody).toContain('  - Priority: high\n');
		expect(idRegex.test(modifiedBody ?? '')).toBe(true);
		expect(notice).not.toHaveBeenCalled();
	});

	it('находит пункт по id строки id:', async () => {
		const app = createHarness('- [ ] Read book\n  - Id: tm-abc12345\n- [ ] Write code\n');

		await writeListItem(app, file('Tasks/List.md'), 'tm-abc12345', {
			priority: 'low',
		});

		expect(modifyCalled).toBe(true);
		expect(modifiedBody).toBe(
			'- [ ] Read book\n  - Id: tm-abc12345\n  - Priority: low\n- [ ] Write code\n',
		);
		expect(notice).not.toHaveBeenCalled();
	});

	it('при done ставит [x] и Completed с сегодняшней ISO', async () => {
		const app = createHarness('- [ ] Read book\n  - Id: tm-11111111\n');

		await writeListItem(app, file('Tasks/List.md'), 0, {
			title: 'Read book',
			status: 'done',
		});

		expect(modifyCalled).toBe(true);
		expect(modifiedBody).toBe(
			`- [x] Read book\n  - Id: tm-11111111\n  - Completed: ${expectedCompleted}\n`,
		);
		expect(notice).not.toHaveBeenCalled();
	});

	it('при canceled ставит [-] и Completed с сегодняшней ISO', async () => {
		const app = createHarness('- [ ] Read book\n  - Id: tm-11111111\n');

		await writeListItem(app, file('Tasks/List.md'), 0, {
			title: 'Read book',
			status: 'canceled',
		});

		expect(modifyCalled).toBe(true);
		expect(modifiedBody).toBe(
			`- [-] Read book\n  - Id: tm-11111111\n  - Completed: ${expectedCompleted}\n`,
		);
		expect(notice).not.toHaveBeenCalled();
	});

	it('при возврате в todo удаляет Completed и ставит [ ]', async () => {
		const app = createHarness(
			'- [ ] Read book\n  - Id: tm-11111111\n  - Completed: 2026-11-01\n',
		);

		await writeListItem(app, file('Tasks/List.md'), 0, {
			title: 'Read book',
			status: 'todo',
		});

		expect(modifyCalled).toBe(true);
		expect(modifiedBody).toBe('- [ ] Read book\n  - Id: tm-11111111\n');
		expect(notice).not.toHaveBeenCalled();
	});

	it('конфликт: заголовок пункта изменился — без записи, Notice, инвалидация, без refresh', async () => {
		const app = createHarness('- [ ] Read book\n');
		const { invalidateFile, refresh } = options();

		await writeListItem(
			app,
			file('Tasks/List.md'),
			0,
			{ title: 'Wrong title', priority: 'high' },
			{ invalidateFile, refresh },
		);

		expect(modifyCalled).toBe(false);
		expect(notice).toHaveBeenCalledTimes(1);
		expect(String(notice.mock.calls[0]?.[0])).toContain('List');
		expect(invalidateFile).toHaveBeenCalledTimes(1);
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/List.md');
		expect(refresh).not.toHaveBeenCalled();
	});

	it('конфликт: файла нет в хранилище — без записи, Notice, инвалидация, без refresh', async () => {
		const app = createHarness('', false);
		const { invalidateFile, refresh } = options();

		await writeListItem(app, file('Tasks/Gone.md'), 0, { priority: 'high' }, {
			invalidateFile,
			refresh,
		});

		expect(modifyCalled).toBe(false);
		expect(notice).toHaveBeenCalledTimes(1);
		expect(invalidateFile).toHaveBeenCalledWith('Tasks/Gone.md');
		expect(refresh).not.toHaveBeenCalled();
	});
});
