/**
 * Панель управления видом (§7.8): переключатели, вкладки, кнопка "+".
 * Собирается через `createEl`/`setText` без `innerHTML`.
 */

import { createEl } from '../view/render.js';
import type { ViewState } from '../view/state.js';
import { t, type I18nKey } from '../i18n/index.js';

const PREFIX = 'task-matrix';

export interface PanelActions {
	onToggleQuadrants?: (checked: boolean) => void;
	onToggleGroupByDomain?: (checked: boolean) => void;
	onTab?: (tab: 'active' | 'completed') => void;
	onAdd?: () => void;
}

export function renderPanel(
	container: HTMLElement,
	state: ViewState,
	actions: PanelActions = {},
): HTMLElement {
	const panel = createEl('div', { cls: `${PREFIX}-panel` });

	// Переключатели.
	const toggles = createEl('div', { cls: `${PREFIX}-toggles` });

	const addToggle = (labelKey: I18nKey, checked: boolean, onChange: (checked: boolean) => void): void => {
		const wrap = createEl('label', { cls: `${PREFIX}-toggle` });
		const input = createEl('input', {
			cls: `${PREFIX}-toggle-input`,
			attr: { type: 'checkbox', role: 'switch', 'aria-label': t(labelKey) },
			checked,
		});
		(input as HTMLInputElement).addEventListener('change', () => onChange((input as HTMLInputElement).checked));
		const text = createEl('span', { cls: `${PREFIX}-toggle-text`, text: t(labelKey) });
		wrap.appendChild(input);
		wrap.appendChild(text);
		toggles.appendChild(wrap);
	};

	addToggle('panel.toggle.quadrants', state.showQuadrants, (checked) => {
		actions.onToggleQuadrants?.(checked);
	});
	addToggle('panel.toggle.group-by-domain', state.groupByDomain, (checked) => {
		actions.onToggleGroupByDomain?.(checked);
	});

	panel.appendChild(toggles);

	// Вкладки.
	const tabs = createEl('div', { cls: `${PREFIX}-tabs` });
	for (const [tab, labelKey] of [
		['active', 'view.tab.active'] as const,
		['completed', 'view.tab.completed'] as const,
	]) {
		const active = state.activeTab === tab;
		const button = createEl('button', {
			cls: `${PREFIX}-tab${active ? ` ${PREFIX}-tab--active` : ''}`,
			attr: {
				'data-tab': tab,
				role: 'tab',
				'aria-pressed': String(active),
				type: 'button',
			},
			text: t(labelKey),
		});
		button.addEventListener('click', () => actions.onTab?.(tab));
		tabs.appendChild(button);
	}
	panel.appendChild(tabs);

	// Кнопка "+".
	const add = createEl('button', {
		cls: `${PREFIX}-button-add`,
		attr: {
			'aria-label': t('panel.button.add'),
			title: t('panel.button.add'),
			type: 'button',
		},
		text: t('panel.button.add'),
	});
	add.addEventListener('click', () => actions.onAdd?.());
	panel.appendChild(add);

	container.appendChild(panel);
	return panel;
}
