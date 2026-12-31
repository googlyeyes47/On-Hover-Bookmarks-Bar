import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/shared/defaults";
import { HoverIntentController, type PointerSample } from "../../src/shared/intent";

function sample(overrides: Partial<PointerSample> = {}): PointerSample {
  return {
    clientY: 2,
    buttons: 0,
    altKey: false,
    ctrlKey: false,
    shiftKey: false,
    metaKey: false,
    timestamp: 1000,
    ...overrides,
  };
}

describe("HoverIntentController", () => {
  it("reveals after smart-dwell delay and cancels on upward exit to tabs", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const ctrl = new HoverIntentController({ ...DEFAULT_SETTINGS, dwellMs: 180 }, "default", {
      onShow,
      onHide,
    });

    ctrl.onPointerMove(sample({ clientY: 2, timestamp: 100 }));
    expect(ctrl.getState()).toBe("arming");
    expect(onShow).not.toHaveBeenCalled();

    ctrl.onViewportExitTop();
    expect(ctrl.getState()).toBe("hidden");
    vi.advanceTimersByTime(400);
    expect(onShow).not.toHaveBeenCalled();

    ctrl.onPointerMove(sample({ clientY: 2, timestamp: 600 }));
    vi.advanceTimersByTime(179);
    expect(onShow).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(ctrl.getState()).toBe("visible");

    vi.useRealTimers();
  });

  it("suppresses hover during mouse drag and suppresses even pinned bars in fullscreen", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const ctrl = new HoverIntentController(DEFAULT_SETTINGS, "default", { onShow, onHide });

    // Dragging mouse button suppresses reveal
    ctrl.onPointerMove(sample({ clientY: 1, buttons: 1 }));
    vi.advanceTimersByTime(500);
    expect(onShow).not.toHaveBeenCalled();

    // Pin bar open, then enter fullscreen -> MUST hide, then restore on exit
    ctrl.setPinned(true);
    expect(onShow).toHaveBeenCalledTimes(1);
    ctrl.setSuppressed(true);
    expect(onHide).toHaveBeenCalledTimes(1);
    expect(ctrl.isVisible()).toBe(false);

    ctrl.setSuppressed(false);
    expect(onShow).toHaveBeenCalledTimes(2);
    expect(ctrl.isVisible()).toBe(true);

    vi.useRealTimers();
  });

  it("closes cleanly when a menu/modal lock is released after pointer already left the bar", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const ctrl = new HoverIntentController(DEFAULT_SETTINGS, "default", { onShow, onHide });

    ctrl.forceShow();
    ctrl.onBarEnter();
    ctrl.setLock("menu", true);
    ctrl.onBarLeave(); // Pointer leaves while menu is open
    vi.advanceTimersByTime(500);
    expect(onHide).not.toHaveBeenCalled();

    // Releasing menu lock now schedules close because pointer is outside
    ctrl.setLock("menu", false);
    vi.advanceTimersByTime(DEFAULT_SETTINGS.closeDelayMs);
    expect(onHide).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it("scales trigger zone by zoom and unpins when siteRule leaves pinned", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const ctrl = new HoverIntentController(
      { ...DEFAULT_SETTINGS, triggerMode: "edge-bump", triggerZonePx: 4 },
      "default",
      { onShow, onHide },
    );

    // At 200% zoom, effective CSS trigger zone is 4 / 2 = 2px -> y=3 must NOT trigger
    ctrl.setZoom(2);
    ctrl.onPointerMove(sample({ clientY: 3 }));
    expect(onShow).not.toHaveBeenCalled();
    ctrl.onPointerMove(sample({ clientY: 2 }));
    expect(onShow).toHaveBeenCalledTimes(1);

    // Transitioning siteRule pinned -> default must unpin
    ctrl.updateConfig(DEFAULT_SETTINGS, "pinned");
    expect(ctrl.isPinned()).toBe(true);
    ctrl.updateConfig(DEFAULT_SETTINGS, "default");
    expect(ctrl.isPinned()).toBe(false);

    vi.useRealTimers();
  });

  it("supports edge-bump, modifier-hover, drag-link reveal, and double-click pinning", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const onPinChange = vi.fn();

    const edge = new HoverIntentController(
      { ...DEFAULT_SETTINGS, triggerMode: "edge-bump" },
      "default",
      { onShow, onHide, onPinChange },
    );
    edge.onPointerMove(sample({ clientY: 1 }));
    expect(onShow).toHaveBeenCalledTimes(1);

    edge.togglePin();
    expect(edge.isPinned()).toBe(true);
    expect(onPinChange).toHaveBeenCalledWith(true);
    edge.onBarLeave();
    vi.advanceTimersByTime(1000);
    expect(onHide).not.toHaveBeenCalled();

    edge.togglePin();
    expect(edge.isPinned()).toBe(false);
    expect(onHide).toHaveBeenCalledTimes(1);

    const modShow = vi.fn();
    const mod = new HoverIntentController(
      { ...DEFAULT_SETTINGS, triggerMode: "modifier-hover", modifierKey: "alt", dwellMs: 180 },
      "default",
      { onShow: modShow, onHide: vi.fn() },
    );
    mod.onPointerMove(sample({ clientY: 2, altKey: false }));
    vi.advanceTimersByTime(500);
    expect(modShow).not.toHaveBeenCalled();

    mod.onPointerMove(sample({ clientY: 2, altKey: true }));
    vi.advanceTimersByTime(200);
    expect(modShow).toHaveBeenCalledTimes(1);

    const dragShow = vi.fn();
    const dragCtrl = new HoverIntentController(DEFAULT_SETTINGS, "default", {
      onShow: dragShow,
      onHide: vi.fn(),
    });
    dragCtrl.onPageLinkDragNearTop(12);
    expect(dragShow).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it("never wedges state when canShow returns false and rejects pinning on disabled sites", () => {
    vi.useFakeTimers();
    let modalOpen = true;
    const onShow = vi.fn();
    const onHide = vi.fn();
    const ctrl = new HoverIntentController({ ...DEFAULT_SETTINGS, dwellMs: 180 }, "default", {
      onShow,
      onHide,
      canShow: () => !modalOpen,
    });

    // While host modal is open, hover dwell must not wedge state into "visible"
    ctrl.onPointerMove(sample({ clientY: 2, timestamp: 100 }));
    vi.advanceTimersByTime(300);
    expect(onShow).not.toHaveBeenCalled();
    expect(ctrl.getState()).toBe("hidden");
    expect(ctrl.forceShow()).toBe(false);
    expect(ctrl.getState()).toBe("hidden");

    // Once host modal closes, hovering reveals normally!
    modalOpen = false;
    ctrl.onPointerMove(sample({ clientY: 2, timestamp: 500 }));
    vi.advanceTimersByTime(300);
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(ctrl.getState()).toBe("visible");

    // Disabled site must reject setPinned(true) and togglePin()
    const disabledCtrl = new HoverIntentController(DEFAULT_SETTINGS, "disabled", {
      onShow: vi.fn(),
      onHide: vi.fn(),
    });
    disabledCtrl.setPinned(true);
    expect(disabledCtrl.isPinned()).toBe(false);
    expect(disabledCtrl.isVisible()).toBe(false);
    disabledCtrl.togglePin();
    expect(disabledCtrl.isPinned()).toBe(false);

    vi.useRealTimers();
  });

  it("auto-closes floating pill when pointer drops below top band without entering bar", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const ctrl = new HoverIntentController(
      { ...DEFAULT_SETTINGS, barLayout: "floating", triggerMode: "edge-bump" },
      "default",
      { onShow, onHide },
    );

    ctrl.onPointerMove(sample({ clientY: 2, timestamp: 100 }));
    expect(ctrl.getState()).toBe("visible");

    // Moving horizontally within the top bar band toward the centered pill stays open
    ctrl.onPointerMove(sample({ clientY: 20, timestamp: 150 }));
    expect(ctrl.getState()).toBe("visible");

    // Dropping straight down into page content without entering the pill schedules close
    ctrl.onPointerMove(sample({ clientY: 160, timestamp: 200 }));
    expect(ctrl.getState()).toBe("closing");
    vi.advanceTimersByTime(DEFAULT_SETTINGS.closeDelayMs);
    expect(onHide).toHaveBeenCalledTimes(1);
    expect(ctrl.getState()).toBe("hidden");

    // Re-open on left/right corner, then exit straight upward to browser tabs -> must schedule close
    ctrl.onPointerMove(sample({ clientY: 2, timestamp: 500 }));
    expect(ctrl.getState()).toBe("visible");
    ctrl.onViewportExitTop();
    expect(ctrl.getState()).toBe("closing");
    vi.advanceTimersByTime(DEFAULT_SETTINGS.closeDelayMs);
    expect(onHide).toHaveBeenCalledTimes(2);
    expect(ctrl.getState()).toBe("hidden");

    vi.useRealTimers();
  });

  it("triggers extensions-corner reveal zone only when extensionsCornerHover is enabled and pointer rests in top-right 120px", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onCornerHover = vi.fn();
    const ctrl = new HoverIntentController(
      { ...DEFAULT_SETTINGS, extensionsCornerHover: true, dwellMs: 180 },
      "default",
      { onShow, onHide: vi.fn(), onCornerHover },
    );

    // Top-center dwell triggers standard "bar" zone
    ctrl.onPointerMove(sample({ clientY: 2, clientX: 640, viewportWidth: 1280, timestamp: 100 }));
    vi.advanceTimersByTime(200);
    expect(onShow).toHaveBeenCalledWith("bar");

    // Sliding into top-right corner while visible triggers onCornerHover
    ctrl.onPointerMove(sample({ clientY: 2, clientX: 1220, viewportWidth: 1280, timestamp: 300 }));
    expect(onCornerHover).toHaveBeenCalledTimes(1);

    // Hide and dwell directly in top-right 120px corner -> triggers "extensions-corner"
    ctrl.forceHide();
    ctrl.onPointerMove(sample({ clientY: 2, clientX: 1210, viewportWidth: 1280, timestamp: 500 }));
    vi.advanceTimersByTime(200);
    expect(onShow).toHaveBeenLastCalledWith("extensions-corner");

    // When disabled (default), top-right corner behaves as normal "bar"
    ctrl.updateConfig(
      { ...DEFAULT_SETTINGS, extensionsCornerHover: false, dwellMs: 180 },
      "default",
    );
    ctrl.forceHide();
    ctrl.onPointerMove(sample({ clientY: 2, clientX: 1210, viewportWidth: 1280, timestamp: 900 }));
    vi.advanceTimersByTime(200);
    expect(onShow).toHaveBeenLastCalledWith("bar");

    vi.useRealTimers();
  });

  it("accounts for floatingOffsetYPx and fontSizePx in effectiveBarBand so hovering an elevated floating bar does not close prematurely", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const ctrl = new HoverIntentController(
      {
        ...DEFAULT_SETTINGS,
        barLayout: "floating",
        floatingOffsetYPx: 24,
        barHeightPx: 24,
        iconSizePx: 12,
        fontSizePx: 18,
      },
      "default",
      { onShow, onHide },
    );

    ctrl.forceShow();
    ctrl.onBarEnter();

    // Lower edge of bar sits at dockTop (24) + effHeight (32) = 56px; band extends to 56 + 22 = 78px.
    ctrl.onPointerMove(sample({ clientY: 56, timestamp: 100 }));
    vi.advanceTimersByTime(DEFAULT_SETTINGS.closeDelayMs + 50);
    expect(onHide).not.toHaveBeenCalled();

    // Dragging a link inside the lower bar area also keeps bar open
    ctrl.onPageLinkDragNearTop(56);
    vi.advanceTimersByTime(DEFAULT_SETTINGS.closeDelayMs + 50);
    expect(onHide).not.toHaveBeenCalled();

    // Moving clearly below effectiveBarBand (78px) schedules close cleanly
    ctrl.onPointerMove(sample({ clientY: 90, timestamp: 500 }));
    vi.advanceTimersByTime(DEFAULT_SETTINGS.closeDelayMs + 50);
    expect(onHide).toHaveBeenCalledTimes(1);

    vi.useRealTimers();
  });

  it("reveals immediately (0ms) by default when pointer enters default 14px top trigger zone", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    expect(DEFAULT_SETTINGS.dwellMs).toBe(0);
    expect(DEFAULT_SETTINGS.triggerZonePx).toBe(14);

    const ctrl = new HoverIntentController(DEFAULT_SETTINGS, "default", { onShow, onHide });

    // Just outside default 14px trigger zone must NOT reveal
    ctrl.onPointerMove(sample({ clientY: 15, timestamp: 100 }));
    expect(ctrl.getState()).toBe("hidden");
    expect(onShow).not.toHaveBeenCalled();

    // At clientY === 14 (inclusive boundary) reveals synchronously with zero timer wait
    ctrl.onPointerMove(sample({ clientY: 14, timestamp: 120 }));
    expect(ctrl.getState()).toBe("visible");
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(onShow).toHaveBeenCalledWith("bar");

    vi.useRealTimers();
  });

  it("honors custom dwellMs (0.01s = 10ms and 2.00s = 2000ms) with exact timer precision", () => {
    vi.useFakeTimers();

    // 0.01s (10ms) precision dwell
    const onShow10 = vi.fn();
    const ctrl10 = new HoverIntentController({ ...DEFAULT_SETTINGS, dwellMs: 10 }, "default", {
      onShow: onShow10,
      onHide: vi.fn(),
    });
    ctrl10.onPointerMove(sample({ clientY: 10, timestamp: 100 }));
    expect(ctrl10.getState()).toBe("arming");
    vi.advanceTimersByTime(9);
    expect(onShow10).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onShow10).toHaveBeenCalledTimes(1);
    expect(ctrl10.getState()).toBe("visible");

    // 2.00s (2000ms) upper-bound dwell
    const onShow2000 = vi.fn();
    const ctrl2000 = new HoverIntentController({ ...DEFAULT_SETTINGS, dwellMs: 2000 }, "default", {
      onShow: onShow2000,
      onHide: vi.fn(),
    });
    ctrl2000.onPointerMove(sample({ clientY: 10, timestamp: 200 }));
    expect(ctrl2000.getState()).toBe("arming");
    vi.advanceTimersByTime(1999);
    expect(onShow2000).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onShow2000).toHaveBeenCalledTimes(1);
    expect(ctrl2000.getState()).toBe("visible");

    vi.useRealTimers();
  });

  it("keeps toggleByCommand() open across pointer moves and top exits until bar enter or second toggle", () => {
    vi.useFakeTimers();
    const onShow = vi.fn();
    const onHide = vi.fn();
    const ctrl = new HoverIntentController(DEFAULT_SETTINGS, "default", { onShow, onHide });

    // First toggleByCommand() opens with commandOpen === true
    expect(ctrl.toggleByCommand()).toBe(true);
    expect(ctrl.isVisible()).toBe(true);
    expect(ctrl.isCommandOpen()).toBe(true);
    expect(onShow).toHaveBeenCalledTimes(1);

    // Moving mouse well below the bar or exiting viewport top must NOT auto-close while commandOpen
    ctrl.onPointerMove(sample({ clientY: 400, timestamp: 100 }));
    vi.advanceTimersByTime(DEFAULT_SETTINGS.closeDelayMs + 200);
    expect(ctrl.isVisible()).toBe(true);
    expect(ctrl.isCommandOpen()).toBe(true);
    expect(onHide).not.toHaveBeenCalled();

    ctrl.onViewportExitTop();
    vi.advanceTimersByTime(DEFAULT_SETTINGS.closeDelayMs + 200);
    expect(ctrl.isVisible()).toBe(true);
    expect(ctrl.isCommandOpen()).toBe(true);
    expect(onHide).not.toHaveBeenCalled();

    // Entering the bar hands control back to normal hover lifecycle (clears commandOpen)
    ctrl.onBarEnter();
    expect(ctrl.isCommandOpen()).toBe(false);
    expect(ctrl.isVisible()).toBe(true);

    // Second toggleByCommand() hides cleanly
    expect(ctrl.toggleByCommand()).toBe(false);
    expect(ctrl.isVisible()).toBe(false);
    expect(ctrl.isCommandOpen()).toBe(false);
    expect(onHide).toHaveBeenCalledTimes(1);

    // Also verify hiding directly from commandOpen state via second toggleByCommand()
    expect(ctrl.toggleByCommand()).toBe(true);
    expect(ctrl.isCommandOpen()).toBe(true);
    expect(ctrl.toggleByCommand()).toBe(false);
    expect(ctrl.isVisible()).toBe(false);
    expect(ctrl.isCommandOpen()).toBe(false);
    expect(onHide).toHaveBeenCalledTimes(2);

    vi.useRealTimers();
  });
});
