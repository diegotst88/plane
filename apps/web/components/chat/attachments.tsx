/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef, useState } from "react";
import { DownloadOutline, FileOutline, PauseOutline, PlayOutline } from "@makeplane/propel/icons";
import { convertBytesToSize, getFileURL } from "@plane/utils";
import type { TChatAttachment } from "@/services/chat.service";
// local
import { clock } from "./util";

const SPEEDS = [1, 1.5, 2];

// um áudio de cada vez
let playing: HTMLAudioElement | null = null;

const AudioPlayer = ({ audio }: { audio: TChatAttachment }) => {
  const player = useRef<HTMLAudioElement>(null);
  const [active, setActive] = useState(false);
  const [position, setPosition] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);
  // o áudio gravado no navegador não informa a duração no arquivo, por isso ela vem da mensagem
  const [total, setTotal] = useState(audio.duration ?? 0);

  const toggle = () => {
    const el = player.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    setFailed(false);
    if (playing && playing !== el) playing.pause();
    playing = el;
    el.playbackRate = speed;
    el.play().catch(() => setFailed(true));
  };

  return (
    <div className="my-1 flex w-full max-w-[340px] items-center gap-2.5 rounded-full border border-subtle bg-layer-1 py-1.5 pr-3 pl-1.5">
      {/* mensagem de voz, sem legenda disponível */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={player}
        src={getFileURL(audio.url)}
        preload={audio.duration ? "none" : "metadata"}
        onPlay={() => setActive(true)}
        onPause={() => setActive(false)}
        onEnded={() => setPosition(0)}
        onTimeUpdate={(e) => setPosition(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (!audio.duration && Number.isFinite(e.currentTarget.duration)) setTotal(e.currentTarget.duration);
        }}
      />
      <button
        type="button"
        aria-label={active ? "Pausar áudio" : "Ouvir áudio"}
        onClick={toggle}
        className="grid size-8 flex-shrink-0 place-items-center rounded-full bg-accent-primary text-on-color"
      >
        {active ? <PauseOutline className="size-4" /> : <PlayOutline className="size-4" />}
      </button>
      <input
        type="range"
        aria-label="Posição do áudio"
        min={0}
        max={total || 1}
        step={0.1}
        value={Math.min(position, total || 1)}
        onChange={(e) => {
          const next = Number(e.target.value);
          setPosition(next);
          if (player.current) player.current.currentTime = next;
        }}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-[var(--background-color-accent-primary)]"
      />
      <span className="flex-shrink-0 text-11 text-tertiary tabular-nums">
        {failed ? "não abriu" : clock(active || position ? position : total)}
      </span>
      <button
        type="button"
        aria-label="Velocidade do áudio"
        onClick={() => {
          const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
          setSpeed(next);
          if (player.current) player.current.playbackRate = next;
        }}
        className="w-7 flex-shrink-0 text-11 font-semibold text-secondary hover:text-primary"
      >
        {String(speed).replace(".", ",")}x
      </button>
    </div>
  );
};

export const Attachments = ({ attachments }: { attachments: TChatAttachment[] }) => {
  if (!attachments.length) return null;
  const images = attachments.filter((a) => a.kind === "image");
  return (
    <div className="flex flex-col items-start gap-1 py-0.5">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {images.map((image) => (
            <a key={image.id} href={getFileURL(image.url)} target="_blank" rel="noreferrer" title={image.name}>
              {/* altura fixa: a conversa não pula quando a foto carrega */}
              <img
                src={getFileURL(image.url)}
                alt={image.name}
                className="h-44 max-w-full min-w-20 rounded-lg border border-subtle object-cover"
              />
            </a>
          ))}
        </div>
      )}
      {attachments
        .filter((a) => a.kind !== "image")
        .map((a) =>
          a.kind === "audio" ? (
            <AudioPlayer key={a.id} audio={a} />
          ) : (
            <a
              key={a.id}
              href={getFileURL(`${a.url}?download=1`)}
              title={`Baixar ${a.name}`}
              className="flex w-full max-w-[340px] items-center gap-2.5 rounded-lg border border-subtle bg-layer-1 px-3 py-2 hover:bg-layer-2"
            >
              <FileOutline className="size-5 flex-shrink-0 text-tertiary" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-13 font-medium text-primary">{a.name}</span>
                <span className="block text-11 text-tertiary">{convertBytesToSize(a.size)}</span>
              </span>
              <DownloadOutline className="size-4 flex-shrink-0 text-tertiary" />
            </a>
          )
        )}
    </div>
  );
};
