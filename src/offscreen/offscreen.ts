import { isSafeExtensionIconUrl } from "../shared/defaults";

interface RasterizeRequest {
  target: "offscreen";
  type: "RASTERIZE_EXTENSION_ICONS";
  items: Array<{ id: string; url: string }>;
}

const MAX_ITEMS = 96;
const MAX_BASE64_LEN = 32_768;
const CANVAS_SIZE = 48;

const canvas = document.createElement("canvas");
canvas.width = CANVAS_SIZE;
canvas.height = CANVAS_SIZE;
const ctx = canvas.getContext("2d");

function rasterizeOne(id: string, url: string): Promise<string | undefined> {
  if (!ctx || !isSafeExtensionIconUrl(url, id)) {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (val: string | undefined) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(undefined), 1800);
    img.onload = () => {
      window.clearTimeout(timer);
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        finish(undefined);
        return;
      }
      try {
        ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, CANVAS_SIZE, CANVAS_SIZE);
        const dataUrl = canvas.toDataURL("image/png");
        const prefix = "data:image/png;base64,";
        if (!dataUrl.startsWith(prefix)) {
          finish(undefined);
          return;
        }
        const b64 = dataUrl.slice(prefix.length);
        finish(b64.length > 0 && b64.length <= MAX_BASE64_LEN ? b64 : undefined);
      } catch {
        finish(undefined);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(undefined);
    };
    img.src = url;
  });
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  const extOrigin = chrome.runtime.getURL("");
  if (
    sender.id !== chrome.runtime.id ||
    sender.tab !== undefined ||
    typeof sender.url !== "string" ||
    !sender.url.startsWith(extOrigin)
  ) {
    return false;
  }
  if (!message || typeof message !== "object") {
    return false;
  }
  const req = message as Partial<RasterizeRequest>;
  if (req.target !== "offscreen" || req.type !== "RASTERIZE_EXTENSION_ICONS") {
    return false;
  }
  const items = Array.isArray(req.items) ? req.items.slice(0, MAX_ITEMS) : [];
  Promise.all(
    items.map(async (item) => {
      if (!item || typeof item.id !== "string" || typeof item.url !== "string") {
        return null;
      }
      const b64 = await rasterizeOne(item.id, item.url);
      return b64 ? ([item.id, b64] as const) : null;
    }),
  )
    .then((entries) => {
      const icons: Record<string, string> = Object.create(null);
      for (const entry of entries) {
        if (entry) icons[entry[0]] = entry[1];
      }
      sendResponse({ ok: true, icons });
    })
    .catch(() => {
      sendResponse({ ok: false, icons: {} });
    });
  return true;
});
