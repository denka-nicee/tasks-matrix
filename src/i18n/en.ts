export const en = {
	// View (§6.5, §7.8)
	'view.title': 'Task Matrix',
	'view.tab.active': 'Active',
	'view.tab.completed': 'Completed',
	'view.empty.title': 'No tasks',
	'view.empty.hint': 'Create your first task with "+".',
	'view.empty.no-root': 'Tasks root folder is not set',
	'view.empty.no-root-hint': 'Set it in Settings → General.',

	// Commands (§6.5)
	'cmd.open-dashboard': 'Open dashboard',
	'cmd.add-task': 'Add task',
	'cmd.make-task': 'Make task',
	'cmd.insert-properties': 'Insert properties',
	'cmd.open-completed': 'Open completed',
	'cmd.open-field-reference': 'Open field reference',

	// Ribbon
	'ribbon.dashboard': 'Open Task Matrix',

	// Card menu / buttons (§7.8, FR-14)
	'menu.open': 'Open',
	'menu.source': 'Open source',
	'menu.edit': 'Edit',
	'menu.priority': 'Priority',
	'menu.quadrant': 'Quadrant',
	'menu.move-up': 'Move up',
	'menu.move-down': 'Move down',
	'menu.reset-boost': 'Reset boost',
	'menu.status': 'Status',
	'menu.return-auto': 'Return to auto quadrant',

	// Statuses
	'status.todo': 'To do',
	'status.doing': 'Doing',
	'status.done': 'Done',
	'status.canceled': 'Canceled',

	// Settings (§7.14)
	'settings.title': 'Settings',
	'settings.section.general': 'General',
	'settings.section.scoring': 'Scoring',
	'settings.section.dictionaries': 'Dictionaries',
	'settings.section.domains': 'Domains',
	'settings.tasks-root': 'Tasks root folder',
	'settings.locale': 'Language',
	'settings.default-format': 'Default format',
	'settings.default-list-file': 'Default list file',
	'settings.priority-weight': 'Priority weight',
	'settings.urgency-weight': 'Urgency weight',
	'settings.urgent-within-days': 'Urgent within days',
	'settings.urgency-horizon-days': 'Urgency horizon days',
	'settings.effort-exponent': 'Effort exponent',
	'settings.energy-direction': 'Energy direction',
	'settings.energy-strength': 'Energy strength',
	'settings.locale.auto': 'Auto',
	'settings.locale.en': 'English',
	'settings.locale.ru': 'Russian',
	'settings.format.note': 'Note',
	'settings.format.list': 'List',
	'settings.energy-direction.prefer-high': 'Prefer high',
	'settings.energy-direction.prefer-low': 'Prefer low',

	// Notices (§7.13)
	'notice.saved': 'Saved',
	'notice.conflict': 'File "{name}" changed externally; changes discarded.',
	'notice.error': 'Error saving file.',
	'notice.language-changed': 'Command names will update after Obsidian restarts.',
	'notice.make-task-list': 'File "{name}" is a list and cannot be converted to a task.',

	// Dashboard panel / card (§7.8, FR-11…FR-13)
	'panel.toggle.quadrants': 'Quadrants',
	'panel.toggle.group-by-domain': 'Group by domain',
	'panel.button.add': '+',
	'card.meta.priority': 'Priority',
	'card.meta.due': 'Due',
	'card.meta.effort': 'Effort',
	'card.meta.energy': 'Energy',
	'card.quadrant.auto': 'auto',
	'card.quadrant.manual': 'manual',
	'card.quadrant.q1': 'Q1',
	'card.quadrant.q2': 'Q2',
	'card.quadrant.q3': 'Q3',
	'card.quadrant.q4': 'Q4',
	'card.badge.boost': 'boost',
	'card.button.source': 'Source',
	'card.button.menu': 'Actions',
	'card.subtasks': 'Subtasks',

	// Create form (§7.10, FR-16)
	'form.title': 'Create task',
	'form.field.title': 'Title',
	'form.field.format': 'Format',
	'form.field.domain': 'Domain',
	'form.field.subdomain': 'Subdomain',
	'form.field.listFile': 'List file',
	'form.field.link': 'Link',
	'form.field.description': 'Description',
	'form.button.submit': 'Create',
	'form.button.cancel': 'Cancel',
	'form.error.emptyTitle': 'Title is required',
	'form.error.listUnavailable': 'No list files available',
} as const;

export type I18nKey = keyof typeof en;
