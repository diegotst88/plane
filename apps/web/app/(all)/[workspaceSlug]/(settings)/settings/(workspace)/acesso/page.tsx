/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ItensTela } from "@/components/superseg/acesso/itens";
import type { Route } from "./+types/page";

export default function Page({ params }: Route.ComponentProps) {
  return <ItensTela ws={params.workspaceSlug} />;
}
