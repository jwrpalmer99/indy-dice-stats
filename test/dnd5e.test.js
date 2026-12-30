import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPayloadsFromRolls, collectWorkflowRolls, createEmptyStats, extractActionType, recordResultCounts
} from "../scripts/ids-data.js";

globalThis.game = { system: { id: "dnd5e" } };

function die(options, faces = 20) {
  return { options, dice: [{ faces, results: [{ result: 4 }] }] };
}

function classify(message, roll) {
  const action = extractActionType(message, roll);
  const [payload] = buildPayloadsFromRolls([roll], action, "player", message);
  return [action, payload.actionType, payload.detailKey];
}

// 5e 6.1 writes the broad card type to options.rollType, even for a more specific test.
for (const [name, type, system, expected, detail = null] of [
  ["death save", "save", { type: "death" }, "deathsave"],
  ["ability save", "save", { type: "ability", ability: "dex" }, "save", "dex"],
  ["concentration", "save", { type: "concentration", ability: "con" }, "save", "con"],
  ["ability check", "check", { type: "ability", ability: "str" }, "check", "str"],
  ["skill", "check", { type: "ability", skill: "ste", ability: "dex" }, "skill", "ste"],
  ["tool", "check", { type: "ability", tool: "thief", ability: "dex" }, "tool"],
  ["initiative", "check", { type: "initiative", ability: "dex" }, "initiative"],
  ["spell attack", "attack", { item: { type: "spell" } }, "attack"],
  ["spell damage", "damage", { item: { type: "spell" }, activity: { type: "save" } }, "damage"],
  ["healing", "healing", { item: { type: "spell" } }, "heal"],
  ["spell formula", "generic", { item: { type: "spell" } }, "spell"],
  ["other formula", "generic", { item: { type: "feat" } }, "other"],
  ["hit die", "hitDie", {}, "other"],
  ["hit points", "hitPoints", {}, "other"],
  ["recharge", "recharge", {}, "other"]
]) {
  test(`5e identifies ${name} with or without a roll-level type`, () => {
    const message = { type, system, flavor: "Jet de dé" };
    for (const options of [{ rollType: type }, {}]) {
      assert.deepEqual(classify(message, die(options)), [expected, expected, detail]);
    }
  });
}

test("5e death and ordinary saves stay separate in stored counts, including serialised blind rolls", () => {
  const stats = createEmptyStats();
  for (const system of [{ type: "death" }, { type: "ability", ability: "wis" }]) {
    const message = { type: "save", system, blind: true, flavor: "Death Saving Throw" };
    const roll = JSON.stringify(die({ rollType: "save" }));
    const action = extractActionType(message, roll);
    const [part] = buildPayloadsFromRolls([roll], action, "player", message);
    recordResultCounts(stats, part.actionType, part.results, part.rolls, part.detailKey);
  }
  assert.equal(stats.actions.deathsave?.count, 1);
  assert.equal(stats.actions.save?.details.wis?.count, 1);
  assert.equal(stats.totals.dice, 2);
});

test("legacy 5e flags retain their categories and details despite generic roll labels", () => {
  for (const [flags, rollType, expected, detail = null] of [
    [{ type: "death" }, "save", "deathsave"],
    [{ type: "skill", skillId: "acr" }, "check", "skill", "acr"],
    [{ type: "ability", ability: "int" }, "check", "check", "int"],
    [{ type: "save", ability: "wis" }, "save", "save", "wis"],
    [{ type: "tool", toolId: "thief" }, "check", "tool"],
    [{ type: "healing" }, "damage", "heal"],
    [{ type: "attack" }, undefined, "attack"],
    [{ type: "damage" }, undefined, "damage"]
  ]) {
    const message = { flags: { dnd5e: { roll: flags } } };
    assert.deepEqual(classify(message, die({ rollType })), [expected, expected, detail]);
  }
});

test("5e recognises core initiative and legacy death save text without confusing ordinary saves", () => {
  assert.deepEqual(classify({ type: "base", flags: { core: { initiativeRoll: true } } }, die({})),
    ["initiative", "initiative", null]);
  assert.deepEqual(classify({ flavor: "Death Saving Throw" }, die({})), ["deathsave", "deathsave", null]);
  assert.deepEqual(classify({ flavor: "Death Ward Saving Throw" }, die({})).slice(0, 2), ["save", "save"]);
});

test("Midi-QOL rolls on a single card retain their own categories in chat and workflow capture", () => {
  const attackRoll = die({ "midi-qol": { rollType: "attack" } });
  const damageRolls = [
    die({ "midi-qol": { rollType: "defaultDamage" }, type: "fire" }, 6),
    die({ "midi-qol": { rollType: "bonusDamage" }, type: "cold" }, 6),
    die({ "midi-qol": { rollType: "otherDamage" }, type: "necrotic" }, 8),
    die({ "midi-qol": { rollType: "defaultDamage" }, rollType: "healing" }, 8)
  ];
  const saveRoll = die({ "midi-qol": { rollType: "save" } });
  const rolls = collectWorkflowRolls({ attackRoll, damageRolls, saveRoll });
  for (const message of [null, { type: "usage", system: { item: { type: "spell" } } }]) {
    const action = message ? extractActionType(message, rolls[0]) : "other";
    const parts = buildPayloadsFromRolls(rolls, action, "player", message);
    assert.deepEqual(parts.map(p => [p.actionType, p.rolls]),
      [["attack", 1], ["damage", 3], ["heal", 1], ["save", 1]]);
  }
});

test("5e does not mislabel damage, healing or mixed rolls using the first roll or item name", () => {
  const message = { type: "damage", system: {}, flavor: "Death Ray" };
  const rolls = [die({ type: "fire" }, 6), die({ type: "healing" }, 8), die({ type: "temphp" }, 6)];
  const parts = buildPayloadsFromRolls(rolls, extractActionType(message, rolls[0]), "player", message);
  assert.deepEqual(parts.map(p => [p.actionType, p.rolls]), [["damage", 1], ["heal", 2]]);
});

test("older roll flags and the core check type preserve per-roll skill details", () => {
  const options = { rollType: "check", flags: { dnd5e: { skillId: "prc", abilityId: "wis" } } };
  assert.deepEqual(classify({}, die(options)), ["skill", "skill", "prc"]);
  assert.deepEqual(classify({ type: "check", system: { ability: "dex" } },
    die({ rollType: "skill", flags: { dnd5e: { skillId: "acr" } } })), ["skill", "skill", "acr"]);
});

test("legacy flags work when old integrations put their broad category in options.type", () => {
  const message = { flags: { dnd5e: { roll: { type: "skill", skillId: "his" } } } };
  assert.deepEqual(classify(message, die({ type: "check" })), ["skill", "skill", "his"]);
  const options = { type: "save", flags: { dnd5e: { roll: { type: "death" } } } };
  assert.deepEqual(classify({}, die(options)), ["deathsave", "deathsave", null]);
});

test("a card label does not override explicit per-roll attack, damage and healing types", () => {
  const message = { type: "attack", system: { item: { type: "spell" } } };
  const rolls = [die({ rollType: "attack" }), die({ rollType: "damage" }, 8), die({ rollType: "healing" }, 6)];
  const parts = buildPayloadsFromRolls(rolls, "attack", "player", message);
  assert.deepEqual(parts.map(p => [p.actionType, p.rolls]), [["attack", 1], ["damage", 1], ["heal", 1]]);
});

test("a 5e saving throw card keeps an explicit death subtype from an older roller", () => {
  const message = { type: "save", system: {} };
  assert.deepEqual(classify(message, die({ rollType: "death" })), ["deathsave", "deathsave", null]);
});

test("5e keeps a dedicated tool check label separate from ability checks", () => {
  assert.deepEqual(classify({}, die({ rollType: "toolCheck" })), ["tool", "tool", null]);
});

test("partial flags from a roller do not hide older message metadata", () => {
  const flags = { dnd5e: { roll: { advantage: true } } };
  const death = { flags: { dnd5e: { roll: { type: "death" } } } };
  const skill = { flags: { dnd5e: { roll: { type: "skill", skillId: "ins" } } } };
  assert.deepEqual(classify(death, die({ flags, rollType: "save" })), ["deathsave", "deathsave", null]);
  assert.deepEqual(classify(skill, die({ flags, rollType: "check" })), ["skill", "skill", "ins"]);
});

test("a roll-level generic save flag does not hide a legacy death save", () => {
  const message = { flags: { dnd5e: { roll: { type: "death" } } } };
  const flags = { dnd5e: { roll: { type: "save" } } };
  assert.deepEqual(classify(message, die({ flags, rollType: "save" })), ["deathsave", "deathsave", null]);
});

test("an attack name on a recharge card does not count as a new attack", () => {
  const message = { type: "recharge", flavor: "Breath Attack" };
  assert.deepEqual(classify(message, die({}, 6)), ["other", "other", null]);
});

test("other systems can reuse the same message fields without becoming 5e saves", () => {
  const message = { type: "save", system: { type: "death", ability: "str" } };
  const foreign = { options: { type: "attack" }, dice: die({}).dice };
  globalThis.game.system.id = "custom";
  try {
    assert.deepEqual(classify(message, foreign), ["attack", "attack", null]);
    assert.deepEqual(classify(message, die({})), ["other", "other", null]);
  } finally {
    globalThis.game.system.id = "dnd5e";
  }
});
