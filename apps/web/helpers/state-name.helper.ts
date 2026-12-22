/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/** Acronyms Super Seg uses in state names; they stay in capitals. */
const ACRONYMS = new Set("AET ART ASO CIPA CNPJ EAD EPI LTCAT NF NR OS PCMSO PGR PPP PPRA SST TI".split(" "));

/**
 * Shows a state name in sentence case ("EM ABERTO" and "em aberto" become "Em aberto"). Names imported from ClickUp
 * come in a single case. A name that already mixes cases is kept as the person typed it. Display only: the stored
 * name does not change.
 */
export const formatStateName = (name: string): string => {
  const isUpper = name === name.toLocaleUpperCase("pt-BR");
  if (!isUpper && name !== name.toLocaleLowerCase("pt-BR")) return name;

  const text = isUpper
    ? name.replace(/\p{L}+/gu, (word) => (ACRONYMS.has(word) ? word : word.toLocaleLowerCase("pt-BR")))
    : name;
  return text.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase("pt-BR"));
};
