/**
 * Rewrite what design tools put into an SVG (CSS, editor metadata) into the plain
 * attributes the sanitizer accepts. Anything this cannot express exactly is left
 * for the sanitizer to refuse, and the icon is then converted to a PNG instead.
 */

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const XLINK_NAMESPACE = "http://www.w3.org/1999/xlink";
const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";

/** Attributes that do not change how an icon looks. */
const NOISE_ATTRIBUTE =
  /^(?:class|role|focusable|tabindex|lang|overflow|baseprofile|enable-background|stroke-miterlimit|(?:shape|text|color|image)-rendering|color-interpolation(?:-filters)?|text-anchor|(?:data|aria|font)-.*)$/i;
/** CSS properties that are safe to forget. */
const NOISE_PROPERTY =
  /^(?:-.+|enable-background|overflow|stroke-miterlimit|(?:shape|text|color|image)-rendering|color-interpolation(?:-filters)?|(?:font|text)(?:-.+)?|line-height|letter-spacing|word-spacing|writing-mode|direction)$/;
/** Properties that only matter when set to something other than their default. */
const DEFAULT_ONLY: Record<string, RegExp> = {
  filter: /^none$/,
  isolation: /^(?:auto|isolate)$/,
  marker: /^none$/,
  "mix-blend-mode": /^normal$/,
  "paint-order": /^normal$/,
  "vector-effect": /^none$/,
};
const SELECTOR = /^([a-zA-Z][\w-]*|\*)?((?:[.#][\w-]+)*)$/;

export type Declaration = { property: string; value: string };
export type StyleRule = { selector: string; specificity: number; declarations: Declaration[] };

export function parseDeclarations(source: string): Declaration[] | undefined {
  const declarations: Declaration[] = [];
  for (const part of source.split(";")) {
    if (!part.trim()) continue;
    const colon = part.indexOf(":");
    if (colon < 1) return undefined;
    const property = part.slice(0, colon).trim().toLowerCase();
    const value = part
      .slice(colon + 1)
      .trim()
      .replace(/url\(\s*(["'])(#[^"']+)\1\s*\)/g, "url($2)");
    if (!value || /!important|var\(|calc\(/i.test(value)) return undefined;
    declarations.push({ property, value });
  }
  return declarations;
}

/** Only tag, class and id selectors; returns undefined for anything cleverer. */
export function parseStyleSheet(source: string): StyleRule[] | undefined {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  if (css.includes("@")) return undefined;
  const rules: StyleRule[] = [];
  const block = /([^{}]+)\{([^{}]*)\}/g;
  if (css.replace(block, "").trim()) return undefined;
  for (const match of css.matchAll(block)) {
    const declarations = parseDeclarations(match[2]!);
    if (!declarations) return undefined;
    for (const selector of match[1]!.split(",").map((item) => item.trim())) {
      const parsed = SELECTOR.exec(selector);
      if (!selector || !parsed) return undefined;
      const ids = parsed[2]!.split("#").length - 1;
      const classes = parsed[2]!.split(".").length - 1;
      const tag = parsed[1] && parsed[1] !== "*" ? 1 : 0;
      rules.push({ selector, specificity: ids * 100 + classes * 10 + tag, declarations });
    }
  }
  return rules;
}

/** Parse SVG markup, adding the namespaces that hand-copied snippets tend to leave out. */
export function parseSvgDocument(source: string): Document | undefined {
  const root = /<svg(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/.exec(source)?.[0];
  if (!root) return undefined;
  let namespaces = "";
  if (!/\sxmlns\s*=/.test(root)) namespaces += ` xmlns="${SVG_NAMESPACE}"`;
  if (source.includes("xlink:") && !/\sxmlns:xlink\s*=/.test(source)) namespaces += ` xmlns:xlink="${XLINK_NAMESPACE}"`;
  const markup = namespaces ? source.replace(root, root.replace("<svg", `<svg${namespaces}`)) : source;
  const document = new DOMParser().parseFromString(markup, "image/svg+xml");
  if (document.getElementsByTagName("parsererror").length) return undefined;
  return document.documentElement.localName === "svg" ? document : undefined;
}

/** `viewBox` size, or the plain width and height when there is no viewBox. */
export function svgSize(root: Element): { width: number; height: number; hasViewBox: boolean } | undefined {
  const box = root
    .getAttribute("viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box?.length === 4 && box[2]! > 0 && box[3]! > 0) return { width: box[2]!, height: box[3]!, hasViewBox: true };
  const pixels = (name: string) => Number(/^\s*(\d*\.?\d+)(?:px)?\s*$/.exec(root.getAttribute(name) ?? "")?.[1]);
  const width = pixels("width");
  const height = pixels("height");
  return width > 0 && height > 0 ? { width, height, hasViewBox: false } : undefined;
}

function cascade(element: Element, rules: readonly StyleRule[]): Declaration[] | undefined {
  const inline = parseDeclarations(element.getAttribute("style") ?? "");
  if (!inline) return undefined;
  const sheet = rules
    .filter((rule) => element.matches(rule.selector))
    .sort((a, b) => a.specificity - b.specificity)
    .flatMap((rule) => rule.declarations);
  return [...sheet, ...inline];
}

/** Move CSS onto attributes. False when some of it has no exact equivalent. */
function applyStyles(element: Element, rules: readonly StyleRule[]): boolean {
  const declarations = cascade(element, rules);
  if (!declarations) return false;
  for (const { property, value } of declarations) {
    if (NOISE_PROPERTY.test(property) || DEFAULT_ONLY[property]?.test(value)) continue;
    if (property === "display" || property === "visibility") {
      if (/^(?:inline|block|visible)$/.test(value)) element.removeAttribute(property);
      else element.setAttribute(property, value);
      continue;
    }
    // CSS spells these differently from the attributes of the same name.
    if (property === "transform" || property === "d" || !/^[a-z][a-z-]*$/.test(property)) return false;
    element.setAttribute(property, value);
  }
  return true;
}

function cleanElement(element: Element, rules: readonly StyleRule[], inheritedColor: string | undefined): boolean {
  if (!applyStyles(element, rules)) return false;
  if (element.getAttribute("display") === "none") {
    element.remove();
    return true;
  }
  for (const name of ["display", "visibility"])
    if (/^(?:inline|block|visible)$/.test(element.getAttribute(name) ?? "")) element.removeAttribute(name);
  const color = element.getAttribute("color") ?? inheritedColor;
  element.removeAttribute("color");
  element.removeAttribute("style");
  for (const attribute of [...element.attributes]) {
    const { namespaceURI, localName, name, value } = attribute;
    if (namespaceURI === XLINK_NAMESPACE && localName === "href") {
      element.removeAttributeNode(attribute);
      if (!element.hasAttribute("href")) element.setAttribute("href", value);
    } else if (namespaceURI === XMLNS_NAMESPACE) {
      if (name !== "xmlns") element.removeAttributeNode(attribute);
    } else if (namespaceURI === XML_NAMESPACE || namespaceURI || NOISE_ATTRIBUTE.test(name)) {
      element.removeAttributeNode(attribute);
    } else if (value === "currentColor" && color && color !== "currentColor") {
      attribute.value = color;
    }
  }
  for (const child of [...element.childNodes]) {
    if (child.nodeType === Node.TEXT_NODE) continue;
    if (!(child instanceof Element) || child.namespaceURI !== SVG_NAMESPACE || child.localName === "metadata") {
      child.remove();
      continue;
    }
    if (!cleanElement(child, rules, color)) return false;
  }
  return true;
}

/** The same drawing in plain attributes, or undefined when it cannot be rewritten faithfully. */
export function cleanSvg(source: string): string | undefined {
  const document = parseSvgDocument(source);
  if (!document) return undefined;
  const root = document.documentElement;
  const sheets = [...root.getElementsByTagName("style")];
  const rules = parseStyleSheet(sheets.map((sheet) => sheet.textContent ?? "").join("\n"));
  if (!rules) return undefined;
  for (const sheet of sheets) sheet.remove();
  if (!cleanElement(root, rules, undefined)) return undefined;
  const size = svgSize(root);
  if (size && !size.hasViewBox) root.setAttribute("viewBox", `0 0 ${size.width} ${size.height}`);
  return new XMLSerializer().serializeToString(root);
}
