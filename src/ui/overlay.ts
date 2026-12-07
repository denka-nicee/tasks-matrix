/**
 * Модальный оверлей для форм (§7.10).
 *
 * Собственный DOM-оверлей в активном окне вместо `Modal` Obsidian:
 * закрытие формы не должно затрагивать окно приложения, а в 1.15 `Modal.close`
 * приводит к закрытию окна. Оверлей также корректен в popout-окне настроек.
 */

const PREFIX = 'task-matrix';
const XHTML = 'http://www.w3.org/1999/xhtml';

export interface OverlayHandle {
	close(): void;
}

export function openOverlay(content: HTMLElement): OverlayHandle {
	const doc =
		(window as unknown as { activeDocument?: Document }).activeDocument ?? document;

	const overlay = doc.createElementNS(XHTML, 'div');
	overlay.className = `${PREFIX}-overlay`;
	overlay.setAttribute('role', 'dialog');
	overlay.setAttribute('aria-modal', 'true');

	const panel = doc.createElementNS(XHTML, 'div');
	panel.className = `${PREFIX}-modal`;
	panel.appendChild(content);
	overlay.appendChild(panel);
	doc.body.appendChild(overlay);

	const onKey = (event: KeyboardEvent): void => {
		if (event.key === 'Escape') {
			event.preventDefault();
			close();
		}
	};

	function close(): void {
		doc.removeEventListener('keydown', onKey, true);
		overlay.remove();
	}

	overlay.addEventListener('mousedown', (event) => {
		if (event.target === overlay) close();
	});
	doc.addEventListener('keydown', onKey, true);

	return { close };
}
