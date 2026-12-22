/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useId } from "react";

export type TOptionCard<T extends string> = {
  value: T;
  label: string;
  preview: React.ReactNode;
};

type Props<T extends string> = {
  label: string;
  options: TOptionCard<T>[];
  value: T | null;
  onChange: (value: T) => void;
};

/** Radio group drawn as cards with a small preview. Native radios keep arrow keys and screen readers working. */
export function OptionCards<T extends string>(props: Props<T>) {
  const { label, options, value, onChange } = props;
  const name = useId();

  return (
    <fieldset className="flex flex-wrap gap-3">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label key={option.value} className="group/option flex w-28 cursor-pointer flex-col gap-1.5">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="block h-16 overflow-hidden rounded-lg border border-strong transition-colors group-hover/option:border-strong-1 peer-checked:border-accent-strong peer-checked:ring-2 peer-checked:ring-accent-strong/30 peer-focus-visible:ring-2 peer-focus-visible:ring-accent-strong"
          >
            {option.preview}
          </span>
          <span className="text-center text-body-xs-medium text-secondary peer-checked:text-accent-primary">
            {option.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
