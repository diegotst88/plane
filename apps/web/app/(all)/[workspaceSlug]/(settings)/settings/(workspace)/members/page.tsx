/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { PessoasTela } from "@/components/superseg/acesso/pessoas";
import type { Route } from "./+types/page";

export default function Page({ params }: Route.ComponentProps) {
  return <PessoasTela ws={params.workspaceSlug} />;
}
