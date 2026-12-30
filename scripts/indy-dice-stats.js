import { MODULE_ID, localize } from "./ids-constants.js";
import { state } from "./ids-state.js";
import {
  buildPayloadsFromRolls,
  collectWorkflowRolls,
  createGlobalStats,
  createLatestRollEntryFromPayloads,
  extractActionType,
  getGlobalStats,
  getRollsFromMessage,
  handleRollPayloadsLocally,
  isBlindGmRollMessage,
  isGmPrivateRollMessage,
  isSelfRollMessage,
  markMessageProcessed,
  normalizeActionType,
  normalizeGlobalStats,
  normalizeLatestRoll,
  queueBlindRolls,
  resetUserStats,
  resolveUserIdFromActor,
  resolveMessageAuthorId,
  resolveUserIdFromMessage,
  resolveUserIdFromWorkflow,
  scheduleRefresh,
  setLatestRoll,
  shouldTrackMessage,
  getUserStats
} from "./ids-data.js";
import {
  DiceStatsApp,
  DiceStatsMonitorApp,
  DiceStatsResetApp,
  DiceStatsVisibilityApp,
  DiceStatsFakerApp,
  refreshLatestRolls,
  refreshOpenDashboards,
  watchThemeChanges
} from "./ids-ui.js";

Hooks.once("init", () => {
  if (!Handlebars.helpers.eq) {
    Handlebars.registerHelper("eq", (a, b) => a === b);
  }
  game.settings.register(MODULE_ID, "enabled", {
    name: localize("IDS.Settings.Enabled.Name"),
    hint: localize("IDS.Settings.Enabled.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: resumeBlindRolls
  });

  game.settings.register(MODULE_ID, "restrictToGm", {
    name: localize("IDS.Settings.RestrictToGm.Name"),
    hint: localize("IDS.Settings.RestrictToGm.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      if (isModuleRestrictedForCurrentUser()) closeOpenPlayerApps();
      refreshSceneControls();
    }
  });

  game.settings.register(MODULE_ID, "recordSelfRolls", {
    name: localize("IDS.Settings.RecordSelf.Name"),
    hint: localize("IDS.Settings.RecordSelf.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "recordGmPrivateRolls", {
    name: localize("IDS.Settings.RecordGmPrivate.Name"),
    hint: localize("IDS.Settings.RecordGmPrivate.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "recordGmBlindRolls", {
    name: localize("IDS.Settings.RecordGmBlind.Name"),
    hint: localize("IDS.Settings.RecordGmBlind.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: resumeBlindRolls
  });

  game.settings.register(MODULE_ID, "blindRollBatchSize", {
    name: localize("IDS.Settings.BlindRollBatchSize.Name"),
    hint: localize("IDS.Settings.BlindRollBatchSize.Hint"),
    scope: "world",
    config: true,
    type: Number,
    range: { min: 1, max: 20, step: 1 },
    default: 1,
    onChange: resumeBlindRolls
  });

  game.settings.register(MODULE_ID, "blindRollQueue", {
    scope: "world",
    config: false,
    type: Object,
    default: { pending: {} }
  });

  game.settings.register(MODULE_ID, "allowPlayersSeeGmStats", {
    name: localize("IDS.Settings.AllowGmStats.Name"),
    hint: localize("IDS.Settings.AllowGmStats.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => refreshOpenDashboards({ forceThemeRefresh: false })
  });

  game.settings.register(MODULE_ID, "showActorNamesToPlayers", {
    name: localize("IDS.Settings.ShowActorNames.Name"),
    hint: localize("IDS.Settings.ShowActorNames.Hint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => refreshOpenDashboards({ forceThemeRefresh: false })
  });

  game.settings.register(MODULE_ID, "showLatestRoll", {
    name: localize("IDS.Settings.ShowLatest.Name"),
    hint: localize("IDS.Settings.ShowLatest.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      refreshOpenDashboards({ forceThemeRefresh: false });
      refreshLatestRolls();
    }
  });

  game.settings.register(MODULE_ID, "onlyMonitorD20", {
    name: localize("IDS.Settings.OnlyD20.Name"),
    hint: localize("IDS.Settings.OnlyD20.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      refreshOpenDashboards({ forceThemeRefresh: false });
      refreshLatestRolls();
    }
  });

  game.settings.register(MODULE_ID, "debugMidiQOL", {
    name: localize("IDS.Settings.DebugMidi.Name"),
    hint: localize("IDS.Settings.DebugMidi.Hint"),
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "rollProcessingDelayMs", {
    name: localize("IDS.Settings.RollDelay.Name"),
    hint: localize("IDS.Settings.RollDelay.Hint"),
    scope: "world",
    config: true,
    type: Number,
    range: {
      min: 0,
      max: 5000,
      step: 100
    },
    default: 2000
  });

  game.settings.register(MODULE_ID, "globalStats", {
    name: localize("IDS.Settings.GlobalStats"),
    scope: "world",
    config: false,
    type: Object,
    default: createGlobalStats(),
    onChange: (value, options, userId) => {
      // A newer roll may have arrived while the GM's own write was in flight.
      if (game.user.isActiveGM && userId === game.user.id) return;
      state.globalStats = normalizeGlobalStats(structuredClone(value));
    }
  });

  game.settings.register(MODULE_ID, "hiddenPlayers", {
    name: localize("IDS.Visibility.HiddenPlayers"),
    hint: localize("IDS.Visibility.Description"),
    scope: "world",
    config: false,
    type: Array,
    default: []
  });

  game.settings.register(MODULE_ID, "uiState", {
    name: localize("IDS.Settings.UiState"),
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });

  game.settings.register(MODULE_ID, "monitorPosition", {
    name: localize("IDS.Settings.MonitorPosition"),
    scope: "client",
    config: false,
    type: Object,
    default: { left: 120, top: 120 }
  });

  const defaultBody = "\"Manrope\", \"Segoe UI\", sans-serif";
  const defaultTitle = "\"Fraunces\", \"Georgia\", serif";

  game.settings.register(MODULE_ID, "fontBody", {
    name: localize("IDS.Settings.BodyFont.Name"),
    hint: localize("IDS.Settings.BodyFont.Hint"),
    scope: "client",
    config: true,
    type: String,
    choices: {},
    default: defaultBody,
    onChange: () => refreshOpenDashboards({ forceThemeRefresh: true })
  });

  game.settings.register(MODULE_ID, "fontTitle", {
    name: localize("IDS.Settings.TitleFont.Name"),
    hint: localize("IDS.Settings.TitleFont.Hint"),
    scope: "client",
    config: true,
    type: String,
    choices: {},
    default: defaultTitle,
    onChange: () => refreshOpenDashboards({ forceThemeRefresh: true })
  });

  game.settings.register(MODULE_ID, "fontBodyScale", {
    name: localize("IDS.Settings.BodyScale.Name"),
    hint: localize("IDS.Settings.BodyScale.Hint"),
    scope: "client",
    config: true,
    type: Number,
    range: {
      min: 0.8,
      max: 1.6,
      step: 0.05
    },
    default: 1,
    onChange: () => refreshOpenDashboards({ forceThemeRefresh: true })
  });

  game.settings.register(MODULE_ID, "fontTitleScale", {
    name: localize("IDS.Settings.TitleScale.Name"),
    hint: localize("IDS.Settings.TitleScale.Hint"),
    scope: "client",
    config: true,
    type: Number,
    range: {
      min: 0.8,
      max: 1.6,
      step: 0.05
    },
    default: 1,
    onChange: () => refreshOpenDashboards({ forceThemeRefresh: true })
  });

  game.settings.register(MODULE_ID, "chartLegendScale", {
    name: localize("IDS.Settings.ChartScale.Name"),
    hint: localize("IDS.Settings.ChartScale.Hint"),
    scope: "client",
    config: true,
    type: Number,
    range: {
      min: 0.8,
      max: 1.6,
      step: 0.05
    },
    default: 1,
    onChange: () => refreshOpenDashboards({ forceThemeRefresh: true })
  });

  game.settings.registerMenu(MODULE_ID, "viewer", {
    name: localize("IDS.App.Name"),
    label: localize("IDS.Menus.Viewer.Label"),
    hint: localize("IDS.Menus.Viewer.Hint"),
    icon: "fas fa-chart-column",
    type: DiceStatsApp,
    restricted: false
  });

  game.settings.registerMenu(MODULE_ID, "reset", {
    name: localize("IDS.Reset.Title"),
    label: localize("IDS.Reset.Title"),
    hint: localize("IDS.Menus.Reset.Hint"),
    icon: "fas fa-rotate-left",
    type: DiceStatsResetApp,
    restricted: true
  });

  game.settings.registerMenu(MODULE_ID, "visibility", {
    name: localize("IDS.Visibility.Title"),
    label: localize("IDS.Menus.Visibility.Label"),
    hint: localize("IDS.Menus.Visibility.Hint"),
    icon: "fas fa-user-slash",
    type: DiceStatsVisibilityApp,
    restricted: true
  });

  game.settings.registerMenu(MODULE_ID, "faker", {
    name: localize("IDS.Faker.Title"),
    label: localize("IDS.Faker.Title"),
    hint: localize("IDS.Menus.Faker.Hint"),
    icon: "fas fa-dice",
    type: DiceStatsFakerApp,
    restricted: true
  });

  const module = game.modules.get(MODULE_ID);
  if (module) {
    module.api = {
      open: () => {
        if (isModuleRestrictedForCurrentUser()) return null;
        return new DiceStatsApp().render(true);
      },
      getUserStats: (...args) => {
        if (isModuleRestrictedForCurrentUser()) return null;
        return getUserStats(...args);
      },
      resetUserStats: (...args) => {
        if (isModuleRestrictedForCurrentUser()) return null;
        return resetUserStats(...args);
      }
    };
  }
});

const diceSoNiceState = {
  active: false,
  lastStartAt: 0,
  activeMessages: new Set(),
  pendingHandlers: new Map()
};

function isModuleRestrictedForCurrentUser() {
  return !game.user?.isGM && !!game.settings.get(MODULE_ID, "restrictToGm");
}

function isModuleActiveForCurrentUser() {
  return !!game.settings.get(MODULE_ID, "enabled") && !isModuleRestrictedForCurrentUser();
}

function closeOpenPlayerApps() {
  for (const app of foundry.applications?.instances?.values?.() ?? []) {
    if (app instanceof DiceStatsApp || app instanceof DiceStatsMonitorApp) app.close?.();
  }
  for (const app of Object.values(ui.windows ?? {})) {
    if (app instanceof DiceStatsApp || app instanceof DiceStatsMonitorApp) app.close?.();
  }
}

function refreshSceneControls() {
  return ui.controls?.render?.({ reset: true });
}

function bringAppToFront(app) {
  if (typeof app?.bringToFront === "function") return app.bringToFront();
  return app?.bringToTop?.();
}

function resolveDiceSoNiceMessageId(messageId, data) {
  if (typeof messageId === "string" && messageId.length) return messageId;
  const candidate = data?.messageId || data?.message?._id || data?.message?.id || data?._id;
  return typeof candidate === "string" && candidate.length ? candidate : null;
}

function scheduleRollProcessing(messageId, handler) {
  if (!isModuleActiveForCurrentUser()) return;
  const delayMs = Math.max(0, Number(game.settings.get(MODULE_ID, "rollProcessingDelayMs")) || 0);
  const hasMessage = typeof messageId === "string" && messageId.length;
  if (hasMessage) {
    diceSoNiceState.pendingHandlers.set(messageId, handler);
    if (diceSoNiceState.activeMessages.has(messageId)) return;
  }
  setTimeout(() => {
    if (hasMessage && diceSoNiceState.pendingHandlers.has(messageId)) {
      diceSoNiceState.pendingHandlers.delete(messageId);
    }
    handler();
  }, delayMs);
}

function resumeBlindRolls() {
  if (game.ready && game.user.isActiveGM) {
    return queueBlindRolls();
  }
}

Hooks.on("userConnected", user => {
  if (user.isGM) return resumeBlindRolls();
});

Hooks.once("ready", async () => {
  if (isModuleRestrictedForCurrentUser()) {
    closeOpenPlayerApps();
    return;
  }
  getGlobalStats();
  game.socket.io?.on("reconnect", resumeBlindRolls);
  watchThemeChanges();
  game.socket.on(`module.${MODULE_ID}`, async (message) => {
    if (isModuleRestrictedForCurrentUser()) return;
    if (!message || typeof message !== "object") return;
    if (message.type === "statsUpdated") {
      if (game.user.isActiveGM) return;
      state.globalStats = normalizeGlobalStats(structuredClone(game.settings.get(MODULE_ID, "globalStats")));
      return;
    }
    if (message.type === "statsSnapshot") {
      if (message.senderId && message.senderId === game.user?.id) return;
      state.globalStats = normalizeGlobalStats(message.data);
      scheduleRefresh();
      return;
    }
    if (message.type === "latestRoll") {
      if (message.senderId && message.senderId === game.user?.id) return;
      const latest = normalizeLatestRoll(message.data);
      if (!latest) return;
      setLatestRoll(latest);
      refreshLatestRolls();
      return;
    }
    if (message.type !== "roll" && message.type !== "rolls") return;
    if (!game.user?.isActiveGM) return;
    const payloads = message.type === "rolls"
      ? (Array.isArray(message.data) ? message.data : [])
      : (message.data ? [message.data] : []);
    if (!payloads.length) return;
    const valid = payloads.filter((payload) => (
      payload?.results && payload?.actionType && payload?.userId
    ));
    if (!valid.length) return;
    for (const payload of valid) {
      if (payload.messageId && state.processedMessages.has(payload.messageId)) return;
      if (payload.messageId && isBlindGmRollMessage(game.messages?.get(payload.messageId), payload.userId)) {
        payload.visibility = { ...payload.visibility, blind: true };
      }
    }
    const result = handleRollPayloadsLocally(valid);
    for (const payload of valid) {
      if (payload.messageId) markMessageProcessed(payload.messageId);
    }
    return result;
  });
  await resumeBlindRolls();
});

Hooks.on("diceSoNiceRollStart", (messageId, data) => {
  if (!isModuleActiveForCurrentUser()) return;
  console.log("Indy Dice Stats | diceSoNiceRollStart", { messageId, data });
  diceSoNiceState.active = true;
  diceSoNiceState.lastStartAt = Date.now();
  const resolved = resolveDiceSoNiceMessageId(messageId, data);
  if (resolved) diceSoNiceState.activeMessages.add(resolved);
});

Hooks.on("diceSoNiceRollComplete", (messageId, data) => {
  if (!isModuleActiveForCurrentUser()) return;
  console.log("Indy Dice Stats | diceSoNiceRollComplete", { messageId, data });
  const resolved = resolveDiceSoNiceMessageId(messageId, data);
  if (resolved) {
    diceSoNiceState.activeMessages.delete(resolved);
    const pending = diceSoNiceState.pendingHandlers.get(resolved);
    if (pending) {
      diceSoNiceState.pendingHandlers.delete(resolved);
      pending();
    }
  }
  if (diceSoNiceState.activeMessages.size === 0 && Date.now() - diceSoNiceState.lastStartAt > 200) {
    diceSoNiceState.active = false;
  }
});

function applyFontPreview(fontBody, fontTitle, bodyScale, titleScale, chartLegendScale) {
  const roots = document.querySelectorAll(
    ".indy-dice-stats, .indy-dice-stats-reset, .indy-dice-stats-visibility, .indy-dice-stats-faker"
  );
  for (const root of roots) {
    if (fontBody) root.style.setProperty("--ids-font-body", fontBody);
    if (fontTitle) root.style.setProperty("--ids-font-title", fontTitle);
    if (bodyScale !== undefined) root.style.setProperty("--ids-font-body-scale", String(bodyScale));
    if (titleScale !== undefined) root.style.setProperty("--ids-font-title-scale", String(titleScale));
    if (chartLegendScale !== undefined) root.style.setProperty("--ids-chart-legend-scale", String(chartLegendScale));
  }

  refreshOpenDashboards({ forceThemeRefresh: true });
}

function getFontChoices() {
  const fontChoices = {};
  const definitions = CONFIG?.fontDefinitions || {};
  for (const [key, def] of Object.entries(definitions)) {
    if (!def) continue;
    const family = def.fontFamily || def.family || def.font || key;
    const label = def.label || def.name || family;
    fontChoices[family] = label;
  }
  const defaultBody = "\"Manrope\", \"Segoe UI\", sans-serif";
  const defaultTitle = "\"Fraunces\", \"Georgia\", serif";
  fontChoices[defaultBody] ??= "Manrope (sans)";
  fontChoices[defaultTitle] ??= "Fraunces (serif)";
  return fontChoices;
}

function bindFontPreview(app, html) {
  let root = html?.[0];
  if (root?.tagName?.toLowerCase() === "button") {
    root = root.closest?.("form") || root.closest?.(".app") || document;
  }
  let form = root?.querySelector?.("form");
  if (!form && root?.tagName?.toLowerCase() === "form") {
    form = root;
  }
  if (!form) return;
  app._idsFontPreviewBound = true;
  const getValue = (name) => form.querySelector(`[name="${MODULE_ID}.${name}"]`)?.value;
  const updatePreview = () => {
    const bodyValue = getValue("fontBody");
    const titleValue = getValue("fontTitle");
    const bodyScale = Number(getValue("fontBodyScale"));
    const titleScale = Number(getValue("fontTitleScale"));
    const legendScale = Number(getValue("chartLegendScale"));
    applyFontPreview(bodyValue, titleValue, bodyScale, titleScale, legendScale);
  };
  const handlePreviewEvent = (event) => {
    const target = event.target;
    if (!target) return;
    const name = target.getAttribute?.("name") || "";
    if (
      name === `${MODULE_ID}.fontBody`
      || name === `${MODULE_ID}.fontTitle`
      || name === `${MODULE_ID}.fontBodyScale`
      || name === `${MODULE_ID}.fontTitleScale`
      || name === `${MODULE_ID}.chartLegendScale`
    ) {
      updatePreview();
    }
  };

  if (typeof html?.on === "function") {
    html.on(
      "change",
      `select[name="${MODULE_ID}.fontBody"], select[name="${MODULE_ID}.fontTitle"], input[name="${MODULE_ID}.fontBodyScale"], input[name="${MODULE_ID}.fontTitleScale"], input[name="${MODULE_ID}.chartLegendScale"]`,
      updatePreview
    );
    html.on(
      "input",
      `select[name="${MODULE_ID}.fontBody"], select[name="${MODULE_ID}.fontTitle"], input[name="${MODULE_ID}.fontBodyScale"], input[name="${MODULE_ID}.fontTitleScale"], input[name="${MODULE_ID}.chartLegendScale"]`,
      updatePreview
    );
  }
  form.addEventListener("change", handlePreviewEvent, true);
  form.addEventListener("input", handlePreviewEvent, true);

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type !== "attributes") continue;
      const target = mutation.target;
      const name = target?.getAttribute?.("name") || "";
      if (
        name === `${MODULE_ID}.fontBody`
        || name === `${MODULE_ID}.fontTitle`
        || name === `${MODULE_ID}.fontBodyScale`
        || name === `${MODULE_ID}.fontTitleScale`
        || name === `${MODULE_ID}.chartLegendScale`
      ) {
        updatePreview();
        return;
      }
    }
  });
  observer.observe(form, { attributes: true, subtree: true, attributeFilter: ["value"] });
  app._idsFontPreviewObserver = observer;

  requestAnimationFrame(updatePreview);
}

function hasVisibleModuleSettings(html) {
  const root = html?.[0] || html;
  if (!root?.querySelectorAll) return false;
  const inputs = Array.from(root.querySelectorAll(`[name^="${MODULE_ID}."]`));
  if (!inputs.length) return false;
  return inputs.some((input) => {
    if (!input) return false;
    if (input.offsetParent !== null) return true;
    if (input.getClientRects && input.getClientRects().length) return true;
    const details = input.closest("details");
    if (details && !details.open) return false;
    const category = input.closest(".settings-category, .category, .settings-section");
    if (category?.classList?.contains("collapsed")) return false;
    return false;
  });
}

Hooks.on("renderSettingsConfig", (app, html) => {
  if (isModuleRestrictedForCurrentUser()) return;
  if (!hasVisibleModuleSettings(html)) return;
  if (!app._idsFontChoicesApplied) {
    const bodySetting = game.settings.settings.get(`${MODULE_ID}.fontBody`);
    const titleSetting = game.settings.settings.get(`${MODULE_ID}.fontTitle`);
    const choices = getFontChoices();
    if (bodySetting) bodySetting.choices = choices;
    if (titleSetting) titleSetting.choices = choices;
    app._idsFontChoicesApplied = true;
    app.render(false);
    return;
  }
  bindFontPreview(app, html);
});

Hooks.on("closeSettingsConfig", (app) => {
  if (isModuleRestrictedForCurrentUser()) return;
  if (app?._idsFontPreviewObserver) {
    app._idsFontPreviewObserver.disconnect();
    app._idsFontPreviewObserver = null;
  }
  if (app?._idsFontPreviewBound) {
    app._idsFontPreviewBound = false;
    refreshOpenDashboards({ forceThemeRefresh: true });
    applyFontPreview(
      game.settings.get(MODULE_ID, "fontBody"),
      game.settings.get(MODULE_ID, "fontTitle"),
      game.settings.get(MODULE_ID, "fontBodyScale"),
      game.settings.get(MODULE_ID, "fontTitleScale"),
      game.settings.get(MODULE_ID, "chartLegendScale")
    );
  }
});

Hooks.on("preCreateChatMessage", (message) => {
  if (!isModuleActiveForCurrentUser()) return;
  if (game.user?.isGM) return;
  if (!message || typeof message !== "object") return;
  const existing = message.flags?.[MODULE_ID] || {};
  if (existing?.trackedViaSocket) return;
  try {
    message.updateSource({
      flags: {
        [MODULE_ID]: {
          ...existing,
          trackedViaSocket: true
        }
      }
    });
  } catch (err) {
    console.warn("Indy Dice Stats | Failed to tag message for socket tracking.", err);
  }
});

Hooks.on("createChatMessage", async (message, options, userId) => {
  if (!message || !isModuleActiveForCurrentUser()) return;
  const authorId = resolveMessageAuthorId(message);
  if (!game.user?.isGM && authorId && game.user?.id && authorId !== game.user.id) return;
  if (authorId && authorId !== userId) return;
  if (state.processedMessages.has(message.id)) return;
  if (!Array.isArray(message.rolls) || message.rolls.length === 0) return;
  // Capture blind chat directly on the active GM. Don't wait for dice animations
  // or send a player's blind results back over the module socket.
  if (isBlindGmRollMessage(message, userId)) {
    if (!game.user.isActiveGM) return;
    if (game.settings.get(MODULE_ID, "blindRollBatchSize") > 1) return handleChatMessageRoll(message, userId);
  }
  console.log("Indy Dice Stats | createChatMessage", {
    messageId: message?.id || message?._id,
    userId,
    isMidiQol: !!message?.flags?.["midi-qol"]
  });
  scheduleRollProcessing(message?.id || message?._id, () => {
    handleChatMessageRoll(message, userId);
  });
});

function handleChatMessageRoll(message, userId) { 
  if (!isModuleActiveForCurrentUser()) return;
  const recordSelfRolls = game.settings.get(MODULE_ID, "recordSelfRolls");
  const recordGmPrivateRolls = game.settings.get(MODULE_ID, "recordGmPrivateRolls");
  const recordGmBlindRolls = game.settings.get(MODULE_ID, "recordGmBlindRolls");
  const isSelfRoll = isSelfRollMessage(message, userId);
  const isGmPrivateRoll = isGmPrivateRollMessage(message, userId);
  const isGmBlindRoll = isBlindGmRollMessage(message, userId);
  const skipSelf = !recordSelfRolls && isSelfRoll;
  const skipGmPrivate = !recordGmPrivateRolls && isGmPrivateRoll;
  const skipGmBlind = !recordGmBlindRolls && isGmBlindRoll;
  if (skipSelf || skipGmPrivate || skipGmBlind) {
    const authorId = resolveMessageAuthorId(message);
    if (game.user?.isGM && ((authorId === game.user?.id && isSelfRoll) || isGmPrivateRoll || isGmBlindRoll)) {
      const rolls = getRollsFromMessage(message);
      const actionType = extractActionType(message, rolls[0], state.workflowMeta.get(message.id));
      const originUserId = resolveUserIdFromMessage(message, userId) || game.user?.id;
      const payloads = buildPayloadsFromRolls(rolls, actionType, originUserId, message, state.workflowMeta.get(message.id));
      if (payloads.length) {
        const latestEntry = createLatestRollEntryFromPayloads(payloads);
        if (latestEntry) {
          setLatestRoll(latestEntry);
          refreshLatestRolls();
        }
      }
    }
    markMessageProcessed(message.id);
    return;
  }
  if (!shouldTrackMessage(message, userId)) return;
  const rolls = getRollsFromMessage(message);
  const actionType = extractActionType(message, rolls[0], state.workflowMeta.get(message.id));
  const originUserId = resolveUserIdFromMessage(message, userId) || game.user?.id;
  const payloads = buildPayloadsFromRolls(rolls, actionType, originUserId, message, state.workflowMeta.get(message.id));
  if (!payloads.length) return;
  markMessageProcessed(message.id);
  if (game.user?.isGM) return handleRollPayloadsLocally(payloads);
  game.socket.emit(`module.${MODULE_ID}`, { type: "rolls", data: payloads });
}

Hooks.on("midi-qol.RollComplete", async (workflow) => {
  if (!isModuleActiveForCurrentUser()) return;
  console.log("Indy Dice Stats | midi-qol.RollComplete", {
    messageId: workflow?.itemCardId || workflow?.chatMessageId || workflow?.messageId
  });
  const messageId = workflow?.itemCardId || workflow?.chatMessageId || workflow?.messageId;
  const mode = workflow?.rollOptions?.rollMode || workflow?.options?.rollMode || workflow?.rollMode;
  if (game.settings.get(MODULE_ID, "blindRollBatchSize") > 1 &&
      (/blind/i.test(mode) || isBlindGmRollMessage(game.messages?.get(messageId)))) {
    return handleMidiQolWorkflow(workflow);
  }
  scheduleRollProcessing(messageId, () => {
    handleMidiQolWorkflow(workflow);
  });
});

async function handleMidiQolWorkflow(workflow) {
  if (!workflow || !isModuleActiveForCurrentUser()) return;
  //if (game.system?.id !== "dnd5e") return;

  // try {
  //   const flatted = await ensureFlatted();
  //   let stringified = "";
  //   try {
  //     stringified = flatted?.stringify ? flatted.stringify(workflow) : "";
  //   } catch (innerErr) {
  //     stringified = safeStringify(workflow);
  //     console.warn("Indy Dice Stats | Flatted failed, using safe stringify.", innerErr);
  //   }
  //   if (stringified) console.log("Indy Dice Stats | Midi-QOL workflow", stringified);
  // } catch (err) {
  //   console.warn("Indy Dice Stats | Failed to serialize Midi-QOL workflow", err);
  // }

  const workflowUserId = await resolveUserIdFromWorkflow(workflow);
  if (!game.user?.isGM && workflowUserId && workflowUserId !== game.user?.id) return;

  const messageId = workflow?.itemCardId || workflow?.chatMessageId || workflow?.messageId;
  const actionType = normalizeActionType(
    workflow?.rollType || workflow?.workflowType || workflow?.item?.system?.actionType
  );
  const workflowActorId = workflow?.actor?.id || workflow?.actorId || null;
  const workflowActorName = workflow?.actor?.name || null;
  let workflowActorOwnerId = null;
  if (workflowActorId) {
    const actor = game.actors?.get?.(workflowActorId);
    if (actor) workflowActorOwnerId = resolveUserIdFromActor(actor);
  }
  const recordSelfRolls = game.settings.get(MODULE_ID, "recordSelfRolls");
  const recordGmPrivateRolls = game.settings.get(MODULE_ID, "recordGmPrivateRolls");
  const recordGmBlindRolls = game.settings.get(MODULE_ID, "recordGmBlindRolls");
  let isSelfRoll = false;
  let isGmPrivateRoll = false;
  let isGmBlindRoll = false;
  if (messageId) {
    const chatMessage = game.messages?.get?.(messageId);
    isSelfRoll = isSelfRollMessage(chatMessage, workflowUserId || game.user?.id);
    isGmPrivateRoll = isGmPrivateRollMessage(chatMessage, workflowUserId || game.user?.id);
    isGmBlindRoll = isBlindGmRollMessage(chatMessage, workflowUserId || game.user?.id);
  }
  const mode = workflow?.rollOptions?.rollMode || workflow?.options?.rollMode || workflow?.rollMode;
  const modeLower = typeof mode === "string" ? mode.toLowerCase() : "";
  if (!isSelfRoll && modeLower.includes("self")) isSelfRoll = true;
  if (!isGmBlindRoll && modeLower.includes("blind")) isGmBlindRoll = true;
  if (isGmBlindRoll) {
    isSelfRoll = isGmPrivateRoll = false;
  } else if (modeLower.includes("gm")) isGmPrivateRoll = true;

  const skipSelf = !recordSelfRolls && isSelfRoll;
  const skipGmPrivate = !recordGmPrivateRolls && isGmPrivateRoll;
  const skipGmBlind = !recordGmBlindRolls && isGmBlindRoll;
  if (skipSelf || skipGmPrivate || skipGmBlind) {
    if (game.user?.isGM && ((workflowUserId === game.user?.id && isSelfRoll) || isGmPrivateRoll || isGmBlindRoll)) {
      const rolls = collectWorkflowRolls(workflow, {
        debug: game.settings.get(MODULE_ID, "debugMidiQOL")
      });
      const payloads = buildPayloadsFromRolls(
        rolls,
        actionType,
        workflowUserId || game.user?.id,
        null,
        {
          ...workflow,
          actorId: workflowActorId,
          actorName: workflowActorName,
          actorOwnerId: workflowActorOwnerId
        }
      );
      if (payloads.length) {
        const latestEntry = createLatestRollEntryFromPayloads(payloads);
        if (latestEntry) {
          setLatestRoll(latestEntry);
          refreshLatestRolls();
        }
      }
    }
    return;
  }

  if (messageId) {
    state.workflowMeta.set(messageId, { actionType });
    if (state.processedMessages.has(messageId)) return;
  }

  const rolls = collectWorkflowRolls(workflow, {
    debug: game.settings.get(MODULE_ID, "debugMidiQOL")
  });
  if (!rolls.length) return;
  const payloads = buildPayloadsFromRolls(
    rolls,
    actionType,
    workflowUserId || game.user?.id,
    null,
    {
      ...workflow,
      actorId: workflowActorId,
      actorName: workflowActorName,
      actorOwnerId: workflowActorOwnerId
    }
  );
  if (!payloads.length) return;
  if (isGmBlindRoll) {
    if (messageId && game.messages?.get(messageId)?.rolls?.length && !game.user.isGM) return;
    if (messageId) markMessageProcessed(messageId);
    for (const payload of payloads) {
      payload.messageId = messageId || null;
      payload.visibility = { blind: true, rollMode: "blindroll" };
    }
  }
  if (game.user?.isGM) {
    return handleRollPayloadsLocally(payloads);
  } else {
    game.socket.emit(`module.${MODULE_ID}`, { type: "rolls", data: payloads });
  }
}

Hooks.on("getSceneControlButtons", (controls) => {
  if (!controls) return;
  const tokenControls = Array.isArray(controls)
    ? controls.find((control) => control?.name === "token")
    : controls.tokens ?? controls.token ?? controls.drawings;
  if (!tokenControls) return;
  const removeTool = (name) => {
    if (Array.isArray(tokenControls.tools)) {
      const index = tokenControls.tools.findIndex((entry) => entry?.name === name);
      if (index >= 0) tokenControls.tools.splice(index, 1);
      return;
    }
    if (tokenControls.tools && typeof tokenControls.tools === "object") {
      delete tokenControls.tools[name];
    }
  };
  if (isModuleRestrictedForCurrentUser()) {
    removeTool("indyDiceStats");
    removeTool("indyDiceStatsMonitor");
    return;
  }
  const getNextToolOrder = () => {
    const tools = Array.isArray(tokenControls.tools)
      ? tokenControls.tools
      : Object.values(tokenControls.tools ?? {});
    const orders = tools
      .map((tool) => Number(tool?.order))
      .filter((order) => Number.isFinite(order));
    return orders.length ? Math.max(...orders) + 1 : tools.length;
  };
  const addTool = (tool) => {
    if (Array.isArray(tokenControls.tools)) {
      const existingIndex = tokenControls.tools.findIndex((entry) => entry?.name === tool.name);
      if (existingIndex >= 0) {
        tokenControls.tools[existingIndex] = { ...tokenControls.tools[existingIndex], ...tool };
      } else {
        tokenControls.tools.push(tool);
      }
      return;
    }
    tokenControls.tools ??= {};
    tokenControls.tools[tool.name] = tool;
  };
  const findMonitorApp = () => {
    for (const app of foundry.applications.instances?.values?.() ?? []) {
      if (app instanceof DiceStatsMonitorApp) return app;
    }
    for (const app of Object.values(ui.windows ?? {})) {
      if (app instanceof DiceStatsMonitorApp) return app;
    }
    return null;
  };
  const setMonitorOpen = (open) => {
    const existing = findMonitorApp();
    const isOpen = !!(existing && (existing.rendered || existing._state > 0));
    if (open) {
      if (isOpen) {
        bringAppToFront(existing);
      } else {
        const app = new DiceStatsMonitorApp();
        app.render(true).then(() => bringAppToFront(app));
      }
    } else if (isOpen) {
      existing.close();
    }
  };
  const monitorApp = findMonitorApp();
  const monitorOpen = !!(monitorApp && (monitorApp.rendered || monitorApp._state > 0));
  const dashboardOrder = getNextToolOrder();
  addTool({
    name: "indyDiceStats",
    title: localize("IDS.App.Name"),
    icon: "fas fa-chart-column",
    order: dashboardOrder,
    button: true,
    visible: true,
    onChange: () => new DiceStatsApp().render(true)
  });
  addTool({
    name: "indyDiceStatsMonitor",
    title: localize("IDS.App.MonitorTitle"),
    icon: "fa-regular fa-telescope",
    order: dashboardOrder + 1,
    visible: true,
    toggle: true,
    active: monitorOpen,
    onChange: (_event, active) => setMonitorOpen(active)
  });
});
