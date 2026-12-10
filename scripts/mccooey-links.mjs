/**
 * Helpers to follow the "variant" links of David McCooey's polyhedron pages
 * (buttons such as "version 3", "canonical form", "equal-edge form"…).
 */

// Navigation buttons that never lead to a variant of the polyhedron.
const NAV_BUTTONS = new Set(['Main Menu', 'prev', 'next', 'coordinates']);

/** Variant pages reachable through the buttons of a polyhedron page: [{ label, id }] */
export function variantLinks(html) {
  const out = [];
  const re = /value="([^"]*)"\s+onClick="window\.location\.href='([^']+)\.html'"/gi;
  for (const m of html.matchAll(re)) {
    if (!NAV_BUTTONS.has(m[1])) out.push({ label: m[1], id: m[2] });
  }
  return out;
}

/** Dual polyhedron page linked in the "Dual Solid" row, if any. */
export function dualLink(html) {
  const m = html.match(/Dual Solid:[\s\S]*?<A\s+href="?([^"\s>]+)\.html"?/i);
  return m ? m[1] : null;
}
