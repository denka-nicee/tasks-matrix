import type { TaskMatrixSettings } from '../model/types.js';

/**
 * Состояние вида: переключатели и вкладка (§7.8).
 * Сохраняется в `settings.view` и плагином через `saveData()`.
 */
export type ViewTab = 'active' | 'completed';

export interface ViewState {
	showQuadrants: boolean;
	groupByDomain: boolean;
	activeTab: ViewTab;
	/** Учитывать ручной порядок; выключение не стирает `boost`. */
	manualOrder: boolean;
}

/** Инициализация состояния из `settings.view` (§7.14). */
export function initialViewState(settings: { view: TaskMatrixSettings['view'] }): ViewState {
	return {
		showQuadrants: settings.view.showQuadrants,
		groupByDomain: settings.view.groupByDomain,
		activeTab: settings.view.activeTab,
		manualOrder: settings.view.manualOrder,
	};
}

/** Два независимых переключателя дают матрицу/список (§7.8). */
export function isMatrix(state: ViewState): boolean {
	return state.showQuadrants;
}

export function isGroupedByDomain(state: ViewState): boolean {
	return state.groupByDomain;
}

export function isCompletedTab(state: ViewState): boolean {
	return state.activeTab === 'completed';
}
