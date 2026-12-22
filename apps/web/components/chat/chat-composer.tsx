/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useRef, useState } from "react";
import { observer } from "mobx-react";
import {
  AttachOutline,
  CloseOutline,
  DeleteOutline,
  FileOutline,
  MicOutline,
  SendOutline,
} from "@makeplane/propel/icons";
import { setToast } from "@plane/blocks/toast";
import { cn, convertBytesToSize } from "@plane/utils";
// hooks
import { useFileSize } from "@/hooks/use-file-size";
import type { TChatMessage } from "@/services/chat.service";
import { chatService } from "@/services/chat.service";
// local
import { Composer } from "./composer";
import { useRecorder } from "./use-recorder";
import { clock, errorMessage } from "./util";

const MAX_FILES = 10;

type TPending = { key: string; file: File; preview: string | null };

type Props = {
  workspaceSlug: string;
  conversationId: string;
  placeholder: string;
  participantIds: string[];
  replyTo: TChatMessage | null;
  onCancelReply: () => void;
  onSend: (text: string, fileIds: string[]) => Promise<void>;
};

/** Caixa de mensagem do chat, com anexos e gravação de áudio. */
export const ChatComposer = observer(function ChatComposer(props: Props) {
  const { workspaceSlug, conversationId, onSend, ...rest } = props;
  const { maxFileSize } = useFileSize();
  const recorder = useRecorder(maxFileSize);
  const [pending, setPending] = useState<TPending[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const recording = recorder.state !== "idle" && recorder.state !== "starting";

  // libera as prévias ao sair da conversa
  const previews = useRef<string[]>([]);
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const addFiles = (files: File[]) => {
    const good = files.filter((f) => f.size > 0 && f.size <= maxFileSize);
    const room = MAX_FILES - pending.length;
    if (good.length < files.length || good.length > room)
      setToast({
        type: "error",
        title: "Alguns arquivos ficaram de fora",
        message: `São até ${MAX_FILES} por mensagem, com até ${Math.floor(maxFileSize / 1024 / 1024)} MB cada.`,
      });
    const added = good.slice(0, room).map((file) => {
      const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
      if (preview) previews.current.push(preview);
      return { key: crypto.randomUUID(), file, preview };
    });
    setPending((list) => [...list, ...added]);
  };

  const upload = async (files: { file: File; duration?: number }[]) => {
    const sent = files.map(() => 0);
    const total = files.reduce((sum, f) => sum + f.file.size, 0);
    setProgress(0);
    try {
      return await Promise.all(
        files.map(({ file, duration }, i) =>
          chatService
            .uploadFile(workspaceSlug, conversationId, file, duration, (bytes) => {
              sent[i] = bytes;
              setProgress(Math.min(1, sent.reduce((a, b) => a + b, 0) / total));
            })
            .catch((error) => {
              throw { error: `${file.name} não subiu. ${errorMessage(error)}` };
            })
        )
      );
    } finally {
      setProgress(null);
    }
  };

  const submit = async (text: string) => {
    await onSend(text, pending.length ? await upload(pending) : []);
    // mantém o que foi anexado durante o envio
    setPending((list) => list.filter((p) => !pending.includes(p)));
  };

  // Se o envio falhar, o áudio fica como anexo para a pessoa tentar de novo sem regravar
  const sendRecording = async () => {
    const result = await recorder.finish();
    if (!result) return;
    try {
      await onSend("", await upload([result]));
    } catch (error) {
      setPending((list) => [...list, { key: crypto.randomUUID(), file: result.file, preview: null }]);
      setToast({
        type: "error",
        title: "O áudio não foi enviado",
        message: `${errorMessage(error)} Ele ficou como anexo para você tentar de novo.`,
      });
    }
  };

  const startRecording = () =>
    recorder.start().catch((error) => {
      setToast({ type: "error", title: "Sem microfone", message: errorMessage(error) });
    });

  const round = "grid size-7 place-items-center rounded-md text-tertiary hover:bg-layer-2 hover:text-primary";

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- área de soltar arquivos; o botão Anexar faz o mesmo pelo teclado
    <div
      className="relative"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        addFiles([...e.dataTransfer.files]);
      }}
      onPaste={(e) => {
        // planilhas e documentos colam texto e imagem juntos: nesse caso vale o texto
        if (!e.clipboardData.files.length || e.clipboardData.getData("text/plain")) return;
        e.preventDefault();
        addFiles([...e.clipboardData.files]);
      }}
    >
      {recording && (
        <div className="flex h-12 items-center gap-3 rounded-lg border border-accent-strong bg-surface-1 px-2">
          <button
            type="button"
            title="Descartar áudio"
            aria-label="Descartar áudio"
            className={round}
            onClick={recorder.cancel}
          >
            <DeleteOutline className="size-4" />
          </button>
          <span className="size-2.5 flex-shrink-0 animate-pulse rounded-full bg-danger-primary" />
          <span role="timer" className="text-13 text-primary tabular-nums">
            {clock(recorder.seconds)}
          </span>
          <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-layer-2">
            <span
              className="block h-full rounded-full bg-accent-primary transition-[width] duration-100"
              style={{ width: `${recorder.level * 100}%` }}
            />
          </span>
          <span className="hidden text-12 text-tertiary sm:block">
            {recorder.state === "full" ? "Tamanho máximo. Envie este e grave outro." : "Gravando..."}
          </span>
          <button
            type="button"
            aria-label="Enviar áudio"
            title="Enviar áudio"
            onClick={() => void sendRecording()}
            className="flex h-7 flex-shrink-0 items-center rounded-md bg-accent-primary px-2.5 text-on-color"
          >
            <SendOutline className="size-4" />
          </button>
        </div>
      )}

      {/* continua montada durante a gravação para não perder o que já foi escrito */}
      <div className={cn({ hidden: recording })}>
        <Composer
          {...rest}
          workspaceSlug={workspaceSlug}
          conversationId={conversationId}
          allowEmpty={pending.length > 0}
          onSubmit={submit}
          tools={
            <button
              type="button"
              className="flex h-7 items-center gap-1 rounded-md px-1.5 text-12 text-tertiary hover:bg-layer-2 hover:text-primary"
              title="Anexar arquivo"
              onClick={() => picker.current?.click()}
            >
              <AttachOutline className="size-4" /> Anexar
            </button>
          }
          sendTools={
            <button
              type="button"
              className={cn(round, "disabled:opacity-40")}
              title="Gravar áudio"
              aria-label="Gravar áudio"
              disabled={recorder.state === "starting" || progress !== null}
              onClick={() => void startRecording()}
            >
              <MicOutline className="size-4" />
            </button>
          }
        >
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            aria-label="Escolher arquivos"
            onChange={(e) => {
              addFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          {pending.length > 0 && (
            <div className="flex flex-wrap gap-2 px-3 pb-2">
              {pending.map((p) => (
                <div
                  key={p.key}
                  className="relative flex h-14 max-w-[220px] items-center gap-2 rounded-lg border border-subtle bg-layer-1 pr-7 pl-2"
                >
                  {p.preview ? (
                    <img src={p.preview} alt="" className="size-10 flex-shrink-0 rounded object-cover" />
                  ) : p.file.type.startsWith("audio/") ? (
                    <MicOutline className="size-5 flex-shrink-0 text-tertiary" />
                  ) : (
                    <FileOutline className="size-5 flex-shrink-0 text-tertiary" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-12 text-primary">{p.file.name}</span>
                    <span className="block text-11 text-tertiary">{convertBytesToSize(p.file.size)}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Tirar ${p.file.name}`}
                    disabled={progress !== null}
                    onClick={() => setPending(pending.filter((other) => other.key !== p.key))}
                    className="absolute top-1 right-1 text-tertiary hover:text-primary"
                  >
                    <CloseOutline className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Composer>
      </div>

      {progress !== null && (
        <div role="status" className="mt-1 text-12 text-tertiary">
          Enviando... {Math.round(progress * 100)}%
        </div>
      )}
      {dragging && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-lg border-2 border-dashed border-accent-strong bg-surface-1 text-13 font-medium text-primary">
          Solte para anexar
        </div>
      )}
    </div>
  );
});
