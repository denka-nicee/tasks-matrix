import { describe, expect, it, vi } from 'vitest';
import { generateId } from '../../src/core/ids.js';

const ID_RE = /^tm-[0-9a-f]{8}$/;
type RandomUUID = typeof crypto.randomUUID;

describe('generateId (§6.4, FR-23)', () => {
	it('всегда возвращает tm- + ровно 8 hex-символов', () => {
		const id = generateId();
		expect(ID_RE.test(id)).toBe(true);
		expect(id.startsWith('tm-')).toBe(true);
	});

	it('использует crypto.randomUUID, когда доступен', () => {
		const original = crypto.randomUUID;
		try {
			crypto.randomUUID = (vi.fn(() =>
				'11111111-2222-3333-4444-555555555555',
			) as unknown) as RandomUUID;
			expect(generateId()).toBe('tm-11111111');
			expect(crypto.randomUUID).toHaveBeenCalledTimes(1);
		} finally {
			crypto.randomUUID = original;
		}
	});

	it('fallback: tm- + 8 hex, если crypto.randomUUID недоступен', () => {
		const original = crypto.randomUUID;
		try {
			crypto.randomUUID = (undefined as unknown) as RandomUUID;
			const id = generateId();
			expect(ID_RE.test(id)).toBe(true);
		} finally {
			crypto.randomUUID = original;
		}
	});
});
