const extensionApi = globalThis.browser ?? chrome;
const CHAT_SCRIPT_ID = "kickscroll-disable-chat";
const CHAT_FILTERS = [
  "/api/v[12]/channels/[^/?]+/(chatroom|messages)([/?]|$)",
  "/api/v[12]/chatrooms/[^/?]+([/?]|$)",
  "/api/v[12]/chat/",
  "/v1/realtime/channels/[^/?]+/chat/connection([/?]|$)",
  "/v1/channels/[^/?]+/(chat|messages-by-thread)([/?]|$)",
];
const CHAT_RULE_IDS = CHAT_FILTERS.map((_, index) => 100 + index);

async function applyChatSetting(enabled) {
  const scripts = await extensionApi.scripting.getRegisteredContentScripts({ ids: [CHAT_SCRIPT_ID] });
  if (enabled && scripts.length === 0) {
    await extensionApi.scripting.registerContentScripts([{
      id: CHAT_SCRIPT_ID,
      matches: ["*://kick.com/*"],
      js: ["disableChat.js"],
      css: ["disableChat.css"],
      runAt: "document_start",
      world: "MAIN",
      persistAcrossSessions: true,
    }]);
  } else if (!enabled && scripts.length > 0) {
    await extensionApi.scripting.unregisterContentScripts({ ids: [CHAT_SCRIPT_ID] });
  }

  await extensionApi.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: CHAT_RULE_IDS,
    addRules: enabled ? CHAT_FILTERS.map((regexFilter, index) => ({
      id: CHAT_RULE_IDS[index],
      priority: 1,
      action: { type: "block" },
      condition: {
        regexFilter,
        requestDomains: ["kick.com"],
        initiatorDomains: ["kick.com"],
        resourceTypes: ["xmlhttprequest", "websocket"],
      },
    })) : [],
  });
}

// Serialize popup input, browser startup, and settings synced from other devices.
let settingQueue = Promise.resolve();
function enqueueSetting(operation) {
  const result = settingQueue.then(operation);
  settingQueue = result.catch((error) => console.error("Could not configure Kick chat", error));
  return result;
}

function restoreChatSetting() {
  return enqueueSetting(async () => {
    const { disableChat = false } = await extensionApi.storage.sync.get("disableChat");
    await applyChatSetting(disableChat);
  });
}

extensionApi.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== "SET_CHAT_DISABLED" ||
      sender.id !== extensionApi.runtime.id ||
      sender.url !== extensionApi.runtime.getURL("popup.html") ||
      typeof message.enabled !== "boolean") return;

  enqueueSetting(async () => {
    const { disableChat = false } = await extensionApi.storage.sync.get("disableChat");
    try {
      await applyChatSetting(message.enabled);
      await extensionApi.storage.sync.set({ disableChat: message.enabled });
    } catch (error) {
      await applyChatSetting(disableChat);
      throw error;
    }
  }).then(() => sendResponse({ success: true }), (error) => {
    sendResponse({ success: false, error: error.message });
  });
  return true;
});

extensionApi.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.disableChat) restoreChatSetting();
});
extensionApi.runtime.onInstalled.addListener(restoreChatSetting);
extensionApi.runtime.onStartup.addListener(restoreChatSetting);
restoreChatSetting();
