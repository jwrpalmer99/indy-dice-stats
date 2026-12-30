import test from "node:test";
import assert from "node:assert/strict";
import { buildPayloadsFromRolls, extractActionType, normalizeActionType } from "../scripts/ids-data.js";

test("D&D 4e keeps its death saves separate through final dice aggregation", () => {
  for (const [type, isDeathSave, expected] of [
    ["save", true, "deathsave"], ["save", false, "save"], ["save", undefined, "save"],
    ["attack", undefined, "attack"], ["damage", undefined, "damage"], ["healing", undefined, "heal"],
    ["ability", undefined, "check"], ["skill", undefined, "skill"], ["initiative", undefined, "initiative"]
  ]) {
    const message = { flags: { dnd4e: { roll: { type, isDeathSave } } } };
    const roll = { options: { type }, dice: [{ faces: 20, results: [{ result: 9 }] }] };
    const category = extractActionType(message, roll);
    assert.equal(category, expected);
    assert.equal(extractActionType(message, {}), expected);
    assert.equal(buildPayloadsFromRolls([roll], category, "player", message)[0].actionType, expected);
  }
  assert.equal(normalizeActionType("deathsave"), "deathsave");
  assert.equal(normalizeActionType("saving-throw"), "save");
});
