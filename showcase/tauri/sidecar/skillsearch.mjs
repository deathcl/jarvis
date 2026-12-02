// Finding a skill among many (skills.mjs lists them all, be there six or four hundred): the few nearest to a request,
// for the live state, and the ones a search finds (search_skills). A word of the query is matched to the words of a
// skill the way an editor's finder does it (fzf, fzy): the same word, then one that begins the same way (transcribir /
// transcribe, video / videos), then one with its letters in order. No dependency.
import { listSkills } from './skills.mjs';
import { STOP } from './store.mjs';

// store.mjs's are the English ones (for facts); a request in Spanish leans on these as much. Folded, like the words
// they are looked up among ("vídeo" is "video", "más" is "mas"), so every one here is written without its accent.
// Spanish's articles, prepositions, pronouns, conjunctions and the forms of ser, estar, tener, haber, hacer and poder:
// the words a request is mostly made of, which say nothing about which skill it is about.
const SPANISH = `de la que el en y a los se del las un una por con no su para es al lo como mas pero sus le ya o este
si porque esta entre cuando muy sin sobre tambien me hasta hay donde quien desde todo nos durante todos uno les ni
contra otros ese eso ante ellos e esto mi antes algunos unos yo otro otras otra tanto esa estos mucho quienes nada
muchos cual poco ella estar estas algunas algo nosotros mis tu te ti tus ellas nosotras vosotros vosotras os mio mia
mios mias tuyo tuya tuyos tuyas suyo suya suyos suyas nuestro nuestra nuestros nuestras vuestro vuestra vuestros
vuestras esos esas estoy estamos estan estes estemos esten estare estara estaran estaba estaban estuve estuvo fui fue
fueron soy eres somos son era eran sea sean tengo tienes tiene tenemos tienen habia han hubo hace hacen hacer puedo
puedes puede podemos pueden`;
const STOP_WORDS = new Set([...STOP, ...SPANISH.split(/\s+/)]);
const fold = (text) => String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const words = (text) => fold(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
// A request pastes whole documents at times; the first words of it say what it is about, and a search is only as
// long as its query (a thousand words took a quarter of a second).
const MAX_QUERY = 60;

/** The words of what was said that can identify a skill: lower case, accents folded ("vídeo" is "video"), each once,
 *  and without the ones that say nothing about the subject. */
export const queryWords = (text) => [...new Set(words(text))].filter((w) => !STOP_WORDS.has(w));
const queryOf = (text) => queryWords(text).slice(0, MAX_QUERY);

/** How well a query word fits one word of a skill: 1 when they are the same; from 0.84 up when they begin the same
 *  way (three letters at least, and three fifths of the longer word: transcribir / transcribe, video / videos; three
 *  letters of a six-letter word, cura / curioso, prove nothing); from 0.2 up to 0.95 when its letters come in order,
 *  the more the longer they run together (trnscribir / transcribir: a typo); 0 when it doesn't fit at all. */
export function fit(query, word) {
  if (query === word) return 1;
  let shared = 0;
  while (shared < query.length && shared < word.length && query[shared] === word[shared]) shared++;
  const longer = Math.max(query.length, word.length);
  if (shared >= 3 && shared * 5 >= longer * 3) return 0.6 + (0.4 * shared) / longer;
  let at = 0, run = 0, best = 0;
  for (let i = 0; i < word.length && at < query.length; i++) {
    if (word[i] !== query[at]) { run = 0; continue; }
    at++; run++; if (run > best) best = run;
  }
  return at === query.length && query.length >= 3 ? Math.min(0.95, 0.2 + 0.1 * best) : 0;
}

const CLOSE = 0.6; // a word of the skill begins like a query word, or is the same: enough to count
const best = (query, ws) => { let top = 0; for (const w of ws) { const f = fit(query, w); if (f > top) top = f; } return top; };

// Every skill of the list against the query words. score: for each word, the best fit among the words of its name and
// folder name (times three: they say what it is) and among those of its description, added up. title, text and rare:
// the closest any query word comes to a word of its name, to one of its description, and to one of its description
// that few skills share (a word many descriptions have, "texto" or "usar", says little about any one of them).
function scored(list, query) {
  const titles = list.map((s) => words(`${s.slug} ${s.name}`)), texts = list.map((s) => words(s.description));
  const seen = new Map();
  for (const ws of texts) for (const w of new Set(ws)) seen.set(w, (seen.get(w) ?? 0) + 1);
  // A word one description in twenty has ("usar", "web", "video") says little about any one skill: it counts in a
  // search, not towards listing a skill beside a request.
  const common = list.length < 20 ? () => false : (w) => seen.get(w) >= Math.max(5, list.length / 20);
  const rares = texts.map((ws) => ws.filter((w) => !common(w)));
  return list.map((skill, i) => {
    let score = 0, title = 0, text = 0, rare = 0;
    for (const q of query) {
      const a = best(q, titles[i]), b = best(q, texts[i]), r = best(q, rares[i]);
      score += 3 * a + b;
      if (a > title) title = a;
      if (b > text) text = b;
      if (r > rare) rare = r;
    }
    return { skill, score, title, text, rare };
  });
}

// The skills that pass, best first; ones with the same score keep the list's order (skills.mjs: the newest first).
const top = (list, query, keep, limit) => scored(list, query).filter(keep).sort((a, b) => b.score - a.score).slice(0, limit).map(({ skill }) => skill);

/** The skills a search finds, best first, at most limit: one comes up when a word of its name or description is the
 *  same as a query word or begins the same way; the other words only put the fuller matches first (a query says
 *  things no skill's words have: "transcribir un video a texto"). Nothing for a query without a word to go on.
 *  list: the skills to look in (all of them). */
export function searchSkills(text, { limit = 10, list = listSkills() } = {}) {
  const query = queryOf(text);
  return query.length ? top(list, query, ({ title, text }) => Math.max(title, text) >= CLOSE, limit) : [];
}

/** The skills to show beside a request, best first, at most limit: a request says much else besides its subject, so
 *  one word is enough for a skill to count, as long as it comes close to a word of the name, or to one of the
 *  description that few skills share; the other words only order them. */
export function pickSkills(text, { limit = 10, list = listSkills() } = {}) {
  const query = queryOf(text);
  return query.length ? top(list, query, ({ title, rare }) => title >= CLOSE || rare >= CLOSE, limit) : [];
}
