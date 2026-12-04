import { Plugin } from 'obsidian';

export default class TaskMatrixPlugin extends Plugin {
	async onload(): Promise<void> {
		// Registration of the dashboard view, commands, settings and vault events.
	}

	onunload(): void {
		// Resources registered through register* helpers are released automatically.
	}
}
