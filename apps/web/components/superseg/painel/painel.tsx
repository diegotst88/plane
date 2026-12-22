/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { observer } from "mobx-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { API_BASE_URL } from "@plane/constants";
import { cn } from "@plane/utils";
import { APIService } from "@/services/api.service";
import { fmtDuracaoLonga, fmtMoeda, inputCls } from "../ui";

type Linha = { nome: string; qtd: number; abertas?: number; valor?: number; cor?: string | null };
type TPainel = {
  periodo: { inicio: string; fim: string };
  projetos: { id: string; nome: string }[];
  kpis: Record<string, number>;
  etapas: { id: string; nome: string; cor: string; grupo: string; qtd: number; valor: number }[];
  grupos: Record<string, Linha[]>;
  atrasadas: { id: string; ident: string; nome: string; prazo: string; dias: number; etapa: string }[];
  atrasadas_por_responsavel: { nome: string; qtd: number }[];
  semanas: { semana: string; criadas: number; concluidas: number }[];
  horas: { nome: string; horas: number }[];
  tempo_medio: { nome: string; cor: string; media_segundos: number; passagens: number }[];
};

class PainelService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }
  async carregar(ws: string, params: Record<string, string>) {
    const { data } = await this.get(`/api/workspaces/${ws}/superseg/dashboard/`, { params });
    return data as TPainel;
  }
}
const servico = new PainelService();

const CARTOES: [string, string][] = [
  ["kpis", "Números do período"],
  ["etapas", "OS por etapa"],
  ["funil", "Valor no funil (por etapa)"],
  ["semanas", "Criadas x concluídas por semana"],
  ["atrasadas", "Atrasadas"],
  ["grupos", "Por vendedora, departamento e tipo de cliente"],
  ["horas", "Horas lançadas por pessoa"],
  ["tempo", "Tempo médio em cada etapa"],
];
const CHAVE = "superseg-painel-cartoes";
const iso = (d: Date) => d.toISOString().slice(0, 10);

function Cartao({ titulo, children, largo }: { titulo: string; children: ReactNode; largo?: boolean }) {
  return (
    <div className={cn("rounded-lg border border-subtle bg-surface-1 p-4", { "lg:col-span-2": largo })}>
      <h3 className="mb-3 text-body-sm-semibold text-primary">{titulo}</h3>
      {children}
    </div>
  );
}

function Barras({
  linhas,
  valor,
  rotulo,
}: {
  linhas: Linha[];
  valor: (l: Linha) => number;
  rotulo: (l: Linha) => string;
}) {
  const max = Math.max(1, ...linhas.map(valor));
  if (!linhas.length) return <p className="text-body-xs-regular text-tertiary">Sem dados.</p>;
  return (
    <ul className="space-y-1.5">
      {linhas.map((l) => (
        <li key={l.nome} className="flex items-center gap-2 text-body-xs-regular">
          <span className="w-36 shrink-0 truncate text-secondary" title={l.nome}>
            {l.nome}
          </span>
          <div className="h-3 flex-1 overflow-hidden rounded-sm bg-layer-2">
            <div
              className="h-full rounded-sm"
              style={{
                width: `${Math.max(2, (valor(l) / max) * 100)}%`,
                background: l.cor || "var(--ss-data-primary)",
              }}
            />
          </div>
          <span className="w-28 shrink-0 text-right font-medium text-primary">{rotulo(l)}</span>
        </li>
      ))}
    </ul>
  );
}

function Kpi({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <div className="rounded-md bg-layer-1 p-3">
      <div className="text-caption-sm-medium text-tertiary">{rotulo}</div>
      <div className="mt-1 text-h4-semibold" style={{ color: cor }}>
        {valor}
      </div>
    </div>
  );
}

export const SupersegPainel = observer(function SupersegPainel() {
  const { workspaceSlug } = useParams();
  const ws = workspaceSlug?.toString() ?? "";
  const hoje = new Date();
  const [inicio, setInicio] = useState(iso(new Date(hoje.getTime() - 30 * 86400000)));
  const [fim, setFim] = useState(iso(hoje));
  const [projeto, setProjeto] = useState("");
  const [visiveis, setVisiveis] = useState<string[]>(CARTOES.map((c) => c[0]));
  const [escolher, setEscolher] = useState(false);
  useEffect(() => {
    const salvo = window.localStorage.getItem(CHAVE);
    if (salvo) setVisiveis(JSON.parse(salvo) as string[]);
  }, []);
  const alternar = (k: string) => {
    const novo = visiveis.includes(k) ? visiveis.filter((x) => x !== k) : [...visiveis, k];
    setVisiveis(novo);
    window.localStorage.setItem(CHAVE, JSON.stringify(novo));
  };
  const { data, isLoading } = useSWR(ws ? ["superseg-painel", ws, inicio, fim, projeto] : null, () =>
    servico.carregar(ws, { inicio, fim, ...(projeto ? { projeto } : {}) })
  );
  const ver = (k: string) => visiveis.includes(k);
  const k = data?.kpis;
  const abertasEtapas = (data?.etapas ?? []).filter((e) => e.grupo !== "completed" && e.grupo !== "cancelled");
  const maxSemana = Math.max(1, ...(data?.semanas ?? []).flatMap((s) => [s.criadas, s.concluidas]));

  return (
    <div className="h-full w-full overflow-y-auto px-6 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-h4-semibold text-primary">Painel</h1>
        <select className={cn(inputCls, "w-48")} value={projeto} onChange={(e) => setProjeto(e.target.value)}>
          <option value="">Todos os projetos</option>
          {(data?.projetos ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <span className="text-caption-sm-regular text-tertiary">de</span>
        <input
          type="date"
          className={cn(inputCls, "w-36")}
          value={inicio}
          onChange={(e) => setInicio(e.target.value)}
        />
        <span className="text-caption-sm-regular text-tertiary">até</span>
        <input type="date" className={cn(inputCls, "w-36")} value={fim} onChange={(e) => setFim(e.target.value)} />
        <div className="relative">
          <button
            type="button"
            className="rounded-md bg-layer-2 px-3 py-1.5 text-body-xs-medium text-primary"
            onClick={() => setEscolher(!escolher)}
          >
            Escolher cartões
          </button>
          {escolher && (
            <div className="shadow-lg absolute right-0 z-20 mt-1 w-72 rounded-md border border-subtle bg-surface-1 p-2">
              {CARTOES.map(([chave, nome]) => (
                <label
                  key={chave}
                  className="flex items-center gap-2 rounded-sm px-2 py-1 text-body-xs-regular hover:bg-layer-transparent-hover"
                >
                  <input type="checkbox" checked={ver(chave)} onChange={() => alternar(chave)} />
                  {nome}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>
      {isLoading || !data ? (
        <p className="text-body-sm-regular text-tertiary">Carregando…</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {ver("kpis") && k && (
            <Cartao titulo="Números do período" largo>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Kpi rotulo="OS em aberto" valor={String(k.abertas)} />
                <Kpi
                  rotulo="Atrasadas"
                  valor={String(k.atrasadas)}
                  cor={k.atrasadas ? "var(--ss-data-danger)" : undefined}
                />
                <Kpi rotulo="Criadas no período" valor={String(k.criadas_periodo)} />
                <Kpi rotulo="Concluídas no período" valor={String(k.concluidas_periodo)} cor="var(--ss-data-success)" />
                <Kpi rotulo="Valor em aberto" valor={fmtMoeda(k.valor_aberto)} />
                <Kpi
                  rotulo="Valor concluído no período"
                  valor={fmtMoeda(k.valor_concluido_periodo)}
                  cor="var(--ss-data-success)"
                />
                <Kpi rotulo="Horas lançadas" valor={`${k.horas_periodo.toLocaleString("pt-BR")} h`} />
              </div>
            </Cartao>
          )}
          {ver("etapas") && (
            <Cartao titulo="OS por etapa">
              <Barras linhas={abertasEtapas} valor={(l) => l.qtd} rotulo={(l) => String(l.qtd)} />
            </Cartao>
          )}
          {ver("funil") && (
            <Cartao titulo="Valor no funil (por etapa)">
              <Barras
                linhas={abertasEtapas.filter((e) => e.valor > 0)}
                valor={(l) => l.valor ?? 0}
                rotulo={(l) => fmtMoeda(l.valor ?? 0)}
              />
            </Cartao>
          )}
          {ver("semanas") && (
            <Cartao titulo="Criadas x concluídas por semana" largo>
              <div className="flex h-40 items-end gap-2">
                {data.semanas.map((s) => (
                  <div
                    key={s.semana}
                    className="flex flex-1 flex-col items-center gap-1"
                    title={`Semana de ${s.semana}: ${s.criadas} criadas, ${s.concluidas} concluídas`}
                  >
                    <div className="flex h-32 w-full items-end justify-center gap-0.5">
                      <div
                        className="w-1/2 rounded-t-sm bg-(--ss-data-primary)"
                        style={{ height: `${(s.criadas / maxSemana) * 100}%` }}
                      />
                      <div
                        className="w-1/2 rounded-t-sm bg-(--ss-data-success)"
                        style={{ height: `${(s.concluidas / maxSemana) * 100}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-tertiary">
                      {s.semana.slice(8, 10)}/{s.semana.slice(5, 7)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-4 text-caption-sm-regular text-tertiary">
                <span>
                  <span className="mr-1 inline-block size-2 rounded-full bg-(--ss-data-primary)" />
                  Criadas
                </span>
                <span>
                  <span className="mr-1 inline-block size-2 rounded-full bg-(--ss-data-success)" />
                  Concluídas
                </span>
              </div>
            </Cartao>
          )}
          {ver("atrasadas") && (
            <Cartao titulo={`Atrasadas (${k?.atrasadas ?? 0})`}>
              {data.atrasadas.length ? (
                <>
                  <ul className="mb-3 space-y-1">
                    {data.atrasadas.map((a) => (
                      <li key={a.id} className="flex items-center gap-2 text-body-xs-regular">
                        <span className="w-16 shrink-0 font-medium text-danger-primary">{a.dias}d</span>
                        <Link
                          href={`/${ws}/browse/${a.ident}/`}
                          className="min-w-0 flex-1 truncate text-primary hover:underline"
                        >
                          {a.ident} {a.nome}
                        </Link>
                        <span className="shrink-0 text-tertiary">{a.etapa}</span>
                      </li>
                    ))}
                  </ul>
                  {data.atrasadas_por_responsavel.length > 0 && (
                    <Barras
                      linhas={data.atrasadas_por_responsavel.map((r) => ({ ...r, cor: "var(--ss-data-danger)" }))}
                      valor={(l) => l.qtd}
                      rotulo={(l) => `${l.qtd} atrasada(s)`}
                    />
                  )}
                </>
              ) : (
                <p className="text-body-xs-regular text-success-primary">Nada atrasado.</p>
              )}
            </Cartao>
          )}
          {ver("grupos") &&
            Object.entries(data.grupos).map(([campo, linhas]) => (
              <Cartao key={campo} titulo={`Por ${campo.toLowerCase()}`}>
                <Barras
                  linhas={linhas}
                  valor={(l) => l.qtd}
                  rotulo={(l) => `${l.qtd} OS${l.valor ? " · " + fmtMoeda(l.valor) : ""}`}
                />
              </Cartao>
            ))}
          {ver("horas") && (
            <Cartao titulo="Horas lançadas por pessoa">
              <Barras
                linhas={data.horas.map((h) => ({ nome: h.nome, qtd: h.horas }))}
                valor={(l) => l.qtd}
                rotulo={(l) => `${l.qtd.toLocaleString("pt-BR")} h`}
              />
            </Cartao>
          )}
          {ver("tempo") && (
            <Cartao titulo="Tempo médio em cada etapa">
              <Barras
                linhas={data.tempo_medio.map((t) => ({ nome: t.nome, qtd: t.media_segundos, cor: t.cor }))}
                valor={(l) => l.qtd}
                rotulo={(l) => fmtDuracaoLonga(l.qtd)}
              />
            </Cartao>
          )}
        </div>
      )}
    </div>
  );
});
