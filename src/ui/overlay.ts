/**
 * Модальный оверлей для форм (§7.10).
 *
 * Собственный DOM-оверлей в активном окне вместо `Modal` Obsidian:
 * закрытие формы не должно затрагивать окно приложения, а в 1.15 `Modal.close`
 * приводит к закрытию окна. Оверлей также корректен в popout-окне настроек.
 *
 * Фокус (T023, §3 P1-2): при открытии фокус уходит внутрь панели, `Tab`/
 * `Shift+Tab` циклически обходят только элементы панели, при закрытии фокус
 * возвращается на инициатора. Клик по затемнению закрывает оверлей только
 * при `closeOnBackdrop: true` (по умолчанию — нет, §3 P1-3: защита ввода).
 */

import { focusFirst } from './a11y.js';

const PREFIX = 'task-matrix';
const XHTML = 'http://www.w3.org/1999/xhtml';
const FOCUSABLE_SELECTOR =
	'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let dialogTitleSeq = 0;

/** Стек открытых диалогов по документу: Escape/Tab обрабатывает только верхний. */
const dialogStacks = new WeakMap<Document, HTMLElement[]>();

export interface OverlayHandle {
	close(): void;
}

export interface OverlayOptions {
	/**
	 * Доступное имя диалога (`aria-label`), если в содержимом нет заголовка.
	 * Если заголовок (h1–h6, `[role="heading"]`) есть, он используется через
	 * `aria-labelledby` и опция игнорируется.
	 */
	label?: string;
	/**
	 * Закрывать ли оверлей по клику на затемнение. По умолчанию `false`:
	 * формы создания/редактирования закрываются только по Escape и явной
	 * кнопке отмены, чтобы случайный клик не стирал введённые данные.
	 */
	closeOnBackdrop?: boolean;
}

/**
 * Учитывает видимую область окна (клавиатура на телефоне, §5.9 п. 2):
 * оверлей занимает `visualViewport`, панель ограничивается по высоте,
 * активное поле прокручивается в видимую область. Возвращает отписку.
 */
export function bindVisualViewport(
	overlay: HTMLElement,
	dialog: HTMLElement,
	doc: Document,
): () => void {
	const win = doc.defaultView ?? window;
	const viewport = (win as unknown as { visualViewport?: VisualViewport | null }).visualViewport;
	const update = (): void => {
		if (!viewport) return;
		overlay.style.top = `${Math.round(viewport.offsetTop)}px`;
		overlay.style.height = `${Math.round(viewport.height)}px`;
		const maxHeight = Math.max(
			160,
			Math.min(viewport.height - 32, (win.innerHeight || viewport.height) * 0.85),
		);
		dialog.style.maxHeight = `${Math.round(maxHeight)}px`;
	};
	const scrollActive = (): void => {
		const active = doc.activeElement;
		if (
			active instanceof HTMLElement &&
			dialog.contains(active) &&
			typeof active.scrollIntoView === 'function'
		) {
			active.scrollIntoView({ block: 'nearest' });
		}
	};
	const onViewport = (): void => {
		update();
		scrollActive();
	};
	const onFocus = (): void => {
		win.setTimeout(scrollActive, 0);
	};
	update();
	viewport?.addEventListener('resize', onViewport);
	viewport?.addEventListener('scroll', onViewport);
	dialog.addEventListener('focusin', onFocus);
	return () => {
		viewport?.removeEventListener('resize', onViewport);
		viewport?.removeEventListener('scroll', onViewport);
		dialog.removeEventListener('focusin', onFocus);
	};
}

function focusableElements(container: HTMLElement): HTMLElement[] {
	return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
		(el) => el.tabIndex >= 0,
	);
}

function restoreFocus(doc: Document, previous: Element | null): void {
	const el = previous as HTMLElement | null;
	if (
		el !== null &&
		el !== doc.body &&
		el !== doc.documentElement &&
		doc.contains(el) &&
		typeof el.focus === 'function'
	) {
		el.focus();
		return;
	}
	// Инициатор удалён из DOM — фокус на контейнер вида, а не в body.
	const view = doc.querySelector<HTMLElement>('.task-matrix-view');
	if (view !== null && typeof view.focus === 'function') {
		if (!view.hasAttribute('tabindex')) view.setAttribute('tabindex', '-1');
		view.focus();
	}
}

/**
 * Общее поведение модального диалога: ловушка `Tab`, `Escape` только для
 * верхнего диалога в стеке документа, возврат фокуса инициатору при очистке.
 * Используется также `prompt.ts`: вложенный prompt поверх формы не должен
 * закрываться вместе с ней по одному Escape.
 *
 * Инициатор (куда возвращать фокус) запоминается в момент вызова, поэтому
 * вызывайте до начальной установки фокуса внутрь диалога.
 * Возвращает cleanup: снимает обработчик, убирает диалог из стека и
 * возвращает фокус.
 */
export function bindDialog(
	doc: Document,
	container: HTMLElement,
	onClose: () => void,
): () => void {
	const previous = doc.activeElement;
	const stack = dialogStacks.get(doc) ?? [];
	stack.push(container);
	dialogStacks.set(doc, stack);

	const onKey = (event: KeyboardEvent): void => {
		if (stack[stack.length - 1] !== container) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			onClose();
			return;
		}
		if (event.key !== 'Tab') return;

		const items = focusableElements(container);
		if (items.length === 0) {
			event.preventDefault();
			return;
		}
		const first = items[0]!;
		const last = items[items.length - 1]!;
		const active = doc.activeElement;
		if (active === null || !container.contains(active)) {
			event.preventDefault();
			(event.shiftKey ? last : first).focus();
		} else if (event.shiftKey && active === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && active === last) {
			event.preventDefault();
			first.focus();
		}
	};

	doc.addEventListener('keydown', onKey, true);
	return () => {
		doc.removeEventListener('keydown', onKey, true);
		const index = stack.indexOf(container);
		if (index >= 0) stack.splice(index, 1);
		restoreFocus(doc, previous);
	};
}

/** Имя диалога: `aria-labelledby` на заголовок содержимого, иначе `aria-label`. */
function applyDialogName(dialog: HTMLElement, content: HTMLElement, label?: string): void {
	const heading = content.matches('h1, h2, h3, h4, h5, h6, [role="heading"]')
		? content
		: content.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]');
	if (heading !== null) {
		if (!heading.id) heading.id = `${PREFIX}-dialog-title-${++dialogTitleSeq}`;
		dialog.setAttribute('aria-labelledby', heading.id);
		return;
	}
	const name = label ?? content.getAttribute('aria-label');
	if (name) dialog.setAttribute('aria-label', name);
}

export function openOverlay(content: HTMLElement, options: OverlayOptions = {}): OverlayHandle {
	const doc =
		(window as unknown as { activeDocument?: Document }).activeDocument ?? document;

	const overlay = doc.createElementNS(XHTML, 'div');
	overlay.className = `${PREFIX}-overlay`;
	overlay.setAttribute('role', 'dialog');
	overlay.setAttribute('aria-modal', 'true');

	const panel = doc.createElementNS(XHTML, 'div');
	panel.className = `${PREFIX}-modal`;
	if (
		content.classList.contains(`${PREFIX}-form`) ||
		content.classList.contains(`${PREFIX}-edit-form`)
	) {
		panel.classList.add(`${PREFIX}-modal--form`);
	}
	if (content.classList.contains(`${PREFIX}-dictionary-modal`)) {
		panel.classList.add(`${PREFIX}-modal--dictionary`);
	}
	panel.setAttribute('tabindex', '-1');
	panel.appendChild(content);
	overlay.appendChild(panel);
	applyDialogName(overlay, content, options.label);
	doc.body.appendChild(overlay);

	let closed = false;
	let detach: () => void = () => undefined;
	function close(): void {
		if (closed) return;
		closed = true;
		unbindViewport();
		detach();
		overlay.remove();
	}
	const unbindViewport = bindVisualViewport(overlay, panel, doc);
	detach = bindDialog(doc, panel, close);

	if (options.closeOnBackdrop === true) {
		overlay.addEventListener('mousedown', (event) => {
			if (event.target === overlay) close();
		});
	}

	focusFirst(panel);
	if (!panel.contains(doc.activeElement)) panel.focus();

	return { close };
}
