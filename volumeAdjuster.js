const VOLUME_STEP = 25;
const ZERO_UNMUTE_VOLUME = 0.03;
const VOLUME_KEY = "kickscroll:volume";
const PLAYER_SELECTOR = "video#video-player, #injected-channel-player video, [data-player] video";
const VOLUME_GROUP = '[class~="group/volume"]';
const extensionApi = globalThis.browser ?? chrome;

let settings = { mouseButton: "right", showPercentage: true };
let savedVolume = readSavedVolume();
let activePlayer;
let pressedButton;
let wasScrolling = false;
let hasInteracted = false;
let overlayTimer;

function readSavedVolume() {
  try {
    const value = JSON.parse(localStorage.getItem(VOLUME_KEY));
    if (Number.isFinite(value?.level) && value.level >= 0 && value.level <= 1 &&
        typeof value.muted === "boolean") return value;
  } catch {
    // Storage can be unavailable in restricted browsing modes.
  }
  return null;
}

function writeKickVolumeCookie({ level, muted }) {
  // Kick reads this preference when it creates a new player.
  document.cookie = `volume=${muted ? 0 : level}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
}

function rememberVolume(level, muted) {
  savedVolume = { level, muted };
  try {
    localStorage.setItem(VOLUME_KEY, JSON.stringify(savedVolume));
    writeKickVolumeCookie(savedVolume);
  } catch {
    // The current player can still be controlled without persistence.
  }
}

// Run before Kick initializes its volume from cookies on a direct navigation.
if (savedVolume) {
  try {
    writeKickVolumeCookie(savedVolume);
  } catch {
    // Leave the site's preference in use if cookie access is blocked.
  }
}

const volumePercentHolder = document.createElement("div");
volumePercentHolder.className = "volume-percentage";

const messageHolder = document.createElement("div");
messageHolder.className = "message";
messageHolder.textContent = "Click anywhere to control volume";

const settingsMessageHolder = document.createElement("div");
settingsMessageHolder.className = "settings-message";
settingsMessageHolder.innerHTML = `
  <div class="settings-message-header">
    <h1>KickScroll</h1>
    <button class="settings-message-close">×</button>
  </div>
  <div class="settings-message-content">
    <p>New Feature: You can now customize volume control settings!</p>
    <p class="settings-message-action">Click the extension icon to access settings</p>
  </div>
`;

settingsMessageHolder.querySelector(".settings-message-close").addEventListener("click", () => {
  settingsMessageHolder.style.opacity = "0";
  setTimeout(() => settingsMessageHolder.remove(), 500);
  extensionApi.storage.local.set({ hasShownSettingsMessage: true });
});

let showSettingsMessage = false;
extensionApi.storage.local.get({ hasShownSettingsMessage: false }).then((state) => {
  showSettingsMessage = !state.hasShownSettingsMessage;
  if (activePlayer) attachSettingsMessage(activePlayer.holder);
});

function attachSettingsMessage(holder) {
  if (showSettingsMessage && !settingsMessageHolder.isConnected) {
    holder.appendChild(settingsMessageHolder);
    settingsMessageHolder.style.opacity = "1";
    showSettingsMessage = false;
  }
}

function findPlayer() {
  const video = document.querySelector("video#video-player") ||
    document.querySelector(PLAYER_SELECTOR) || document.querySelector("video");
  const holder = video?.closest("#injected-channel-player, [data-player]") ||
    video?.parentElement?.parentElement || video?.parentElement;
  if (!holder) {
    activePlayer?.holder.removeAttribute("data-kickscroll-player");
    activePlayer = undefined;
    return null;
  }

  if (activePlayer?.video !== video || activePlayer.holder !== holder) {
    activePlayer?.holder.removeAttribute("data-kickscroll-player");
    holder.setAttribute("data-kickscroll-player", "");
    activePlayer = { video, holder, requested: null, wheelLevel: null, changeTimer: null };
    attachSettingsMessage(holder);
  }
  return activePlayer;
}

function showPercentage(player, text) {
  if (!settings.showPercentage) return;

  const parent = player.video.parentElement || player.holder;
  if (volumePercentHolder.parentNode !== parent) parent.appendChild(volumePercentHolder);
  volumePercentHolder.textContent = text;
  volumePercentHolder.style.opacity = "1";
  clearTimeout(overlayTimer);
  overlayTimer = setTimeout(() => { volumePercentHolder.style.opacity = "0"; }, 1000);
}

function setPlayerVolume(player, level, muted, rawLevel = null) {
  const target = { level, muted };
  player.requested = target;
  player.wheelLevel = rawLevel;
  player.observedVolume = { level, muted };
  rememberVolume(level, muted);

  const effectiveLevel = muted ? 0 : level;
  const deadline = performance.now() + 250;
  const { video, holder } = player;
  // Mouse gestures can happen after Kick has hidden and unmounted the controls.
  video.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));

  function apply() {
    if (activePlayer !== player || player.requested !== target || !video.isConnected) return;

    const slider = holder.querySelector(`${VOLUME_GROUP} [role="slider"]`);
    const handled = slider && !slider.dispatchEvent(new CustomEvent("kickscroll:set-player-volume", {
      bubbles: true,
      cancelable: true,
      // Firefox only permits string details across the extension and page worlds.
      detail: String(effectiveLevel),
    }));
    if (!handled && performance.now() < deadline) {
      requestAnimationFrame(apply);
      return;
    }
    if (!handled) {
      // Older or unsupported player controls still get the media volume change.
      if (muted) video.muted = true;
      video.volume = level;
      if (!muted) video.muted = false;
    }

    setTimeout(() => {
      if (player.requested === target) player.requested = null;
    }, 300);
  }
  // Apply the latest wheel position once per frame so IVS sees a single change.
  requestAnimationFrame(apply);
}

function readPlayerVolume(player) {
  if (player.requested) return player.requested;

  const { video } = player;
  const muted = video.muted || video.volume === 0;
  return {
    level: muted ? (savedVolume?.muted ? savedVolume.level : video.volume) : video.volume,
    muted,
  };
}

document.addEventListener("volumechange", (event) => {
  const player = activePlayer;
  if (event.target !== player?.video || player.requested) return;

  // One slider gesture may change both muted and volume in different events.
  clearTimeout(player.changeTimer);
  player.changeTimer = setTimeout(() => {
    if (activePlayer !== player || player.requested || !player.video.isConnected ||
        player.video.readyState === HTMLMediaElement.HAVE_NOTHING) return;

    const state = readPlayerVolume(player);
    if (!state.muted && player.wheelLevel !== null &&
        Math.abs(Math.round(player.wheelLevel / 10) / 100 - state.level) > 0.001) {
      player.wheelLevel = null;
    }
    const previous = player.observedVolume;
    if (!previous || state.muted !== previous.muted || Math.abs(state.level - previous.level) > 0.001) {
      player.observedVolume = state;
      rememberVolume(state.level, state.muted);
    }
  }, 50);
}, true);

document.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.target.closest?.(VOLUME_GROUP)) return;

  const player = findPlayer();
  if (player?.holder.contains(event.target)) {
    player.requested = null;
    player.wheelLevel = null;
  }
}, true);

document.addEventListener("click", () => { hasInteracted = true; }, { once: true, capture: true });

function isControlButton(button) {
  return (settings.mouseButton === "right" && button === 2) ||
    (settings.mouseButton === "left" && button === 0);
}

window.addEventListener("mousedown", (event) => {
  const player = findPlayer();
  if (!player?.holder.contains(event.target)) return;

  wasScrolling = false;
  if (event.button === 1) {
    event.preventDefault();
    event.stopImmediatePropagation();
    hasInteracted = true;

    const { level, muted } = readPlayerVolume(player);
    const targetLevel = muted && level === 0 ? ZERO_UNMUTE_VOLUME : level;
    setPlayerVolume(player, targetLevel, !muted);
    showPercentage(player, muted ? `${Math.round(targetLevel * 100)}%` : "Muted");
  } else if (isControlButton(event.button)) {
    pressedButton = event.button;
  }
}, { capture: true, passive: false });

window.addEventListener("mouseup", (event) => {
  if (event.button === pressedButton) pressedButton = undefined;
}, true);

window.addEventListener("blur", () => { pressedButton = undefined; });

window.addEventListener("contextmenu", (event) => {
  if (wasScrolling && settings.mouseButton === "right" &&
      activePlayer?.holder.contains(event.target)) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

window.addEventListener("wheel", (event) => {
  if (event.deltaY === 0 ||
      (settings.mouseButton !== "none" && !isControlButton(pressedButton))) return;

  const player = findPlayer();
  if (!player?.holder.contains(event.target)) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  wasScrolling = true;

  const { level, muted } = readPlayerVolume(player);
  if (settings.mouseButton === "none" && muted && !hasInteracted) {
    player.holder.appendChild(messageHolder);
    messageHolder.style.opacity = "1";
    setTimeout(() => { messageHolder.style.opacity = "0"; }, 2000);
    return;
  }

  const base = player.wheelLevel ?? Math.round(level * 1000);
  const delta = event.deltaY < 0 ? VOLUME_STEP : -VOLUME_STEP;
  // Track half-percent steps across ticks while Kick displays whole percentages.
  const rawLevel = Math.min(1000, Math.max(0, base + delta));
  const targetLevel = Math.round(rawLevel / 10) / 100;
  setPlayerVolume(player, targetLevel, targetLevel === 0 || (muted && delta < 0), rawLevel);
  showPercentage(player, `${Math.round(targetLevel * 100)}%`);
}, { capture: true, passive: false });

extensionApi.storage.sync.get(settings).then((loadedSettings) => { settings = loadedSettings; });
extensionApi.runtime.onMessage.addListener((message) => {
  if (message.type === "SETTINGS_UPDATED") settings = message.settings;
});

// Discover players on both direct loads and client-side channel navigation.
document.addEventListener("loadedmetadata", findPlayer, true);
document.addEventListener("DOMContentLoaded", findPlayer, { once: true });
setInterval(findPlayer, 1000);
