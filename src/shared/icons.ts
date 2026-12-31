import { folderIconShapes, svgIcon } from "./dom";
import type {
  ExtensionProfileIcon,
  FolderIconStyle,
  Settings,
  ThemeEffectPrimitive,
} from "./types";

/**
 * Shared Trusted-Types-safe inline SVG icon builders used across Settings,
 * Popup, and Welcome pages. Built strictly via document.createElementNS.
 */

export function makeBrandSvg(size = 16, className = "brand-mark"): SVGSVGElement {
  return svgIcon(
    [
      { tag: "rect", attrs: { x: "3", y: "4", width: "18", height: "5", rx: "2" } },
      { tag: "path", attrs: { d: "M6 14h12" } },
      { tag: "path", attrs: { d: "M9 18h6" } },
    ],
    size,
    "0 0 24 24",
    className,
  );
}

export function makeSlidersSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "4", y1: "6", x2: "20", y2: "6" } },
      { tag: "line", attrs: { x1: "4", y1: "12", x2: "20", y2: "12" } },
      { tag: "line", attrs: { x1: "4", y1: "18", x2: "20", y2: "18" } },
      { tag: "circle", attrs: { cx: "9", cy: "6", r: "2", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "15", cy: "12", r: "2", fill: "currentColor" } },
      { tag: "circle", attrs: { cx: "11", cy: "18", r: "2", fill: "currentColor" } },
    ],
    size,
  );
}

export function makeInfoSvg(size = 16, className = "info-banner-icon"): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
      { tag: "line", attrs: { x1: "12", y1: "16", x2: "12", y2: "12" } },
      { tag: "line", attrs: { x1: "12", y1: "8", x2: "12.01", y2: "8" } },
    ],
    size,
    "0 0 24 24",
    className,
  );
}

export function makeFolderSvg(
  size = 15,
  style: FolderIconStyle = "chrome",
  className?: string,
): SVGSVGElement {
  return svgIcon(folderIconShapes(style), size, "0 0 24 24", className);
}

export function makeChevronDownSvg(size = 14): SVGSVGElement {
  return svgIcon([{ tag: "polyline", attrs: { points: "6 9 12 15 18 9" } }], size);
}

export function makeMotionCurveSvg(style: Settings["motionStyle"]): SVGSVGElement {
  const path =
    style === "spring"
      ? "M 8 30 C 20 30, 26 4, 46 6 C 58 7, 64 10, 76 10"
      : style === "smooth"
        ? "M 8 30 C 26 30, 42 10, 76 10"
        : style === "crisp"
          ? "M 8 30 C 16 14, 24 10, 76 10"
          : "M 8 30 L 42 30 L 42 10 L 76 10";
  return svgIcon(
    [
      {
        tag: "line",
        attrs: {
          x1: "8",
          y1: "30",
          x2: "76",
          y2: "30",
          stroke: "currentColor",
          "stroke-opacity": "0.18",
          "stroke-width": "1",
        },
      },
      {
        tag: "line",
        attrs: {
          x1: "8",
          y1: "10",
          x2: "76",
          y2: "10",
          stroke: "currentColor",
          "stroke-opacity": "0.18",
          "stroke-width": "1",
          "stroke-dasharray": "2 3",
        },
      },
      {
        attrs: {
          d: path,
          fill: "none",
          stroke: "currentColor",
          "stroke-width": "2.2",
        },
      },
    ],
    84,
    "0 0 84 36",
    "motion-curve-svg",
  );
}

export function makeBookmarkSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
        },
      },
    ],
    size,
  );
}

export function makeSearchSvg(size = 14, className?: string): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "11", cy: "11", r: "7" } },
      { tag: "line", attrs: { x1: "20", y1: "20", x2: "16.65", y2: "16.65" } },
    ],
    size,
    "0 0 24 24",
    className,
  );
}

export function makePlusSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "12", y1: "5", x2: "12", y2: "19" } },
      { tag: "line", attrs: { x1: "5", y1: "12", x2: "19", y2: "12" } },
    ],
    size,
  );
}

export function makePinOutlineSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z",
        },
      },
    ],
    size,
  );
}

export function makePinFilledSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        attrs: {
          d: "M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z",
          fill: "currentColor",
        },
      },
    ],
    size,
  );
}

export function makeSettingsSvg(size = 14): SVGSVGElement {
  return svgIcon(
    [
      { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
      {
        attrs: {
          d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l-.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
        },
      },
    ],
    size,
  );
}

export function makePuzzleSvg(size = 14, filled = false): SVGSVGElement {
  if (filled) {
    return svgIcon(
      [
        {
          attrs: {
            d: "M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.404 2.404 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02Z",
            fill: "currentColor",
            "fill-opacity": "0.12",
          },
        },
      ],
      size,
    );
  }
  return svgIcon(
    [
      {
        attrs: {
          d: "M9 6a2 2 0 1 1 4 0h4a1 1 0 0 1 1 1v4a2 2 0 1 1 0 4v4a1 1 0 0 1-1 1h-4a2 2 0 1 0-4 0H5a1 1 0 0 1-1-1v-4a2 2 0 1 0 0-4V7a1 1 0 0 1 1-1h4Z",
        },
      },
    ],
    size,
  );
}

export function makeCheckSvg(size = 12): SVGSVGElement {
  return svgIcon([{ tag: "polyline", attrs: { points: "20 6 9 17 4 12" } }], size);
}

export function makeStarSvg(filled: boolean, size = 14): SVGSVGElement {
  return svgIcon(
    [
      {
        tag: "polygon",
        attrs: {
          points:
            "12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2",
          fill: filled ? "currentColor" : "none",
        },
      },
    ],
    size,
  );
}

export function makeArrowUpSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "12", y1: "19", x2: "12", y2: "5" } },
      { tag: "polyline", attrs: { points: "5 12 12 5 19 12" } },
    ],
    size,
  );
}

export function makeArrowDownSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "12", y1: "5", x2: "12", y2: "19" } },
      { tag: "polyline", attrs: { points: "19 12 12 19 5 12" } },
    ],
    size,
  );
}

export function makeCloseSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      { tag: "line", attrs: { x1: "18", y1: "6", x2: "6", y2: "18" } },
      { tag: "line", attrs: { x1: "6", y1: "6", x2: "18", y2: "18" } },
    ],
    size,
  );
}

export function makeExternalLinkSvg(size = 12): SVGSVGElement {
  return svgIcon(
    [
      { attrs: { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" } },
      { tag: "polyline", attrs: { points: "15 3 21 3 21 9" } },
      { tag: "line", attrs: { x1: "10", y1: "14", x2: "21", y2: "3" } },
    ],
    size,
  );
}

export function makeRefreshSvg(size = 13): SVGSVGElement {
  return svgIcon(
    [
      { tag: "polyline", attrs: { points: "23 4 23 10 17 10" } },
      { tag: "polyline", attrs: { points: "1 20 1 14 7 14" } },
      {
        attrs: {
          d: "M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15",
        },
      },
    ],
    size,
  );
}

export function makeCopySvg(size = 13): SVGSVGElement {
  return svgIcon(
    [
      { tag: "rect", attrs: { x: "9", y: "9", width: "13", height: "13", rx: "2" } },
      { attrs: { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" } },
    ],
    size,
  );
}

export function makeProfileIconSvg(icon: ExtensionProfileIcon, size = 14): SVGSVGElement {
  switch (icon) {
    case "code":
      return svgIcon(
        [
          { tag: "polyline", attrs: { points: "16 18 22 12 16 6" } },
          { tag: "polyline", attrs: { points: "8 6 2 12 8 18" } },
        ],
        size,
      );
    case "briefcase":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "2", y: "7", width: "20", height: "14", rx: "2" } },
          { attrs: { d: "M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" } },
        ],
        size,
      );
    case "shield":
      return svgIcon([{ attrs: { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" } }], size);
    case "sparkles":
      return svgIcon(
        [
          { attrs: { d: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" } },
          { attrs: { d: "M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" } },
        ],
        size,
      );
    case "book":
      return svgIcon(
        [
          { attrs: { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" } },
          { attrs: { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" } },
        ],
        size,
      );
    case "palette":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
          { tag: "circle", attrs: { cx: "9", cy: "10", r: "1" } },
          { tag: "circle", attrs: { cx: "15", cy: "10", r: "1" } },
          { tag: "circle", attrs: { cx: "12", cy: "15", r: "1" } },
        ],
        size,
      );
    case "zap":
      return svgIcon([{ attrs: { d: "M13 2L3 14h9l-1 8 10-12h-9l1-8z" } }], size);
    case "gamepad":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "2", y: "6", width: "20", height: "12", rx: "4" } },
          { tag: "line", attrs: { x1: "6", y1: "12", x2: "10", y2: "12" } },
          { tag: "line", attrs: { x1: "8", y1: "10", x2: "8", y2: "14" } },
          { tag: "circle", attrs: { cx: "16", cy: "11", r: "1", fill: "currentColor" } },
          { tag: "circle", attrs: { cx: "18", cy: "13", r: "1", fill: "currentColor" } },
        ],
        size,
      );
    case "globe":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
          { tag: "line", attrs: { x1: "3", y1: "12", x2: "21", y2: "12" } },
          { attrs: { d: "M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" } },
        ],
        size,
      );
    case "wrench":
      return svgIcon(
        [
          {
            attrs: {
              d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z",
            },
          },
        ],
        size,
      );
    case "focus":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "8" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
        ],
        size,
      );
    default:
      return svgIcon(
        [
          { tag: "polygon", attrs: { points: "12 2 2 7 12 12 22 7 12 2" } },
          { tag: "polyline", attrs: { points: "2 17 12 22 22 17" } },
          { tag: "polyline", attrs: { points: "2 12 12 17 22 12" } },
        ],
        size,
      );
  }
}

export function makeThemeEffectIconSvg(primitive: ThemeEffectPrimitive, size = 16): SVGSVGElement {
  switch (primitive) {
    case "snowflakes":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 2v20M4.93 6.5l14.14 11M19.07 6.5L4.93 17.5M12 5.5l-2-2M12 5.5l2-2M12 18.5l-2 2M12 18.5l2 2",
            },
          },
        ],
        size,
      );
    case "frost":
      return svgIcon(
        [
          {
            attrs: {
              d: "M3 3h10M3 3v10M3 3l12 12M7 7l5-1M7 7l-1 5M12 12l4-1M12 12l-1 4",
            },
          },
        ],
        size,
      );
    case "aurora":
      return svgIcon(
        [
          { attrs: { d: "M3 16c3-7 6-10 9-5s6 2 9-5" } },
          { attrs: { d: "M4 20c3-5 6-7 8-3s6 1 8-4" } },
        ],
        size,
      );
    case "icicles":
      return svgIcon(
        [{ attrs: { d: "M2 4h20M5 4l2 10 2-10M11 4l2.5 14L16 4M18 4l1.5 8L21 4" } }],
        size,
      );
    case "snowdrift":
      return svgIcon(
        [
          { attrs: { d: "M2 17c3-4 7-4 10-1s7 3 10-1" } },
          { attrs: { d: "M4 20h16" } },
          { tag: "circle", attrs: { cx: "7", cy: "9", r: "1" } },
          { tag: "circle", attrs: { cx: "15", cy: "7", r: "1" } },
        ],
        size,
      );
    case "petals":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 3c4 3.5 5.5 8 3.5 13-1 2.4-2.5 3.5-3.5 2-1 1.5-2.5.4-3.5-2C6.5 11 8 6.5 12 3z",
            },
          },
          { attrs: { d: "M12 7v9" } },
        ],
        size,
      );
    case "dew":
    case "rain-droplets":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 2.8C15.5 8 18 11.4 18 14.5a6 6 0 0 1-12 0c0-3.1 2.5-6.5 6-11.7z",
            },
          },
          { attrs: { d: "M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" } },
        ],
        size,
      );
    case "sunbeams":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "6", cy: "6", r: "2.5" } },
          { attrs: { d: "M11 5l9 4M10 10l9 8M5 11l4 9" } },
        ],
        size,
      );
    case "pollen":
    case "fireflies":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "7", cy: "9", r: "2.2" } },
          { tag: "circle", attrs: { cx: "16.5", cy: "7.5", r: "1.6" } },
          { tag: "circle", attrs: { cx: "14", cy: "16", r: "2.4" } },
          { tag: "circle", attrs: { cx: "6.5", cy: "17.5", r: "1.2" } },
        ],
        size,
      );
    case "breeze":
      return svgIcon(
        [
          { attrs: { d: "M3 9h12.5a2.5 2.5 0 1 0-2.5-2.5" } },
          { attrs: { d: "M3 14h15a2.5 2.5 0 1 1-2.5 2.5" } },
          { attrs: { d: "M5 18h6" } },
        ],
        size,
      );
    case "caustics":
      return svgIcon(
        [
          { attrs: { d: "M3 9c2.5-2.5 5.5-2.5 8 0s5.5 2.5 10 0" } },
          { attrs: { d: "M3 15c2.5-2.5 5.5-2.5 8 0s5.5 2.5 10 0" } },
        ],
        size,
      );
    case "shimmer":
      return svgIcon(
        [
          { attrs: { d: "M12 3v3M12 18v3M4.9 6.9l2.1 2.1M17 15l2.1 2.1M3 12h3M18 12h3" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
        ],
        size,
      );
    case "leaves":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 2.5l2 5.2 4.8-1.2-2.8 4.4 4 2.2-4.6 1.6 1 3.3-3.6-1.4V21h-1.6v-4.4L7.6 18l1-3.3L4 13.1l4-2.2-2.8-4.4 4.8 1.2z",
            },
          },
        ],
        size,
      );
    case "embers":
      return svgIcon(
        [
          {
            attrs: {
              d: "M12 3c2.8 3.6 5 6.4 5 10a5 5 0 0 1-10 0c0-2.3 1.1-4.3 2.5-6.2.4 1.6 1.3 2.4 2.5 2.4.4-2 .2-4.1 0-6.2z",
            },
          },
        ],
        size,
      );
    case "bokeh":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "9", cy: "10", r: "4.5" } },
          { tag: "circle", attrs: { cx: "15.5", cy: "14.5", r: "3.5" } },
          { tag: "circle", attrs: { cx: "16.5", cy: "7", r: "1.8" } },
        ],
        size,
      );
    case "metal-sheen":
      return svgIcon(
        [{ attrs: { d: "M3 7h18M3 12h18M3 17h18" } }, { attrs: { d: "M8 4l5 16M14 4l3 10" } }],
        size,
      );
    case "chamfer":
      return svgIcon(
        [{ attrs: { d: "M3 7l3-3h12l3 3v10l-3 3H6l-3-3z" } }, { attrs: { d: "M6 7h12" } }],
        size,
      );
    case "sparks":
      return svgIcon(
        [
          { attrs: { d: "M12 3l1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4z" } },
          { attrs: { d: "M18.5 16l.6 2 2 .6-2 .6-.6 2-.6-2-2-.6 2-.6z" } },
        ],
        size,
      );
    case "vignette":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "3", y: "5", width: "18", height: "14", rx: "3" } },
          { tag: "rect", attrs: { x: "6.5", y: "8.5", width: "11", height: "7", rx: "3.5" } },
        ],
        size,
      );
    case "starfield":
      return svgIcon(
        [
          { attrs: { d: "M9 4l1 3.2L13.2 8 10 9l-1 3.2L8 9 4.8 8 8 7.2z" } },
          { tag: "circle", attrs: { cx: "17.5", cy: "6.5", r: "1.2" } },
          { tag: "circle", attrs: { cx: "16", cy: "16.5", r: "1.5" } },
          { tag: "circle", attrs: { cx: "7", cy: "17", r: "1" } },
        ],
        size,
      );
    case "edge-halo":
      return svgIcon(
        [{ attrs: { d: "M3 6h18" } }, { attrs: { d: "M5 10h14" } }, { attrs: { d: "M8 14h8" } }],
        size,
      );
    case "nebula":
      return svgIcon(
        [
          { attrs: { d: "M5 15a4 4 0 0 1 1-7.8 5 5 0 0 1 9.6-1.2A3.8 3.8 0 0 1 19 13.5" } },
          { attrs: { d: "M6 18c3-2 9-2 12 0" } },
        ],
        size,
      );
    case "meteors":
      return svgIcon(
        [
          { attrs: { d: "M4 6l12 8M8 4l11 7M5 13l8 5" } },
          { tag: "circle", attrs: { cx: "18", cy: "15", r: "1.6" } },
        ],
        size,
      );
    case "micro-grid":
      return svgIcon([{ attrs: { d: "M4 8h16M4 16h16M8 4v16M16 4v16" } }], size);
    case "kintsugi":
      return svgIcon(
        [{ attrs: { d: "M2 15l5-4 4 3 5-7 6 4" } }, { attrs: { d: "M11 14l2 5M16 7l1-4" } }],
        size,
      );
    case "goldleaf":
      return svgIcon(
        [
          {
            attrs: {
              d: "M8 4l3 3-3 3-3-3zM16 7l2.5 2.5L16 12l-2.5-2.5zM11 14l2.5 2.5L11 19l-2.5-2.5z",
            },
          },
        ],
        size,
      );
    case "ripples":
      return svgIcon(
        [
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "2.5" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "6" } },
          { tag: "circle", attrs: { cx: "12", cy: "12", r: "9.5" } },
        ],
        size,
      );
    case "rain-streaks":
      return svgIcon(
        [{ attrs: { d: "M7 4l-3 8M13 4l-3 9M19 5l-3 8M9 14l-2 6M15 15l-2 5" } }],
        size,
      );
    case "lightning":
      return svgIcon([{ attrs: { d: "M13 2L5.5 13H12l-1 9 7.5-11H12z" } }], size);
    case "clouds":
      return svgIcon(
        [
          {
            attrs: {
              d: "M7 18h10.5a3.5 3.5 0 0 0 .5-6.95A5 5 0 0 0 8.3 9.2 3.8 3.8 0 0 0 7 18z",
            },
          },
        ],
        size,
      );
    case "sparkles":
      return svgIcon(
        [
          { attrs: { d: "M12 2.5L13.8 8.7 20 10.5l-6.2 1.8L12 18.5l-1.8-6.2L4 10.5l6.2-1.8z" } },
          { attrs: { d: "M18.5 3.5v3M17 5h3" } },
        ],
        size,
      );
    case "crackle":
      return svgIcon([{ attrs: { d: "M4 3l5 7-3 5 4 6M15 3l-2 6 5 4-2 8M9 10l4-1" } }], size);
    case "parchment":
      return svgIcon(
        [
          { tag: "rect", attrs: { x: "4", y: "3", width: "16", height: "18", rx: "2" } },
          { attrs: { d: "M8 8h8M8 12h8M8 16h5" } },
        ],
        size,
      );
    case "mist":
      return svgIcon([{ attrs: { d: "M3 9h14M6 13h15M4 17h12" } }], size);
  }
}
