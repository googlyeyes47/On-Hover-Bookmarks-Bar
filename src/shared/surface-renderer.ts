/**
 * Unified Procedural PBR Surface Synthesizer Facade — Hover Bar v2.0
 *
 * Dispatches across:
 *   - 20 World-Class Procedural Brushed Metals (`metal-renderer.ts`)
 *   - 51 Blind-Jury-Selected Non-Metal PBR Editions (`pbr/seasons.ts`,
 *     `pbr/dark-daylight.ts`, `pbr/weather-minimal.ts`, `pbr/craft-carbon.ts`)
 *   - 17 Toggleable Legacy Pure-CSS Themes (bypass canvas cleanly → 0 B RAM)
 *
 * Strictly CSP & Trusted Types safe: pure HTML5 Canvas 2D createImageData/putImageData
 * typed-array synthesis with zero external assets, zero data:image/ URLs, and O(1)
 * signature memoization.
 */

import { BROWSER_THEME_PRESET_MAP, isLegacyThemePresetId, PBR_EDITION_PRESETS } from "./defaults";
import {
  clearMetalCanvas,
  getMetalFinishIdForSettings,
  isMetalFinishId,
  type RenderMetalBarOptions,
  renderMetalBarToCanvas,
  renderMetalSwatchToCanvas,
} from "./metal-renderer";
import {
  CRAFT_CARBON_PBR_IDS,
  type CraftCarbonPbrFinishId,
  renderCraftCarbonPbrIntoImageData,
} from "./pbr/craft-carbon";
import {
  DARK_DAYLIGHT_PBR_IDS,
  type DarkDaylightPbrFinishId,
  renderDarkDaylightPbrIntoImageData,
} from "./pbr/dark-daylight";
import {
  renderSeasonsPbrIntoImageData,
  SEASONS_PBR_IDS,
  type SeasonsPbrFinishId,
} from "./pbr/seasons";
import {
  renderWeatherMinimalPbrIntoImageData,
  WEATHER_MINIMAL_PBR_IDS,
  type WeatherMinimalPbrFinishId,
} from "./pbr/weather-minimal";
import type {
  PbrModuleRenderOpts,
  PbrSurfaceFinishId,
  Settings,
  SurfaceFinishDescriptor,
} from "./types";

export const TOP_5_NON_METAL_JURY_IDS: readonly PbrSurfaceFinishId[] = [
  "botanical-porcelain",
  "autumn-ember",
  "kyoto-obsidian",
  "midnight-ink",
  "warm-sand",
] as const;

export const PBR_SURFACE_FINISH_IDS: readonly PbrSurfaceFinishId[] = PBR_EDITION_PRESETS.map(
  (preset) => preset.pbrFinishId as PbrSurfaceFinishId,
);

const PBR_SURFACE_ID_SET = new Set<string>(PBR_SURFACE_FINISH_IDS);

export function isPbrSurfaceFinishId(value: string): value is PbrSurfaceFinishId {
  return PBR_SURFACE_ID_SET.has(value);
}

export function isAnyProceduralSurfaceId(value: string): boolean {
  return isMetalFinishId(value) || isPbrSurfaceFinishId(value);
}

export function getSurfaceFinishDescriptorForPreset(
  presetId: string,
): SurfaceFinishDescriptor | null {
  if (isMetalFinishId(presetId)) {
    return { kind: "metal", id: presetId };
  }
  if (isPbrSurfaceFinishId(presetId)) {
    return { kind: "pbr", id: presetId };
  }
  return null;
}

export function getSurfaceFinishForSettings(
  settings: Pick<
    Settings,
    "visualStyle" | "themeSurfaceMode" | "themePresetId" | "surfaceTexture" | "themeMode"
  >,
  effectiveDark: boolean,
): SurfaceFinishDescriptor | null {
  if (settings.visualStyle === "high-contrast") {
    return null;
  }

  if (settings.themeSurfaceMode === "preset") {
    // All 17 Legacy themes strictly render original pre-PBR pure CSS (0 B canvas RAM)
    if (isLegacyThemePresetId(settings.themePresetId)) {
      return null;
    }
    if (isMetalFinishId(settings.themePresetId) && settings.surfaceTexture === "brushed-metal") {
      return { kind: "metal", id: settings.themePresetId };
    }
    if (isPbrSurfaceFinishId(settings.themePresetId)) {
      const preset = BROWSER_THEME_PRESET_MAP.get(settings.themePresetId);
      if (preset && settings.surfaceTexture === preset.surfaceTexture) {
        return { kind: "pbr", id: settings.themePresetId };
      }
      if (settings.surfaceTexture === "brushed-metal") {
        return {
          kind: "metal",
          id: effectiveDark ? "dark-brushed-metal" : "daylight-brushed-metal",
        };
      }
      return null;
    }
  }

  const fallbackMetal = getMetalFinishIdForSettings(settings, effectiveDark);
  return fallbackMetal ? { kind: "metal", id: fallbackMetal } : null;
}

function dispatchPbrModule(
  imageData: ImageData,
  finishId: PbrSurfaceFinishId,
  opts: PbrModuleRenderOpts,
): boolean {
  if (SEASONS_PBR_IDS.has(finishId)) {
    renderSeasonsPbrIntoImageData(imageData, finishId as SeasonsPbrFinishId, opts);
    return true;
  }
  if (DARK_DAYLIGHT_PBR_IDS.has(finishId)) {
    renderDarkDaylightPbrIntoImageData(imageData, finishId as DarkDaylightPbrFinishId, opts);
    return true;
  }
  if (WEATHER_MINIMAL_PBR_IDS.has(finishId)) {
    renderWeatherMinimalPbrIntoImageData(imageData, finishId as WeatherMinimalPbrFinishId, opts);
    return true;
  }
  if (CRAFT_CARBON_PBR_IDS.has(finishId)) {
    renderCraftCarbonPbrIntoImageData(imageData, finishId as CraftCarbonPbrFinishId, opts);
    return true;
  }
  return false;
}

export function renderSurfaceBarToCanvas(
  canvas: HTMLCanvasElement,
  finish: SurfaceFinishDescriptor,
  opts: RenderMetalBarOptions,
): boolean {
  if (finish.kind === "metal") {
    const rendered = renderMetalBarToCanvas(canvas, finish.id, opts);
    canvas.dataset.surfaceFinish = finish.id;
    return rendered;
  }

  const rawDpr = opts.dpr ?? 1;
  const clampedDpr = Math.max(1, Math.min(2, Number.isFinite(rawDpr) ? rawDpr : 1));
  const pw = Math.max(16, Math.min(2400, Math.round(opts.widthCss * clampedDpr)));
  const ph = Math.max(16, Math.min(128, Math.round(opts.heightCss * clampedDpr)));

  const rawAlpha = opts.glassAlpha;
  const clampedAlpha =
    rawAlpha !== undefined && Number.isFinite(rawAlpha)
      ? Math.max(0.55, Math.min(1.0, rawAlpha))
      : 1;
  const alphaByte =
    clampedAlpha < 0.999 ? Math.max(140, Math.min(255, Math.round(255 * clampedAlpha))) : 255;

  const showChamfer = opts.showChamfer ?? true;
  const sig = `pbr|${finish.id}|${pw}x${ph}|${alphaByte}|${showChamfer ? "1" : "0"}`;

  if (
    canvas.dataset.metalSig === sig &&
    canvas.width === pw &&
    canvas.height === ph &&
    !canvas.hidden
  ) {
    return false;
  }

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }

  if (!ctx) {
    canvas.dataset.metalFinish = finish.id;
    canvas.dataset.surfaceFinish = finish.id;
    canvas.dataset.metalSig = sig;
    canvas.hidden = false;
    return false;
  }

  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;

  const imageData = ctx.createImageData(pw, ph);
  const ok = dispatchPbrModule(imageData, finish.id, {
    widthCss: opts.widthCss,
    heightCss: opts.heightCss,
    dpr: clampedDpr,
    alphaByte,
    showChamfer,
    isSwatch: false,
  });
  if (!ok) return false;

  ctx.putImageData(imageData, 0, 0);
  canvas.dataset.metalFinish = finish.id;
  canvas.dataset.surfaceFinish = finish.id;
  canvas.dataset.metalSig = sig;
  canvas.hidden = false;
  return true;
}

export function renderSurfaceSwatchToCanvas(
  canvas: HTMLCanvasElement,
  finish: SurfaceFinishDescriptor,
  widthCss: number,
  heightCss: number,
  dpr?: number,
): boolean {
  if (finish.kind === "metal") {
    const rendered = renderMetalSwatchToCanvas(canvas, finish.id, widthCss, heightCss, dpr);
    canvas.dataset.surfaceFinish = finish.id;
    return rendered;
  }

  const rawDpr = dpr ?? 1;
  const clampedDpr = Math.max(1, Math.min(2, Number.isFinite(rawDpr) ? rawDpr : 1));
  const pw = Math.max(32, Math.min(480, Math.round(widthCss * clampedDpr)));
  const ph = Math.max(24, Math.min(140, Math.round(heightCss * clampedDpr)));
  const sig = `pbr-swatch|${finish.id}|${pw}x${ph}`;

  if (
    canvas.dataset.metalSig === sig &&
    canvas.width === pw &&
    canvas.height === ph &&
    !canvas.hidden
  ) {
    return false;
  }

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext("2d");
  } catch {
    ctx = null;
  }

  if (!ctx) {
    canvas.dataset.metalFinish = finish.id;
    canvas.dataset.surfaceFinish = finish.id;
    canvas.dataset.metalSig = sig;
    canvas.hidden = false;
    return false;
  }

  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;

  const imageData = ctx.createImageData(pw, ph);
  const ok = dispatchPbrModule(imageData, finish.id, {
    widthCss,
    heightCss,
    dpr: clampedDpr,
    alphaByte: 255,
    showChamfer: false,
    isSwatch: true,
  });
  if (!ok) return false;

  ctx.putImageData(imageData, 0, 0);
  canvas.dataset.metalFinish = finish.id;
  canvas.dataset.surfaceFinish = finish.id;
  canvas.dataset.metalSig = sig;
  canvas.hidden = false;
  return true;
}

export function clearSurfaceCanvas(canvas: HTMLCanvasElement): void {
  clearMetalCanvas(canvas);
  delete canvas.dataset.surfaceFinish;
}
