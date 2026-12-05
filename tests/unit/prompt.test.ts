import { afterEach, describe, expect, it } from 'vitest';

import { promptText } from '../../src/ui/prompt.js';
import { setLocale } from '../../src/i18n/index.js';

setLocale('en');

afterEach(() => {
	document.body.replaceChildren();
});

function currentPrompt(): HTMLElement {
	const prompt = document.querySelector('.task-matrix-prompt');
	if (prompt === null) throw new Error('prompt overlay not found');
	return prompt as HTMLElement;
}

describe('promptText — модальный ввод вместо window.prompt (§7.10, NFR-6)', () => {
	it('возвращает введённое значение по submit', async () => {
		const result = promptText({ title: 'Domain' });
		const overlay = currentPrompt();
		const input = overlay.querySelector('.task-matrix-prompt-input') as HTMLInputElement;
		input.value = '  Work  ';
		overlay.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));

		await expect(result).resolves.toBe('Work');
		expect(document.querySelector('.task-matrix-prompt')).toBeNull();
	});

	it('пустой ввод и «Отмена» дают null', async () => {
		const empty = promptText({ title: 'Domain' });
		currentPrompt()
			.querySelector('form')!
			.dispatchEvent(new Event('submit', { cancelable: true }));
		await expect(empty).resolves.toBeNull();

		const cancelled = promptText({ title: 'Domain' });
		(currentPrompt().querySelector('.task-matrix-prompt-cancel') as HTMLButtonElement).click();
		await expect(cancelled).resolves.toBeNull();
	});

	it('Escape закрывает диалог и снимает обработчик', async () => {
		const result = promptText({ title: 'Domain' });
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await expect(result).resolves.toBeNull();
		expect(document.querySelector('.task-matrix-prompt')).toBeNull();

		// Повторный Escape без открытого диалога не ломает страницу.
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
	});

	it('диалог доступен: role=dialog, aria-label, фокус в поле', () => {
		void promptText({ title: 'Priority' });
		const overlay = currentPrompt();
		expect(overlay.getAttribute('role')).toBe('dialog');
		expect(overlay.getAttribute('aria-modal')).toBe('true');
		expect(overlay.getAttribute('aria-label')).toBe('Priority');
		expect(document.activeElement).toBe(overlay.querySelector('.task-matrix-prompt-input'));
		overlay.remove();
	});
});
