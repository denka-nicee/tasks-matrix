/**
 * Поповер предпросмотра пункта списка по Ctrl/Cmd-наведению (§5.4).
 *
 * У пункта списка нет собственной заметки — показываем заголовок и
 * отрендеренное описание только этого пункта. Заметки показывает штатное
 * превью Obsidian через `hover-link` (см. `task-matrix-view.ts`).
 */

import { MarkdownRenderer } from 'obsidian';
import type { App, Component } from 'obsidian';

import { createDiv } from '../view/render.js';
import type { Task } from '../model/types.js';

const PREFIX = 'task-matrix-preview';
const VIEWPORT_MARGIN = 8;
const CARD_GAP = 8;
const MAX_WIDTH = 420;
const MAX_HEIGHT = 420;
const HIDE_DELAY = 120;

/** Стили через `setCssProps` Obsidian; в тестах (jsdom) — `style.setProperty`. */
function applyStyles(el: HTMLElement, props: Record<string, string>): void {
	const setCssProps = (el as unknown as { setCssProps?: (value: Record<string, string>) => void })
		.setCssProps;
	if (typeof setCssProps === 'function') {
		setCssProps.call(el, props);
		return;
	}
	for (const [name, value] of Object.entries(props)) {
		el.style.setProperty(name, value);
	}
}

export class TaskPreviewPopover {
	private readonly app: App;
	private readonly component: Component;
	private el: HTMLElement | null = null;
	private target: HTMLElement | null = null;
	private cleanup: Array<() => void> = [];
	private hideTimer: number | null = null;

	constructor(app: App, component: Component) {
		this.app = app;
		this.component = component;
	}

	isOpen(): boolean {
		return this.el !== null;
	}

	show(task: Task, card: HTMLElement): void {
		// Повторные mousemove над той же карточкой не перерисовывают поповер.
		if (this.el !== null && this.target === card) return;
		this.hide();
		const doc = card.ownerDocument;
		const el = createDiv({
			cls: `${PREFIX}-popover`,
			attr: { role: 'dialog', 'aria-label': task.displayTitle },
		});
		applyStyles(el, {
			position: 'fixed',
			'z-index': '1000',
			'max-width': `${MAX_WIDTH}px`,
			'max-height': `${MAX_HEIGHT}px`,
			overflow: 'auto',
		});
		el.appendChild(createDiv({ cls: `${PREFIX}-title`, text: task.displayTitle }));
		const description = task.description?.trim() ?? '';
		if (description !== '') {
			const body = createDiv({ cls: `${PREFIX}-description` });
			el.appendChild(body);
			void MarkdownRenderer.render(this.app, description, body, task.filePath, this.component);
		}

		doc.body.appendChild(el);
		this.el = el;
		this.target = card;
		this.position(el, card);
		this.bindClose(card, el, doc);
	}

	hide(): void {
		this.clearTimer();
		for (const off of this.cleanup) off();
		this.cleanup = [];
		this.el?.remove();
		this.el = null;
		this.target = null;
	}

	private clearTimer(): void {
		if (this.hideTimer !== null) {
			window.clearTimeout(this.hideTimer);
			this.hideTimer = null;
		}
	}

	private scheduleHide(): void {
		this.clearTimer();
		this.hideTimer = window.setTimeout(() => {
			this.hideTimer = null;
			this.hide();
		}, HIDE_DELAY);
	}

	private position(el: HTMLElement, card: HTMLElement): void {
		const doc = card.ownerDocument;
		const win = doc.defaultView;
		const viewportWidth = win?.innerWidth || 1024;
		const viewportHeight = win?.innerHeight || 768;
		const width = Math.min(MAX_WIDTH, Math.max(120, viewportWidth - VIEWPORT_MARGIN * 2));
		applyStyles(el, { 'max-width': `${width}px` });
		const measuredWidth = el.offsetWidth > 0 ? el.offsetWidth : width;
		const rect = card.getBoundingClientRect();
		let left = rect.right + CARD_GAP;
		if (left + measuredWidth > viewportWidth - VIEWPORT_MARGIN) {
			left = rect.left - CARD_GAP - measuredWidth;
		}
		left = Math.max(
			VIEWPORT_MARGIN,
			Math.min(left, viewportWidth - measuredWidth - VIEWPORT_MARGIN),
		);
		const top = Math.max(
			VIEWPORT_MARGIN,
			Math.min(rect.top, viewportHeight - el.offsetHeight - VIEWPORT_MARGIN),
		);
		applyStyles(el, { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` });
	}

	private bindClose(card: HTMLElement, el: HTMLElement, doc: Document): void {
		const win = doc.defaultView ?? window;
		const onKey = (event: KeyboardEvent): void => {
			if (event.key === 'Escape') this.hide();
		};
		const onScroll = (): void => this.hide();
		const onBlur = (): void => this.hide();
		const onCardLeave = (): void => this.scheduleHide();
		const onPopoverEnter = (): void => this.clearTimer();
		const onPopoverLeave = (): void => this.hide();

		doc.addEventListener('keydown', onKey, true);
		doc.addEventListener('scroll', onScroll, true);
		win.addEventListener('blur', onBlur);
		card.addEventListener('mouseleave', onCardLeave);
		el.addEventListener('mouseenter', onPopoverEnter);
		el.addEventListener('mouseleave', onPopoverLeave);
		this.cleanup = [
			() => doc.removeEventListener('keydown', onKey, true),
			() => doc.removeEventListener('scroll', onScroll, true),
			() => win.removeEventListener('blur', onBlur),
			() => card.removeEventListener('mouseleave', onCardLeave),
			() => el.removeEventListener('mouseenter', onPopoverEnter),
			() => el.removeEventListener('mouseleave', onPopoverLeave),
		];
	}
}
