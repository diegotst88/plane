/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ChatOutline, MailOutline } from "@makeplane/propel/icons";
import { EProductSubscriptionEnum } from "@plane/types";
// plane imports
import { cn } from "@plane/utils";

export type TPlanFeatureData = React.ReactNode | boolean | null;

// TODO: we should change this type and use TProductSubscriptionType instead. Need changes in common constants.
export type TPlanePlans = "free" | "one" | "pro" | "business" | "enterprise";

export type TPlanDetail = {
  id: EProductSubscriptionEnum;
  name: React.ReactNode;
  monthlyPrice?: number;
  yearlyPrice?: number;
  monthlyPriceSecondaryDescription?: React.ReactNode;
  yearlyPriceSecondaryDescription?: React.ReactNode;
  buttonCTA?: React.ReactNode;
  isActive: boolean;
};

type TPlanFeatureDetails = {
  title: React.ReactNode;
  description?: React.ReactNode;
  selfHostedDescription?: React.ReactNode;
  comingSoon?: boolean;
  selfHostedOnly?: boolean;
  cloud: Record<TPlanePlans, TPlanFeatureData>;
  "self-hosted"?: Record<TPlanePlans, TPlanFeatureData>;
};

type TPlansComparisonDetails = {
  id: string;
  title: React.ReactNode;
  comingSoon?: boolean;
  cloudOnly?: boolean;
  selfHostedOnly?: boolean;
  features: TPlanFeatureDetails[];
};

type PlanePlans = {
  planDetails: Record<TPlanePlans, TPlanDetail>;
  planHighlights: Record<TPlanePlans, string[]>;
  planComparison: TPlansComparisonDetails[];
};

function ForumIcon({ className }: { className?: string }) {
  return <ChatOutline className={cn(className, "size-5 text-secondary")} />;
}

export function ComingSoonBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "w-fit rounded-sm bg-accent-primary px-1.5 py-0.5 text-caption-2xs-semibold whitespace-nowrap text-on-color",
        className
      )}
    >
      EM BREVE
    </span>
  );
}

export const PLANS_LIST: TPlanePlans[] = ["free", "one", "pro", "business", "enterprise"];

export const PLANS_COMPARISON_LIST: TPlansComparisonDetails[] = [
  {
    id: "project-work-tracking",
    title: "Acompanhamento de projetos + trabalho",
    features: [
      {
        title: "Projetos",
        description: "Adicione projetos para organizar itens de trabalho, ciclos e módulos.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Itens de trabalho",
        description:
          "Registre o trabalho em itens de trabalho, defina propriedades para acompanhamento e adicione a ciclos ou módulos.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Comentários",
        description: "Responda a itens de trabalho, mencione membros com @ e troque ideias sem sair do Plane.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Ciclos",
        description: "Acompanhe o trabalho em períodos com frequências diferentes.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Módulos",
        description: "Agrupe trabalho recorrente em módulos com seus próprios líderes.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Intake",
        description: "Veja sugestões e comentários de leitores e convidados antes de adicioná-los ao projeto.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Estimativas",
        description: "Meça o esforço em pontos com o sistema que funciona para você.",
        cloud: {
          free: "Basic",
          one: "Basic",
          pro: "Advanced",
          business: "Advanced",
          enterprise: "Advanced",
        },
      },
    ],
  },
  {
    id: "project-work-management",
    title: "Gestão de projetos + trabalho",
    features: [
      {
        title: "Operações em massa",
        description: "Adicione vários itens de trabalho a ciclos ou módulos, transfira-os ou edite suas propriedades.",
        cloud: {
          free: false,
          one: "Limited props",
          pro: "All props",
          business: (
            <span className="flex flex-col items-end gap-1 lg:items-center">
              <ComingSoonBadge />
              Transferências e conversões de itens de trabalho
            </span>
          ),
          enterprise: (
            <span className="flex flex-col items-end gap-1 lg:items-center">
              <ComingSoonBadge />
              Transferências e conversões de itens de trabalho
            </span>
          ),
        },
      },
      {
        title: "Controle de tempo + registros de trabalho",
        description:
          "Registre o tempo por item de trabalho, veja relatórios consolidados e filtre conforme a necessidade.",
        cloud: {
          free: false,
          one: "Basic",
          pro: "Historical timesheets",
          business: "Historical timesheets\nand approvals",
          enterprise: "Historical timesheets\nand approvals",
        },
      },
      {
        title: "Active Cycles",
        description: "Veja todos os ciclos em andamento em todos os projetos.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Tipos de item de trabalho",
        description: "Crie seus próprios tipos de item de trabalho com suas propriedades.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Propriedades personalizadas",
        description: "Crie suas próprias propriedades e aplique-as ao espaço de trabalho ou projeto.",
        cloud: {
          free: false,
          one: false,
          pro: "Project-level\ncustom properties",
          business: "Workspace-level\nproperties and roll-ups",
          enterprise: "Workspace-level\nproperties and roll-ups",
        },
      },
      {
        title: "Dependências no Gantt",
        description: "Ajuste visualmente os prazos de itens de trabalho dependentes no layout de Gantt.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Transferências de itens de trabalho",
        description: "Mova um item de trabalho de um projeto ou ciclo para outro.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Transferência automática de itens de trabalho do ciclo",
        description:
          "Transfira itens de trabalho incompletos de um ciclo concluído para o próximo ciclo ou para o estado padrão do projeto.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Epics",
        description: "Organize trabalhos de longo prazo em Epics que reúnem itens de trabalho, ciclos e módulos.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Iniciativas",
        description: "Crie iniciativas para agrupar vários Epics.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Pontos de controle",
        description:
          "Adicione marcos a projetos, Epics e iniciativas para manter a equipe no rumo e acompanhar o progresso.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Resumo do módulo",
        description: "Assim como no resumo dos ciclos, veja detalhes e gráficos de progresso de cada módulo.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Atribuição automática em módulos",
        description:
          "Escolha regras de atribuição para itens de trabalho em um módulo: linear, rodízio ou por capacidade.",
        cloud: {
          free: false,
          one: false,
          pro: "Linear",
          business: "Round-robin and Capacity",
          enterprise: "Round-robin and Capacity",
        },
      },
      // {
      //   title: "Project Overview",
      //   description: "See just-in-time snapshots of your project with\nessential metrics.",
      //   comingSoon: true,
      //   cloud: {
      //     free: false,
      //     one: false,
      //     pro: true,
      //     business: true,
      //     enterprise: true,
      //   },
      // },
      {
        title: "Projetos públicos, privados e secretos",
        description:
          "Projetos públicos ficam visíveis e acessíveis a todos. Os privados ficam visíveis, mas exigem aprovação para entrar. Projetos secretos não ficam visíveis nem acessíveis.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Situação dos projetos",
        description: "Veja todos os projetos por estado, destacando os que precisam de atenção e os que estão em dia.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      // {
      //   title: "Project Updates",
      //   description:
      //     "Keep stakeholders in the loop with a dedicated\nspace for updates that everyone in the project can\nsee.",
      //   comingSoon: true,
      //   cloud: {
      //     free: false,
      //     one: false,
      //     pro: true,
      //     business: true,
      //     enterprise: true,
      //   },
      // },
      {
        title: "Modelos de item de trabalho predefinidos",
        description:
          "Escolha entre os modelos de item de trabalho disponíveis, que personalizam tipos e propriedades para vários casos de uso.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Ciclos do espaço da equipe",
        description: "Veja vários ciclos de vários projetos ao mesmo tempo.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Modelos de projeto",
        description: "Salve estados, fluxos, automações e outras configurações do projeto como modelos.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Linhas de base e desvios",
        description: "Defina linhas de base para o andamento dos projetos e analise os desvios.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Comunicações agendadas",
        description: "Agende relatórios, notificações e mensagens para ferramentas de terceiros.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Responsáveis do Intake",
        description: "Atribuir por padrão a um membro os itens de trabalho aprovados no Intake.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "SLAs personalizados",
        description: "Defina matrizes de SLA para itens de trabalho com prazo crítico.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Formulários do Intake",
        description: "Receba itens de trabalho no Intake por formulários web externos.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "E-mails para o Intake",
        description: "Receba um endereço de e-mail para registrar itens de trabalho direto no Intake do projeto.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
    ],
  },
  {
    id: "visualization",
    title: "Visualização",
    features: [
      {
        title: "Layouts",
        description:
          "Escolha entre os layouts de lista, quadro, calendário, Gantt ou planilha para seus itens de trabalho.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Visualizações",
        description: "Salve ordenação, filtros e opções de exibição de um layout em uma visualização.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Visualizações compartilhadas",
        description: "Escolha alguns membros para compartilhar uma visualização.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Publicar visualizações",
        description: "Publique uma visualização na internet e deixe seus clientes interagirem com ela.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Painéis e widgets",
        description: "Crie seus próprios painéis com widgets e tipos de dados personalizados.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
    ],
  },
  {
    id: "analytics-reports",
    title: "Análises + relatórios",
    features: [
      {
        title: "Gráficos de progresso",
        description:
          "Acompanhe o progresso de ciclos, módulos e visões gerais em todo o Plane sem abrir painéis ou Análises.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Relatórios de ciclo",
        description:
          "Gere relatórios do ciclo durante e depois dele. Consulte os relatórios a qualquer momento por links permanentes.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Análises",
        description: "Retrospectiva, análises sob demanda e previsões.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      // {
      //   title: "Time Capsule",
      //   description: "Go back in your project's timeline and see point-in-\ntime snapshots.",
      //   comingSoon: true,
      //   cloud: {
      //     free: false,
      //     one: false,
      //     pro: false,
      //     business: true,
      //     enterprise: true,
      //   },
      // },
      {
        title: "Análises avançadas de páginas",
        description:
          "Veja quem está vendo, compartilhando e comentando suas páginas, além de outras informações úteis.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Relatórios personalizados",
        description: "Gere relatórios por qualquer dimensão e métrica do projeto ou espaço de trabalho.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
    ],
  },
  {
    id: "navigation",
    title: "Navegação",
    features: [
      {
        title: "Power K",
        description: "Acesse quase tudo no Plane direto pelo teclado.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      // {
      //   title: "Search",
      //   description: "Search via natural-language queries, operators, or\nPQL",
      //   cloud: {
      //     free: "Basic text search",
      //     one: "Basic text search",
      //     pro: (
      //       <span className="flex flex-col items-end lg:items-center gap-1">
      //         <span className="bg-[#3f76ff] text-on-color text-caption-2xs-semibold p-0.5 w-fit whitespace-nowrap rounded-xs">
      //           COMING SOON
      //         </span>
      //         Operator capsules from text or PQL
      //       </span>
      //     ),
      //     business: (
      //       <span className="flex flex-col items-end lg:items-center gap-1">
      //         <span className="bg-[#3f76ff] text-on-color text-caption-2xs-semibold p-0.5 w-fit whitespace-nowrap rounded-xs">
      //           COMING SOON
      //         </span>
      //         Operator capsules from text or PQL
      //       </span>
      //     ),
      //     enterprise: (
      //       <span className="flex flex-col items-end lg:items-center gap-1">
      //         <span className="bg-[#3f76ff] text-on-color text-caption-2xs-semibold p-0.5 w-fit whitespace-nowrap rounded-xs">
      //           COMING SOON
      //         </span>
      //         Operator capsules from text or PQL
      //       </span>
      //     ),
      //   },
      // },
      {
        title: "PQL",
        description:
          "Use a Plane Query Language na busca, com suporte a operadores booleanos. Em breve, você poderá buscar em linguagem natural.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
    ],
  },
  {
    id: "workspace-user-management",
    title: "Gestão de espaço de trabalho e usuários",
    features: [
      {
        title: "Limite de membros",
        description: "Número de licenças que podem usar os recursos de gestão de projetos e trabalho",
        selfHostedDescription: "Number of users that our standard infra supports\nIncrease infra to get more users",
        cloud: {
          free: "12",
          one: "",
          pro: "Unlimited",
          business: "Unlimited",
          enterprise: "Unlimited",
        },
        "self-hosted": {
          free: "~50",
          one: "~50",
          pro: "~200",
          business: "~200",
          enterprise: "Unlimited",
        },
      },
      {
        title: "Funções",
        description: "Escolha uma das quatro funções predefinidas ou crie funções personalizadas com RBAC.",
        cloud: {
          free: "Basic",
          one: "Basic",
          pro: "Pre-defined roles",
          business: "RBAC",
          enterprise: "GAC",
        },
      },
      {
        title: "Convidados",
        description: "Permita que alguns usuários vejam tudo ou só os próprios itens de trabalho em um projeto.",
        cloud: {
          free: false,
          one: "5 per paid member",
          pro: "5 per paid member",
          business: "5 per paid member",
          enterprise: "5 per paid member",
        },
      },
      {
        title: "Aprovações",
        description:
          "Defina aprovações de espaço de trabalho, projeto e tipo de item de trabalho para administradores designados.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Interface de administração",
        description:
          "Tenha uma visão de administrador para gerenciar configurações do espaço de trabalho e dos projetos.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Registros de atividade do espaço de trabalho",
        description: "Veja logs de atividade filtráveis de todo o espaço de trabalho.",
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Logs de auditoria via API",
        description:
          "Veja o log de auditoria de todo o espaço de trabalho e use APIs para enviar a atividade do Plane a sistemas de conformidade.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
    ],
  },
  {
    id: "automations-workflows",
    title: "Automações e fluxos de trabalho",
    features: [
      {
        title: "Gatilho e ação",
        description: "Escolha um gatilho e a ação correspondente para cada fluxo de automação.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Automação com decisões e repetições",
        description: "Use ações como gatilhos sem limite em um fluxo de automação.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Número de automações",
        description: "Número total de fluxos de automação no seu espaço de trabalho",
        cloud: {
          free: false,
          one: false,
          pro: "5,000",
          business: "10,000",
          enterprise: "Unlimited",
        },
      },
    ],
  },
  {
    id: "knowledge-management",
    title: "Gestão do conhecimento",
    features: [
      {
        title: "Páginas",
        description: "Crie bases de conhecimento acessíveis e compartilháveis para suas equipes.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Colaboração em tempo real",
        description: "Edite uma página junto com membros do projeto, equipe ou espaço de trabalho.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Incorporação de itens de trabalho",
        description: "Incorpore itens de trabalho de qualquer projeto do qual você participa.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Vínculo com itens de trabalho",
        description: "Vincule páginas aos itens de trabalho em uma seção própria dos detalhes do item.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Publicar",
        description:
          "Publique suas páginas para usuários externos e deixe que comentem sem entrar no seu espaço de trabalho.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Wiki",
        description: "Crie wikis ou bases de conhecimento para toda a empresa sem criar um projeto.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Exportações",
        description: "Exporte o conteúdo da página em PDF ou documentos compatíveis com Word.",
        cloud: {
          free: false,
          one: false,
          pro: "One download\nat a time",
          business: "Queued downloads",
          enterprise: "Queued downloads",
        },
      },
      {
        title: "Modelos",
        description: "Use páginas como modelos para seu projeto, equipe ou espaço de trabalho.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Versões",
        description: "Veja versões restauráveis das edições das suas páginas.",
        cloud: {
          free: false,
          one: false,
          pro: "2 days",
          business: "3 months",
          enterprise: "Unlimited",
        },
      },
      {
        title: "Bancos de dados + fórmulas",
        description: "Coloque bancos de dados e fórmulas em uma página sem perder textos, imagens ou outros conteúdos.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Páginas aninhadas",
        description: "Páginas dentro de páginas: organize como achar melhor.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: "Word-compatible + other format downloads",
          enterprise: "Word-compatible + other format downloads",
        },
      },
    ],
  },
  {
    id: "importers",
    title: "Importadores",
    features: [
      {
        title: "Jira",
        description: "Importe seus itens de trabalho e membros do Jira.",
        cloud: {
          free: "Without custom props",
          one: "Without custom props",
          pro: "With custom props",
          business: "With custom props",
          enterprise: "With custom props",
        },
      },
      {
        title: "GitHub",
        description: "Importe seus itens de trabalho e membros do GitHub.",
        cloud: {
          free: "Without custom props",
          one: "Without custom props",
          pro: "With custom props",
          business: "With custom props",
          enterprise: "With custom props",
        },
      },
    ],
  },
  {
    id: "integrations",
    title: "Integrações",
    comingSoon: true,
    features: [
      {
        title: "GitHub",
        description:
          "Sincronize itens de trabalho e estados do Plane com o GitHub. Atualize o GitHub automaticamente com a atividade do Plane e vice-versa.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Slack",
        description: "Receba a atividade do Plane no Slack e use comandos / no Slack para fazer alterações no Plane.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Zapier",
        description: "Execute automações condicionais com o Zapier.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Zendesk",
        description: "Crie itens de trabalho no Plane a partir de tickets do Zendesk.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Freshdesk",
        description: "Crie itens de trabalho no Plane a partir de tickets do Freshdesk.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
    ],
  },
  {
    id: "storage",
    title: "Armazenamento",
    cloudOnly: true,
    features: [
      {
        title: "Espaço",
        description: "Armazenamento total permitido por espaço de trabalho",
        cloud: {
          free: "5GB",
          one: false,
          pro: "1 TB",
          business: "5 TB",
          enterprise: "Custom",
        },
      },
      {
        title: "Tamanho máximo do arquivo",
        description: "Limite de envio para o seu espaço de trabalho",
        cloud: {
          free: "5 MB",
          one: false,
          pro: "100 MB",
          business: "200 MB",
          enterprise: "Custom",
        },
      },
    ],
  },
  {
    id: "security",
    title: "Segurança",
    features: [
      {
        title: "SAML",
        description: "Use a implementação oficial de SAML e proteja o Plane com qualquer IdP.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "OIDC",
        description: "Use a implementação oficial de OIDC e proteja o Plane com qualquer IdP.",
        selfHostedOnly: true,
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Segurança de domínio",
        description:
          "Escolha outros domínios que podem entrar no seu espaço de trabalho do Plane ou restrinja a um único domínio.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Autenticação em dois fatores e chaves de acesso",
        description: "Proteja seu espaço de trabalho do Plane com autenticação de dois fatores e chaves de acesso.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Política de senha",
        description: "Defina políticas de senha conforme seus requisitos de conformidade.",
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "LDAP",
        description:
          "Use nossa implementação oficial de LDAP e proteja seu espaço de trabalho do Plane com seu servidor LDAP.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: false,
          enterprise: true,
        },
      },
    ],
  },
  {
    id: "self-hosted",
    title: "Auto-hospedado",
    selfHostedOnly: true,
    features: [
      {
        title: "God Mode",
        description: "Gerencie melhor sua instância auto-hospedada do Plane com uma interface de administração.",
        cloud: {
          free: true,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Implantação em um clique",
        description: "Instale e publique seu Plane auto-hospedado em qualquer nuvem privada com um único comando.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Aplicativo do Digital Ocean Marketplace",
        description: "Obtenha nosso aplicativo compatível com Digital Ocean no marketplace deles.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Aplicativo da plataforma Heroku",
        description: "Obtenha nosso aplicativo compatível com Heroku e publique nele com facilidade.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "AWS AMI",
        description: "Obtenha nosso aplicativo compatível com AMI no AWS Marketplace.",
        cloud: {
          free: false,
          one: true,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
      {
        title: "Implantações privadas",
        description: "Use nosso aplicativo em uma nuvem privada gerenciada por nós.",
        comingSoon: true,
        cloud: {
          free: false,
          one: false,
          pro: false,
          business: false,
          enterprise: true,
        },
      },
    ],
  },
  {
    id: "support",
    title: "Suporte",
    features: [
      {
        title: "Canais",
        description: "Tenha acesso a um ou mais canais de suporte conforme seu plano.",
        cloud: {
          free: (
            <>
              <ForumIcon className="size-4" />
            </>
          ),
          one: (
            <div className="flex items-center gap-1">
              <MailOutline className="size-4 flex-shrink-0" />
              <ForumIcon className="size-4 flex-shrink-0" />
            </div>
          ),
          pro: (
            <div className="flex items-center gap-1">
              <MailOutline className="size-4 flex-shrink-0" />
              <ForumIcon className="size-4 flex-shrink-0" />
              <ChatOutline className="size-4 flex-shrink-0" />
            </div>
          ),
          business: "Full-suite\nprofessional services",
          enterprise: "Full-suite\nprofessional services",
        },
      },
      {
        title: "SLA",
        description: (
          <>
            Tenha SLAs empresariais nos planos superiores. Os SLAs variam por prioridade do item de trabalho e por plano{" "}
            <a href="https://plane.so/talk-to-sales" target="_blank" rel="noopener noreferrer" className="underline">
              pode ser solicitado
            </a>
            .
          </>
        ),
        cloud: {
          free: false,
          one: false,
          pro: true,
          business: true,
          enterprise: true,
        },
      },
    ],
  },
];

export const PLANE_PLANS: PlanePlans = {
  planDetails: {
    free: {
      id: EProductSubscriptionEnum.FREE,
      name: "Free",
      monthlyPrice: 0,
      yearlyPrice: 0,
      isActive: true,
    },
    one: {
      id: EProductSubscriptionEnum.ONE,
      name: "One",
      monthlyPrice: 799,
      yearlyPrice: 799,
      monthlyPriceSecondaryDescription: "per workspace",
      yearlyPriceSecondaryDescription: "per workspace",
      buttonCTA: "Upgrade",
      isActive: false,
    },
    pro: {
      id: EProductSubscriptionEnum.PRO,
      name: "Pro",
      monthlyPrice: 8,
      yearlyPrice: 6,
      monthlyPriceSecondaryDescription: "billed monthly",
      yearlyPriceSecondaryDescription: "billed yearly",
      buttonCTA: "Upgrade",
      isActive: true,
    },
    business: {
      id: EProductSubscriptionEnum.BUSINESS,
      name: "Business",
      monthlyPriceSecondaryDescription: "billed monthly",
      yearlyPriceSecondaryDescription: "billed yearly",
      buttonCTA: "Talk to Sales",
      isActive: false,
    },
    enterprise: {
      id: EProductSubscriptionEnum.ENTERPRISE,
      name: "Enterprise",
      monthlyPriceSecondaryDescription: "billed monthly",
      yearlyPriceSecondaryDescription: "billed yearly",
      buttonCTA: "Talk to Sales",
      isActive: false,
    },
  },
  planHighlights: {
    free: ["Upto 12 users", "Pages", "Unlimited projects", "Unlimited cycles and modules"],
    one: ["Upto 50 users", "OIDC and SAML", "Active cycles", "Limited time tracking"],
    pro: ["Unlimited users", "Custom work items + Properties", "Work item templates", "Full Time Tracking"],
    business: ["RBAC", "Project Templates", "Baselines And Deviations", "Custom Reports"],
    enterprise: ["Private + managed deployments", "GAC", "LDAP support", "Databases + Formulas"],
  },
  planComparison: PLANS_COMPARISON_LIST,
};
