# 🎧 KickScroll: Control Volume on Kick.com

KickScroll is a browser extension that adds a custom volume control feature to [Kick.com](https://kick.com). Users can easily adjust the video player volume using configured mouse buttons and scroll settings.

## ✨ Features
- **Custom Volume Control**: Adjust volume by holding your preferred mouse button (Right, Left, or None) and scrolling up or down over the video player.
- **Quick Mute**: Middle-click anywhere on the video player to instantly mute or unmute the stream.
- **Remembered Volume**: Reopen Kick channels at the last selected volume. If you scroll down to zero, middle-click resumes at 3%.
- **Visible Volume Slider**: Move the pointer over the player to see the volume slider alongside Kick's other controls.
- **Volume Percentage UI**: See the exact volume level directly on the screen while adjusting.
- **Remove Kick Chat**: Enable the switch under Display Option and refresh your Kick tabs to prevent chat components and live chat connections from starting. Applies to normal, theatre, and fullscreen views. Each switch change is saved immediately.
- **Modern Interface**: A sleek, card-based settings popup with built-in Dark/Light mode toggle.

## 🛠️ Installation

Download the ZIP for your browser from [GitHub Releases](https://github.com/0sergen0/kick-volume-controller/releases) and extract it.

### Chrome / Chromium Browsers (Edge, Brave, Opera)
1. Open your browser and go to `chrome://extensions/`.
2. Enable **Developer mode** in the top right corner.
3. Click **Load unpacked** and select the folder containing this extension's files.

### Firefox 142 or later

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on** and select `manifest.json` from the extracted Firefox ZIP.
3. If Kick is already open, reload its tab. Firefox removes temporary add-ons when it restarts.

The Firefox ZIP is unsigned. Permanent installation in standard Firefox requires [a Mozilla-signed copy](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/).

### Build from source

Run `python build.py` with Python 3.9 or later to create both browser ZIPs in `dist/`.

The build also produces an unsigned Firefox XPI. Chat removal blocks chat requests and prevents the chat components from mounting. Kick can still download shared JavaScript bundles containing chat definitions alongside other site features.

Run `node --test tests/chatRemoval.test.cjs` to check chat component interception, request filters, setting persistence, and failure recovery.

## 🚀 Usage
1. Visit any stream on [Kick.com](https://kick.com).
2. **Hold the configured mouse button** (Right Click by default) on the video player.
3. **Scroll up** to increase volume or **scroll down** to decrease volume.
4. **Middle Click** to mute/unmute the volume instantly.
5. Click the extension icon in your browser toolbar to change theme or button settings.
