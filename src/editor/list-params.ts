/**
 * Builds a new list-task item block (used on Enter in a list file).
 * New items always use English keys (values are selected from suggestions).
 */

import { generateId } from '../core/ids.js';

export type ParamLocale = 'ru' | 'en';

const EN_KEYS = ['Priority', 'Due', 'Effort', 'Energy', 'Description'];

/** Detect language from existing param keys in the file, else fallback. */
export function detectParamLocale(text: string, fallback: ParamLocale): ParamLocale {
	if (/\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442|\u0421\u0440\u043e\u043a|\u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b/u.test(text)) {
		return 'ru';
	}
	if (/Priority:|Due:|Effort:|Energy:/.test(text)) return 'en';
	return fallback;
}

export interface NewListItem {
	/** Text to insert after current line (includes leading newline). */
	text: string;
	/** Cursor line delta from current line. */
	lineDelta: number;
	/** Cursor column on the new item line (after `- [ ] `). */
	cursorCh: number;
}

/** New list item with default params so the user doesn't have to remember them. */
export function buildNewListItem(
	indent: number,
	marker: string,
	_locale: ParamLocale,
): NewListItem {
	const pad = ' '.repeat(Math.max(0, indent));
	const params = EN_KEYS.map((key) => `${pad}  - ${key}: `);
	// id is required for stable writes/reorder.
	params.push(`${pad}  - Id: ${generateId()}`);
	const itemLine = `${pad}${marker} [ ] `;
	const text = `\n${itemLine}\n${params.join('\n')}`;
	return {
		text,
		lineDelta: 1,
		cursorCh: itemLine.length,
	};
}

/** Top-level checklist line? Returns indent and marker. */
export function isTopLevelCheckboxLine(line: string): { indent: number; marker: string } | null {
	const match = /^(\s*)([-*+]) \[[^\]]\]\s/.exec(line);
	if (match === null) return null;
	return { indent: match[1]?.length ?? 0, marker: match[2] ?? '-' };
}
