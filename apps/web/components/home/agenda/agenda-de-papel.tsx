/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Tela inicial "agenda de papel" (Super Seg): uma folha por dia, tarefas como post-its
// coloridos pela urgência, e o que não foi feito passa sozinho para o dia seguinte com aviso de atraso.
// Textos em pt-BR de propósito: a tela foi feita só para a Super Seg.

import { useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import type { IUser, TIssue } from "@plane/types";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
// services
import { IssueService } from "@/services/issue/issue.service";
import { WorkspaceService } from "@/services/workspace.service";
// local
import { useConfigsAvisos } from "./config-avisos";
import { buscarTarefasDe, MeuIndice, RankingEquipe } from "./indice";
import type { TRotinaDoDia } from "./rotinas";
import { avisarNoComputador, NovaRotina, NovoAniversario, RotinasDoDia } from "./rotinas";
import type { TTarefa } from "./util";
import {
  calcularIndice,
  campanhaDo,
  CATEGORIAS,
  categoriaDe,
  datasDoDia,
  deISO,
  DIAS_CURTOS,
  DIAS_SEMANA,
  diaDaTarefa,
  diasEntre,
  FEITO,
  fraseDoDia,
  giro,
  lerAniversario,
  lerConfig,
  lerRotina,
  MESES,
  paraISO,
  somarDias,
  textoAtraso,
} from "./util";

const issueService = new IssueService();
const workspaceService = new WorkspaceService();

const ESTILOS = `
@keyframes agenda-virar { from { opacity: 0; transform: perspective(1400px) rotateX(-12deg) translateY(-14px); transform-origin: top; } to { opacity: 1; transform: none; } }
@keyframes agenda-pulso { 0%,100% { box-shadow: 0 0 0 0 rgba(229,57,53,.55); } 50% { box-shadow: 0 0 0 7px rgba(229,57,53,0); } }
@keyframes agenda-balanço { 0%,100% { transform: rotate(-1deg); } 50% { transform: rotate(1deg); } }
@keyframes agenda-tremer { 0%,86%,100% { translate: 0 0; } 88% { translate: -5px 0; } 90% { translate: 5px 0; } 92% { translate: -4px 0; } 94% { translate: 4px 0; } 96% { translate: -2px 0; } }
@keyframes agenda-carimbo { 0% { opacity: 0; transform: translate(-50%,-50%) scale(3) rotate(-20deg); } 60% { opacity: 1; transform: translate(-50%,-50%) scale(.9) rotate(-12deg); } 100% { opacity: .9; transform: translate(-50%,-50%) scale(1) rotate(-12deg); } }
@keyframes agenda-verde { 0% { filter: brightness(1.4); transform: scale(1.08); } 100% { filter: none; } }
.agenda-folha { animation: agenda-virar .45s ease-out; }
.agenda-postit { transition: transform .18s ease, box-shadow .18s ease, background .4s ease; }
.agenda-postit:hover { transform: rotate(0deg) translateY(-4px) scale(1.03) !important; box-shadow: 0 14px 24px rgba(0,0,0,.22) !important; z-index: 2; }
.agenda-postit.vencido { animation: agenda-tremer 4s ease-in-out infinite; }
.agenda-postit.acabou { animation: agenda-verde .7s ease-out; }
.agenda-carimbo { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%) rotate(-12deg); opacity: .9; pointer-events: none; }
.agenda-carimbo.novo { animation: agenda-carimbo .6s cubic-bezier(.2,1.4,.4,1) forwards; }
.agenda-atraso { animation: agenda-pulso 1.6s infinite; }
.agenda-alerta { animation: agenda-balanço 2.4s ease-in-out infinite; }
.agenda-mao { font-family: "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive; }
`;

type Props = { user: IUser; workspaceSlug: string };

export const AgendaDePapel = observer(function AgendaDePapel({ user, workspaceSlug }: Props) {
  const hoje = paraISO(new Date());
  const [dia, setDia] = useState(hoje);
  const [carimbo, setCarimbo] = useState<string | null>(null);
  const [soltarEm, setSoltarEm] = useState<string | null>(null);
  const [cobranca, setCobranca] = useState(false);
  const [permissaoAviso, setPermissaoAviso] = useState<string>(
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  );
  const { setPeekIssue } = useIssueDetail();
  const { getProjectById, joinedProjectIds } = useProject();
  const { getProjectStates, getStateById, fetchWorkspaceStates } = useProjectState();
  const { allowPermissions } = useUserPermissions();
  const ehAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE);

  useSWR(`AGENDA_ESTADOS_${workspaceSlug}`, () => fetchWorkspaceStates(workspaceSlug), { revalidateOnFocus: false });
  const { data: tarefas = [], mutate } = useSWR<TTarefa[]>(
    `AGENDA_TAREFAS_${workspaceSlug}_${user.id}`,
    () => buscarTarefasDe(workspaceSlug, user.id),
    { revalidateOnFocus: true, refreshInterval: 60000 }
  );
  const { data: aniversarios = [], mutate: mutateAniversarios } = useSWR(
    `AGENDA_ANIVERSARIOS_${workspaceSlug}`,
    async () => {
      const r = await workspaceService.searchWorkspace(workspaceSlug, {
        search: "Aniversário de",
        workspace_search: true,
      });
      const itens = ((r?.results as unknown as { issue?: { name: string }[] })?.issue ?? []) as { name: string }[];
      return itens.map((i) => lerAniversario(i.name)).filter((x): x is NonNullable<typeof x> => !!x);
    },
    { revalidateOnFocus: false }
  );

  const grupo = (t: TTarefa) => getStateById(t.state_id)?.group;
  const aberta = (t: TTarefa) => grupo(t) !== "completed" && grupo(t) !== "cancelled";
  const feita = (t: TTarefa) => grupo(t) === "completed";
  const especial = (t: TTarefa) => !!lerRotina(t.name) || !!lerAniversario(t.name) || !!lerConfig(t.name);
  const { configDe, salvarConfig } = useConfigsAvisos(workspaceSlug);
  const MINUTOS_ENTRE_COBRANCAS = configDe(user.id).cobrancaMin;

  const comuns = tarefas.filter((t) => !especial(t));
  const pendentes = comuns.filter(aberta);
  const atrasadas = pendentes
    .filter((t) => {
      const d = diaDaTarefa(t);
      return d && d < hoje;
    })
    .toSorted((a, b) => (diaDaTarefa(a) ?? "").localeCompare(diaDaTarefa(b) ?? ""));
  const maisAntiga = atrasadas.length ? diasEntre(diaDaTarefa(atrasadas[0]) as string, hoje) : 0;
  const semData = pendentes.filter((t) => !diaDaTarefa(t));
  const rotinas: TRotinaDoDia[] = useMemo(
    () =>
      tarefas
        .filter(aberta)
        .map((t) => ({ tarefa: t, rotina: lerRotina(t.name) }))
        .filter((x): x is TRotinaDoDia => !!x.rotina),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tarefas, getStateById]
  );
  const indice = calcularIndice(tarefas, grupo, hoje);

  // ---------- cobrança das atrasadas ----------
  // Ao abrir a tela aparece uma janela com as atrasadas; "lembrar depois" volta a cobrar em 30 minutos.
  useEffect(() => {
    if (!atrasadas.length) return;
    const verificar = () => {
      const ate = Number(sessionStorage.getItem("agenda-cobranca-ate") ?? 0);
      if (Date.now() >= ate) {
        setCobranca(true);
        avisarNoComputador(
          `Você tem ${atrasadas.length} ${atrasadas.length === 1 ? "tarefa atrasada" : "tarefas atrasadas"}`,
          `A mais antiga: "${atrasadas[0].name}"`
        );
      }
    };
    verificar();
    const id = setInterval(verificar, 60000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atrasadas.length]);

  const adiarCobranca = () => {
    sessionStorage.setItem("agenda-cobranca-ate", String(Date.now() + MINUTOS_ENTRE_COBRANCAS * 60000));
    setCobranca(false);
  };

  // título da aba pisca enquanto houver atrasadas e a aba estiver em segundo plano
  useEffect(() => {
    const original = document.title;
    if (!atrasadas.length) return;
    let alterna = false;
    const id = setInterval(() => {
      if (!document.hidden) {
        document.title = `(${atrasadas.length}) ${original}`;
        return;
      }
      alterna = !alterna;
      document.title = alterna ? `⚠ ${atrasadas.length} atrasada(s)!` : original;
    }, 1500);
    return () => {
      clearInterval(id);
      document.title = original;
    };
  }, [atrasadas.length]);

  // ---------- folha do dia escolhido ----------
  const folha = useMemo(() => {
    const doDia = (t: TTarefa) => diaDaTarefa(t) === dia;
    let lista: TTarefa[];
    if (dia === hoje) lista = pendentes.filter((t) => doDia(t) || (diaDaTarefa(t) ?? "9999") < hoje);
    else lista = pendentes.filter(doDia);
    const ordem = (t: TTarefa) => CATEGORIAS.indexOf(categoriaDe(t.priority));
    lista.sort((a, b) => ordem(a) - ordem(b) || (diaDaTarefa(a) ?? "").localeCompare(diaDaTarefa(b) ?? ""));
    const concluidas = comuns.filter((t) => feita(t) && t.completed_at && paraISO(new Date(t.completed_at)) === dia);
    return { lista, concluidas };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tarefas, dia, hoje, getStateById]);

  const contagemDoDia = (d: string) =>
    pendentes.filter((t) => {
      const td = diaDaTarefa(t);
      return td === d || (d === hoje && td && td < hoje);
    }).length;

  // ---------- ações ----------
  const salvar = async (t: TTarefa, dados: Partial<TIssue>, aviso?: string) => {
    await mutate(
      tarefas.map((x) => (x.id === t.id ? { ...x, ...dados } : x)),
      false
    );
    try {
      await issueService.patchIssue(workspaceSlug, t.project_id as string, t.id, dados);
      if (aviso) setToast({ type: "success", title: aviso });
    } catch {
      setToast({ type: "error", title: "Não consegui salvar", message: "Tente de novo em instantes." });
    }
    void mutate();
  };

  const estadoDoGrupo = (projectId: string | null | undefined, grupos: string[]) => {
    const estados = (getProjectStates(projectId) ?? []).toSorted((a, b) => a.sequence - b.sequence);
    for (const g of grupos) {
      const e = estados.find((s) => s.group === g);
      if (e) return e;
    }
    return undefined;
  };

  const concluir = (t: TTarefa) => {
    const estado = estadoDoGrupo(t.project_id, ["completed"]);
    if (!estado) return setToast({ type: "error", title: "Este projeto não tem um estado de concluído" });
    setCarimbo(t.id);
    setTimeout(() => setCarimbo(null), 1500);
    void salvar(t, { state_id: estado.id, completed_at: new Date().toISOString() }, "Feito! Menos uma na agenda.");
  };

  const reabrir = (t: TTarefa) => {
    const estado = estadoDoGrupo(t.project_id, ["unstarted", "backlog", "started"]);
    if (estado) void salvar(t, { state_id: estado.id, completed_at: null }, "Tarefa voltou para a agenda");
  };

  const rotuloCurto = (d: string) => {
    const x = deISO(d);
    return `${DIAS_CURTOS[x.getDay()]}, ${x.getDate()} de ${MESES[x.getMonth()]}`;
  };
  const mudarDia = (t: TTarefa, novo: string) =>
    salvar(t, { target_date: novo }, `Tarefa passada para ${novo === hoje ? "hoje" : rotuloCurto(novo)}`);

  const abrir = (t: TTarefa) => setPeekIssue({ workspaceSlug, projectId: t.project_id as string, issueId: t.id });

  const pedirAvisos = async () => {
    if (typeof Notification === "undefined") return;
    setPermissaoAviso(await Notification.requestPermission());
  };

  // ---------- desenho ----------
  const data = deISO(dia);
  const campanha = campanhaDo(dia);
  const inicioSemana = somarDias(dia, -((data.getDay() + 6) % 7));
  const semana = Array.from({ length: 7 }, (_, i) => somarDias(inicioSemana, i));
  const tituloFolha =
    dia === hoje ? "Hoje" : dia === somarDias(hoje, 1) ? "Amanhã" : dia === somarDias(hoje, -1) ? "Ontem" : "";
  const datasEspeciais = datasDoDia(dia);
  const aniversariantes = aniversarios.filter((a) => a.dia === data.getDate() && a.mes === data.getMonth() + 1);

  const soltar = (d: string) => (e: React.DragEvent) => {
    e.preventDefault();
    setSoltarEm(null);
    const t = tarefas.find((x) => x.id === e.dataTransfer.getData("text/plain"));
    if (t && diaDaTarefa(t) !== d) void mudarDia(t, d);
  };

  const botaoPostit = "rounded-xs px-1.5 py-0.5 text-[11px] font-semibold";

  return (
    <div className="mx-auto w-full max-w-[1180px] pb-10">
      <style>{ESTILOS}</style>

      {/* janela de cobrança das atrasadas */}
      {cobranca && atrasadas.length > 0 && (
        <div className="fixed inset-0 z-30 grid grid-cols-[minmax(0,1fr)] place-items-center bg-black/40 p-4">
          <div
            className="agenda-folha shadow-xl w-full max-w-[560px] rounded-md p-6"
            style={{ background: "#fffdf5", color: "#263238", borderTop: "10px solid #c62828" }}
          >
            <div className="agenda-mao text-2xl mb-1" style={{ color: "#c62828" }}>
              ⏰ Ei, {user.first_name}! Tem tarefa esperando por você
            </div>
            <p className="text-sm mb-4">
              {atrasadas.length === 1 ? "1 tarefa está atrasada" : `${atrasadas.length} tarefas estão atrasadas`}
              {maisAntiga > 1 ? `, a mais antiga há ${maisAntiga} dias` : ""}. Resolva agora ou escolha um novo dia.
            </p>
            <div className="flex max-h-[320px] flex-col gap-2 overflow-y-auto">
              {atrasadas.map((t) => {
                const cat = categoriaDe(t.priority);
                const dias = diasEntre(diaDaTarefa(t) as string, hoje);
                return (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center gap-2 rounded-xs p-2"
                    style={{ background: cat.papel, color: cat.texto }}
                  >
                    <button
                      type="button"
                      title="Abrir a tarefa"
                      onClick={() => {
                        // fecha a janela para mostrar a tarefa; volta a cobrar em 5 minutos se ainda estiver atrasada
                        sessionStorage.setItem("agenda-cobranca-ate", String(Date.now() + 5 * 60000));
                        setCobranca(false);
                        abrir(t);
                      }}
                      className="min-w-0 flex-1 basis-48 cursor-pointer text-left hover:underline"
                    >
                      <div className="agenda-mao truncate">{t.name}</div>
                      <div className="text-[11px] font-bold" style={{ color: "#b71c1c" }}>
                        {textoAtraso(dias)}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => concluir(t)}
                      className={`${botaoPostit} bg-white/80 hover:bg-white`}
                    >
                      ✓ Feito
                    </button>
                    <button
                      type="button"
                      onClick={() => void mudarDia(t, hoje)}
                      className={`${botaoPostit} bg-white/60 hover:bg-white`}
                    >
                      Faço hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => void mudarDia(t, somarDias(hoje, 1))}
                      className={`${botaoPostit} bg-white/40 hover:bg-white`}
                    >
                      Amanhã
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="mt-5 flex items-center justify-between gap-2">
              <span className="text-xs opacity-70">
                Se não resolver, eu volto a lembrar em {MINUTOS_ENTRE_COBRANCAS} minutos.
              </span>
              <button
                type="button"
                onClick={adiarCobranca}
                className="text-sm rounded-sm px-3 py-2 font-semibold text-white"
                style={{ background: "#c62828" }}
              >
                Já vi, vou resolver
              </button>
            </div>
          </div>
        </div>
      )}

      {/* faixa de atraso */}
      {atrasadas.length > 0 && (
        <button
          type="button"
          onClick={() => setCobranca(true)}
          className="agenda-alerta mb-4 flex w-full items-center gap-3 rounded-md border-2 border-dashed px-4 py-3 text-left"
          style={{ background: "#fff3e0", borderColor: "#e53935", color: "#7f1d1d" }}
        >
          <span className="text-2xl">⏰</span>
          <span className="flex-1">
            <strong>
              {atrasadas.length === 1 ? "1 tarefa atrasada" : `${atrasadas.length} tarefas atrasadas`} passaram para a
              folha de hoje.
            </strong>{" "}
            {maisAntiga > 1 ? `A mais antiga está esperando há ${maisAntiga} dias.` : "Ela é de ontem."}
          </span>
          <span className="text-sm rounded-sm bg-white px-2 py-1 font-semibold">Resolver agora</span>
        </button>
      )}

      {/* semana */}
      <div className="mb-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setDia(somarDias(dia, -1))}
          className="text-lg rounded-md border border-subtle px-3 py-2 hover:bg-layer-1"
          aria-label="Dia anterior"
        >
          ‹
        </button>
        <div className="grid flex-1 grid-cols-7 gap-2">
          {semana.map((d) => {
            const qtd = contagemDoDia(d);
            const x = deISO(d);
            const ativo = d === dia;
            const temAtraso = d === hoje && atrasadas.length > 0;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setDia(d)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setSoltarEm(d);
                }}
                onDragLeave={() => setSoltarEm(null)}
                onDrop={soltar(d)}
                className="relative rounded-md border px-1 py-2 text-center transition"
                style={{
                  background:
                    soltarEm === d ? "#fff59d" : ativo ? campanhaDo(d).cor : d === hoje ? "#fffde7" : undefined,
                  color: ativo ? "#fff" : undefined,
                  borderColor: d === hoje ? campanhaDo(d).cor : "var(--border-color-subtle, #e5e7eb)",
                  transform: soltarEm === d ? "scale(1.06)" : undefined,
                }}
              >
                <div className="text-xs uppercase opacity-70">{DIAS_CURTOS[x.getDay()]}</div>
                <div className="text-lg font-semibold">{x.getDate()}</div>
                {qtd > 0 && (
                  <span
                    className="text-xs absolute -top-2 -right-2 grid h-5 min-w-5 place-items-center rounded-full px-1 font-bold text-white"
                    style={{ background: temAtraso ? "#e53935" : "#546e7a" }}
                  >
                    {qtd}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setDia(somarDias(dia, 1))}
          className="text-lg rounded-md border border-subtle px-3 py-2 hover:bg-layer-1"
          aria-label="Próximo dia"
        >
          ›
        </button>
        {dia !== hoje && (
          <button
            type="button"
            onClick={() => setDia(hoje)}
            className="text-sm rounded-md px-3 py-2 font-semibold text-white"
            style={{ background: campanhaDo(hoje).cor }}
          >
            Hoje
          </button>
        )}
      </div>
      <p className="text-xs mb-4 text-center text-placeholder">
        Dica: arraste um post-it para outro dia da semana para remarcar.
      </p>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* a folha */}
        <div
          key={dia}
          className="agenda-folha shadow-xl relative flex-1 rounded-md pt-10 pr-6 pb-8 pl-16"
          style={{
            background: "repeating-linear-gradient(#fffdf5 0px, #fffdf5 31px, #dbe7f3 32px), #fffdf5",
            color: "#263238",
            minHeight: 520,
            borderTop: `8px solid ${campanha.cor}`,
          }}
        >
          {/* argolas da agenda */}
          <div className="absolute top-3 right-6 left-16 flex justify-between">
            {Array.from({ length: 12 }).map((_, i) => (
              <span
                // oxlint-disable-next-line react/no-array-index-key -- fixed decoration, never reordered
                key={i}
                className="h-4 w-4 rounded-full"
                style={{ background: "#cfd8dc", boxShadow: "inset 0 2px 3px rgba(0,0,0,.35)" }}
              />
            ))}
          </div>
          {/* margem */}
          <div className="absolute top-0 bottom-0 left-12 w-px" style={{ background: campanha.cor, opacity: 0.5 }} />

          {/* cabeçalho do dia */}
          <div className="mb-4 flex flex-wrap items-end gap-4">
            <span className="agenda-mao leading-none font-bold" style={{ color: campanha.cor, fontSize: 64 }}>
              {data.getDate()}
            </span>
            <div>
              {tituloFolha && (
                <div className="text-sm tracking-widest font-bold uppercase" style={{ color: campanha.cor }}>
                  {tituloFolha}
                </div>
              )}
              <div className="agenda-mao text-xl capitalize">{DIAS_SEMANA[data.getDay()]}</div>
              <div className="text-sm opacity-70">
                {MESES[data.getMonth()]} de {data.getFullYear()}
              </div>
            </div>
            <div
              className="text-xs rounded-full px-3 py-1 font-semibold text-white"
              style={{ background: campanha.cor }}
              title={`Campanha do mês: ${campanha.tema}`}
            >
              🎗 {campanha.nome} · {campanha.tema}
            </div>
            <div className="text-sm ml-auto text-right">
              <div className="agenda-mao text-lg">
                {folha.lista.length === 0
                  ? "Nada pendente"
                  : `${folha.lista.length} ${folha.lista.length === 1 ? "tarefa" : "tarefas"}`}
              </div>
              {folha.concluidas.length > 0 && (
                <div className="text-[#2e7d32]">✓ {folha.concluidas.length} feita(s)</div>
              )}
            </div>
          </div>

          <p className="agenda-mao mb-3 text-[16px] italic" style={{ color: "#37474f" }}>
            “{fraseDoDia(dia)}”
          </p>

          {(datasEspeciais.length > 0 || aniversariantes.length > 0) && (
            <div className="mb-5 flex flex-wrap gap-2">
              {aniversariantes.map((a) => (
                <span
                  key={a.pessoa}
                  className="text-sm agenda-alerta rounded-md px-3 py-1.5 font-semibold"
                  style={{ background: "#fce4ec", color: "#880e4f", border: "2px solid #e91e63" }}
                >
                  🎂 Hoje é aniversário de {a.pessoa}! Dê os parabéns.
                </span>
              ))}
              {datasEspeciais.map((d) => (
                <span
                  key={d}
                  className="text-sm rounded-md px-3 py-1.5 font-semibold"
                  style={{ background: "#e8f5e9", color: "#1b5e20", border: "2px solid #66bb6a" }}
                >
                  📅 {d}
                </span>
              ))}
            </div>
          )}

          {dia >= hoje && (
            <RotinasDoDia
              rotinas={rotinas}
              userId={user.id}
              dia={dia}
              hoje={hoje}
              repetirMin={configDe(user.id).rotinaMin}
            />
          )}

          {dia < hoje && folha.lista.length > 0 && (
            <p className="agenda-mao text-sm mb-4" style={{ color: "#c62828" }}>
              Estas ficaram sem fazer e já passaram para a folha de hoje →
            </p>
          )}

          {folha.lista.length === 0 && folha.concluidas.length === 0 ? (
            <div className="agenda-mao text-2xl py-16 text-center opacity-60">
              {dia >= hoje ? "Folha limpa. Bom trabalho!" : "Tudo o que era deste dia foi feito."}
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-6">
              {folha.lista.map((t) => {
                const cat = categoriaDe(t.priority);
                const d = diaDaTarefa(t);
                const atraso = d && d < hoje ? diasEntre(d, hoje) : 0;
                const projeto = getProjectById(t.project_id);
                return (
                  <div
                    key={t.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
                    className={`agenda-postit relative flex min-h-[180px] cursor-grab flex-col rounded-xs p-3 pt-5 ${atraso > 0 && dia === hoje ? "vencido" : ""}`}
                    style={{
                      background: cat.papel,
                      color: cat.texto,
                      transform: `rotate(${giro(t.id)}deg)`,
                      boxShadow: "0 6px 12px rgba(0,0,0,.18)",
                      opacity: dia < hoje ? 0.75 : 1,
                    }}
                  >
                    <span
                      className="absolute -top-2 left-1/2 h-4 w-16 -translate-x-1/2 rotate-[-3deg] opacity-80"
                      style={{ background: "rgba(255,255,255,.65)", boxShadow: "0 1px 2px rgba(0,0,0,.15)" }}
                    />
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span
                        className="tracking-wider rounded-xs px-1.5 py-0.5 text-[10px] font-bold text-white uppercase"
                        style={{ background: cat.fita }}
                        title={cat.dica}
                      >
                        {cat.nome}
                      </span>
                      <span className="text-[10px] font-semibold opacity-70">
                        {projeto?.identifier}-{t.sequence_id}
                      </span>
                    </div>

                    {atraso > 0 && (
                      <div
                        className="agenda-atraso mb-2 rounded-xs px-2 py-1 text-[11px] font-bold text-white"
                        style={{ background: "#c62828" }}
                      >
                        ⚠ {textoAtraso(atraso)}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => abrir(t)}
                      className="agenda-mao flex-1 text-left text-[15px] leading-snug hover:underline"
                    >
                      {t.name}
                    </button>

                    <div className="mt-2 flex items-center justify-between gap-1">
                      <div className="flex gap-1" title="Mudar a urgência">
                        {CATEGORIAS.map((c) => (
                          <button
                            key={c.prioridade}
                            type="button"
                            aria-label={c.nome}
                            title={c.nome}
                            onClick={() =>
                              c.prioridade !== (t.priority ?? "none") &&
                              void salvar(t, { priority: c.prioridade }, `Agora é "${c.nome}"`)
                            }
                            className="h-3.5 w-3.5 rounded-full border border-black/20"
                            style={{
                              background: c.fita,
                              outline:
                                c.prioridade === (t.priority ?? "none") ? "2px solid rgba(0,0,0,.55)" : undefined,
                              outlineOffset: 1,
                            }}
                          />
                        ))}
                      </div>
                      <div className="flex gap-1">
                        {dia <= hoje && (
                          <button
                            type="button"
                            onClick={() => void mudarDia(t, somarDias(hoje, 1))}
                            className={`${botaoPostit} bg-white/50 hover:bg-white/80`}
                            title="Passar para amanhã"
                          >
                            Amanhã
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => concluir(t)}
                          className={`${botaoPostit} bg-white/70 font-bold hover:bg-white`}
                          title="Marcar como feita"
                        >
                          ✓ Feito
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 truncate text-[10px] opacity-60">{projeto?.name}</div>
                  </div>
                );
              })}

              {/* concluídas: o post-it fica verde com o carimbo FEITO */}
              {folha.concluidas.map((t) => {
                const projeto = getProjectById(t.project_id);
                const novo = carimbo === t.id;
                return (
                  <div
                    key={t.id}
                    className={`agenda-postit relative flex min-h-[180px] flex-col overflow-hidden rounded-xs p-3 pt-5 ${novo ? "acabou" : ""}`}
                    style={{
                      background: FEITO.papel,
                      color: FEITO.texto,
                      transform: `rotate(${giro(t.id)}deg)`,
                      boxShadow: "0 6px 12px rgba(0,0,0,.18)",
                    }}
                  >
                    <span
                      className="absolute -top-2 left-1/2 h-4 w-16 -translate-x-1/2 rotate-[-3deg] opacity-80"
                      style={{ background: "rgba(255,255,255,.65)" }}
                    />
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span
                        className="tracking-wider rounded-xs px-1.5 py-0.5 text-[10px] font-bold text-white uppercase"
                        style={{ background: FEITO.fita }}
                      >
                        ✓ Concluída
                      </span>
                      <span className="text-[10px] font-semibold opacity-70">
                        {projeto?.identifier}-{t.sequence_id}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => abrir(t)}
                      className="agenda-mao flex-1 text-left text-[15px] leading-snug line-through decoration-2 opacity-80"
                    >
                      {t.name}
                    </button>
                    <span
                      className={`agenda-carimbo agenda-mao text-2xl rounded-md px-3 py-1 font-bold ${novo ? "novo" : ""}`}
                      style={{ color: "#1b5e20", border: "3px solid #1b5e20", background: "rgba(255,255,255,.35)" }}
                    >
                      FEITO!
                    </span>
                    <div className="mt-2 flex justify-end">
                      <button
                        type="button"
                        onClick={() => reabrir(t)}
                        className={`${botaoPostit} bg-white/60 hover:bg-white`}
                      >
                        desfazer
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* lateral */}
        <aside className="flex w-full flex-col gap-5 lg:w-[270px]">
          <MeuIndice nome={user.first_name || user.display_name} avatar={user.avatar_url} indice={indice} />

          {permissaoAviso === "default" && (
            <button
              type="button"
              onClick={() => void pedirAvisos()}
              className="text-sm rounded-md px-3 py-2 font-semibold text-white"
              style={{ background: "#c62828" }}
            >
              🔔 Ativar avisos no computador
            </button>
          )}

          <div className="rounded-md border border-subtle p-4">
            <div className="text-sm mb-3 font-semibold">Cores dos post-its</div>
            {[
              ...CATEGORIAS,
              {
                prioridade: "feito",
                nome: "Concluída",
                dica: "Fica verde com o carimbo",
                papel: FEITO.papel,
                fita: FEITO.fita,
              },
            ].map((c) => (
              <div key={c.prioridade} className="text-sm mb-2 flex items-start gap-2">
                <span
                  className="mt-0.5 h-4 w-4 shrink-0 rounded-xs"
                  style={{ background: c.papel, border: `2px solid ${c.fita}` }}
                />
                <span>
                  <span className="block font-medium">{c.nome}</span>
                  <span className="text-xs block text-placeholder">{c.dica}</span>
                </span>
              </div>
            ))}
          </div>

          <NovaRotina workspaceSlug={workspaceSlug} userId={user.id} ehAdmin={ehAdmin} aoCriar={() => void mutate()} />
          {ehAdmin && (
            <NovoAniversario
              workspaceSlug={workspaceSlug}
              estadoConcluido={(pid) => estadoDoGrupo(pid, ["completed"])?.id}
              aoCriar={() => void mutateAniversarios()}
            />
          )}

          <div className="rounded-md border border-subtle p-4">
            <div className="text-sm mb-1 font-semibold">Sem data ({semData.length})</div>
            <p className="text-xs mb-3 text-placeholder">Tarefa sem dia acaba esquecida. Coloque na agenda:</p>
            {semData.length === 0 && <p className="text-xs text-placeholder">Nenhuma. Ótimo!</p>}
            <div className="flex max-h-[360px] flex-col gap-2 overflow-y-auto pr-1">
              {semData.map((t) => {
                const cat = categoriaDe(t.priority);
                return (
                  <div
                    key={t.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}
                    className="text-sm shadow-sm cursor-grab rounded-xs p-2"
                    style={{ background: cat.papel, color: cat.texto }}
                  >
                    <button type="button" onClick={() => abrir(t)} className="agenda-mao text-left leading-snug">
                      {t.name}
                    </button>
                    <div className="mt-1 flex gap-1">
                      <button
                        type="button"
                        onClick={() => void mudarDia(t, hoje)}
                        className={`${botaoPostit} bg-white/70 hover:bg-white`}
                      >
                        Pôr hoje
                      </button>
                      <button
                        type="button"
                        onClick={() => void mudarDia(t, somarDias(hoje, 1))}
                        className={`${botaoPostit} bg-white/50 hover:bg-white`}
                      >
                        Amanhã
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {ehAdmin && (
        <RankingEquipe
          workspaceSlug={workspaceSlug}
          hoje={hoje}
          configDe={configDe}
          salvarConfig={(id, pessoa, c) =>
            void salvarConfig(id, pessoa, c, joinedProjectIds[0], (pid) => estadoDoGrupo(pid, ["completed"])?.id)
          }
        />
      )}
    </div>
  );
});
