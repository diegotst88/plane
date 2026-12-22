/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { CSSProperties } from "react";

/**
 * Paints a board column with the colour chosen for its group. `.superseg-group-tint` (packages/superseg-design-system)
 * derives the light background from --group-color. Groups without a colour keep the neutral column.
 */
export const getGroupTint = (color: string | undefined) => ({
  className: color ? "superseg-group-tint" : "",
  style: color ? ({ "--group-color": color } as CSSProperties) : undefined,
});
