/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

// Funções e constantes da agenda de papel (Super Seg). Textos em pt-BR de propósito.

import type { TIssue, TIssuePriorities } from "@plane/types";

export type TTarefa = Pick<
  TIssue,
  "id" | "name" | "priority" | "state_id" | "project_id" | "sequence_id" | "start_date" | "target_date" | "completed_at"
>;

export type TCategoria = {
  prioridade: TIssuePriorities;
  nome: string;
  dica: string;
  papel: string;
  fita: string;
  texto: string;
  peso: number;
};

export const CATEGORIAS: TCategoria[] = [
  {
    prioridade: "urgent",
    nome: "Urgente",
    dica: "Fazer agora",
    papel: "#ff8a80",
    fita: "#e53935",
    texto: "#5d0d0d",
    peso: 2,
  },
  {
    prioridade: "high",
    nome: "Essencial",
    dica: "Não pode passar de hoje",
    papel: "#ffb74d",
    fita: "#ef6c00",
    texto: "#4a2600",
    peso: 1.5,
  },
  {
    prioridade: "medium",
    nome: "Não esquecer",
    dica: "Coisa simples que escapa",
    papel: "#fff176",
    fita: "#f9a825",
    texto: "#4a3f00",
    peso: 1.2,
  },
  {
    prioridade: "low",
    nome: "Pode esperar",
    dica: "Quando sobrar tempo",
    papel: "#d1c4e9",
    fita: "#5e35b1",
    texto: "#26114f",
    peso: 1,
  },
  {
    prioridade: "none",
    nome: "Rotina",
    dica: "Do dia a dia, com horário",
    papel: "#90caf9",
    fita: "#1565c0",
    texto: "#0b2f5a",
    peso: 1,
  },
];
export const FEITO = { papel: "#b9f6ca", fita: "#1b5e20", texto: "#0b3d17" };

export const categoriaDe = (p: TIssuePriorities | null | undefined) =>
  CATEGORIAS.find((c) => c.prioridade === (p ?? "none")) ?? CATEGORIAS[4];

export const DIAS_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];
export const DIAS_CURTOS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

// ---------- datas ("aaaa-mm-dd" no fuso do computador) ----------
export const paraISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const deISO = (s: string) => {
  const [a, m, d] = s.split("-").map(Number);
  return new Date(a, m - 1, d);
};
export const somarDias = (s: string, n: number) => {
  const d = deISO(s);
  d.setDate(d.getDate() + n);
  return paraISO(d);
};
export const diasEntre = (de: string, ate: string) =>
  Math.round((deISO(ate).getTime() - deISO(de).getTime()) / 86400000);
export const diaDaTarefa = (t: TTarefa) => t.target_date || t.start_date || null;
export const giro = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 997;
  return ((h % 7) - 3) * 0.7;
};
export const textoAtraso = (dias: number) =>
  dias === 1 ? "Atrasada desde ontem" : `Faz ${dias} dias que esta tarefa está atrasada`;

// ---------- rotinas com horário ----------
// O horário fica no próprio título da tarefa, por exemplo:
//   "Olhar o Conect e o e-mail · a cada 2h, das 8h às 18h"
//   "Conferir o caixa · às 9h, 14h e 17h30"
// Por padrão a rotina vale de segunda a sexta; com "todo dia" no título vale também no fim de semana.
export type TRotina = { titulo: string; horarios: string[]; todoDia: boolean; texto: string };

const hora = (h: number, m = 0) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

export const lerRotina = (nome: string): TRotina | null => {
  const [titulo, ...resto] = nome.split("·");
  const texto = resto.join("·").trim();
  if (!texto) return null;
  const todoDia = /todo dia|todos os dias/i.test(texto);
  const cada = texto.match(/a cada\s*(\d+)\s*h/i);
  if (cada) {
    const passo = Math.max(1, Number(cada[1]));
    const janela = texto.match(/das\s*(\d{1,2})\s*h\D+(\d{1,2})\s*h/i);
    const ini = janela ? Number(janela[1]) : 8;
    const fim = janela ? Number(janela[2]) : 18;
    const horarios: string[] = [];
    for (let h = ini; h <= fim; h += passo) horarios.push(hora(h));
    return { titulo: titulo.trim(), horarios, todoDia, texto };
  }
  const fixos = texto.match(/às\s+(.+)/i);
  if (fixos) {
    const horarios = [...fixos[1].matchAll(/(\d{1,2})\s*(?:h|:)\s*(\d{2})?/g)]
      .map((m) => hora(Number(m[1]), Number(m[2] ?? 0)))
      .sort();
    if (horarios.length) return { titulo: titulo.trim(), horarios, todoDia, texto };
  }
  return null;
};

export const montarNomeRotina = (
  titulo: string,
  modo: "cada" | "fixo",
  cadaHoras: number,
  de: number,
  ate: number,
  fixos: string,
  todoDia: boolean
) => {
  const sufixo = todoDia ? ", todo dia" : "";
  if (modo === "cada") return `${titulo.trim()} · a cada ${cadaHoras}h, das ${de}h às ${ate}h${sufixo}`;
  return `${titulo.trim()} · às ${fixos.trim()}${sufixo}`;
};

// ---------- aniversários ----------
// Cadastrados como tarefa com o título "Aniversário de Fulana · 15/03" (fica concluída, só serve de cadastro).
export const PREFIXO_ANIVERSARIO = "Aniversário de ";
export const lerAniversario = (nome: string) => {
  const m = nome.match(/^Aniversário de (.+?)\s*·\s*(\d{1,2})\/(\d{1,2})/);
  return m ? { pessoa: m[1].trim(), dia: Number(m[2]), mes: Number(m[3]) } : null;
};

// ---------- configuração dos avisos por colaborador (definida pelo administrador) ----------
// Guardada como tarefa concluída com o título "Config agenda · Fulano · <id do usuário> · atrasadas=60 · rotina=0".
export type TConfigAvisos = { cobrancaMin: number; rotinaMin: number };
export const CONFIG_PADRAO: TConfigAvisos = { cobrancaMin: 60, rotinaMin: 0 };
export const PREFIXO_CONFIG = "Config agenda";
export const lerConfig = (nome: string) => {
  if (!nome.startsWith(PREFIXO_CONFIG)) return null;
  const id = nome.match(/·\s*([0-9a-f-]{36})\s*·/)?.[1];
  const cobranca = nome.match(/atrasadas=(\d+)/)?.[1];
  const rotina = nome.match(/rotina=(\d+)/)?.[1];
  if (!id) return null;
  return {
    userId: id,
    cobrancaMin: cobranca ? Number(cobranca) : CONFIG_PADRAO.cobrancaMin,
    rotinaMin: rotina ? Number(rotina) : CONFIG_PADRAO.rotinaMin,
  };
};
export const montarConfig = (pessoa: string, userId: string, c: TConfigAvisos) =>
  `${PREFIXO_CONFIG} · ${pessoa} · ${userId} · atrasadas=${c.cobrancaMin} · rotina=${c.rotinaMin}`;

// ---------- pontuação ----------
export type TIndice = {
  indice: number | null;
  pontos: number;
  noPrazo: number;
  comAtraso: number;
  semPrazo: number;
  atrasadasAbertas: number;
  pontualidade: number | null;
  emDia: number | null;
};

export const NIVEIS = [
  { min: 85, nome: "Mandando muito bem", cor: "#1b5e20", emoji: "🏆" },
  { min: 70, nome: "Mandando bem", cor: "#2e7d32", emoji: "👍" },
  { min: 50, nome: "Dá para melhorar", cor: "#ef6c00", emoji: "⚠️" },
  { min: 0, nome: "Precisa de atenção", cor: "#c62828", emoji: "🔴" },
];
export const nivelDe = (indice: number | null) => (indice === null ? null : NIVEIS.find((n) => indice >= n.min)!);

/**
 * Calcula o índice (0 a 100) e os pontos dos últimos 30 dias.
 * - Índice: 60% pontualidade (concluídas no prazo / concluídas com prazo)
 *   + 40% em dia (1 - atrasadas em aberto / (atrasadas em aberto + concluídas)).
 *   Compara proporções, então quem tem mais tarefas não leva vantagem só pelo volume.
 * - Pontos (para o ranking desempatar e para motivar): no prazo +10, com atraso +4, sem prazo +3,
 *   atrasada em aberto -2 por dia (no máximo -20 por tarefa). Tudo multiplicado pelo peso da urgência.
 * - Com menos de 3 tarefas no período, não dá índice (poucos dados).
 */
export const calcularIndice = (
  tarefas: TTarefa[],
  grupoDoEstado: (t: TTarefa) => string | undefined,
  hoje: string
): TIndice => {
  const inicio = somarDias(hoje, -30);
  let noPrazo = 0;
  let comAtraso = 0;
  let semPrazo = 0;
  let atrasadasAbertas = 0;
  let pontos = 0;
  for (const t of tarefas) {
    if (lerRotina(t.name) || lerAniversario(t.name) || lerConfig(t.name)) continue;
    const peso = categoriaDe(t.priority).peso;
    const grupo = grupoDoEstado(t);
    if (grupo === "cancelled") continue;
    if (grupo === "completed") {
      if (!t.completed_at) continue;
      const feitoEm = paraISO(new Date(t.completed_at));
      if (feitoEm < inicio) continue;
      if (!t.target_date) {
        semPrazo++;
        pontos += 3 * peso;
      } else if (feitoEm <= t.target_date) {
        noPrazo++;
        pontos += 10 * peso;
      } else {
        comAtraso++;
        pontos += 4 * peso;
      }
    } else {
      const d = diaDaTarefa(t);
      if (d && d < hoje) {
        atrasadasAbertas++;
        pontos -= Math.min(20, 2 * diasEntre(d, hoje)) * peso;
      }
    }
  }
  const concluidas = noPrazo + comAtraso + semPrazo;
  const comPrazo = noPrazo + comAtraso;
  const pontualidade = comPrazo ? noPrazo / comPrazo : null;
  const emDia = concluidas + atrasadasAbertas ? 1 - atrasadasAbertas / (concluidas + atrasadasAbertas) : null;
  let indice: number | null = null;
  if (concluidas + atrasadasAbertas >= 3 && emDia !== null) {
    indice = Math.round(100 * (pontualidade === null ? emDia : 0.6 * pontualidade + 0.4 * emDia));
  }
  return { indice, pontos: Math.round(pontos), noPrazo, comAtraso, semPrazo, atrasadasAbertas, pontualidade, emDia };
};

// ---------- cabeçalho do dia ----------
export const FRASES = [
  "Feito é melhor que perfeito. Comece pela primeira tarefa.",
  "Cuidar das pequenas coisas é o que evita os grandes problemas.",
  "Segurança se faz todo dia, um detalhe de cada vez.",
  "Quem anota não esquece. Quem confere não erra.",
  "Um cliente bem atendido hoje é a indicação de amanhã.",
  "Organização é fazer hoje o que facilita o amanhã.",
  "A tarefa mais chata do dia fica menor quando é a primeira.",
  "Constância vence talento quando o talento não aparece.",
  "Prazo cumprido é confiança conquistada.",
  "Ninguém faz tudo, mas cada um pode fazer a sua parte muito bem.",
  "Pergunte antes, corrija menos.",
  "O trabalho em equipe divide a tarefa e multiplica o resultado.",
  "Atrasou? Resolva agora e siga em frente.",
  "Pequenos avanços todos os dias viram grandes resultados.",
  "Fazer bem feito da primeira vez é a forma mais rápida de trabalhar.",
  "Um laudo caprichado fala pela empresa inteira.",
  "Responder rápido também é cuidar do cliente.",
  "Foco no que importa: termine antes de começar outra coisa.",
  "Hoje é um bom dia para zerar a agenda.",
  "Disciplina é lembrar do que você quer quando a vontade passa.",
  "Cada tarefa concluída é um passo a menos e uma vitória a mais.",
  "Quem cuida da vida dos outros trabalha com propósito.",
  "Não deixe para depois o que leva dois minutos.",
  "Seu esforço de hoje é o resultado da equipe amanhã.",
  "Planejar o dia leva cinco minutos e economiza horas.",
  "Erro comunicado cedo é problema resolvido pela metade.",
  "Faça o simples bem feito, todos os dias.",
  "Uma agenda em dia é uma cabeça tranquila.",
  "Gentileza no atendimento também é produtividade.",
  "Termine o dia sabendo o que fazer amanhã.",
];
export const fraseDoDia = (dia: string) =>
  FRASES[((diasEntre("2026-01-01", dia) % FRASES.length) + FRASES.length) % FRASES.length];

// Campanha de saúde de cada mês: a cor do dia na folha segue a campanha.
export const CAMPANHAS = [
  { nome: "Janeiro Branco", tema: "saúde mental", cor: "#78909c" },
  { nome: "Fevereiro Roxo", tema: "lúpus, fibromialgia e Alzheimer", cor: "#7b1fa2" },
  { nome: "Março Lilás", tema: "prevenção do câncer de colo do útero", cor: "#9c64c8" },
  { nome: "Abril Verde", tema: "segurança e saúde no trabalho", cor: "#2e7d32" },
  { nome: "Maio Amarelo", tema: "segurança no trânsito", cor: "#f9a825" },
  { nome: "Junho Vermelho", tema: "doação de sangue", cor: "#c62828" },
  { nome: "Julho Amarelo", tema: "prevenção das hepatites virais", cor: "#f9a825" },
  { nome: "Agosto Dourado", tema: "aleitamento materno", cor: "#b8860b" },
  { nome: "Setembro Amarelo", tema: "prevenção do suicídio", cor: "#f9a825" },
  { nome: "Outubro Rosa", tema: "prevenção do câncer de mama", cor: "#e91e63" },
  { nome: "Novembro Azul", tema: "saúde do homem e câncer de próstata", cor: "#1565c0" },
  { nome: "Dezembro Vermelho", tema: "prevenção do HIV e da aids", cor: "#c62828" },
];
export const campanhaDo = (dia: string) => CAMPANHAS[deISO(dia).getMonth()];

// Datas fixas (dia/mês). Inclui datas de saúde e segurança do trabalho, importantes para a Super Seg.
const DATAS_FIXAS: Record<string, string> = {
  "01-01": "Ano Novo",
  "20-01": "Dia do Farmacêutico",
  "08-03": "Dia Internacional da Mulher",
  "15-03": "Dia do Consumidor",
  "07-04": "Dia Mundial da Saúde",
  "21-04": "Tiradentes (feriado)",
  "28-04": "Dia Mundial em Memória das Vítimas de Acidentes de Trabalho",
  "01-05": "Dia do Trabalho (feriado)",
  "12-05": "Dia da Enfermagem",
  "05-06": "Dia Mundial do Meio Ambiente",
  "27-07": "Dia Nacional de Prevenção de Acidentes do Trabalho",
  "07-09": "Independência do Brasil (feriado)",
  "21-09": "Dia Nacional de Luta da Pessoa com Deficiência",
  "10-10": "Dia Mundial da Saúde Mental",
  "12-10": "Nossa Senhora Aparecida (feriado)",
  "18-10": "Dia do Médico",
  "02-11": "Finados (feriado)",
  "15-11": "Proclamação da República (feriado)",
  "20-11": "Dia da Consciência Negra (feriado)",
  "27-11": "Dia do Técnico de Segurança do Trabalho",
  "24-12": "Véspera de Natal",
  "25-12": "Natal (feriado)",
  "31-12": "Véspera de Ano Novo",
};
export const datasDoDia = (dia: string) => {
  const d = deISO(dia);
  const chave = `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  return DATAS_FIXAS[chave] ? [DATAS_FIXAS[chave]] : [];
};
