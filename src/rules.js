// The rules side: loads the Stars Without Number pack plus a small add-on, and wraps the engine.
import { applyChanges, computeSheet, loadRuleset, startAction, listOptions } from '@opencharacter/engine';
import swn from '@opencharacter/swn-revised';
import en from '@opencharacter/swn-revised/i18n/en';

export const P = 'swn-revised:';
export const X = 'swn-play:';
export const EXT = 'swn.playsheet';
export const CREDIT = swn.manifest.credit;
export const NOTICE = swn.manifest.notices['not-affiliated'];

// Telekinetic Armory makes weapons and armor. The pack models the technique but not the gear.
const tk = (id, damage, extra) => ({
  id: 'weapons.' + id, type: 'weapon',
  fields: { damage, skill: 'telekinesis', attribute: 'dex', advanced: true, enc: 0, techLevel: 4, ...extra },
});
export const addon = {
  manifest: { id: 'swn-play', version: '1.0.0', specVersion: '0.4.0', license: 'mechanics-only', defaultLanguage: 'en', dependencies: { 'swn-revised': '^0.3.0' } },
  rules: { tags: ['attack.telekinesis'], extendEnums: { 'swn-revised:types.weapon.fields.skill': ['telekinesis'] } },
  content: [
    tk('tk-bolt', '1d10 + 2', { range: 200, maxRange: 400 }),
    tk('tk-small', '1d6', { shock: 1, shockAc: 15 }),
    tk('tk-medium', '1d8 + 1', { shock: 2, shockAc: 13 }),
    tk('tk-large', '1d10 + 1', { shock: 2, shockAc: 15 }),
    {
      id: 'armor.tk-armor', type: 'armor', fields: { ac: 15, category: 'powered', enc: 0, techLevel: 4 },
      effects: [{ target: 'ac.innate', op: 'atLeast', value: '15 + max(0, skills.telekinesis.level)', when: 'self.equipped' }],
    },
    {
      // A mag pistol with +1 to hit and +1 damage; the damage bonus is already in the 2d6 + 3.
      id: 'weapons.omnipresence-limited-wrist-pistol', type: 'weapon',
      fields: { damage: '2d6 + 3', skill: 'shoot', attribute: 'dex', range: 100, maxRange: 300, magazine: 6, ammo: 'rounds', advanced: true, enc: 1, techLevel: 4 },
      effects: [{ target: { rolls: ['attack'], from: 'self' }, op: 'add', value: 1 }],
    },
    // Pretech clothing. Its self-stabilizing at 0 HP has no switch on the sheet: the GM applies it.
    { id: 'armor.executive-security-suit', type: 'armor', fields: { ac: 15, category: 'street', enc: 0, techLevel: 5 } },
  ],
};
const addonNames = {
  'weapons.tk-bolt': 'Telekinetic Bolt', 'weapons.tk-small': 'Small Telekinetic Weapon',
  'weapons.tk-medium': 'Medium Telekinetic Weapon', 'weapons.tk-large': 'Large Telekinetic Weapon', 'armor.tk-armor': 'Telekinetic Armor',
  'weapons.omnipresence-limited-wrist-pistol': 'Omnipresence Limited Wrist Pistol',
  'armor.executive-security-suit': 'Executive Security Suit',
};
// Descriptions for add-on entries, by the same ids.
const addonText = {};
// Telekinetic gear is made on the spot, so it is always to hand.
export const conjured = (id) => id === X + 'armor.tk-armor' || (id.startsWith(X) && items.get(id)?.fields?.skill === 'telekinesis');

// Engine 0.4.1 can't resolve fieldId() inside a `fields: { where }` target, so Specialist's extra dice
// silently never apply. Aim the same effect at the chosen skill's field by formula instead.
// Telekinetic weapons use Dexterity, Wisdom or Constitution, whichever is best. The engine has no effect that
// can change a weapon's own numbers, so the choice goes into the weapon formula.
const { weapon } = swn.rules.contentTypes, { attributeMod } = weapon.computed;
const contentTypes = { ...swn.rules.contentTypes, weapon: { ...weapon, computed: { ...weapon.computed, attributeMod: {
  ...attributeMod, formula: `item.skill == 'telekinesis' ? max(attributes.dex.mod, attributes.wis.mod, attributes.con.mod) : (${attributeMod.formula})`,
} } } };
// The sheet asks for a new level's focus itself, before the level: the engine's own step can't raise a
// Specialist focus, only add another one.
const core = {
  ...swn,
  rules: { ...swn.rules, contentTypes, actions: swn.rules.actions.map((a) => a.id !== 'level-up' ? a : { ...a, steps: a.steps.filter((s) => s.id !== 'focus') }) },
  content: swn.content.map((c) => c.id !== 'foci.specialist' ? c : {
    ...c,
    choices: c.choices.map((ch) => ({ ...ch, effects: ch.effects.map((e) => ({ ...e, target: { formula: "fieldId('skills.{skill}.dice', pick.value)" } })) })),
  }),
};
const loaded = loadRuleset([core, addon]);
if (!loaded.ok) throw new Error('Rules failed to load: ' + JSON.stringify(loaded.errors));
export const ruleset = loaded.ruleset;

export const SKILLS = ['administer', 'connect', 'exert', 'fix', 'heal', 'know', 'lead', 'notice', 'perform', 'pilot', 'program', 'punch', 'shoot', 'sneak', 'stab', 'survive', 'talk', 'trade', 'work'];
export const PSY = ['biopsionics', 'metapsionics', 'precognition', 'telekinesis', 'telepathy', 'teleportation'];
export const ATTRS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const cap = (s) => s[0].toUpperCase() + s.slice(1);

const items = new Map();
for (const c of core.content) items.set(P + c.id, c);
for (const c of addon.content) items.set(X + c.id, c);
export const catalog = [...items].map(([id, c]) => ({ id, type: c.type, name: itemName(id), fields: c.fields || {} }));

export function item(id, ch) {
  if (id.startsWith('homebrew:')) return ch?.homebrew?.content?.find((c) => 'homebrew:' + c.id === id);
  return items.get(id);
}
export function itemName(id, ch) {
  const [pack, bare] = [id.slice(0, id.indexOf(':') + 1), id.slice(id.indexOf(':') + 1)];
  if (pack === 'homebrew:') return ch?.homebrew?.i18n?.en?.[bare + '.name'] || bare;
  if (pack === X) return addonNames[bare] || bare;
  return en[bare + '.name'] || bare;
}
export function itemText(id, ch) {
  const bare = id.slice(id.indexOf(':') + 1);
  const t = id.startsWith('homebrew:') ? ch?.homebrew?.i18n?.en?.[bare + '.description'] : id.startsWith(P) ? en[bare + '.description'] : addonText[bare];
  return t || '';
}

export const blank = (id) => ({
  specVersion: '0.4.1', id,
  packs: [{ id: 'swn-revised', version: swn.manifest.version }, { id: 'swn-play', version: addon.manifest.version }],
  values: {}, features: [], inventory: [], extensions: { [EXT]: {} },
});
export const info = (ch) => ch.extensions?.[EXT] || {};
export const sheetOf = (ch) => computeSheet(ruleset, ch);
export const val = (s, f) => s.values[P + f]?.value;
export const num = (n) => (n < 0 ? '\u2212' + -n : '+' + n);

export function change(ch, changes) {
  const r = applyChanges(ruleset, ch, changes);
  if (!r.ok) throw new Error(r.errors.map((e) => e.code + (e.path ? ' at ' + e.path : '')).join(', '));
  return r.character;
}
export const setInfo = (ch, patch) => change(ch, [{ type: 'setExtension', namespace: EXT, value: { ...info(ch), ...patch } }]);

// Runs an action to its end; returns the new character with what was rolled.
export function run(ch, action, params = {}, situational = {}, entry) {
  const r = startAction(ruleset, ch, {
    action: { id: P + action, ...(typeof entry === 'string' ? { entry } : entry || {}) }, params, situational,
    policy: { dice: 'auto', choices: 'auto', allocations: 'auto' },
  });
  if (r.status !== 'finished') throw new Error((r.errors || []).map((e) => e.code).join(', ') || 'The action did not finish');
  const own = r.proposedChanges.filter((p) => p.to === 'self').map((p) => p.change);
  return { ch: own.length ? change(ch, own) : ch, outcome: r.outcome, log: r.log.filter((l) => l.kind === 'dice') };
}
// What an attack adds to hit and rolls for damage, with every effect on those rolls counted. The dice are
// fixed at their highest, so the answer never varies. Undefined when the weapon can't attack now.
const highest = (count, sides) => Array(count).fill(sides === 'F' ? 1 : sides), totals = new WeakMap();
export function attackTotals(ch, entry) {
  if (!totals.has(ch)) totals.set(ch, new Map());
  const seen = totals.get(ch); if (seen.has(entry)) return seen.get(entry);
  const r = startAction(ruleset, ch, { action: { id: P + 'attack', entry }, params: { targetAc: 0 }, policy: { dice: 'auto', choices: 'auto', allocations: 'auto' } }, highest);
  const of = (step) => r.log?.find((l) => l.kind === 'dice' && l.step === step)?.items, hit = of('roll'), damage = of('damage');
  const flat = (l) => l.reduce((n, i) => n + (i.kind === 'flat' ? i.value : 0), 0);
  const out = r.status === 'finished' && hit && damage ? { hit: flat(hit), damage: flat(damage), dice: damage.filter((i) => i.kind === 'dice').map((i) => `${i.count}d${i.sides}`).join(' + ') } : undefined;
  seen.set(entry, out); return out;
}
export const options = (ch, path) => listOptions(ruleset, ch, path);

// A change that adds one copy of a rulebook entry under an id the character does not use yet.
export function addItem(ch, id) {
  const base = id.slice(id.indexOf(':') + 1).replace(/[^a-z0-9]+/gi, '-'), used = new Set([...ch.features, ...ch.inventory].map((e) => e.id));
  let n = 1; while (used.has(`${base}-${n}`)) n++;
  return { type: 'addItem', entry: { id: `${base}-${n}`, item: id, ...(item(id).type === 'focus' ? { state: { level: 1 } } : {}) } };
}
