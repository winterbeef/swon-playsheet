---
name: add-custom-item
description: Add or change custom content on the Stars Without Number play sheet - weapons, armor, gear, drugs, cyberware, foci or psychic techniques that aren't in the free rules. Use when the user describes a homebrew item, wants one's stats, bonus, name or description changed, or asks why a custom item's bonus isn't showing.
---

# Add a custom item

Everything is in `src/rules.js`: stats in `addon.content`, the name in `addonNames`, the description in `addonText`. All three use the same id.

The repository and the published sheet are public, and every player can find every item in the search. Before adding something, make sure it has no GM secrets in it (put a cursed item's curse in the GM's notes, not here), no party data, and no text copied from the rulebook. Write descriptions in fresh words.

## Steps

1. **Start from current code.** Work on a branch from an up-to-date `main`. Run `npm ci` if `node_modules` is missing.
2. **Settle the stats.** Take what the user gave. Fill the gaps from the closest entry in the free rules (command below) and say which numbers you filled in. Ask only if you can't tell what the item does, or if its power level is really the user's call.
3. **Write the entry** and its name, plus a description for a focus, technique or cyberware.
4. **Check it:** `node .claude/skills/add-custom-item/check.mjs <id>`. It puts the item on a sample character and prints what changes. Compare every line with what the user asked for: a load without errors doesn't mean the bonus works. Fix each `PROBLEM`; read each `note` and decide.
5. **Build:** `node build.mjs`.
6. **Show the user** the numbers from the check, then commit and open a pull request. Merging to `main` publishes the sheet (see Publishing in `README.md`), so leave the merge to them. They reload Owlbear to see the item.

To see how the free rules write similar items:

```
grep -rn -A12 "laser-rifle" node_modules/@opencharacter/swn-revised/content/
```

## Ids

`weapons.`, `armor.`, `gear.`, `cyberware.`, `foci.` or `techniques.`, then lowercase words joined by hyphens. Characters store the id, so **never rename or delete one that has been published**: the sheet breaks for anyone who has the item. Changing its name, text or stats is safe and updates every copy.

## Entries

```js
{
  id: 'weapons.widowmaker', type: 'weapon',
  fields: { damage: '1d10 + 2', skill: 'shoot', attribute: 'dex', range: 200, maxRange: 400,
            magazine: 6, ammo: 'rounds', advanced: true, enc: 2, techLevel: 4 },
  effects: [{ target: { rolls: ['attack'], from: 'self' }, op: 'add', value: 1 }],
},
{
  id: 'weapons.boarding-axe', type: 'weapon',
  fields: { damage: '1d8 + 1', skill: 'stab', attribute: 'str-dex', shock: 2, shockAc: 13, advanced: true, enc: 1, techLevel: 4 },
},
{ id: 'armor.patched-suit', type: 'armor', fields: { ac: 14, category: 'street', enc: 1, techLevel: 4 } },
{ id: 'gear.grav-hook', type: 'gear', fields: { category: 'field', enc: 1, techLevel: 4 } },
{ id: 'gear.red-stim', type: 'gear', fields: { category: 'pharmaceutical', healSkill: 0, strain: 1, heal: '1d8 + 2', enc: 0, techLevel: 4 } },
{
  id: 'cyberware.mind-shunt', type: 'cyberware', fields: { strain: 1, techLevel: 4 },
  effects: [{ target: { rolls: ['save.mental'] }, op: 'add', value: 2 }],
},
{
  id: 'foci.void-born', type: 'focus', fields: { kind: 'noncombat', skill: 'survive', maxLevel: 2 },
  effects: [
    { target: 'saves.physical', op: 'add', value: -1 },
    { target: { rolls: ['check.pilot'] }, op: 'add', value: 1, when: 'self.level >= 2' },
  ],
},
```

| Type | Fields |
|---|---|
| weapon | **damage**, **skill** (`punch` `shoot` `stab` `telekinesis`), attribute (`str` `dex` `str-dex` for the better one), range and maxRange in metres, magazine, ammo (`rounds` `cell-a` `cell-b` `missile`), shock and shockAc, and the switches burst, suppress, energy (+1 to hit), advanced, heavy, thrown, nonlethal |
| armor | **ac**, **category** (`primitive` `street` `combat` `powered`), shield (true for shields), strength (extra Strength for carrying) |
| gear | **category** (`ammo-power` `communications` `computing` `field` `pharmaceutical` `tools-medical`). `pharmaceutical` gets a "Use on yourself" button: strain, heal (dice), healSkill (Heal level needed), healAddsSkill |
| cyberware | **strain** |
| focus | **kind** (`combat` `noncombat` `psychic` `special`), skill (the skill it raises, or `any-combat`, `punch-or-stab`, `none`), maxLevel (2 if left out), repeatable |
| technique | **discipline**, **level** (0 to 4), core. The entry also needs `prerequisites: [{ id: 'skill', when: 'skills.telekinesis.level >= 1' }]`, with its own discipline and level |

Bold fields are required. Weapons, armor, gear and cyberware also take `cost` and `techLevel`; the first three take `enc`. A skill or category outside these lists stops the build.

`primitive` armor counts for nothing against guns and advanced melee weapons. A weapon with skill `telekinesis` counts as made on the spot: it uses the best of Dexterity, Wisdom and Constitution, and PDF import readies it.

The sheet already adds the attribute, skill and attack bonus, so `damage` holds only the weapon's own dice and bonus.

## Effects

| To change | Target | Notes |
|---|---|---|
| This weapon's to-hit or damage | `{ rolls: ['attack'], from: 'self' }`, `{ rolls: ['damage'], from: 'self' }` | Without `from: 'self'` it affects every weapon. For plain extra damage, just change `damage` |
| A skill check | `{ rolls: ['check.fix'] }` | `check` for all, `check.social` for Connect, Lead, Perform and Talk |
| A saving throw | `'saves.physical'`, `'saves.evasion'`, `'saves.mental'` | The number to roll, so **`-1` is better**. `{ rolls: ['save.mental'] }` adds to the roll instead, where `+1` is better |
| Initiative | `{ rolls: ['initiative'] }` | |
| AC | `'ac.innate'` with `op: 'atLeast'` | Sets a minimum. For a flat bonus, add to both `ac.value` and `ac.advanced` |
| Anything else | `'hp.max'`, `'hp.perLevel'`, `'movement'`, `'strain.max'`, `'effort.bonus'`, `'damage.melee'`, `'damage.ranged'`, `'shock.bonus'`, `'attributes.str.mod'` | |

- `op` is `add`, `set`, `atLeast`, or `rollModifier` with a value like `{ kind: 'advantage' }`.
- On weapons, armor and gear, add `when: 'self.equipped'` to anything without `from: 'self'`. Otherwise it applies even while the item is stowed or stored.
- `value` can be a formula in quotes: `'max(0, skills.stab.level)'`.

What doesn't work:

- The sheet shows descriptions for foci, techniques and cyberware only. Text for a weapon, armor or gear is stored but not displayed, so tell the user.
- A misspelled roll name, or a `computed` target, does nothing and gives no error. The check catches both.
- Don't add to `skills.<name>.level`: the sheet prices skill points from it. Use a check roll.
- The sheet has no switch for turning an item on, so `self.active` never applies. Put "when activated" bonuses in the description, and the player uses the Modifier control.
- PDF import matches custom items by name but leaves them stowed. To add one by hand, players search under Gear, or under Character, "Edit numbers and level" for a focus, technique or cyberware.

An idea these can't express, such as a new button or tracker, needs a change to the sheet itself. Say so instead of approximating it.
