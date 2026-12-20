/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Control } from "react-hook-form";
import { Controller } from "react-hook-form";
import { CheckboxField } from "@makeplane/propel/components/checkbox-field";
import type { IWebhook } from "@plane/types";

export const INDIVIDUAL_WEBHOOK_OPTIONS: {
  key: keyof IWebhook;
  label: string;
  description: string;
}[] = [
  {
    key: "project",
    label: "Projetos",
    description: "Projeto criado, atualizado ou excluído",
  },
  {
    key: "cycle",
    label: "Ciclos",
    description: "Ciclo criado, atualizado ou excluído",
  },
  {
    key: "issue",
    label: "Itens de trabalho",
    description: "Item de trabalho criado, atualizado, excluído ou adicionado a um ciclo ou módulo",
  },
  {
    key: "module",
    label: "Módulos",
    description: "Módulo criado, atualizado ou excluído",
  },
  {
    key: "issue_comment",
    label: "Comentários do item de trabalho",
    description: "Comentário publicado, atualizado ou excluído",
  },
];

type Props = {
  control: Control<IWebhook, any>;
};

export function WebhookIndividualEventOptions({ control }: Props) {
  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-8 px-6 lg:grid-cols-2">
      {INDIVIDUAL_WEBHOOK_OPTIONS.map((option) => (
        <Controller
          key={option.key}
          control={control}
          name={option.key}
          render={({ field: { onChange, value } }) => (
            <CheckboxField
              name={option.key}
              label={option.label}
              size="lg"
              description={option.description}
              stretch="full"
              checked={value === true}
              onCheckedChange={onChange}
            />
          )}
        />
      ))}
    </div>
  );
}
