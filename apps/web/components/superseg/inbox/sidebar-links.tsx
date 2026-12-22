/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactElement } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { ListItem, ListItemLabel } from "@makeplane/propel/components/list";
import { ListItemLink } from "@makeplane/propel/elements/list";
import { ChartIcon, InboxIcon, ReplyIcon } from "./icons";
import { useInbox } from "./use-inbox";

function Contador({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto rounded-full bg-danger-primary px-1.5 text-caption-sm-semibold text-on-color">
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** "Caixa de entrada" e "Respostas" no menu lateral, como no ClickUp. */
export const SupersegSidebarInboxLinks = observer(function SupersegSidebarInboxLinks() {
  const { workspaceSlug } = useParams();
  const pathname = usePathname();
  const busca = useSearchParams();
  const ws = workspaceSlug?.toString() ?? "";
  const { data } = useInbox(ws);
  const naCaixa = pathname?.includes("/caixa-de-entrada");
  const itens: [string, string, ReactElement, number | undefined, boolean][] = [
    [`/${ws}/painel/`, "Painel", <ChartIcon key="p" />, undefined, Boolean(pathname?.includes("/painel"))],
    [
      `/${ws}/caixa-de-entrada/`,
      "Caixa de entrada",
      <InboxIcon key="i" />,
      data?.contagem.responder,
      naCaixa && busca.get("aba") !== "respostas",
    ],
    [
      `/${ws}/caixa-de-entrada/?aba=respostas`,
      "Respostas",
      <ReplyIcon key="r" />,
      data?.contagem.respostas,
      naCaixa && busca.get("aba") === "respostas",
    ],
  ];
  return (
    <>
      {itens.map(([href, rotulo, icone, n, ativo]) => (
        <ListItem key={rotulo} density="comfortable">
          <ListItemLink href={href} render={<Link href={href} />} aria-current={ativo ? "page" : undefined}>
            {icone}
            <ListItemLabel>{rotulo}</ListItemLabel>
            <Contador n={n} />
          </ListItemLink>
        </ListItem>
      ))}
    </>
  );
});
