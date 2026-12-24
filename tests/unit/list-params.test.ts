import { describe, expect, it } from 'vitest';

import {
	buildNewListItem,
	detectParamLocale,
	isTopLevelCheckboxLine,
} from '../../src/editor/list-params.js';

describe('list params (§7.10)', () => {
	it('определяет язык ключей по файлу', () => {
		expect(detectParamLocale('- [ ] A\n  - Приоритет: high', 'en')).toBe('ru');
		expect(detectParamLocale('- [ ] A\n  - Priority: high', 'ru')).toBe('en');
		expect(detectParamLocale('plain text', 'ru')).toBe('ru');
	});

	it('новый пункт содержит параметры, идентификатор и курсор в заголовке', () => {
		const built = buildNewListItem(0, '-', 'en');
		expect(built.text).toContain('\n- [ ] \n  - Priority: \n  - Due: \n  - Effort: \n  - Energy: \n  - Description: ');
		expect(built.text).toMatch(/\n  - Id: tm-[a-z0-9]+$/);
		expect(built.lineDelta).toBe(1);
		expect(built.cursorCh).toBe('- [ ] '.length);
	});

	it('новый пункт всегда содержит английские ключи и идентификатор', () => {
		const built = buildNewListItem(4, '*', 'ru');
		expect(built.text).toContain('    * [ ] ');
		expect(built.text).toContain('      - Priority: ');
		expect(built.text).toContain('      - Description: ');
		expect(built.text).toMatch(/\n      - Id: tm-[a-z0-9]+$/);
		expect(built.cursorCh).toBe('    * [ ] '.length);
	});

	it('распознаёт только пункты с чекбоксом', () => {
		expect(isTopLevelCheckboxLine('- [ ] Task')?.indent).toBe(0);
		expect(isTopLevelCheckboxLine('  * [x] Done')?.marker).toBe('*');
		expect(isTopLevelCheckboxLine('- plain item')).toBeNull();
		expect(isTopLevelCheckboxLine('text')).toBeNull();
	});
});
