/**
 * T034: общий модал записи словаря (§5.2 п. 4–5) — валидация и создание id.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openDictionaryEntryModal } from '../src/ui/dictionary-modal.js';
import { setLocale } from '../src/i18n/index.js';

beforeEach(() => {
	setLocale('en');
	document.body.replaceChildren();
});

afterEach(() => {
	document.body.replaceChildren();
	setLocale('en');
});

function input(id: string): HTMLInputElement {
	return document.getElementById(id) as HTMLInputElement;
}

function submit(): void {
	(document.querySelector('.task-matrix-modal-submit') as HTMLElement).click();
}

describe('T034: модал словаря — валидация', () => {
	it('пустое название — ошибка в role=alert, фокус на поле названия, onSubmit не вызван', () => {
		const onSubmit = vi.fn();
		openDictionaryEntryModal({ kind: 'priority', existing: [], onSubmit });
		input('task-matrix-dictionary-priorities-value').value = '10';
		submit();
		const error = document.querySelector('.task-matrix-modal-error');
		expect(error?.getAttribute('role')).toBe('alert');
		expect(error?.textContent?.trim()).not.toBe('');
		expect(document.activeElement).toBe(input('task-matrix-dictionary-priorities-label'));
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it('дубль названия без учёта регистра — ошибка', () => {
		const onSubmit = vi.fn();
		openDictionaryEntryModal({
			kind: 'priority',
			existing: [{ id: 'high', label: 'High' }],
			onSubmit,
		});
		input('task-matrix-dictionary-priorities-label').value = 'high';
		input('task-matrix-dictionary-priorities-value').value = '10';
		submit();
		expect(document.querySelector('.task-matrix-modal-error')?.textContent?.trim()).not.toBe('');
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it('пустое число — ошибка, а не ноль', () => {
		const onSubmit = vi.fn();
		openDictionaryEntryModal({ kind: 'priority', existing: [], onSubmit });
		input('task-matrix-dictionary-priorities-label').value = 'Critical';
		submit();
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();
		expect(document.querySelector('.task-matrix-modal-error')?.textContent?.trim()).not.toBe('');
		expect(onSubmit).not.toHaveBeenCalled();
	});

	it('валидный ввод создаёт priority-запись с id из названия', () => {
		const onSubmit = vi.fn();
		const existing = [{ id: 'high', label: 'High', score: 20 }];
		openDictionaryEntryModal({
			kind: 'priority',
			existing,
			onSubmit,
		});
		input('task-matrix-dictionary-priorities-label').value = 'Critical';
		input('task-matrix-dictionary-priorities-value').value = '30';
		submit();
		expect(onSubmit).toHaveBeenCalledWith({ id: 'critical', label: 'Critical', score: 30 });
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
	});

	it('занятый id получает суффикс -2; energy-запись получает поле value', () => {
		const onSubmit = vi.fn();
		const existing = [{ id: 'urgent', label: 'Urgent!', score: 10 }];
		openDictionaryEntryModal({ kind: 'priority', existing, onSubmit });
		input('task-matrix-dictionary-priorities-label').value = 'Urgent';
		input('task-matrix-dictionary-priorities-value').value = '25';
		submit();
		expect(onSubmit).toHaveBeenCalledWith({ id: 'urgent-2', label: 'Urgent', score: 25 });

		const energySubmit = vi.fn();
		openDictionaryEntryModal({ kind: 'energy', existing: [], onSubmit: energySubmit });
		input('task-matrix-dictionary-energies-label').value = 'Focus';
		input('task-matrix-dictionary-energies-value').value = '0.7';
		submit();
		expect(energySubmit).toHaveBeenCalledWith({ id: 'focus', label: 'Focus', value: 0.7 });
	});
});
