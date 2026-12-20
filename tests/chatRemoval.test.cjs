const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const removalScript = fs.readFileSync(path.join(root, "disableChat.js"), "utf8");
const backgroundScript = fs.readFileSync(path.join(root, "background.js"), "utf8");

function createRegistry() {
  const context = vm.createContext({});
  vm.runInContext(removalScript, context);
  const modules = new Map();
  function register(chunk) {
    function collect(values, start) {
      let ids = [];
      for (const value of values.slice(start)) {
        if (Array.isArray(value)) collect(value, 0);
        else if (typeof value === "function") {
          for (const id of ids) modules.set(id, value);
          ids = [];
        } else ids.push(value);
      }
    }
    collect(chunk, 1);
  }
  function load(id) {
    const exports = {};
    modules.get(id)({
      i() {
        return {
          createContext() {},
          createElement(type, props, children) { return { type, props, children }; },
        };
      },
      s(entries) {
        for (let index = 0; index < entries.length;) {
          const name = entries[index++];
          const tag = entries[index++];
          if (tag === 0) exports[name] = entries[index++];
          else Object.defineProperty(exports, name, { get: tag });
        }
      },
    });
    return exports;
  }
  return { context, register, load };
}

test("filters chat providers before rendering, including pre-runtime chunks and live exports", () => {
  const registry = createRegistry();
  vm.runInContext(`
    (globalThis.TURBOPACK ||= []).push(["chat.js", [1, context => {
      context.s(["ChatroomProvider", () => () => { throw Error("chat mounted"); },
        "otherExport", 0, () => "player"]);
    }]]);
  `, registry.context);
  const queued = registry.context.TURBOPACK;
  registry.context.TURBOPACK = { push: registry.register };
  queued.forEach(registry.register);
  assert.equal(registry.load(1).ChatroomProvider({ children: "video player" }), "video player");
  assert.equal(registry.load(1).otherExport(), "player");
});

test("filters fullscreen and theatre chat controls while preserving unrelated layout exports", () => {
  const registry = createRegistry();
  registry.context.TURBOPACK = { push: registry.register };
  vm.runInContext(`
    TURBOPACK.push(["layout.js", 2, context => {
      const id = "channel-chatroom";
      context.s(["Root", 0, () => id, "Column", 0, () => "chat column",
        "ExpandButton", 0, () => "open chat", "Content", 0, () => "other content"]);
    }]);
    TURBOPACK.push(["connection.js", 3, context => {
      context.s(["ChatRealtimeInjector", 0, () => { throw Error("chat connection opened"); },
        "RealtimeInjector", 0, () => "global connection"]);
    }]);
  `, registry.context);
  const layout = registry.load(2);
  assert.equal(layout.Root(), null);
  assert.equal(layout.Column(), null);
  assert.equal(layout.ExpandButton(), null);
  assert.equal(layout.Content(), "other content");
  assert.equal(registry.load(3).ChatRealtimeInjector(), null);
  assert.equal(registry.load(3).RealtimeInjector(), "global connection");
});

test("the chat provider preserves channel context and the video subtree without starting chat hooks", () => {
  const registry = createRegistry();
  registry.context.TURBOPACK = { push: registry.register };
  vm.runInContext(`
    TURBOPACK.push(["provider.js", 4, context => {
      const react = context.i("react");
      const chatContext = { Provider: "channel context" };
      context.s(["ChatroomContext", () => chatContext,
        "ChatroomProvider", () => () => { throw Error("chat hooks ran"); }]);
    }]);
  `, registry.context);
  const result = registry.load(4).ChatroomProvider({
    value: { channelId: 123, channelSlug: "channel" },
    children: "live video",
  });
  assert.equal(result.type, "channel context");
  assert.equal(result.props.value.channelId, 123);
  assert.equal(result.props.value.channelSlug, "channel");
  assert.equal(result.children, "live video");
});

function background() {
  const state = { enabled: false, scripts: [], rules: [], failRules: false };
  let listener;
  const api = {
    scripting: {
      async getRegisteredContentScripts() { return state.scripts; },
      async registerContentScripts(scripts) { state.scripts = scripts; },
      async unregisterContentScripts() { state.scripts = []; },
    },
    declarativeNetRequest: {
      async updateDynamicRules({ addRules }) {
        if (state.failRules) {
          state.failRules = false;
          throw new Error("Rule update failed");
        }
        state.rules = addRules;
      },
    },
    storage: {
      sync: {
        async get() { return { disableChat: state.enabled }; },
        async set({ disableChat }) { state.enabled = disableChat; },
      },
      onChanged: { addListener() {} },
    },
    runtime: {
      id: "test-extension",
      getURL(file) { return "moz-extension://test/" + file; },
      onMessage: { addListener(handler) { listener = handler; } },
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
    },
  };
  vm.runInNewContext(backgroundScript, { browser: api, console: { error() {} } });
  function toggle(enabled) {
    return new Promise((resolve) => listener(
      { type: "SET_CHAT_DISABLED", enabled },
      { id: "test-extension", url: "moz-extension://test/popup.html" }, resolve,
    ));
  }
  return { state, toggle };
}

test("enabling persists early chat prevention and blocks only chat network endpoints", async () => {
  const { state, toggle } = background();
  assert.equal((await toggle(true)).success, true);
  assert.equal(state.enabled, true);
  assert.equal(state.scripts[0].runAt, "document_start");
  assert.equal(state.scripts[0].world, "MAIN");
  assert.equal(state.scripts[0].persistAcrossSessions, true);
  const matches = (url) => state.rules.some((rule) =>
    new RegExp(rule.condition.regexFilter).test(url));
  assert(state.rules.every((rule) => rule.condition.requestDomains[0] === "kick.com"));
  for (const endpoint of [
    "https://web.kick.com/v1/realtime/channels/123/chat/connection",
    "https://kick.com/api/v2/channels/levo/messages",
    "https://kick.com/api/v1/chat/123/history",
    "https://web.kick.com/api/v1/chat/emotes/favourites",
    "https://web.kick.com/v1/channels/123/chat/messages",
  ]) assert.equal(matches(endpoint), true, endpoint);
  for (const endpoint of [
    "https://kick.com/api/v2/channels/levo",
    "https://web.kick.com/v1/realtime/connection",
    "https://websockets.kick.com/viewer/v1/connect",
    "https://assets.kick.com/player.js",
  ]) assert.equal(matches(endpoint), false, endpoint);
  assert.equal((await toggle(false)).success, true);
  assert.equal(state.enabled, false);
  assert.equal(state.scripts.length, 0);
  assert.equal(state.rules.length, 0);
});

test("a failed update restores the saved setting and later toggles can succeed", async () => {
  const { state, toggle } = background();
  // Wait until startup restoration has finished.
  await toggle(false);
  state.failRules = true;
  assert.equal((await toggle(true)).success, false);
  assert.equal(state.enabled, false);
  assert.equal(state.scripts.length, 0);
  assert.equal(state.rules.length, 0);
  assert.equal((await toggle(true)).success, true);
});
