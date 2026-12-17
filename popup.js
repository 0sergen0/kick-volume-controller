const extensionApi = globalThis.browser ?? chrome;

const DEFAULT_SETTINGS = {
  mouseButton: "right",
  showPercentage: true,
  theme: "dark" // Default theme
};

// 1. Immediately apply theme to prevent flashing unstyled content
extensionApi.storage.sync.get(['theme']).then((result) => {
  const currentTheme = result.theme || DEFAULT_SETTINGS.theme;
  if (currentTheme === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
});

// 2. DOM Ready Setup
document.addEventListener("DOMContentLoaded", async () => {
  try {
    const settings = await extensionApi.storage.sync.get(DEFAULT_SETTINGS);

    // Apply Radio Button State
    const mouseButtonInput = document.querySelector(
      `input[name="mouseButton"][value="${settings.mouseButton}"]`
    );
    if (mouseButtonInput) {
      mouseButtonInput.checked = true;
    } else {
      // Fallback in case "middle" is still stored from older versions
      document.querySelector('input[name="mouseButton"][value="right"]').checked = true;
    }

    // Apply Checkbox State
    document.getElementById("showPercentage").checked = settings.showPercentage;

    // Listeners
    document.getElementById("saveSettings").addEventListener("click", saveSettings);
    document.getElementById("themeToggle").addEventListener("click", toggleTheme);

  } catch (error) {
    console.error("Error loading settings:", error);
    showButtonFeedback("Error loading settings", "error");
  }
});

// Function to handle Dark/Light mode toggle
function toggleTheme() {
  const htmlEl = document.documentElement;
  const isDark = htmlEl.classList.contains('dark');
  
  const newTheme = isDark ? 'light' : 'dark';
  
  if (newTheme === 'dark') {
    htmlEl.classList.add('dark');
  } else {
    htmlEl.classList.remove('dark');
  }

  // Save preference quietly
  extensionApi.storage.sync.set({ theme: newTheme });
}

// Visual feedback directly on the save button
function showButtonFeedback(message, status = "success") {
  const saveButton = document.getElementById("saveSettings");
  const btnText = saveButton.querySelector(".btn-text");
  const originalText = btnText.textContent;

  // Apply new state
  btnText.textContent = message;
  saveButton.classList.add(status);
  saveButton.disabled = true;

  // Revert after 2 seconds
  setTimeout(() => {
    btnText.textContent = originalText;
    saveButton.classList.remove(status);
    saveButton.disabled = false;
  }, 2000);
}

// Function to save and broadcast settings
async function saveSettings() {
  try {
    const saveButton = document.getElementById("saveSettings");
    saveButton.disabled = true;

    const mouseButton = document.querySelector('input[name="mouseButton"]:checked').value;
    const showPercentage = document.getElementById("showPercentage").checked;

    await extensionApi.storage.sync.set({
      mouseButton,
      showPercentage
    });

    // Notify the content script (Kick page) that settings changed
    const tabs = await extensionApi.tabs.query({ active: true, currentWindow: true });
    if (tabs[0]) {
      try {
        await extensionApi.tabs.sendMessage(tabs[0].id, {
          type: "SETTINGS_UPDATED",
          settings: { mouseButton, showPercentage },
        });
        showButtonFeedback("Saved Successfully!");
      } catch (error) {
        // Content script might not be injected yet
        showButtonFeedback("Saved! Refresh page.", "success");
      }
    } else {
      showButtonFeedback("Saved Successfully!");
    }
  } catch (error) {
    console.error("Error saving settings:", error);
    showButtonFeedback("Error saving!", "error");
  }
}
