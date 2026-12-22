/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import { AddOutline, BarOutline, CloseOutline, ImageOutline } from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { EFileAssetType } from "@plane/types";
// components
import { Composer } from "@/components/chat/composer";
import { errorMessage } from "@/components/chat/util";
import { useMember } from "@/hooks/store/use-member";
import { FileService } from "@/services/file.service";
import { teamService } from "@/services/team.service";

const fileService = new FileService();
const MAX_IMAGES = 6;
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_OPTIONS = 10;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

type TPhoto = { key: string; file: File; preview: string };
type TPollDraft = { options: { key: string; text: string }[]; multiple: boolean; closesAt: string };

const newOption = () => ({ key: crypto.randomUUID(), text: "" });

type Props = { workspaceSlug: string; onPublished: () => void };

export const PostComposer = observer(function PostComposer({ workspaceSlug, onPublished }: Props) {
  const {
    workspace: { workspaceMemberIds },
  } = useMember();
  const [photos, setPhotos] = useState<TPhoto[]>([]);
  const [poll, setPoll] = useState<TPollDraft | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  // libera as prévias ao sair da página
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const addPhotos = (files: File[]) => {
    const good = files.filter((f) => IMAGE_TYPES.includes(f.type) && f.size <= MAX_BYTES);
    const room = MAX_IMAGES - photos.length;
    if (good.length < files.length || good.length > room)
      setToast({
        type: "error",
        title: "Algumas fotos ficaram de fora",
        message: `São até ${MAX_IMAGES} fotos por post, em JPG, PNG, WebP ou GIF, com até 5 MB cada.`,
      });
    const added = good.slice(0, room).map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      return { key: preview, file, preview };
    });
    setPhotos([...photos, ...added]);
  };

  const publish = async (text: string) => {
    const options = poll?.options.map((o) => o.text.trim()).filter(Boolean) ?? [];
    if (poll && options.length < 2) throw { error: "Escreva pelo menos duas opções na enquete." };
    if (poll && !text) throw { error: "Escreva a pergunta da enquete." };
    const uploads = await Promise.all(
      photos.map((p) =>
        fileService
          .uploadWorkspaceAsset(workspaceSlug, { entity_identifier: "", entity_type: EFileAssetType.TEAM_POST }, p.file)
          .catch((error) => {
            throw { error: `A foto ${p.file.name} não subiu. ${errorMessage(error)}` };
          })
      )
    );
    await teamService.publish(workspaceSlug, {
      text,
      image_ids: uploads.map((u) => u.asset_id),
      poll: poll
        ? {
            options,
            multiple: poll.multiple,
            closes_at: poll.closesAt ? new Date(poll.closesAt).toISOString() : null,
          }
        : undefined,
    });
    setPhotos([]);
    setPoll(null);
    onPublished();
  };

  const tool =
    "flex h-7 items-center gap-1 rounded-md px-1.5 text-12 text-tertiary hover:bg-layer-2 hover:text-primary";

  return (
    <Composer
      workspaceSlug={workspaceSlug}
      conversationId="mural"
      placeholder={poll ? "Escreva a pergunta da enquete" : "Compartilhe algo com a equipe"}
      participantIds={workspaceMemberIds ?? []}
      multiline
      focusOnOpen={false}
      submitLabel="Publicar"
      allowEmpty={photos.length > 0 && !poll}
      onSubmit={publish}
      tools={
        <>
          <button type="button" className={tool} onClick={() => picker.current?.click()}>
            <ImageOutline className="size-4" /> Foto
          </button>
          <button
            type="button"
            className={tool}
            aria-pressed={!!poll}
            onClick={() =>
              setPoll(poll ? null : { options: [newOption(), newOption()], multiple: false, closesAt: "" })
            }
          >
            <BarOutline className="size-4" /> Enquete
          </button>
        </>
      }
    >
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept={IMAGE_TYPES.join(",")}
        aria-label="Escolher fotos"
        onChange={(e) => {
          addPhotos([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {photos.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3 pb-2">
          {photos.map((p) => (
            <div key={p.key} className="relative">
              <img src={p.preview} alt={p.file.name} className="size-20 rounded-md object-cover" />
              <button
                type="button"
                aria-label={`Tirar ${p.file.name}`}
                onClick={() => setPhotos(photos.filter((other) => other.key !== p.key))}
                className="absolute -top-1.5 -right-1.5 rounded-full border border-subtle bg-surface-1 p-0.5"
              >
                <CloseOutline className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      {poll && (
        <div className="mx-3 mb-2 flex flex-col gap-1.5 rounded-md border border-subtle p-3">
          {poll.options.map((o, i) => (
            <div key={o.key} className="flex items-center gap-2">
              <input
                value={o.text}
                maxLength={120}
                placeholder={`Opção ${i + 1}`}
                aria-label={`Opção ${i + 1}`}
                onChange={(e) =>
                  setPoll({
                    ...poll,
                    options: poll.options.map((other) =>
                      other.key === o.key ? { ...other, text: e.target.value } : other
                    ),
                  })
                }
                className="w-full rounded-md border border-strong bg-surface-1 px-2.5 py-1.5 text-13 text-primary outline-none placeholder:text-placeholder focus:border-accent-strong"
              />
              {poll.options.length > 2 && (
                <button
                  type="button"
                  aria-label={`Tirar opção ${i + 1}`}
                  onClick={() => setPoll({ ...poll, options: poll.options.filter((other) => other.key !== o.key) })}
                >
                  <CloseOutline className="size-3.5 text-tertiary" />
                </button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-12 text-secondary">
            {poll.options.length < MAX_OPTIONS && (
              <button
                type="button"
                className="flex items-center gap-1 text-accent-primary"
                onClick={() => setPoll({ ...poll, options: [...poll.options, newOption()] })}
              >
                <AddOutline className="size-3.5" /> Opção
              </button>
            )}
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={poll.multiple}
                onChange={(e) => setPoll({ ...poll, multiple: e.target.checked })}
              />
              Permitir mais de uma resposta
            </label>
            <label className="flex items-center gap-1.5">
              Encerrar em
              <input
                type="datetime-local"
                value={poll.closesAt}
                onChange={(e) => setPoll({ ...poll, closesAt: e.target.value })}
                className="rounded-md border border-strong bg-surface-1 px-1.5 py-0.5 text-12 text-primary"
              />
            </label>
          </div>
        </div>
      )}
    </Composer>
  );
});
