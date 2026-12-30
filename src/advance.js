// Growing a character: focus picks with their bonus skills, new levels, and spending skill points.
import { startAction, continueAction } from '@opencharacter/engine';
import { P, SKILLS, PSY, ATTRS, ruleset, item, itemName, addItem, change, info, setInfo, sheetOf, val } from './rules.js';

export const FOCUS_LEVELS = [2, 5, 7, 10];
const NEEDS_LEVEL = [1, 1, 3, 6, 9]; // the character level each skill level needs, and each attribute boost
const PT = P + 'foci.psychic-training';
export const focusLevel = (f) => f.state?.level || 1;
export const maxLevel = (id, ch) => item(id, ch)?.fields.maxLevel || 2;
export const held = (ch, id) => item(id, ch)?.fields.repeatable ? undefined : ch.features.find((f) => f.item === id);

// Runs an action, putting every real choice to `ask`. Null if the person backs out.
async function walk(ch, action, params, ask) {
  const policy = { dice: 'auto', choices: 'ask', allocations: 'auto' };
  let r = startAction(ruleset, ch, { action: { id: P + action }, params, policy });
  while (r.status === 'paused') {
    const step = r.needs.step.split('/').at(-1), all = r.needs.options || [];
    // The engine also offers '#done', to leave a focus's own pick open. Not needed: Cancel does that job.
    const left = all.filter((o) => o !== '#done'), options = left.length ? left : all;
    const option = options.length === 1 && step !== 'focus' ? options[0] : await ask({ ...r.needs, options, step });
    if (option == null) return null;
    r = continueAction(ruleset, r, { option });
  }
  if (r.status !== 'finished') throw new Error((r.errors || []).map((e) => e.code).join(', ') || 'The action did not finish');
  return { changes: r.proposedChanges.filter((p) => p.to === 'self').map((p) => p.change), outcome: r.outcome, log: r.log.filter((l) => l.kind === 'dice') };
}

// New foci the rules let this character take.
export function openFoci(ch) {
  const r = startAction(ruleset, ch, { action: { id: P + 'gain-focus' }, params: { advancement: true }, policy: { dice: 'auto', choices: 'ask', allocations: 'auto' } });
  return (r.needs?.options || []).filter((id) => !held(ch, id));
}
export function raiseFocus(ch, entry) {
  const f = ch.features.find((x) => x.id === entry), to = focusLevel(f) + 1, changes = [{ type: 'adjustState', entry, key: 'level', by: 1 }];
  // Psychic Training's second level also gives a training point for each level already gained.
  const back = val(sheetOf(ch), 'level') - 1;
  if (f.item === PT && to === 2 && back > 0) changes.push({ type: 'adjust', field: P + 'skillPoints.training', by: back });
  return { changes, grant: { entry, training: changes[1]?.by || 0 } };
}
// A focus taken on advancement: three skill points toward its bonus skill (rulebook p. 57).
export async function gainFocus(ch, id, ask) {
  const r = await walk(ch, 'gain-focus', { advancement: true }, (need) => {
    if (need.step !== 'focus') return ask(need);
    if (!need.options.includes(id)) throw new Error(`The rules do not let this character take ${itemName(id, ch)}.`);
    return id;
  });
  if (!r) return null;
  // Read back what came with the focus, so that removing it can undo it.
  const grant = { entry: '', points: 0, general: 0, techs: [] };
  for (const c of r.changes) {
    const skill = c.type === 'set' && c.field.match(/:skills\.(\w+)\.(?:level|credit)$/)?.[1];
    if (skill) grant.skill = skill;
    else if (c.type === 'adjust' && c.field === P + 'skillPoints.general') grant.general = c.by;
    else if (c.type === 'addItem') { if (c.entry.item === id) grant.entry = c.entry.id; else grant.techs.push(c.entry.id); }
  }
  if (grant.skill) grant.points = 3 - grant.general;
  return { changes: r.changes, grant };
}
export function plainFocus(ch, id) {
  const add = addItem(ch, id);
  return { changes: [add], grant: { entry: add.entry.id, points: 0 } };
}

// What each focus gave, kept with the character. A focus without a record came from a PDF or an older version.
export const grantOf = (ch, entry) => info(ch).grants?.[entry];
export function noteGrant(ch, { entry, ...grant }) {
  const all = info(ch).grants || {};
  // A raise adds only training points. It must not pass for a record of the focus's first level.
  const old = all[entry] || ('points' in grant ? {} : { unknown: true });
  return setInfo(ch, { grants: { ...all, [entry]: { ...old, ...grant } } });
}
export function dropGrant(ch, entry) {
  if (!grantOf(ch, entry)) return ch;
  const { [entry]: _, ...grants } = info(ch).grants;
  return setInfo(ch, { grants });
}
// Everything a skill has had put into it, less some points: the level the rest buys, and what is left over.
// So a skill raised further since keeps what the player paid for.
export function lowered(s, k, points) {
  let left = Math.max(0, spent(val(s, `skills.${k}.level`)) + v0(s, `skills.${k}.credit`) - points), level = -1;
  while (level < 4 && left >= level + 2) { left -= level + 2; level++; }
  return { level, credit: left };
}
const spent = (level) => (level + 1) * (level + 2) / 2;
export function removeFocus(ch, entry, grant = {}) {
  const s = sheetOf(ch), changes = [{ type: 'removeItem', entry }], p = points(s);
  if (grant.skill && grant.points) {
    const to = lowered(s, grant.skill, grant.points);
    for (const [f, v] of Object.entries(to)) if (v !== (val(s, `skills.${grant.skill}.${f}`) || 0)) changes.push({ type: 'set', field: P + `skills.${grant.skill}.${f}`, value: v });
  }
  for (const k of ['general', 'training']) { const by = Math.min(grant[k] || 0, p[k]); if (by) changes.push({ type: 'adjust', field: P + 'skillPoints.' + k, by: -by }); }
  for (const id of grant.techs || []) if (ch.features.some((f) => f.id === id)) changes.push({ type: 'removeItem', entry: id });
  return changes;
}

// The engine only levels a character with enough XP. The table may decide otherwise, so lend it the XP.
export async function levelUp(ch) {
  const s = sheetOf(ch), ready = val(s, 'xp.current') >= val(s, 'xp.next') ? ch : change(ch, [{ type: 'set', field: P + 'xp.current', value: val(s, 'xp.next') }]);
  return walk(ready, 'level-up', {}, () => null);
}

const v0 = (s, f) => val(s, f) || 0;
export const points = (s) => ({ general: v0(s, 'skillPoints.general'), expert: v0(s, 'skillPoints.expert'), psychic: v0(s, 'skillPoints.psychic'), training: v0(s, 'skillPoints.training') });
export const credits = (s) => [...SKILLS, ...PSY].map((k) => [k, v0(s, `skills.${k}.credit`)]).filter((x) => x[1]);
const canLearn = (s, k) => val(s, 'psionics.access') === 'unrestricted' || (val(s, 'psionics.access') === 'restricted' && val(s, 'psionics.discipline') === k);

// What each purchase costs and why it may be out of reach. The engine has the last word when it is bought.
export function skillPrices(s) {
  const p = points(s), level = val(s, 'level');
  return [...SKILLS, ...PSY.filter((k) => canLearn(s, k))].map((k) => {
    const from = val(s, `skills.${k}.level`), saved = Math.min(from + 2, v0(s, `skills.${k}.credit`)); let left = from + 2 - saved;
    if (val(s, 'psionics.training') === k) left -= Math.min(left, p.training);
    if (PSY.includes(k)) left -= Math.min(left, p.psychic);
    else if (!['punch', 'shoot', 'stab'].includes(k)) left -= Math.min(left, p.expert);
    const why = from >= 4 ? 'at its highest' : level < NEEDS_LEVEL[from + 1] ? `needs character level ${NEEDS_LEVEL[from + 1]}` : left > p.general ? 'not enough points' : '';
    return { id: k, from, cost: from + 2 - saved, saved, why };
  });
}
export function attributePrices(s) {
  const n = v0(s, 'attributes.boosts'), all = n >= 5 ? 'five raises is the limit' : val(s, 'level') < NEEDS_LEVEL[n] ? `needs character level ${NEEDS_LEVEL[n]}` : points(s).general <= n ? 'not enough points' : '';
  return ATTRS.map((a) => { const from = val(s, `attributes.${a}.score`); return { id: a, from, cost: n + 1, why: from >= 18 ? 'at its highest' : all }; });
}
export function techniquePrices(ch, s, catalog) {
  const p = points(s), own = new Set(ch.features.map((f) => f.item));
  return catalog.filter((c) => c.type === 'technique' && !c.fields.core && !own.has(c.id) && val(s, `skills.${c.fields.discipline}.level`) >= c.fields.level)
    .map((c) => ({ id: c.id, name: c.name, discipline: c.fields.discipline, level: c.fields.level, cost: c.fields.level, why: c.fields.level > p.general + p.psychic + (val(s, 'psionics.training') === c.fields.discipline ? p.training : 0) ? 'not enough points' : '' }));
}
async function buy(ch, action, params, ask) {
  const r = await walk(ch, action, params, ask);
  if (r?.outcome.result === 'refused') throw new Error('The rules do not allow that purchase yet.');
  return r?.changes ?? null;
}
export const raiseSkill = (ch, skill, ask) => buy(ch, 'raise-skill', { skill }, ask);
export const raiseAttribute = (ch, attribute) => buy(ch, 'boost-attribute', { attribute }, () => null);
export const learnTechnique = (ch, technique) => buy(ch, 'learn-technique', { technique }, () => null);
