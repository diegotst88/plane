/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Lives at the package source root so the relative path below is the same in src/ and in the
// bundled dist/index.js: tsdown copies src/locales to dist/locales (see tsdown.config.ts).
export const loadLocale = (language: string, namespace: string) =>
  import(`./locales/${language}/${namespace}.json`);
