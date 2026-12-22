/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

const PLANE_SOURCE_URL = "https://github.com/makeplane/plane";

/** Credit to the original software, as its license asks. Keep it when changing the login screen. */
export function AuthFooter() {
  return (
    <p className="text-center text-caption-md-regular text-tertiary">
      Baseado no{" "}
      <a
        href={PLANE_SOURCE_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-2 transition-colors hover:text-primary"
      >
        Plane
      </a>
      , software livre sob a licença AGPL-3.0
    </p>
  );
}
