# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
CORES = ["#14234b", "#0f766e", "#b45309", "#9d174d", "#4338ca", "#15803d", "#b91c1c", "#0369a1", "#6d28d9", "#4d7c0f"]


def cor(nome):
    """Cor do avatar da equipe, sempre a mesma para o mesmo nome."""
    return CORES[sum(ord(c) for c in nome) % len(CORES)]
