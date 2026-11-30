import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The sidecar is an executable; these checks pin its configuration wiring without starting services.
const side = readFileSync(new URL('../sidekick.mjs', import.meta.url), 'utf8');
assert.match(side, /speechLang: 'es-ES'/, 'new settings default to Spanish recognition');
assert.match(side, /config = \{ \.\.\.DEFAULTS, \.\.\.saved \}/, 'stored choices override defaults');
assert.match(side, /SPEECH_LANGS = \['auto', 'en-US'/, 'auto and explicit languages remain available');
assert.equal((side.match(/lang: MAC \? speechLangId\(\) : 'auto'/g) ?? []).length, 2, 'Parakeet reports auto detection and is not told a locale it cannot select');
console.log('Spanish default wiring: passed');
