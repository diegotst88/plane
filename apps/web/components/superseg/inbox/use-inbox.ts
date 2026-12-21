/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import useSWR from "swr";
import { supersegService as api } from "../service";

export const useInbox = (ws?: string) =>
  useSWR(ws ? ["superseg-inbox", ws] : null, () => api.inbox(ws as string), { refreshInterval: 60_000 });
