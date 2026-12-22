/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { SettingsControlItem } from "@/components/settings/control-item";
import { getDensity, setDensity } from "@/lib/density";
import type { TDensity } from "@/lib/density";
import { OptionCards } from "./option-cards";

function DensityPreview({ rows }: { rows: number }) {
  return (
    <span className="flex size-full flex-col justify-evenly bg-surface-1 px-2.5 py-1">
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} className="flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-accent-primary" />
          <span className="h-1 flex-1 rounded-full bg-layer-3-selected" />
        </span>
      ))}
    </span>
  );
}

/** Row height and card padding of lists, tables, boards and menus. Saved in this browser. */
export function DensitySwitcher() {
  const [density, setCurrent] = useState<TDensity>(getDensity);

  return (
    <SettingsControlItem
      title="Densidade"
      description="Compacta mostra mais tarefas na tela. A escolha vale para este navegador."
      control={
        <OptionCards<TDensity>
          label="Densidade"
          value={density}
          onChange={(value) => {
            setDensity(value);
            setCurrent(value);
          }}
          options={[
            { value: "comfortable", label: "Confortável", preview: <DensityPreview rows={3} /> },
            { value: "compact", label: "Compacta", preview: <DensityPreview rows={5} /> },
          ]}
        />
      }
    />
  );
}
