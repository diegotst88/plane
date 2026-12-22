/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { AiStarFourOutline } from "@makeplane/propel/icons";
import { useState } from "react";
import { mutate } from "swr";
import { supersegService as api } from "./service";
import { Btn, Section, erro } from "./ui";

type Props = { workspaceSlug: string; projectId: string; issueId: string; disabled?: boolean };

const ACOES: [string, string][] = [
  ["resumir", "Resumir o card"],
  ["proximos_passos", "Próximos passos"],
  ["checklist", "Sugerir checklist"],
  ["responder", "Rascunho para o cliente"],
];

export function AISection(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled } = props;
  const [carregando, setCarregando] = useState("");
  const [resp, setResp] = useState<{ action: string; text: string } | null>(null);
  const pedir = async (acao: string) => {
    setCarregando(acao);
    try {
      setResp(await api.ai(workspaceSlug, projectId, issueId, acao));
    } catch (e) {
      erro(e, "A IA não respondeu.");
    } finally {
      setCarregando("");
    }
  };
  const criarChecklist = async () => {
    if (!resp) return;
    const itens = resp.text
      .split("\n")
      .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
      .filter(Boolean);
    try {
      await api.createChecklist(workspaceSlug, projectId, issueId, "Sugerido pela IA", itens);
      setResp(null);
      void mutate(["superseg-checklists", issueId]);
      void mutate(["superseg-checklist-progress", projectId]);
    } catch (e) {
      erro(e);
    }
  };
  return (
    <Section title="Assistente (IA)" icon={AiStarFourOutline} defaultOpen={false}>
      <div className="flex flex-wrap gap-2">
        {ACOES.map(([k, rotulo]) => (
          <Btn key={k} disabled={Boolean(carregando)} onClick={() => void pedir(k)}>
            {carregando === k ? "Pensando…" : rotulo}
          </Btn>
        ))}
      </div>
      {resp && (
        <div className="mt-3 rounded-md bg-layer-1 p-3">
          <pre className="font-sans text-body-xs-regular whitespace-pre-wrap text-primary">{resp.text}</pre>
          <div className="mt-2 flex gap-2">
            <Btn variant="ghost" onClick={() => void navigator.clipboard.writeText(resp.text)}>
              Copiar
            </Btn>
            {resp.action === "checklist" && !disabled && (
              <Btn variant="primary" onClick={() => void criarChecklist()}>
                Criar checklist com isso
              </Btn>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}
