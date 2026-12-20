/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Rotinas com horário: o colaborador vê os horários do dia, marca o que fez e recebe aviso na hora.

import { useEffect, useState } from "react";
import { observer } from "mobx-react";
import { setToast } from "@plane/blocks/toast";
// hooks
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
// services
import { IssueService } from "@/services/issue/issue.service";
// local
import type { TRotina, TTarefa } from "./util";
import { deISO, montarNomeRotina } from "./util";

const issueService = new IssueService();

export type TRotinaDoDia = { tarefa: TTarefa; rotina: TRotina };

const agoraHHMM = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

const chaveFeitos = (userId: string, dia: string) => `agenda-rotina-${userId}-${dia}`;
const lerFeitos = (userId: string, dia: string): Record<string, string[]> => {
  try {
    return JSON.parse(localStorage.getItem(chaveFeitos(userId, dia)) ?? "{}");
  } catch {
    return {};
  }
};

export const valeHoje = (r: TRotina, dia: string) => {
  const sem = deISO(dia).getDay();
  return r.todoDia || (sem !== 0 && sem !== 6);
};

// som curto para chamar atenção
const bip = () => {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    o.connect(g);
    g.connect(ctx.destination);
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.start();
    o.stop(ctx.currentTime + 0.6);
  } catch {
    // navegador sem som liberado: tudo bem, o aviso visual continua
  }
};

export const avisarNoComputador = (titulo: string, corpo: string) => {
  if (typeof Notification !== "undefined" && Notification.permission === "granted")
    new Notification(titulo, { body: corpo, tag: titulo });
};

export function RotinasDoDia({
  rotinas,
  userId,
  dia,
  hoje,
  repetirMin,
}: {
  rotinas: TRotinaDoDia[];
  userId: string;
  dia: string;
  hoje: string;
  repetirMin: number;
}) {
  const [feitos, setFeitos] = useState<Record<string, string[]>>(() => lerFeitos(userId, dia));
  const [agora, setAgora] = useState(agoraHHMM());

  useEffect(() => setFeitos(lerFeitos(userId, dia)), [userId, dia]);

  // relógio + aviso na hora de cada rotina (só na folha de hoje)
  useEffect(() => {
    if (dia !== hoje) return;
    const checar = () => {
      const h = agoraHHMM();
      setAgora(h);
      const atuais = lerFeitos(userId, dia);
      for (const { tarefa, rotina } of rotinas) {
        // só o horário mais recente que já passou conta (os antigos não são despejados de uma vez)
        const hor = [...rotina.horarios].reverse().find((x) => x <= h);
        if (!hor || atuais[tarefa.id]?.includes(hor)) continue;
        const chave = `agenda-aviso-rotina-${tarefa.id}-${dia}-${hor}`;
        const ultimo = Number(sessionStorage.getItem(chave) ?? 0);
        // primeiro aviso na hora; depois repete a cada "repetirMin" minutos até marcar (0 = não repete)
        const deveAvisar = !ultimo || (repetirMin > 0 && Date.now() - ultimo >= repetirMin * 60000);
        if (!deveAvisar) continue;
        sessionStorage.setItem(chave, String(Date.now()));
        setToast({
          type: "warning",
          title: `⏰ ${hor} — hora de: ${rotina.titulo}`,
          message: ultimo ? "Ainda não foi marcada. Marque na agenda quando fizer." : "Marque na agenda quando fizer.",
        });
        avisarNoComputador(`Hora de: ${rotina.titulo}`, `Rotina das ${hor}`);
        bip();
      }
    };
    checar();
    const id = setInterval(checar, 30000);
    return () => clearInterval(id);
  }, [rotinas, userId, dia, hoje, repetirMin]);

  const alternar = (tarefaId: string, hor: string) => {
    const atual = lerFeitos(userId, dia);
    const lista = new Set(atual[tarefaId] ?? []);
    if (lista.has(hor)) lista.delete(hor);
    else lista.add(hor);
    atual[tarefaId] = [...lista];
    localStorage.setItem(chaveFeitos(userId, dia), JSON.stringify(atual));
    setFeitos({ ...atual });
  };

  const doDia = rotinas.filter((r) => valeHoje(r.rotina, dia));
  if (!doDia.length) return null;

  return (
    <div className="mb-6 rounded-md p-3" style={{ background: "rgba(144,202,249,.35)", border: "2px dashed #1565c0" }}>
      <div className="agenda-mao text-lg mb-2" style={{ color: "#0b2f5a" }}>
        🔁 Rotinas do dia
      </div>
      <div className="flex flex-col gap-2">
        {doDia.map(({ tarefa, rotina }) => (
          <div key={tarefa.id} className="flex flex-wrap items-center gap-2">
            <span className="agenda-mao min-w-[180px] flex-1 text-[15px]" style={{ color: "#0b2f5a" }}>
              {rotina.titulo}
            </span>
            {rotina.horarios.map((hor, i) => {
              const feito = feitos[tarefa.id]?.includes(hor);
              const proximo = rotina.horarios[i + 1];
              const passou = dia < hoje || (dia === hoje && hor <= agora);
              const eAgora = dia === hoje && hor <= agora && (!proximo || proximo > agora);
              let estilo = { background: "#eceff1", color: "#607d8b" };
              if (feito) estilo = { background: "#2e7d32", color: "#fff" };
              else if (eAgora) estilo = { background: "#f9a825", color: "#3e2723" };
              else if (passou) estilo = { background: "#c62828", color: "#fff" };
              return (
                <button
                  key={hor}
                  type="button"
                  disabled={dia > hoje}
                  onClick={() => alternar(tarefa.id, hor)}
                  className={`text-xs rounded-full px-2.5 py-1 font-bold ${!feito && (eAgora || passou) && dia === hoje ? "agenda-atraso" : ""}`}
                  style={estilo}
                  title={
                    feito
                      ? "Feito (clique para desfazer)"
                      : eAgora
                        ? "É agora! Clique quando fizer"
                        : passou
                          ? "Passou da hora"
                          : "Ainda não chegou a hora"
                  }
                >
                  {feito ? "✓ " : eAgora ? "⏰ " : ""}
                  {hor}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- cadastro de rotina e de aniversário ----------
export const NovaRotina = observer(function NovaRotina({
  workspaceSlug,
  userId,
  ehAdmin,
  aoCriar,
}: {
  workspaceSlug: string;
  userId: string;
  ehAdmin: boolean;
  aoCriar: () => void;
}) {
  const { joinedProjectIds, getProjectById } = useProject();
  const {
    workspace: { getWorkspaceMemberIds },
    getUserDetails,
  } = useMember();
  const [aberto, setAberto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [modo, setModo] = useState<"cada" | "fixo">("cada");
  const [cada, setCada] = useState(2);
  const [de, setDe] = useState(8);
  const [ate, setAte] = useState(18);
  const [fixos, setFixos] = useState("9h, 14h e 17h");
  const [todoDia, setTodoDia] = useState(false);
  const [para, setPara] = useState(userId);
  const [projeto, setProjeto] = useState<string>("");
  const projetoEscolhido = projeto || joinedProjectIds[0];

  const criar = async () => {
    if (!titulo.trim() || !projetoEscolhido) return;
    try {
      await issueService.createIssue(workspaceSlug, projetoEscolhido, {
        name: montarNomeRotina(titulo, modo, cada, de, ate, fixos, todoDia),
        priority: "none",
        assignee_ids: [para],
      });
      setToast({ type: "success", title: "Rotina criada", message: "Ela já aparece na agenda com os horários." });
      setTitulo("");
      setAberto(false);
      aoCriar();
    } catch {
      setToast({ type: "error", title: "Não consegui criar a rotina" });
    }
  };

  if (!aberto)
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="text-sm w-full rounded-md border border-dashed border-subtle px-3 py-2 hover:bg-layer-1"
      >
        🔁 Nova rotina com horário
      </button>
    );

  const campo = "w-full rounded-sm border border-subtle bg-surface-1 px-2 py-1 text-sm";
  return (
    <div className="flex flex-col gap-2 rounded-md border border-subtle p-3">
      <div className="text-sm font-semibold">Nova rotina</div>
      <input
        className={campo}
        placeholder="O que fazer? Ex.: Olhar o Conect e o e-mail"
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
      />
      <div className="text-xs flex gap-3">
        <label className="flex items-center gap-1">
          <input type="radio" checked={modo === "cada"} onChange={() => setModo("cada")} /> A cada X horas
        </label>
        <label className="flex items-center gap-1">
          <input type="radio" checked={modo === "fixo"} onChange={() => setModo("fixo")} /> Horários fixos
        </label>
      </div>
      {modo === "cada" ? (
        <div className="text-xs flex flex-wrap items-center gap-1">
          a cada
          <input
            type="number"
            min={1}
            max={8}
            className="w-12 rounded-sm border border-subtle bg-surface-1 px-1"
            value={cada}
            onChange={(e) => setCada(Number(e.target.value))}
          />
          h, das
          <input
            type="number"
            min={0}
            max={23}
            className="w-12 rounded-sm border border-subtle bg-surface-1 px-1"
            value={de}
            onChange={(e) => setDe(Number(e.target.value))}
          />
          h às
          <input
            type="number"
            min={0}
            max={23}
            className="w-12 rounded-sm border border-subtle bg-surface-1 px-1"
            value={ate}
            onChange={(e) => setAte(Number(e.target.value))}
          />
          h
        </div>
      ) : (
        <input
          className={campo}
          placeholder="Ex.: 9h, 14h e 17h30"
          value={fixos}
          onChange={(e) => setFixos(e.target.value)}
        />
      )}
      <label className="text-xs flex items-center gap-1">
        <input type="checkbox" checked={todoDia} onChange={(e) => setTodoDia(e.target.checked)} /> Também no fim de
        semana
      </label>
      {ehAdmin && (
        <label className="text-xs">
          Para quem
          <select className={campo} value={para} onChange={(e) => setPara(e.target.value)}>
            {getWorkspaceMemberIds(workspaceSlug).map((id) => {
              const u = getUserDetails(id);
              return (
                <option key={id} value={id}>
                  {u ? `${u.first_name} ${u.last_name}`.trim() || u.display_name : id}
                </option>
              );
            })}
          </select>
        </label>
      )}
      {joinedProjectIds.length > 1 && (
        <label className="text-xs">
          Projeto
          <select className={campo} value={projetoEscolhido} onChange={(e) => setProjeto(e.target.value)}>
            {joinedProjectIds.map((id) => (
              <option key={id} value={id}>
                {getProjectById(id)?.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setAberto(false)} className="text-xs px-2 py-1 opacity-70">
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void criar()}
          className="text-xs rounded-sm px-3 py-1 font-semibold text-white"
          style={{ background: "#1565c0" }}
        >
          Criar rotina
        </button>
      </div>
    </div>
  );
});

export const NovoAniversario = observer(function NovoAniversario({
  workspaceSlug,
  estadoConcluido,
  aoCriar,
}: {
  workspaceSlug: string;
  estadoConcluido: (projectId: string) => string | undefined;
  aoCriar: () => void;
}) {
  const { joinedProjectIds } = useProject();
  const [aberto, setAberto] = useState(false);
  const [pessoa, setPessoa] = useState("");
  const [data, setData] = useState("");
  const criar = async () => {
    const projeto = joinedProjectIds[0];
    const [, mes, dia] = data.split("-");
    if (!pessoa.trim() || !dia || !projeto) return;
    try {
      await issueService.createIssue(workspaceSlug, projeto, {
        name: `Aniversário de ${pessoa.trim()} · ${dia}/${mes}`,
        priority: "none",
        state_id: estadoConcluido(projeto),
      });
      setToast({ type: "success", title: "Aniversário cadastrado", message: "No dia, a agenda de todos vai avisar." });
      setPessoa("");
      setData("");
      setAberto(false);
      aoCriar();
    } catch {
      setToast({ type: "error", title: "Não consegui cadastrar" });
    }
  };
  if (!aberto)
    return (
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="text-sm w-full rounded-md border border-dashed border-subtle px-3 py-2 hover:bg-layer-1"
      >
        🎂 Cadastrar aniversário
      </button>
    );
  const campo = "w-full rounded-sm border border-subtle bg-surface-1 px-2 py-1 text-sm";
  return (
    <div className="flex flex-col gap-2 rounded-md border border-subtle p-3">
      <div className="text-sm font-semibold">Aniversário de alguém da equipe</div>
      <input className={campo} placeholder="Nome" value={pessoa} onChange={(e) => setPessoa(e.target.value)} />
      <input className={campo} type="date" value={data} onChange={(e) => setData(e.target.value)} />
      <p className="text-xs text-placeholder">Só o dia e o mês importam; o ano pode ser qualquer um.</p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setAberto(false)} className="text-xs px-2 py-1 opacity-70">
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => void criar()}
          className="text-xs rounded-sm px-3 py-1 font-semibold text-white"
          style={{ background: "#e91e63" }}
        >
          Cadastrar
        </button>
      </div>
    </div>
  );
});
