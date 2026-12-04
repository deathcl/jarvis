// Spanish long scale, built from groups of three digits to avoid precision loss.
const SMALL = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ACRONYMS = { URL: 'u erre ele', PDF: 'pe de efe', GPS: 'ge pe ese', RAM: 'erre a eme' };

function apocope(words) {
  return words.replace(/veintiuno$/, 'veintiún').replace(/(?:^| )uno$/, (s) => s.replace('uno', 'un'));
}

function underThousand(n) {
  if (n < 30) return SMALL[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? ' y ' + SMALL[n % 10] : '');
  if (n === 100) return 'cien';
  return HUNDREDS[Math.floor(n / 100)] + (n % 100 ? ' ' + underThousand(n % 100) : '');
}

function integer(digits) {
  digits = digits.replace(/^0+/, '') || '0';
  if (digits === '0') return 'cero';
  const groups = [];
  while (digits) { groups.push(Number(digits.slice(-3))); digits = digits.slice(0, -3); }
  const scales = ['', 'millón', 'billón', 'trillón', 'cuatrillón', 'quintillón'];
  // Leave unsupported magnitudes intact rather than inventing a scale.
  if (groups.length > scales.length * 2) return groups.reverse().map((n, i) => i ? String(n).padStart(3, '0') : String(n)).join('');
  const parts = [];
  for (let scale = Math.floor((groups.length - 1) / 2); scale >= 0; scale--) {
    const thousands = groups[scale * 2 + 1] || 0, rest = groups[scale * 2] || 0;
    if (!thousands && !rest) continue;
    const group = [];
    if (thousands) group.push(thousands === 1 ? 'mil' : apocope(underThousand(thousands)) + ' mil');
    if (rest) group.push(underThousand(rest));
    let words = group.join(' ');
    if (scale) words = apocope(words) + ' ' + (thousands === 0 && rest === 1 ? scales[scale] : scales[scale].replace(/ón$/, 'ones'));
    parts.push(words);
  }
  return parts.join(' ');
}

function number(token) {
  const negative = token.startsWith('-');
  if (negative) token = token.slice(1);
  const comma = token.indexOf(',');
  let whole = token, fraction = '';
  if (comma !== -1) { whole = token.slice(0, comma).replaceAll('.', ''); fraction = token.slice(comma + 1); }
  else if (token.includes('.') && !/^\d{1,3}(?:\.\d{3})+$/.test(token)) [whole, fraction] = token.split('.');
  else whole = token.replaceAll('.', '');
  const leadingZeros = fraction.match(/^0+(?=\d)/)?.[0].length || 0;
  return (negative ? 'menos ' : '') + integer(whole) + (fraction ? ' coma ' + 'cero '.repeat(leadingZeros) + integer(fraction.slice(leadingZeros)) : '');
}

export function normalizeSpanish(text) {
  // Dates and times precede numbers so their separators retain their meaning.
  text = text.replace(/(?<![\p{L}\p{N}])(\d{1,2})\/(\d{1,2})\/(\d{4})(?![\p{L}\p{N}])/gu, (match, day, month, year) => {
    const d = Number(day), m = Number(month), y = Number(year);
    const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    if (m < 1 || m > 12 || d < 1 || d > [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]) return match;
    return `${integer(day)} de ${MONTHS[m - 1]} de ${integer(year)}`;
  });
  text = text.replace(/(?<![\p{L}\p{N}])(\d{1,2}):(\d{2})(?![\p{L}\p{N}])/gu, (match, hour, minute) => Number(hour) < 24 && Number(minute) < 60 ? `${integer(hour)} ${integer(minute)}` : match);
  text = text.replace(/\$(?=-?\d+(?:\.\d+)*(?:,\d+)?\s+pesos?\b)/gu, '');
  text = text.replace(/(?<![\p{L}\p{N}])(-?\d+(?:\.\d+)*(?:,\d+)?)(?:\s*(MB|GB)\b|(%))?(?![\p{L}\p{N}])/gu, (match, digits, unit, percent, offset, source) => {
    let words = number(digits);
    if (unit) return words + (unit === 'MB' ? ' megas' : ' gigas');
    if (percent) return words + ' por ciento';
    if (/^\s+pesos?\b/u.test(source.slice(offset + match.length))) words = apocope(words);
    return words;
  });
  return text.replace(/(?<![\p{L}\p{N}])(URL|PDF|GPS|RAM)(?![\p{L}\p{N}])/gu, (word) => ACRONYMS[word]);
}
