/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { TeamRoot } from "@/components/team/root";
import { PageHead } from "@/components/core/page-title";

export default function TeamPage() {
  return (
    <>
      <PageHead title="Equipe" />
      <TeamRoot />
    </>
  );
}
