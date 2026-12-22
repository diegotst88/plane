# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.
"""Segundo fator por aplicativo autenticador (TOTP, RFC 6238)."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from django.contrib.auth.hashers import check_password, make_password
from django.core.cache import cache
from django.db import transaction

from plane.license.utils.encryption import decrypt_data, encrypt_data

from .models import LoginContado, SegundoFator, Seguranca

PASSO = 30
MAX_TENTATIVAS = 5
JANELA_TENTATIVAS = 300
SESSAO_OK = "acesso_2fa_ok"
PROVEDORES_SSO = ("google", "github", "gitlab", "gitea")


def codigo(segredo, passo):
    chave = base64.b32decode(segredo)
    h = hmac.new(chave, struct.pack(">Q", passo), hashlib.sha1).digest()
    i = h[-1] & 15
    return f"{(struct.unpack('>I', h[i : i + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def iniciar(user):
    """Segredo novo, ainda não confirmado."""
    segredo = base64.b32encode(secrets.token_bytes(20)).decode()
    SegundoFator.all_objects.filter(user=user).delete()
    SegundoFator.objects.create(user=user, segredo=encrypt_data(segredo))
    uri = f"otpauth://totp/{quote('Plane Super Seg')}:{quote(user.email)}?secret={segredo}&issuer={quote('Plane Super Seg')}"
    return segredo, uri


def bloqueado(user):
    return (cache.get(f"acesso-2fa-{user.id}") or 0) >= MAX_TENTATIVAS


def _errou(user):
    k = f"acesso-2fa-{user.id}"
    if not cache.add(k, 1, JANELA_TENTATIVAS):
        cache.incr(k)


def conferir(user, digitado):
    """True se o código do aplicativo (ou um de recuperação) vale. Cada código só serve uma vez."""
    digitado = str(digitado or "").replace(" ", "").strip()
    if not digitado or bloqueado(user):
        return False
    with transaction.atomic():
        sf = SegundoFator.objects.select_for_update().filter(user=user).first()
        if sf:
            segredo, agora = decrypt_data(sf.segredo), int(time.time()) // PASSO
            for passo in (agora - 1, agora, agora + 1):
                if passo > sf.ultimo_passo and hmac.compare_digest(
                    codigo(segredo, passo).encode(), digitado.encode()
                ):
                    sf.ultimo_passo = passo
                    sf.save()
                    cache.delete(f"acesso-2fa-{user.id}")
                    return True
            if sf.confirmado and len(digitado) == 10:
                for h in sf.recuperacao:
                    if check_password(digitado.lower(), h):
                        sf.recuperacao = [x for x in sf.recuperacao if x != h]
                        sf.save()
                        return True
    _errou(user)
    return False


def confirmar(user, digitado):
    """Liga o segundo fator e devolve os códigos de recuperação (mostrados uma única vez)."""
    if not conferir(user, digitado):
        return None
    codigos = [secrets.token_hex(5) for _ in range(8)]
    sf = SegundoFator.objects.get(user=user)
    sf.confirmado = True
    sf.recuperacao = [make_password(c) for c in codigos]
    sf.save()
    LoginContado.objects.filter(user=user).delete()
    return codigos


def ligado(user):
    return SegundoFator.objects.filter(user=user, confirmado=True).exists()


def exigido(user, seg):
    """O espaço de trabalho obriga esta pessoa a ter segundo fator agora?"""
    modo = seg.dois_fatores
    if modo == Seguranca.DoisFatores.TODOS:
        return True
    if modo == Seguranca.DoisFatores.NAO_SSO:
        return user.last_login_medium not in PROVEDORES_SSO
    if modo == Seguranca.DoisFatores.TERCEIRO_LOGIN:
        return (LoginContado.objects.filter(user=user).values_list("total", flat=True).first() or 0) >= 3
    return False


def contar_login(user):
    if not ligado(user):
        obj, _ = LoginContado.objects.get_or_create(user=user)
        obj.total += 1
        obj.save()
