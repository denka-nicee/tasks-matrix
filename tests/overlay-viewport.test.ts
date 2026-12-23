/**
 * T037: оверлей учитывает visualViewport (клавиатура на телефоне, §5.9 п. 2).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openOverlay } from '../src/ui/overlay.js';

interface FakeViewport {
	height: number;
	offsetTop: number;
	listeners: Map<string, Set<() => void>>;
	fire: (type: string) => void;
	added: string[];
	removed: string[];
}

function installViewport(height: number, offsetTop = 0): FakeViewport {
	const listeners = new Map<string, Set<() => void>>();
	const added: string[] = [];
	const removed: string[] = [];
	const vv: FakeViewport = {
		height,
		offsetTop,
		listeners,
		added,
		removed,
		fire(type: string): void {
			for (const fn of [...(listeners.get(type) ?? [])]) fn();
		},
	};
	Object.defineProperty(vv, 'addEventListener', {
		value: (type: string, fn: () => void): void => {
			added.push(type);
			const set = listeners.get(type) ?? new Set();
			set.add(fn);
			listeners.set(type, set);
		},
	});
	Object.defineProperty(vv, 'removeEventListener', {
		value: (type: string, fn: () => void): void => {
			removed.push(type);
			listeners.get(type)?.delete(fn);
		},
	});
	Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
	return vv;
}

beforeEach(() => {
	document.body.replaceChildren();
});

afterEach(() => {
	document.body.replaceChildren();
	delete (window as unknown as { visualViewport?: unknown }).visualViewport;
	vi.restoreAllMocks();
});

describe('T037: openOverlay + visualViewport', () => {
	it('оверлей занимает visualViewport, панель ограничена по высоте и реагирует на resize', () => {
		const vv = installViewport(500, 0);
		const content = document.createElement('div');
		content.appendChild(document.createElement('input'));
		const handle = openOverlay(content);

		const overlay = document.querySelector<HTMLElement>('.task-matrix-overlay')!;
		const panel = document.querySelector<HTMLElement>('.task-matrix-modal')!;
		expect(overlay.style.height).toBe('500px');
		expect(overlay.style.top).toBe('0px');
		expect(panel.style.maxHeight).toBe('468px');

		vv.height = 300;
		vv.offsetTop = 12;
		vv.fire('resize');
		expect(overlay.style.height).toBe('300px');
		expect(overlay.style.top).toBe('12px');
		expect(panel.style.maxHeight).toBe('268px');

		handle.close();
		expect(vv.removed).toEqual(expect.arrayContaining(['resize', 'scroll']));
	});

	it('фокус на поле прокручивает его в видимую область (scrollIntoView)', async () => {
		installViewport(500);
		const scrollIntoView = vi.fn();
		(
			HTMLElement.prototype as unknown as { scrollIntoView: () => void }
		).scrollIntoView = scrollIntoView;

		const content = document.createElement('div');
		const input = document.createElement('input');
		content.appendChild(input);
		const handle = openOverlay(content);

		input.focus();
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(scrollIntoView).toHaveBeenCalled();

		handle.close();
	});

	it('без visualViewport открытие и закрытие не падают', () => {
		const content = document.createElement('div');
		content.textContent = 'x';
		const handle = openOverlay(content);
		expect(document.querySelector('.task-matrix-overlay')).not.toBeNull();
		handle.close();
		expect(document.querySelector('.task-matrix-overlay')).toBeNull();
	});
});
