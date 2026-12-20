/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// plane imports
import { EmptyStateDetailed } from "@plane/blocks/empty-state";

function NotFound() {
  return (
    <div className="h-screen w-screen bg-surface-1 p-4">
      <EmptyStateDetailed
        align="center"
        assetKey="error-404"
        assetClassName="size-40"
        title="Não funcionou"
        description="Confira o endereço digitado na barra do navegador e tente novamente."
      />
    </div>
  );
}

export default NotFound;
