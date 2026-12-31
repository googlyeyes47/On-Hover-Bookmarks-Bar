import type { ModifierKey, Settings, SiteRuleMode } from "./types";

export type BarVisibilityState = "hidden" | "arming" | "visible" | "closing";

export type RevealTriggerZone = "bar" | "extensions-corner";

export interface PointerSample {
  clientY: number;
  clientX?: number;
  viewportWidth?: number;
  buttons: number;
  altKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  timestamp: number;
}

export interface IntentCallbacks {
  onShow: (triggerZone?: RevealTriggerZone) => void;
  onHide: () => void;
  onPinChange?: (pinned: boolean) => void;
  onCornerHover?: () => void;
  canShow?: () => boolean;
}

export interface TimerAdapter {
  setTimeout: (fn: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
}

const defaultTimers: TimerAdapter = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms) as unknown as number,
  clearTimeout: (id) => globalThis.clearTimeout(id),
};

export function hasModifier(sample: PointerSample, key: ModifierKey): boolean {
  switch (key) {
    case "alt":
      return sample.altKey;
    case "ctrl":
      return sample.ctrlKey;
    case "shift":
      return sample.shiftKey;
    case "meta":
      return sample.metaKey;
  }
}

/**
 * Pure, testable Hover Intent State Machine.
 * - Zero heap allocations on pointermove hot-path (uses primitive lastClientY/lastTimestamp).
 * - Scales triggerZonePx accurately across browser zoom levels (50%-300%).
 * - Properly tracks pointerInsideBar so releasing menu/search/modal locks closes cleanly.
 * - Hard-suppresses in fullscreen/pointer-lock even when pinned, restoring on exit.
 */
export class HoverIntentController {
  private state: BarVisibilityState = "hidden";
  private pinned = false;
  private suppressed = false;
  private pointerInsideBar = false;
  private zoom = 1;
  private lockReasons = new Set<string>();
  private armTimer: number | null = null;
  private armZone: RevealTriggerZone = "bar";
  private closeTimer: number | null = null;
  private lastClientY = Number.NaN;
  private lastTimestamp = 0;
  private settings: Settings;
  private siteRule: SiteRuleMode;
  private readonly callbacks: IntentCallbacks;
  private readonly timers: TimerAdapter;

  constructor(
    settings: Settings,
    siteRule: SiteRuleMode,
    callbacks: IntentCallbacks,
    timers: TimerAdapter = defaultTimers,
  ) {
    this.settings = settings;
    this.siteRule = siteRule;
    this.callbacks = callbacks;
    this.timers = timers;

    if (siteRule === "pinned" || (settings.pinScope === "global" && settings.globalPinned)) {
      this.pinned = true;
    }
  }

  getState(): BarVisibilityState {
    return this.state;
  }

  isPinned(): boolean {
    return this.pinned;
  }

  isVisible(): boolean {
    return this.state === "visible" || this.state === "closing";
  }

  setZoom(zoom: number): void {
    this.zoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  }

  updateConfig(settings: Settings, siteRule: SiteRuleMode): void {
    const prevRule = this.siteRule;
    this.settings = settings;
    this.siteRule = siteRule;

    if (siteRule === "disabled") {
      this.setPinned(false);
      this.forceHide();
      return;
    }

    if (siteRule === "pinned" || (settings.pinScope === "global" && settings.globalPinned)) {
      if (!this.pinned) {
        this.setPinned(true);
      } else if (!this.isVisible() && !this.suppressed) {
        this.forceShow();
      }
      return;
    }

    // Unpin if transitioning off a site-pinned rule or global pin was turned off
    if (
      (prevRule === "pinned" && this.pinned) ||
      (settings.pinScope === "global" && !settings.globalPinned && this.pinned)
    ) {
      this.setPinned(false);
    }
  }

  setSuppressed(suppressed: boolean): void {
    if (this.suppressed === suppressed) return;
    this.suppressed = suppressed;
    if (suppressed) {
      this.clearArmTimer();
      this.clearCloseTimer();
      if (this.isVisible()) {
        this.state = "hidden";
        this.callbacks.onHide();
      }
    } else if (this.pinned && this.siteRule !== "disabled") {
      this.forceShow();
    }
  }

  setLock(reason: string, active: boolean): void {
    if (active) {
      this.lockReasons.add(reason);
      this.clearCloseTimer();
      if (this.state === "closing") {
        this.state = "visible";
      }
    } else {
      this.lockReasons.delete(reason);
      // If pointer left the bar while a menu/modal/search lock was held, close cleanly now
      if (
        !this.hasActiveLocks() &&
        !this.pointerInsideBar &&
        !this.pinned &&
        this.state === "visible"
      ) {
        this.scheduleClose();
      }
    }
  }

  hasActiveLocks(): boolean {
    return this.lockReasons.size > 0;
  }

  setPinned(pinned: boolean): void {
    if (pinned && this.siteRule === "disabled") return;
    if (this.pinned === pinned) return;
    this.pinned = pinned;
    this.callbacks.onPinChange?.(pinned);
    if (pinned) {
      if (!this.suppressed) {
        this.forceShow();
      }
    } else {
      this.forceHide();
    }
  }

  togglePin(): boolean {
    if (!this.pinned && this.siteRule === "disabled") return false;
    this.setPinned(!this.pinned);
    return this.pinned;
  }

  forceShow(triggerZone: RevealTriggerZone = "bar"): boolean {
    if (this.siteRule === "disabled" || this.suppressed) return false;
    if (this.callbacks.canShow && !this.callbacks.canShow()) return false;
    this.clearArmTimer();
    this.clearCloseTimer();
    const wasHidden = !this.isVisible();
    this.state = "visible";
    if (wasHidden) {
      this.callbacks.onShow(triggerZone);
    } else if (triggerZone === "extensions-corner") {
      this.callbacks.onCornerHover?.();
    }
    return true;
  }

  forceHide(): void {
    this.clearArmTimer();
    this.clearCloseTimer();
    if (this.pinned && this.siteRule !== "disabled" && !this.suppressed) {
      return;
    }
    const wasVisible = this.isVisible();
    this.state = "hidden";
    this.pointerInsideBar = false;
    if (wasVisible) {
      this.callbacks.onHide();
    }
  }

  toggleVisibility(): void {
    if (this.isVisible()) {
      if (this.pinned) {
        this.pinned = false;
        this.callbacks.onPinChange?.(false);
      }
      this.forceHide();
    } else {
      this.forceShow();
    }
  }

  onPointerMove(sample: PointerSample): void {
    const prevY = this.lastClientY;
    const prevTs = this.lastTimestamp;
    this.lastClientY = sample.clientY;
    this.lastTimestamp = sample.timestamp;

    if (this.suppressed || this.siteRule === "disabled") {
      this.clearArmTimer();
      return;
    }

    if (sample.buttons !== 0) {
      this.clearArmTimer();
      return;
    }

    // Scale trigger zone by inverse zoom so physical trigger band stays consistent
    const effectiveZone = Math.max(1.5, this.settings.triggerZonePx / this.zoom);
    const inZone = sample.clientY >= 0 && sample.clientY <= effectiveZone;
    const cornerWidth = 120 / this.zoom;
    const inTopRightCorner =
      inZone &&
      this.settings.extensionsCornerHover &&
      typeof sample.clientX === "number" &&
      typeof sample.viewportWidth === "number" &&
      sample.viewportWidth > 0 &&
      sample.clientX >= sample.viewportWidth - cornerWidth;

    if (this.state === "visible" || this.state === "closing") {
      if (inZone) {
        this.clearCloseTimer();
        this.state = "visible";
        if (inTopRightCorner) {
          this.callbacks.onCornerHover?.();
        }
      } else if (this.state === "visible" && !this.pinned && !this.hasActiveLocks()) {
        if (sample.clientY > this.effectiveBarBand()) {
          // Self-heal stale pointerInsideBar (e.g. when HTML5 DnD suppressed pointerleave)
          this.pointerInsideBar = false;
          this.scheduleClose();
        }
      }
      return;
    }

    if (!inZone) {
      if (this.state === "arming") {
        this.clearArmTimer();
        this.state = "hidden";
      }
      return;
    }

    const needsModifier =
      this.siteRule === "modifier-only" || this.settings.triggerMode === "modifier-hover";
    if (needsModifier && !hasModifier(sample, this.settings.modifierKey)) {
      this.clearArmTimer();
      this.state = "hidden";
      return;
    }

    if (this.settings.triggerMode === "micro-handle" && !needsModifier) {
      return;
    }

    let fastUpwardSweep = false;
    if (!Number.isNaN(prevY) && sample.timestamp > prevTs) {
      const dt = sample.timestamp - prevTs;
      const vy = (sample.clientY - prevY) / dt;
      if (vy < -0.9) {
        fastUpwardSweep = true;
      }
    }

    const zone: RevealTriggerZone = inTopRightCorner ? "extensions-corner" : "bar";
    if (this.settings.triggerMode === "edge-bump" && !needsModifier) {
      this.forceShow(zone);
      return;
    }

    this.armZone = zone;
    if (this.state !== "arming") {
      this.state = "arming";
      const delay = fastUpwardSweep
        ? Math.max(this.settings.dwellMs + 70, 220)
        : this.settings.dwellMs;
      this.armTimer = this.timers.setTimeout(() => {
        this.armTimer = null;
        if (this.state !== "arming") return;
        if (
          this.suppressed ||
          this.siteRule === "disabled" ||
          (this.callbacks.canShow && !this.callbacks.canShow())
        ) {
          this.state = "hidden";
          return;
        }
        this.state = "visible";
        this.callbacks.onShow(this.armZone);
      }, delay);
    }
  }

  onViewportExitTop(): void {
    if (this.state === "arming") {
      this.clearArmTimer();
      this.state = "hidden";
    } else if (
      this.state === "visible" &&
      !this.pointerInsideBar &&
      !this.pinned &&
      !this.hasActiveLocks()
    ) {
      this.scheduleClose();
    }
  }

  onPageLinkDragNearTop(clientY: number): void {
    if (this.suppressed || this.siteRule === "disabled") return;
    const band = Math.max(12, 20 / this.zoom);
    if (clientY >= 0 && clientY <= band) {
      this.forceShow();
      return;
    }
    if (this.state === "visible" && !this.pinned && !this.hasActiveLocks()) {
      if (clientY > Math.max(this.effectiveBarBand(), band)) {
        this.pointerInsideBar = false;
        this.scheduleClose();
      }
    }
  }

  onBarEnter(): void {
    this.pointerInsideBar = true;
    this.clearCloseTimer();
    if (this.state === "closing") {
      this.state = "visible";
    }
  }

  onBarLeave(): void {
    this.pointerInsideBar = false;
    if (this.pinned || this.hasActiveLocks()) return;
    if (this.state !== "visible") return;
    this.scheduleClose();
  }

  destroy(): void {
    this.clearArmTimer();
    this.clearCloseTimer();
  }

  private effectiveBarBand(): number {
    const dockTop = this.settings.barLayout === "floating" ? this.settings.floatingOffsetYPx : 0;
    const contentH = Math.max(this.settings.iconSizePx, this.settings.fontSizePx + 4);
    const effHeight = Math.max(this.settings.barHeightPx, contentH + 10);
    return (dockTop + effHeight + 22) / this.zoom;
  }

  private scheduleClose(): void {
    this.state = "closing";
    this.clearCloseTimer();
    this.closeTimer = this.timers.setTimeout(() => {
      this.closeTimer = null;
      if (this.state === "closing" && !this.pinned && !this.hasActiveLocks()) {
        this.state = "hidden";
        this.callbacks.onHide();
      }
    }, this.settings.closeDelayMs);
  }

  private clearArmTimer(): void {
    if (this.armTimer !== null) {
      this.timers.clearTimeout(this.armTimer);
      this.armTimer = null;
    }
  }

  private clearCloseTimer(): void {
    if (this.closeTimer !== null) {
      this.timers.clearTimeout(this.closeTimer);
      this.closeTimer = null;
    }
  }
}
