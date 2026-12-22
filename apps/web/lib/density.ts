/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TDensity = "comfortable" | "compact";

export const DENSITY_STORAGE_KEY = "superseg-density";

/**
 * Runs inline in <head>, before the first paint, so the page never jumps from one density to the other.
 * The spacing itself lives in packages/superseg-design-system/tokens.css.
 */
export const DENSITY_INIT_SCRIPT = `try{if(localStorage.getItem("${DENSITY_STORAGE_KEY}")==="compact")document.documentElement.dataset.density="compact"}catch(e){}`;

export function getDensity(): TDensity {
  if (typeof document === "undefined") return "comfortable";
  return document.documentElement.dataset.density === "compact" ? "compact" : "comfortable";
}

export function setDensity(density: TDensity) {
  if (density === "compact") document.documentElement.dataset.density = "compact";
  else delete document.documentElement.dataset.density;
  try {
    localStorage.setItem(DENSITY_STORAGE_KEY, density);
  } catch {
    // Storage can be blocked; the choice then lasts until the page is reloaded.
  }
}

/** Applies the stored choice again. */
export function restoreDensity() {
  try {
    if (localStorage.getItem(DENSITY_STORAGE_KEY) === "compact") document.documentElement.dataset.density = "compact";
  } catch {
    // Same as above: without storage there is nothing to restore.
  }
}
