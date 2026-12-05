/**
 * Автоподстановка параметров нового пункта списка (§7.10).
 *
 * При нажатии Enter в конце пункта файла-списка создаётся новый пункт с уже
 * готовыми подпунктами параметров. Язык ключей определяется по файлу.
 */

export type ParamLocale = 'ru' | 'en';

const RU_KEYS = ['\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442', '\u0421\u0440\u043e\u043a', '\u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b', '\u042d\u043d\u0435\u0440\u0433\u0438\u044f'];
const EN_KEYS = ['Priority', 'Due', 'Effort', 'Energy'];

/** Язык ключей: по существующим параметрам файла, иначе язык интерфейса. */
export function detectParamLocale(text: string, fallback: ParamLocale): ParamLocale {
	if (/\u041f\u0440\u0438\u043e\u0440\u0438\u0442\u0435\u0442|\u0421\u0440\u043e\u043a|\u0422\u0440\u0443\u0434\u043e\u0437\u0430\u0442\u0440\u0430\u0442\u044b/u.test(text)) {
		return 'ru';
	}
	if (/Priority:|Due:|Effort:|Energy:/.test(text)) return 'en';
	return fallback;
}

export interface NewListItem {
	/** Текст для вставки после текущей строки (начинается с перевода строки). */
	text: string;
	/** Смещение курсора по строкам от текущей. */
	lineDelta: number;
	/** Колонка курсора на новой строке (после `- [ ] `). */
	cursorCh: number;
}

/**
 * Новый пункт с параметрами: `- [ ] ` + подпункты `Priority/Due/Effort/Energy`.
 * Курсор ставится в заголовок нового пункта.
 */
export function buildNewListItem(
	indent: number,
	marker: string,
	locale: ParamLocale,
): NewListItem {
	const pad = ' '.repeat(Math.max(0, indent));
	const keys = locale === 'ru' ? RU_KEYS : EN_KEYS;
	const params = keys.map((key) => `${pad}  - ${key}: `);
	const itemLine = `${pad}${marker} [ ] `;
	const text = `\n${itemLine}\n${params.join('\n')}`;
	return {
		text,
		lineDelta: 1,
		cursorCh: itemLine.length,
	};
}

/** Строка — пункт списка верхнего уровня с чекбоксом? */
export function isTopLevelCheckboxLine(line: string): { indent: number; marker: string } | null {
	const match = /^(\s*)([-*+]) \[[^\]]\]\s/.exec(line);
	if (match === null) return null;
	return { indent: match[1]?.length ?? 0, marker: match[2] ?? '-' };
}
