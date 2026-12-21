import { DEFAULT_SETTINGS, sanitizeSettings } from "../shared/defaults";
import { applyAccentTokensToElement, deriveAccentTokens } from "../shared/dom";
import type { BgPushEvent, BgRequest, Settings, SettingsWithZoom } from "../shared/types";

const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
let currentSettings: Settings = DEFAULT_SETTINGS;

function syncWelcomeAccent(settings: Settings): void {
  const tokens = deriveAccentTokens(
    settings.accentPreset,
    settings.accentCustomHex,
    darkMedia.matches,
  );
  applyAccentTokensToElement(document.documentElement, tokens, "--");
}

async function loadAccentSettings(): Promise<void> {
  syncWelcomeAccent(currentSettings);
  try {
    const req: BgRequest = { type: "GET_SETTINGS" };
    const res = (await chrome.runtime.sendMessage(req)) as
      | { ok: true; data: SettingsWithZoom }
      | { ok: false; error: string };
    if (res?.ok && res.data?.settings) {
      currentSettings = sanitizeSettings(res.data.settings);
      syncWelcomeAccent(currentSettings);
    }
  } catch {
    // Keep default accent tokens gracefully if background is unavailable
  }
}

darkMedia.addEventListener("change", () => {
  syncWelcomeAccent(currentSettings);
});

chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg !== "object") return;
  const push = msg as BgPushEvent;
  if (push.type === "SETTINGS_UPDATED") {
    currentSettings = sanitizeSettings(push.settings);
    syncWelcomeAccent(currentSettings);
  }
});

const openOptions = () => {
  void chrome.runtime.openOptionsPage();
};

document.getElementById("open-settings")?.addEventListener("click", openOptions);
document.getElementById("customize-style")?.addEventListener("click", openOptions);

void loadAccentSettings();
