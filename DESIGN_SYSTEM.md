# Super Seg Design System

Padrão visual dos softwares da Super Seg. Foi criado no Plane e serve também para Super Connect, MausBot e Super 360.

O padrão mora em um só lugar: `packages/superseg-design-system`.

| Arquivo      | Para que serve                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| `tokens.css` | Todos os valores: cores, fontes, espaços, bordas, sombras, movimento, temas e densidade. CSS puro, sem framework. |
| `plane.css`  | Liga os tokens às classes que os componentes do Plane já usam. Só interessa ao Plane.                             |
| `brand/`     | Logotipo completo e símbolo oficiais.                                                                             |

## Regras gerais

1. **Azul é ação.** Botão principal, item selecionado, navegação, link e foco.
2. **Verde é resultado positivo.** Concluído, confirmado, no prazo. Verde não é cor de botão comum.
3. **O resto é neutro.** Fundos, menus e bordas ficam em cinza azulado. Vermelho e laranja só para atraso, erro e prioridade.
4. **Nada de cor escrita no componente.** Use uma classe ou um token. As exceções são cores escolhidas pelo usuário (etapas, etiquetas, campos).
5. **Sem gradiente decorativo, neon ou sombra pesada.** Separe as áreas com borda de 1 px.

## Marca

| Token              | Valor     | Origem                     |
| ------------------ | --------- | -------------------------- |
| `--ss-brand-blue`  | `#1A53A0` | Medido no logotipo oficial |
| `--ss-brand-green` | `#289547` | Medido no logotipo oficial |

Se o manual de marca trouxer outros valores, troque em `tokens.css` e ajuste as rampas `--brand-*` e `--green-*` em `plane.css`.

## Cores semânticas

| Token                 | Claro     | Escuro    | Uso                                           |
| --------------------- | --------- | --------- | --------------------------------------------- |
| `--ss-bg`             | `#F5F7FA` | `#10151F` | Fundo geral                                   |
| `--ss-surface`        | `#FFFFFF` | `#18212F` | Cards, tabelas, modais                        |
| `--ss-surface-sunken` | `#F8FAFC` | `#131A26` | Área rebaixada: colunas do quadro, cabeçalhos |
| `--ss-sidebar`        | `#FAFBFD` | `#0D121B` | Menu lateral                                  |
| `--ss-text`           | `#111827` | `#F1F5F9` | Texto principal                               |
| `--ss-text-secondary` | `#64748B` | `#94A3B8` | Texto secundário                              |
| `--ss-border`         | `#E2E8F0` | `#293548` | Bordas                                        |
| `--ss-primary`        | `#1A53A0` | `#2F6DC2` | Botão principal                               |
| `--ss-primary-text`   | `#1A53A0` | `#86B4EE` | Link e texto selecionado                      |
| `--ss-primary-subtle` | `#E9F0FA` | `#1A2F4D` | Fundo do item selecionado                     |
| `--ss-success`        | `#289547` | `#43B566` | Ícone e gráfico positivo                      |
| `--ss-success-text`   | `#1C6E34` | `#6FD08C` | Texto positivo                                |

Para gráficos existem `--ss-data-primary`, `-success`, `-warning`, `-danger` e `-neutral`.

### Contraste

- Texto comum tem contraste de pelo menos 4,5:1 sobre cards e áreas rebaixadas.
- O secundário `#64748B` direto sobre o fundo geral `#F5F7FA` fica em 4,43:1, um pouco abaixo. São os dois valores pedidos na especificação; prefira colocar texto secundário sobre card.
- O verde oficial sobre branco fica em 3,8:1. Serve para ícone e gráfico. Texto verde usa `--ss-success-text`.
- No escuro o azul do botão é mais claro que o oficial para se destacar do fundo, sempre com texto branco.

## Tipografia

Geist, com Inter como alternativa. As duas vão junto com o aplicativo, sem buscar nada na internet.

| Papel                 | Tamanho         | Peso       | Token                         | Classe no Plane                          |
| --------------------- | --------------- | ---------- | ----------------------------- | ---------------------------------------- |
| Título principal      | 28, 26 ou 24 px | 600        | `--ss-title-lg`, `-md`, `-sm` | `text-h1-semibold` a `text-h3-semibold`  |
| Título de seção       | 20 ou 18 px     | 600        | `--ss-section-lg`, `-sm`      | `text-h4-semibold`, `text-h5-semibold`   |
| Subtítulo             | 16 ou 15 px     | 500        | `--ss-subtitle-lg`, `-sm`     | `text-h6-medium`                         |
| Tarefas e menus       | 14 ou 13 px     | 400 ou 500 | `--ss-text-md`, `-sm`         | `text-body-sm-*`, `text-body-xs-*`       |
| Informação secundária | 12 px           | 400        | `--ss-text-xs`                | `text-caption-md-*`, `text-caption-sm-*` |

## Espaço, borda e sombra

- **Espaço:** múltiplos de 4 px, de `--ss-space-1` (4) a `--ss-space-8` (32).
- **Raio:** 6 px em botões e campos, 8 px em cards e menus, 10 px em modais. O de 4 px é só para caixas de seleção e marcas de até 20 px.
- **Sombra:** cards quase não têm. Menus e modais usam `shadow-overlay-*`.

## Movimento

`--ss-duration-fast` (120 ms), `-base` (150 ms) e `-slow` (200 ms). Quem pede menos movimento no sistema operacional recebe transições praticamente instantâneas.

## Estados

| Estado   | Como aparece                                                        |
| -------- | ------------------------------------------------------------------- |
| Hover    | Fundo neutro um tom acima; botão principal usa `--ss-primary-hover` |
| Focus    | Anel azul de 2 px (`--ss-focus-ring`)                               |
| Active   | `--ss-primary-active`                                               |
| Selected | Fundo `--ss-primary-subtle` e texto `--ss-primary-text`             |
| Disabled | Fundo neutro e texto `--ss-text-on-disabled`, sem hover             |

## Temas

O tema fica em `data-theme` no `<html>`: `light` ou `dark`. No Plane há também alto contraste e tema personalizado.

O usuário escolhe em **Configurações > Preferências**: Claro, Escuro ou Automático. Automático segue o sistema operacional. A escolha vai para o perfil do usuário e para o navegador, e um script no `<head>` aplica o tema antes da primeira pintura.

## Densidade

`data-density="compact"` no `<html>` reduz a altura das linhas de 44 para 36 px, além do espaço dos cards e do menu. Fica no mesmo lugar das preferências e vale por navegador. Componentes de lista devem usar `--ss-row-height`, `--ss-row-padding`, `--ss-card-padding` e `--ss-card-gap`.

## Ícones

O Plane já usa um conjunto próprio e consistente (`@makeplane/propel/icons`), com traço parecido com o do Lucide, e ele foi mantido. Misturar os dois na mesma tela criaria diferença de traço. Em outros softwares da Super Seg use Lucide, traço 1,5 a 2, em 14, 16 ou 20 px. Não use emoji como ícone de botão.

## Componentes no Plane

Use o que já existe antes de criar outro.

| Necessidade                       | Componente                                                  |
| --------------------------------- | ----------------------------------------------------------- |
| Botão                             | `@makeplane/propel/components/button`, `icon-button`        |
| Campo, seleção, menu, dica, modal | `@makeplane/propel/components/*`                            |
| Card, esqueleto de carregamento   | `@plane/blocks/card`, `@plane/blocks/skeleton`              |
| Logotipo e símbolo                | `SuperSegLockup`, `SuperSegSymbol` em `@plane/blocks/icons` |
| Cartão de opção com prévia        | `apps/web/components/appearance/option-cards.tsx`           |
| Seção e botão dos painéis da OS   | `apps/web/components/superseg/ui.tsx`                       |

Classes mais usadas: `bg-canvas`, `bg-surface-1`, `bg-layer-1`, `bg-sidebar`, `bg-nav-selected`, `text-primary`, `text-secondary`, `text-nav-selected`, `border-subtle`, `bg-accent-primary`, `text-success-primary`. Um menu lateral novo recebe a classe `superseg-nav`, que pinta de azul o item com `aria-current="page"`.

No quadro, cada lista usa a cor escolhida para a etapa: borda no cabeçalho e fundo quase imperceptível da mesma cor (4%), com os cards na cor da superfície. A classe é `superseg-group-tint`, que lê `--group-color`.

A agenda de papel da página inicial tem visual próprio de propósito e fica fora deste padrão.

## Como usar em outro software

1. Copie a pasta `packages/superseg-design-system` ou publique-a como pacote interno.
2. Importe `tokens.css` e uma cópia da fonte Geist.
3. Coloque este script no `<head>`, antes do CSS, para seguir a escolha salva ou o sistema:

```html
<script>
  (function () {
    var tema = localStorage.getItem("tema") || "system";
    if (tema === "system") tema = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    document.documentElement.dataset.theme = tema;
  })();
</script>
```

4. Escreva os componentes com os tokens:

```css
.botao {
  background: var(--ss-primary);
  color: var(--ss-on-primary);
  border-radius: var(--ss-radius-sm);
  font: var(--ss-weight-medium) var(--ss-text-md) / 1.25rem var(--ss-font-sans);
  transition: background var(--ss-duration-fast) var(--ss-ease);
}
.botao:hover {
  background: var(--ss-primary-hover);
}
.botao:focus-visible {
  outline: 2px solid var(--ss-focus-ring);
  outline-offset: 2px;
}
```

## Licença

Este software é baseado no [Plane](https://github.com/makeplane/plane), licença AGPL-3.0. Os avisos de copyright, o arquivo de licença e o crédito na tela de login devem ser mantidos. Quem usa o sistema pela rede tem direito ao código-fonte, incluindo estas mudanças. A fonte Geist usa a licença OFL 1.1. O logotipo e o nome Super Seg são marcas da empresa e não entram na licença do código.
