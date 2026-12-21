/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { PageHead } from "@/components/core/page-title";
import { SupersegInboxPage } from "@/components/superseg/inbox/page";

export default function CaixaDeEntradaPage() {
  return (
    <>
      <PageHead title="Caixa de entrada" />
      <SupersegInboxPage />
    </>
  );
}
