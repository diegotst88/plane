# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.apps import AppConfig


class SupersegConfig(AppConfig):
    name = "plane.superseg"
    label = "superseg"
    verbose_name = "Super Seg"

    def ready(self):
        from . import signals  # noqa: F401
