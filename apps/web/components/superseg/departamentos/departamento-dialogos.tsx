/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { FormEvent } from "react";
import { useState } from "react";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import { erro, inputCls, ok } from "../ui";
import { departamentosService, useDepartamentos } from "./use-departamentos";

type TAlvo = { id: string; name: string };

/** Cria um departamento ou, com `departamento`, troca o nome dele. Só admin (o servidor também confere). */
export function DepartamentoNomeDialog(props: { workspaceSlug: string; departamento?: TAlvo; onClose: () => void }) {
  const { workspaceSlug, departamento, onClose } = props;
  const { mutate } = useDepartamentos(workspaceSlug);
  const [nome, setNome] = useState(departamento?.name ?? "");
  const [salvando, setSalvando] = useState(false);
  const limpo = nome.trim();

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    if (!limpo || salvando) return;
    if (limpo === departamento?.name) {
      onClose();
      return;
    }
    setSalvando(true);
    try {
      const lista = departamento
        ? await departamentosService.editar(workspaceSlug, departamento.id, { name: limpo })
        : await departamentosService.criar(workspaceSlug, { name: limpo });
      await mutate(lista, false);
      ok(departamento ? "Nome do departamento alterado." : "Departamento criado.");
      onClose();
    } catch (error) {
      erro(error);
      setSalvando(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm">
        <form onSubmit={(e) => void salvar(e)} className="flex min-h-0 flex-1 flex-col">
          <DialogMain>
            <DialogHeader>
              <DialogHeading>
                <DialogTitle>{departamento ? "Renomear departamento" : "Novo departamento"}</DialogTitle>
              </DialogHeading>
            </DialogHeader>
            <DialogBody>
              <input
                aria-label="Nome do departamento"
                placeholder="Nome do departamento"
                className={inputCls}
                value={nome}
                maxLength={120}
                // oxlint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                onChange={(e) => setNome(e.target.value)}
              />
            </DialogBody>
          </DialogMain>
          <DialogActions>
            <Button variant="secondary" size="md" stretch="auto" label="Cancelar" onClick={onClose} />
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              type="submit"
              label={departamento ? "Salvar" : "Criar"}
              loading={salvando}
              disabled={!limpo}
            />
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirma a exclusão. Os quadros não são apagados: só ficam sem departamento. */
export function DepartamentoExcluirDialog(props: { workspaceSlug: string; departamento: TAlvo; onClose: () => void }) {
  const { workspaceSlug, departamento, onClose } = props;
  const { mutate } = useDepartamentos(workspaceSlug);
  const [excluindo, setExcluindo] = useState(false);

  const excluir = async () => {
    setExcluindo(true);
    try {
      await mutate(await departamentosService.apagar(workspaceSlug, departamento.id), false);
      ok("Departamento excluído.");
      onClose();
    } catch (error) {
      erro(error, "Não foi possível excluir.");
      setExcluindo(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="sm">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>{`Excluir ${departamento.name}?`}</DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            <p className="text-body-sm-regular text-secondary">
              Os quadros e cards não são apagados: os quadros vão para “Sem departamento”.
            </p>
          </DialogBody>
        </DialogMain>
        <DialogActions>
          <Button variant="secondary" size="md" stretch="auto" label="Cancelar" onClick={onClose} />
          <Button
            variant="danger"
            size="md"
            stretch="auto"
            label="Excluir"
            loading={excluindo}
            onClick={() => void excluir()}
          />
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
