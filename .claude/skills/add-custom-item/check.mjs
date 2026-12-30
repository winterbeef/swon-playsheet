// node .claude/skills/add-custom-item/check.mjs [id ...]
// Puts each custom item on a sample character and prints what it changes, and catches mistakes the build lets through.
// With ids (as written in `addon`), prints only those; problems are always reported for everything.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { startAction } from '@opencharacter/engine';

const root = new URL('../../../', import.meta.url), cache = new URL('node_modules/.cache/custom-item/', root);
// rules.js keeps its names and descriptions to itself, so load a copy that exports them.
async function load(source, as) {
  mkdirSync(cache, { recursive: true });
  const file = new URL(`${as}-${process.pid}.mjs`, cache);
  writeFileSync(file, source + '\nexport const _names = addonNames, _text = typeof addonText === "undefined" ? {} : addonText;');
  try { return await import(file); } finally { rmSync(file); }
}
let r;
try { r = await load(readFileSync(new URL('src/rules.js', root), 'utf8'), 'now'); } catch (e) {
  console.error('PROBLEM: src/rules.js does not load.\n' + (e.stack || e).toString().split('\n    at ')[0]); process.exit(1);
}
const { addon, X, P, SKILLS, PSY, _names: names, _text: text } = r, only = process.argv.slice(2);
const problems = [], notes = [], all = new Set(addon.content.map((c) => c.id));
for (const id of only) if (!all.has(id)) problems.push(`${id}: not in addon.content`);

const TAGS = new Set(['attack', 'damage', 'check', 'check.social', 'save', 'save.physical', 'save.evasion', 'save.mental', 'initiative', 'healing', 'torch',
  ...[...SKILLS, ...PSY].map((k) => 'check.' + k), ...['punch', 'shoot', 'stab', 'telekinesis'].map((k) => 'attack.' + k)]);
const CARRIED = ['weapon', 'armor', 'gear'], SEARCHED = [...CARRIED, 'focus', 'technique', 'cyberware'];
for (const c of addon.content) {
  if (!SEARCHED.includes(c.type)) problems.push(`${c.id}: the sheet has no way to add a ${c.type}`);
  if (!names[c.id]) problems.push(`${c.id}: no name in addonNames`);
  if (!text[c.id] && ['focus', 'technique', 'cyberware'].includes(c.type)) notes.push(`${c.id}: no description in addonText, so the sheet says there is none`);
  for (const e of c.effects || []) {
    const t = e.target;
    for (const tag of [t?.rolls || []].flat()) if (!TAGS.has(tag)) problems.push(`${c.id}: no roll is tagged '${tag}', so this effect never applies`);
    if (t?.computed) problems.push(`${c.id}: the engine ignores effects on '${t.computed}'`);
    if (typeof t === 'string' && /^skills\.\w+\.level$/.test(t)) problems.push(`${c.id}: raising '${t}' corrupts skill-point costs; use target { rolls: ['check.${t.split('.')[1]}'] }`);
    if (/self\.active/.test(e.when || '')) problems.push(`${c.id}: the sheet has no switch for self.active`);
    if (/situational\./.test(e.when || '')) notes.push(`${c.id}: "${e.when}" only works if the sheet offers that checkbox`);
    if (CARRIED.includes(c.type) && t?.from !== 'self' && !/self\.equipped/.test(e.when || '')) notes.push(`${c.id}: an effect without when: 'self.equipped' applies even while stowed or stored`);
  }
}
for (const id of new Set([...Object.keys(names), ...Object.keys(text)])) if (!all.has(id)) problems.push(`${id}: has a name or description but is not in addon.content`);

// An id that was published may be on someone's character, and the sheet can't draw an item it doesn't know.
try {
  const old = await load(execFileSync('git', ['show', 'origin/main:src/rules.js'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }), 'main');
  for (const c of old.addon.content) if (!all.has(c.id)) problems.push(`${c.id}: is on main but gone here. The sheet breaks for characters that have it, so put it back`);
} catch { notes.push('could not read origin/main, so removed ids were not checked'); }

const set = (field, value) => ({ type: 'set', field: P + field, value });
const sample = r.change(r.blank('sample'), [set('level', 5), set('hp.rolled', 20), set('hp.current', 20),
  ...Object.entries({ str: 14, dex: 14, con: 10, int: 10, wis: 10, cha: 10 }).map(([a, v]) => set(`attributes.${a}.score`, v)),
  ...[...SKILLS, 'telekinesis'].map((k) => set(`skills.${k}.level`, 1))]);
const top = (n, sides) => Array(n).fill(sides);
function rolls(ch) {
  const out = {}, go = (name, action, params) => {
    const a = startAction(r.ruleset, ch, { action: { id: P + action }, params, policy: { dice: 'auto', choices: 'auto', allocations: 'auto' } }, top);
    const l = a.log?.find((x) => x.kind === 'dice'); if (!l) return;
    out[name] = l.items.map((i) => i.kind === 'dice' ? `${i.count}d${i.sides}${i.faces?.some((f) => f.kept === false) ? ' (some dropped)' : ''}` : r.num(i.value)).join(' ');
  };
  for (const k of ['physical', 'evasion', 'mental']) go(`${k} save roll`, 'saving-throw', { save: k });
  for (const k of SKILLS) go(`${k} check`, 'skill-check', { skill: k, attribute: 'int' });
  go('initiative', 'initiative', {});
  return out;
}
const values = (ch) => Object.fromEntries(Object.entries(r.sheetOf(ch).values).map(([k, v]) => [k.replace(P, ''), v.value]));
const diff = (a, b) => Object.keys(b).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${a[k]} -> ${b[k]}`);
const v0 = values(sample), r0 = rolls(sample);
const shown = new Set(only.length ? only : all);
console.log('Sample: level 5, STR and DEX 14 (+1), other attributes 10, every skill 1. Dice shown at their highest.\n');
for (const c of addon.content) {
  const carried = CARRIED.includes(c.type), lines = []; let changed = false;
  for (let level = 1; level <= (c.type === 'focus' ? c.fields.maxLevel || 2 : 1); level++) {
    let ch, add;
    try {
      add = r.addItem(sample, X + c.id);
      if (carried) add.entry.equipped = true;
      if (c.type === 'focus') add.entry.state = { level };
      ch = r.change(sample, [add]);
      const d = [...diff(v0, values(ch)), ...diff(r0, rolls(ch))];
      if (d.some((x) => !/^(encumbrance\.(readied|stowed)|strain\.(permanent|total)):/.test(x))) changed = true;
      if (c.type === 'weapon') {
        const t = r.attackTotals(ch, add.entry.id), q = r.sheetOf(ch).copies[add.entry.id];
        if (!t) problems.push(`${c.id}: can't attack`);
        else {
          if (t.hit !== q.hit || t.damage) changed = true;
          const base = Number(String(c.fields.damage).match(/([+-])\s*(\d+)$/)?.slice(1).join('') || 0), extra = t.damage - base - q.damage;
          lines.push(`attack ${r.num(t.hit)}${t.hit !== q.hit ? ` (${r.num(t.hit - q.hit)} from effects)` : ''}, damage ${t.dice}${t.damage ? r.num(t.damage) : ''}${extra ? ` (${r.num(extra)} from effects)` : ''}${q.shock ? `, Shock ${q.shock} vs AC ${c.fields.shockAc}` : ''}`);
        }
      }
      lines.push(...d.map((x) => (c.type === 'focus' ? `level ${level}: ` : '') + x));
    } catch (e) { problems.push(`${c.id}: can't be added to a character (${e.message})`); }
  }
  if (c.effects?.length && !changed) problems.push(`${c.id}: has effects, but nothing changed on the sample character`);
  if (shown.has(c.id)) console.log(`${names[c.id] || c.id} [${c.type}, ${c.id}]\n${lines.map((l) => '  ' + l).join('\n') || '  no numbers change'}${text[c.id] ? `\n  "${text[c.id]}"` : ''}\n`);
}
for (const n of notes) if (!only.length || only.some((id) => n.startsWith(id + ':')) || !/^\w+\./.test(n)) console.log('note: ' + n);
for (const p of problems) console.log('PROBLEM: ' + p);
console.log(problems.length ? `\n${problems.length} problem(s).` : 'No problems found.');
process.exitCode = problems.length ? 1 : 0;
