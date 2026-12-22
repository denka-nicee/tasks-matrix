/**
 * A11y helpers for Auto Eisenhower Matrix (T019, NFR-7).
 * Pure DOM helpers: no obsidian dependency.
 */

export const TOUCH_TARGET_PX = 44;

export function setIconButtonA11y(
	el: HTMLElement,
	label: string,
	options: { pressed?: boolean; expanded?: boolean; controls?: string; hasPopup?: 'menu' | 'dialog' | 'listbox' } = {},
): void {
	el.setAttribute('aria-label', label);
	el.setAttribute('title', label);
	if (options.pressed !== undefined) {
		el.setAttribute('aria-pressed', String(options.pressed));
	}
	if (options.expanded !== undefined) {
		el.setAttribute('aria-expanded', String(options.expanded));
	}
	if (options.controls) {
		el.setAttribute('aria-controls', options.controls);
	}
	if (options.hasPopup) {
		el.setAttribute('aria-haspopup', options.hasPopup);
	}
}

/** Make a non-button element keyboard-activatable (Enter/Space). */
export function makeKeyboardActivatable(el: HTMLElement, onActivate: () => void): void {
	if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
	el.addEventListener('keydown', (event: KeyboardEvent) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onActivate();
		}
	});
}

/** Close on Escape when focus is inside container; returns cleanup. */
export function bindEscapeClose(container: HTMLElement, onClose: () => void): () => void {
	const handler = (event: KeyboardEvent): void => {
		if (event.key === 'Escape') {
			event.stopPropagation();
			onClose();
		}
	};
	container.addEventListener('keydown', handler);
	return () => container.removeEventListener('keydown', handler);
}

/**
 * Close when pointerdown happens outside container; returns cleanup.
 * Pointerdown inside a select/input/label never closes: in the card menu
 * that is the interaction with the native dropdown itself (P2-5).
 */
export function bindOutsideClose(
	container: HTMLElement,
	onClose: () => void,
	doc: Document = document,
): () => void {
	const handler = (event: MouseEvent): void => {
		const target = event.target as HTMLElement | null;
		if (!target) return;
		if (typeof target.closest === 'function' && target.closest('select, input, label')) return;
		if (!container.contains(target)) onClose();
	};
	doc.addEventListener('pointerdown', handler, true);
	return () => doc.removeEventListener('pointerdown', handler, true);
}

/** Focus first focusable descendant. */
export function focusFirst(container: HTMLElement): void {
	const focusable = container.querySelector<HTMLElement>(
		'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
	);
	focusable?.focus();
}

/**
 * Attach long-press (touch/pen) handler. Returns cleanup.
 * Fires once after `ms` when pointer stays down without moving far.
 */
export function bindLongPress(
	el: HTMLElement,
	onLongPress: (event: PointerEvent) => void,
	ms = 500,
): () => void {
	let timer: number | undefined;
	let startX = 0;
	let startY = 0;
	let fired = false;

	const clear = (): void => {
		if (timer !== undefined) {
			window.clearTimeout(timer);
			timer = undefined;
		}
	};

	const onDown = (event: PointerEvent): void => {
		if (event.pointerType === 'mouse') return;
		fired = false;
		startX = event.clientX;
		startY = event.clientY;
		clear();
		timer = window.setTimeout(() => {
			timer = undefined;
			fired = true;
			onLongPress(event);
		}, ms);
	};

	const onMove = (event: PointerEvent): void => {
		if (timer === undefined) return;
		const dx = event.clientX - startX;
		const dy = event.clientY - startY;
		if (Math.abs(dx) > 10 || Math.abs(dy) > 10) clear();
	};

	const onUp = (event: PointerEvent): void => {
		clear();
		// suppress the synthetic click after a long-press
		if (fired) {
			event.preventDefault();
			fired = false;
		}
	};

	const onCancel = (): void => {
		clear();
		fired = false;
	};

	el.addEventListener('pointerdown', onDown);
	el.addEventListener('pointermove', onMove);
	el.addEventListener('pointerup', onUp);
	el.addEventListener('pointercancel', onCancel);
	el.addEventListener('pointerleave', onCancel);

	return () => {
		clear();
		el.removeEventListener('pointerdown', onDown);
		el.removeEventListener('pointermove', onMove);
		el.removeEventListener('pointerup', onUp);
		el.removeEventListener('pointercancel', onCancel);
		el.removeEventListener('pointerleave', onCancel);
	};
}

/** Returns true if event target is an interactive control inside a card (so card-click should not open). */
export function isInteractiveTarget(target: EventTarget | null): boolean {
	const el = target as HTMLElement | null;
	if (!el) return false;
	const interactive = el.closest('button, input, select, textarea, a, [role="menu"], [role="menuitem"], .task-matrix-menu');
	return interactive !== null;
}
