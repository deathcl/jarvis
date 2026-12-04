import assert from 'node:assert/strict';
import { normalizeSpanish } from '../normalize-es.mjs';

const cases = [
  ['0', 'cero'], ['7', 'siete'], ['16', 'dieciséis'], ['21', 'veintiuno'],
  ['31', 'treinta y uno'], ['100', 'cien'], ['101', 'ciento uno'],
  ['512', 'quinientos doce'], ['1000', 'mil'], ['4728', 'cuatro mil setecientos veintiocho'],
  ['1000000', 'un millón'], ['2026', 'dos mil veintiséis'], ['-5', 'menos cinco'],
  ['2,5', 'dos coma cinco'], ['0,3', 'cero coma tres'], ['12.75', 'doce coma setenta y cinco'],
  ['1.250', 'mil doscientos cincuenta'], ['47.640', 'cuarenta y siete mil seiscientos cuarenta'],
  ['2.5', 'dos coma cinco'], ['15%', 'quince por ciento'],
  ['512 MB', 'quinientos doce megas'], ['2 GB', 'dos gigas'],
  ['15:30', 'quince treinta'], ['3/12/2026', 'tres de diciembre de dos mil veintiséis'],
  ['URL, PDF y GPS', 'u erre ele, pe de efe y ge pe ese'],
  ['Ya está el diagrama en pantalla', 'Ya está el diagrama en pantalla'],
  ['explicación, sí.', 'explicación, sí.'], ['Madrid', 'Madrid'],
  ['1, 2', 'uno, dos'], ['1 peso', 'un peso'], ['2 pesos', 'dos pesos'],
  ['$1.250 pesos', 'mil doscientos cincuenta pesos'], ['$1.250', '$mil doscientos cincuenta'],
  ['0,05', 'cero coma cero cinco'], ['1001000000', 'mil un millones'],
  ['1000000000000', 'un billón'], ['2000000000000', 'dos billones'],
];
for (const [input, expected] of cases) assert.equal(normalizeSpanish(input), expected, input);
console.log(`normalize-es tests: ${cases.length} passed`);
