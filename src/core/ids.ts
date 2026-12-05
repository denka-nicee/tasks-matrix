/**
 * Идентификатор пункта списка: `tm-` + 8 hex (§6.4, §6.5, FR-23).
 * Генерируется через `crypto.randomUUID()` с fallback на случайные hex.
 */
export function generateId(): string {
	const hex = crypto.randomUUID?.().replace(/-/g, '').slice(0, 8);
	if (typeof hex === 'string' && hex.length === 8) return `tm-${hex}`;
	// Fallback: 8 случайных hex-символов, если crypto.randomUUID недоступен.
	let fallback = '';
	for (let i = 0; i < 8; i++) {
		fallback += '0123456789abcdef'[(Math.random() * 16) | 0];
	}
	return `tm-${fallback}`;
}
