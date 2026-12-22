/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@plane/i18n";
import { OptionCards } from "./option-cards";

export const MAIN_THEMES = ["light", "dark", "system"] as const;
export type TMainTheme = (typeof MAIN_THEMES)[number];

/** A tiny app screen. data-theme makes it read the real tokens of that theme. */
function ThemePreview({ theme }: { theme: "light" | "dark" }) {
  return (
    <span data-theme={theme} className="flex size-full bg-(--ss-bg)">
      <span className="flex w-1/4 flex-col gap-1 border-r border-(--ss-border) bg-(--ss-sidebar) p-1.5">
        <span className="h-1 rounded-full bg-(--ss-primary)" />
        <span className="h-1 rounded-full bg-(--ss-border-strong)" />
        <span className="h-1 rounded-full bg-(--ss-border-strong)" />
      </span>
      <span className="flex flex-1 flex-col gap-1 p-1.5">
        <span className="flex flex-1 flex-col gap-1 rounded-xs border border-(--ss-border) bg-(--ss-surface) p-1.5">
          <span className="h-1 w-3/4 rounded-full bg-(--ss-text)" />
          <span className="h-1 w-1/2 rounded-full bg-(--ss-text-secondary)" />
          <span className="mt-auto h-1.5 w-1/3 rounded-full bg-(--ss-success)" />
        </span>
      </span>
    </span>
  );
}

function SystemPreview() {
  return (
    <span className="relative block size-full">
      <ThemePreview theme="light" />
      <span className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]">
        <ThemePreview theme="dark" />
      </span>
    </span>
  );
}

type Props = {
  value: string | undefined;
  onChange: (value: TMainTheme) => void;
};

export function ThemeCards({ value, onChange }: Props) {
  const { t } = useTranslation();

  return (
    <OptionCards<TMainTheme>
      label={t("theme")}
      value={MAIN_THEMES.find((theme) => theme === value) ?? null}
      onChange={onChange}
      options={[
        { value: "light", label: t("light"), preview: <ThemePreview theme="light" /> },
        { value: "dark", label: t("dark"), preview: <ThemePreview theme="dark" /> },
        { value: "system", label: t("system_preference"), preview: <SystemPreview /> },
      ]}
    />
  );
}
