import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { state } from "../scripts/ids-state.js";
import { getGlobalStats, resetUserStats, serializeStatsWrite } from "../scripts/ids-data.js";

// Run the module's real hooks with an in-memory Foundry client.
const hooks = {}, settings = {}, config = {}, events = [];
const gm = { id: "gm", isGM: true, isActiveGM: true };
let receive;
Object.assign(globalThis, {
  CONFIG: {}, Handlebars: { helpers: { eq: true } }, ui: { windows: {} },
  foundry: { utils: { randomID: () => crypto.randomUUID() },
    applications: { api: { ApplicationV2: class {}, HandlebarsApplicationMixin: c => c } } },
  Hooks: { on: (k, f) => hooks[k] = f, once: (k, f) => hooks[k] = f },
  game: {
    ready: true, world: { id: "test" }, user: gm, users: new Map(), messages: new Map(), modules: new Map(),
    i18n: { localize: s => s },
    settings: {
      register: (_, key, spec) => config[key] = spec, registerMenu() {},
      get: (_, key) => settings[key],
      set: async (_, key, value) => {
        settings[key] = structuredClone(value);
        await config[key]?.onChange?.(settings[key], {}, game.user.id);
      }
    },
    socket: { on: (_, f) => receive = f, emit: (_, event) => events.push(structuredClone(event)) }
  }
});
await import("../scripts/indy-dice-stats.js");
hooks.init();

beforeEach(async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  game.user = gm;
  game.messages.clear();
  events.length = 0;
  for (const [key, spec] of Object.entries(config)) settings[key] = structuredClone(spec.default);
  Object.assign(settings, { recordGmBlindRolls: true, blindRollBatchSize: 3, rollProcessingDelayMs: 0 });
  Object.assign(state, { globalStats: null, latestRoll: null, latestD20Roll: null,
    saveDebounced: null, snapshotDebounced: null, refreshDebounced: null });
  state.processedMessages.clear();
  await hooks.ready();
});

function roll(value, type = "skill") {
  return { options: { type }, dice: [{ faces: 20, results: [{ result: value }] }] };
}
async function chat(t, id, value, user = "a", extra = {}) {
  const msg = { id, author: user, blind: true, rolls: [roll(value)], ...extra };
  game.messages.set(id, msg);
  await hooks.createChatMessage(msg, {}, user);
  t.mock.timers.tick(1);
}
async function settle(t) {
  t.mock.timers.tick(2200);
  await Promise.resolve();
  await serializeStatsWrite(() => {});
}

test("holds blind messages per player, including multi-part rolls, without publishing partial totals", async t => {
  await chat(t, "one", 20, "a", { rolls: [roll(20), roll(12, "damage")] });
  await chat(t, "two", 1, "a", { blind: false, flags: { pf2e: { context: { messageMode: "blindroll" } } } });
  await chat(t, "other", 8, "b");
  await settle(t);
  assert.equal(getGlobalStats().totals.rolls, 0);
  assert.equal(events.length, 0);
  assert.equal(state.latestRoll.userId, "b");
  await chat(t, "visible", 5, "a", { blind: false });
  await settle(t);
  assert.equal(settings.globalStats.totals.dice, 1);
  assert.deepEqual(events.find(e => e.type === "statsSnapshot").data.dice.d20.results, { 5: 1 });
  assert.equal(events.filter(e => e.type === "latestRoll").length, 1);
  await chat(t, "three", 11);
  await settle(t);
  assert.deepEqual(settings.globalStats.users.a.dice.d20.results, { 1: 1, 5: 1, 11: 1, 12: 1, 20: 1 });
  assert.equal(settings.globalStats.users.b, undefined);
  assert.equal(events.filter(e => e.type === "latestRoll").length, 1);
  await chat(t, "four", 4);
  assert.equal(getGlobalStats().totals.rolls, 5);
});

test("5e blind batches preserve legacy and current death saves alongside an ordinary save", async t => {
  game.system = { id: "dnd5e" };
  t.after(() => { delete game.system; });
  await chat(t, "legacy", 3, "a", {
    flags: { dnd5e: { roll: { type: "death" } } }, rolls: [roll(3, "save")]
  });
  await chat(t, "new", 11, "a", {
    type: "save", system: { type: "death" }, rolls: [roll(11, "save")]
  });
  assert.equal(getGlobalStats().totals.rolls, 0);
  assert.equal(state.latestRoll.actionType, "deathsave");
  await chat(t, "ordinary", 15, "a", {
    type: "save", system: { type: "ability", ability: "dex" }, rolls: [roll(15, "save")]
  });
  await settle(t);
  const actions = settings.globalStats.users.a.actions;
  assert.deepEqual(actions.deathsave.dice.d20.results, { 3: 1, 11: 1 });
  assert.deepEqual(actions.save.details.dex.dice.d20.results, { 15: 1 });
});

test("defaults to immediate, respects disabled recording and keeps private rolls separate", async t => {
  assert.equal(config.blindRollBatchSize.default, 1);
  settings.blindRollBatchSize = 1;
  settings.recordGmBlindRolls = false;
  await chat(t, "off", 20);
  assert.equal(getGlobalStats().totals.rolls, 0);
  settings.recordGmBlindRolls = true;
  await chat(t, "on", 5);
  assert.equal(getGlobalStats().totals.rolls, 1);
  settings.blindRollBatchSize = 3;
  settings.recordGmPrivateRolls = true;
  await chat(t, "private", 9, "a", { blind: false, rollMode: "gmroll" });
  assert.equal(getGlobalStats().totals.rolls, 2);
});

test("partial batches survive GM reload, respect resets and release when set to immediate", async t => {
  await chat(t, "first", 15);
  await chat(t, "second", 12, "b");
  state.globalStats = null;
  state.processedMessages.clear();
  game.user = { ...gm, id: "replacement" };
  await hooks.ready();
  await resetUserStats("b");
  await game.settings.set("", "blindRollBatchSize", 1);
  assert.deepEqual(getGlobalStats().dice.d20.results, { 15: 1 });
  await game.settings.set("", "blindRollBatchSize", 3);
  await chat(t, "pending", 19);
  await resetUserStats("all");
  await game.settings.set("", "blindRollBatchSize", 1);
  assert.equal(getGlobalStats().totals.rolls, 0);
});

test("GM handles blind chat once even when marked for player socket tracking", async t => {
  const flags = { "indy-dice-stats": { trackedViaSocket: true } };
  settings.blindRollBatchSize = 2;
  game.user = { id: "a", isGM: false };
  await chat(t, "dupe", 20, "a", { flags });
  assert.equal(events.length, 0);
  state.processedMessages.clear();
  game.user = gm;
  await chat(t, "dupe", 20, "a", { flags });
  await receive({ type: "rolls", data: [{ userId: "a", messageId: "dupe", results: { d20: { 20: 1 } }, actionType: "skill" }] });
  assert.equal(getGlobalStats().totals.rolls, 0);
  await chat(t, "next", 8);
  assert.deepEqual(getGlobalStats().dice.d20.results, { 20: 1, 8: 1 });
});

test("blind Midi workflow and matching chat message count once", async t => {
  settings.blindRollBatchSize = 2;
  hooks["midi-qol.RollComplete"]({ itemCardId: "first", userId: "a", rollMode: "blindroll", attackRoll: roll(2, "attack") });
  await settle(t);
  await chat(t, "first", 2);
  assert.equal(getGlobalStats().totals.rolls, 0);
  await chat(t, "second", 8);
  assert.deepEqual(getGlobalStats().dice.d20.results, { 2: 1, 8: 1 });
  assert.equal(events.some(e => e.type === "latestRoll"), false);
});

test("rolls while the GM is absent are recovered from chat once, on their original dates", async t => {
  const start = settings.blindRollQueue.cursor.time;
  await chat(t, "before", 1, "a", { timestamp: start + 1000 });
  game.user = { id: "second", isGM: true, isActiveGM: false };
  const nextDay = start + 86400000;
  await chat(t, "old", 11, "a", { timestamp: start - 1000 });
  await chat(t, "absent1", 2, "a", { timestamp: nextDay });
  await chat(t, "absent2", 3, "a", { timestamp: nextDay });
  await chat(t, "skip", 4, "a", { timestamp: nextDay, flags: { "indy-dice-stats": { tracked: false } } });
  game.user.isActiveGM = true;
  state.processedMessages.clear();
  await hooks.userConnected(gm, false);
  assert.deepEqual(settings.globalStats.dice.d20.results, { 1: 1, 2: 1, 3: 1 });
  assert.equal(Object.keys(settings.globalStats.usersByDate.a).length, 2);
  state.processedMessages.clear();
  state.globalStats = null;
  await hooks.ready();
  assert.equal(settings.globalStats.totals.rolls, 3);
  assert.deepEqual(settings.blindRollQueue.pending, {});
});

for (const boundary of ["blindRollQueue", "globalStats"]) {
  test(`GM drop after writing ${boundary} during release resumes exactly once`, async t => {
    await chat(t, "first", 1);
    await chat(t, "second", 2);
    const write = game.settings.set;
    game.settings.set = async (...args) => {
      await write(...args);
      if (args[1] === boundary) game.user = { ...gm, isActiveGM: false };
    };
    try {
      await chat(t, "third", 3);
    } finally {
      game.settings.set = write;
    }
    assert.ok(settings.blindRollQueue.release);
    assert.equal(settings.globalStats.totals.rolls, boundary === "globalStats" ? 3 : 0);
    // Simulate the world reopening with a different GM and cleared chat.
    state.globalStats = null;
    state.processedMessages.clear();
    game.messages.clear();
    game.user = { ...gm, id: "otherGM" };
    await hooks.ready();
    await hooks.ready();
    assert.deepEqual(settings.globalStats.dice.d20.results, { 1: 1, 2: 1, 3: 1 });
    assert.equal(settings.blindRollQueue.release, undefined);
  });
}

test("rapid rolls and a world restart retain an incomplete batch even after chat is pruned", async t => {
  await Promise.all([chat(t, "1", 11), chat(t, "2", 12), chat(t, "3", 13), chat(t, "4", 14)]);
  assert.equal(settings.globalStats.totals.rolls, 3);
  assert.equal(settings.blindRollQueue.pending.a.length, 1);
  state.globalStats = null;
  state.processedMessages.clear();
  game.messages.clear();
  await hooks.ready();
  await chat(t, "5", 15);
  await chat(t, "6", 16);
  assert.equal(settings.globalStats.totals.rolls, 6);
  assert.equal(settings.globalStats.dice.d20.results[14], 1);
});

test("lowering the threshold releases whole groups and pausing recording keeps the remainder", async t => {
  await game.settings.set("", "blindRollBatchSize", 6);
  for (let i = 1; i <= 5; i++) await chat(t, "msg" + i, i);
  await game.settings.set("", "blindRollBatchSize", 2);
  assert.equal(settings.globalStats.totals.rolls, 4);
  await game.settings.set("", "recordGmBlindRolls", false);
  await chat(t, "off", 20);
  await game.settings.set("", "blindRollBatchSize", 1);
  assert.equal(settings.globalStats.totals.rolls, 4);
  await game.settings.set("", "recordGmBlindRolls", true);
  assert.equal(settings.globalStats.totals.rolls, 5);
  assert.equal(settings.globalStats.dice.d20.results[20], undefined);
});

test("blind socket events wait for the threshold and duplicate deliveries do not count", async () => {
  const send = id => receive({ type: "rolls", data: [{
    userId: "a", messageId: id, visibility: { rollMode: "blindroll" }, actionType: "skill",
    results: { d20: { 3: 1 } }, sequence: { d20: [3] }, rolls: 1
  }] });
  await send("first");
  await send("second");
  await send("first");
  assert.equal(getGlobalStats().totals.rolls, 0);
  await send("third");
  assert.equal(settings.globalStats.totals.rolls, 3);
  assert.equal(events.length, 0);
});
