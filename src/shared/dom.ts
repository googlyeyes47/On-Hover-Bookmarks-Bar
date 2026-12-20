import { firstGrapheme } from "./defaults";

/**
 * Zero-innerHTML, 100% Trusted-Types-safe DOM & SVG construction utilities.
 * Never uses innerHTML, outerHTML, or insertAdjacentHTML anywhere.
 */

const SVG_NS = "http://www.w3.org/2000/svg";

export interface ElOptions {
  className?: string;
  id?: string;
  text?: string;
  title?: string;
  type?: string;
  attrs?: Record<string, string>;
  dataset?: Record<string, string>;
  on?: Partial<Record<keyof HTMLElementEventMap, (ev: Event) => void>>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  opts?: ElOptions,
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (opts) {
    if (opts.className) node.className = opts.className;
    if (opts.id) node.id = opts.id;
    if (opts.text !== undefined) node.textContent = opts.text;
    if (opts.title !== undefined) node.title = opts.title;
    if (opts.type && "type" in node) {
      (node as HTMLButtonElement | HTMLInputElement).type = opts.type;
    }
    if (opts.attrs) {
      for (const [k, v] of Object.entries(opts.attrs)) {
        node.setAttribute(k, v);
      }
    }
    if (opts.dataset) {
      for (const [k, v] of Object.entries(opts.dataset)) {
        node.dataset[k] = v;
      }
    }
    if (opts.on) {
      for (const [eventName, handler] of Object.entries(opts.on)) {
        if (handler) {
          node.addEventListener(eventName, handler);
        }
      }
    }
  }
  for (const child of children) {
    if (!child) continue;
    if (typeof child === "string") {
      node.appendChild(document.createTextNode(child));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

export interface SvgPathSpec {
  tag?: "path" | "circle" | "rect" | "line" | "polyline" | "polygon";
  attrs: Record<string, string>;
}

export function svgIcon(
  shapes: SvgPathSpec[],
  size = 16,
  viewBox = "0 0 24 24",
  className?: string,
): SVGSVGElement {
  const root = document.createElementNS(SVG_NS, "svg");
  root.setAttribute("width", String(size));
  root.setAttribute("height", String(size));
  root.setAttribute("viewBox", viewBox);
  root.setAttribute("fill", "none");
  root.setAttribute("stroke", "currentColor");
  root.setAttribute("stroke-width", "1.9");
  root.setAttribute("stroke-linecap", "round");
  root.setAttribute("stroke-linejoin", "round");
  root.setAttribute("aria-hidden", "true");
  if (className) root.setAttribute("class", className);

  for (const shape of shapes) {
    const child = document.createElementNS(SVG_NS, shape.tag ?? "path");
    for (const [k, v] of Object.entries(shape.attrs)) {
      child.setAttribute(k, v);
    }
    root.appendChild(child);
  }
  return root;
}

function srgbToLinear(c: number): number {
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * Exact WCAG 2.1 contrast ratio of white (#ffffff) over hsl(h, s%, l%).
 */
export function whiteContrastOnHsl(hueDeg: number, satPct: number, lightPct: number): number {
  const h = ((hueDeg % 360) + 360) % 360;
  const s = satPct / 100;
  const l = lightPct / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const lum =
    0.2126 * srgbToLinear(r + m) + 0.7152 * srgbToLinear(g + m) + 0.0722 * srgbToLinear(b + m);
  return 1.05 / (lum + 0.05);
}

/**
 * Compute an HSL lightness for `hue` mathematically guaranteed to achieve >= 4.7:1 contrast with white.
 */
export function accessibleMonogramLightness(hue: number, satPct = 64): number {
  let l = 44;
  while (l > 20 && whiteContrastOnHsl(hue, satPct, l) < 4.7) {
    l -= 2;
  }
  return l;
}

/**
 * Mathematically guaranteed WCAG AA (>= 4.7:1 across ALL 360 hues) SVG monogram badge.
 */
export function createMonogramIcon(letter: string, hue: number, size = 16): SVGSVGElement {
  const safeHue = ((Math.round(hue) % 360) + 360) % 360;
  const lightness = accessibleMonogramLightness(safeHue, 64);

  const root = document.createElementNS(SVG_NS, "svg");
  root.setAttribute("width", String(size));
  root.setAttribute("height", String(size));
  root.setAttribute("viewBox", "0 0 16 16");
  root.setAttribute("aria-hidden", "true");

  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", "0.5");
  bg.setAttribute("y", "0.5");
  bg.setAttribute("width", "15");
  bg.setAttribute("height", "15");
  bg.setAttribute("rx", "3.5");
  bg.setAttribute("fill", `hsl(${safeHue}, 64%, ${lightness}%)`);
  root.appendChild(bg);

  const label = document.createElementNS(SVG_NS, "text");
  label.setAttribute("x", "8");
  label.setAttribute("y", "11.5");
  label.setAttribute("text-anchor", "middle");
  label.setAttribute("fill", "#ffffff");
  label.setAttribute("font-size", "9.5");
  label.setAttribute("font-weight", "700");
  label.setAttribute("font-family", "system-ui, -apple-system, sans-serif");
  label.textContent = firstGrapheme(letter);
  root.appendChild(label);

  return root;
}

export function clearNode(node: Element | DocumentFragment): void {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function isActiveElementInShadow(target: Element): boolean {
  const root = target.getRootNode();
  if (root instanceof ShadowRoot || root instanceof Document) {
    return root.activeElement === target;
  }
  return document.activeElement === target;
}
