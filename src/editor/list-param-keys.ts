/**
 * Жирные ключи параметров списка (§5.12).
 *
 * Режим чтения — markdown post-processor (`boldScoringParamKeys`), редактор
 * и Live Preview — расширение CodeMirror 6 (`listParamKeysExtension`).
 * Подсвечиваются все алиасы `PARAM_ALIASES` (Priority/Due/Effort/Energy/Id/
 * Description/Subdomain/Boost/Completed/Quadrant/Depends on и ru-алиасы).
 * Только отображение: исходный markdown не меняется.
 */

import { RangeSetBuilder, type Extension } from '@codemirror/state';
import {
	Decoration,
	ViewPlugin,
	type DecorationSet,
	type EditorView,
	type ViewUpdate,
} from '@codemirror/view';
import { editorInfoField } from 'obsidian';
import type { App } from 'obsidian';

import { PARAM_ALIASES } from '../core/parse-list.js';

/** Все ключи параметров списка (en + ru), длинные — первыми для regexp. */
export const PARAM_KEYS: readonly string[] = Object.values(PARAM_ALIASES)
	.flat()
	.sort((a, b) => b.length - a.length);

const escapeRegExp = (value: string): string =>
	value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const KEY_ALTERNATION = PARAM_KEYS.map(escapeRegExp).join('|');
// Строка-параметр пункта списка: отступ, маркер `-`/`*`/`+`, ключ, двоеточие.
const PARAM_KEY_RE = new RegExp(`^[ \\t]+[-*+][ \\t]+(${KEY_ALTERNATION}):`);
// Режим чтения: маркер списка уже съеден рендерером, остаётся текст ключа.
const TEXT_KEY_RE = new RegExp(
	`(^|\\n)([ \\t]*(?:[-*+][ \\t]+)?)(${KEY_ALTERNATION}):`,
	'g',
);

export interface TextRange {
	from: number;
	to: number;
}

/**
 * Диапазон ключа с двоеточием в строке параметра пункта списка
 * (смещения в символах строки); `null`, если строка — не оцениваемый ключ.
 */
export function findParamKeyRange(line: string): TextRange | null {
	const match = PARAM_KEY_RE.exec(line);
	if (match === null) return null;
	const key = match[1] ?? '';
	return { from: match[0].length - key.length - 1, to: match[0].length };
}

const keyMark = Decoration.mark({
	attributes: { class: 'task-matrix-param-key' },
});

function buildDecorations(view: EditorView): DecorationSet {
	const info = view.state.field(editorInfoField, false);
	const file = info?.file;
	if (!file) return Decoration.none;
	const cache = info.app.metadataCache.getCache(file.path);
	if (cache?.frontmatter?.type !== 'list') return Decoration.none;

	const builder = new RangeSetBuilder<Decoration>();
	for (const { from, to } of view.visibleRanges) {
		let pos = from;
		while (pos <= to) {
			const line = view.state.doc.lineAt(pos);
			const range = findParamKeyRange(line.text);
			if (range !== null) {
				builder.add(line.from + range.from, line.from + range.to, keyMark);
			}
			pos = line.to + 1;
		}
	}
	return builder.finish();
}

/** Расширение CodeMirror: жирные ключи параметров оценки в файле-списке. */
export const listParamKeysExtension: Extension = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;

		constructor(view: EditorView) {
			this.decorations = buildDecorations(view);
		}

		update(update: ViewUpdate): void {
			if (update.docChanged || update.viewportChanged) {
				this.decorations = buildDecorations(update.view);
			}
		}
	},
	{ decorations: (plugin) => plugin.decorations },
);

/** Режим чтения: оборачивает ключи в `<strong>` внутри пунктов списка. */
export function boldScoringParamKeys(el: HTMLElement, sourcePath: string, app: App): void {
	const cache = app.metadataCache.getCache(sourcePath);
	if (cache?.frontmatter?.type !== 'list') return;
	const doc = el.ownerDocument;
	const walker = doc.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */);
	const nodes: Text[] = [];
	while (walker.nextNode()) nodes.push(walker.currentNode as Text);
	for (const node of nodes) {
		const parent = node.parentElement;
		if (!parent) continue;
		const item = parent.closest('li');
		if (!item) continue;
		// Только вложенные пункты (параметры), не заголовок задачи верхнего уровня.
		if (!item.parentElement?.closest('li')) continue;
		if (parent.closest('pre, code')) continue;
		boldKeyInTextNode(node);
	}
}

function boldKeyInTextNode(node: Text): void {
	const text = node.nodeValue ?? '';
	TEXT_KEY_RE.lastIndex = 0;
	const pieces: Array<string | HTMLElement> = [];
	let last = 0;
	let match: RegExpExecArray | null = TEXT_KEY_RE.exec(text);
	while (match !== null) {
		const keyStart = match.index + (match[1] ?? '').length + (match[2] ?? '').length;
		const keyEnd = match.index + match[0].length;
		if (keyStart > last) pieces.push(text.slice(last, keyStart));
		const doc = node.ownerDocument;
		const strong = doc.createElement('strong');
		strong.className = 'task-matrix-param-key';
		strong.textContent = text.slice(keyStart, keyEnd);
		pieces.push(strong);
		last = keyEnd;
		match = TEXT_KEY_RE.exec(text);
	}
	if (pieces.length === 0) return;
	if (last < text.length) pieces.push(text.slice(last));
	const fragment = node.ownerDocument.createDocumentFragment();
	for (const piece of pieces) {
		fragment.appendChild(
			typeof piece === 'string' ? node.ownerDocument.createTextNode(piece) : piece,
		);
	}
	node.replaceWith(fragment);
}
