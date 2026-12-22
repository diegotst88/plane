/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// The asset is imported directly: app/root.tsx renders this and must not pull in the component packages.
import superSegSymbol from "@/app/assets/images/superseg-symbol.webp?url";

export function LogoSpinner() {
  return (
    <div className="flex items-center justify-center">
      <img src={superSegSymbol} alt="logo" className="h-8 w-auto animate-pulse object-contain sm:h-11" />
    </div>
  );
}
