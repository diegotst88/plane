/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useEffect, useRef, useState } from "react";

// Voz fica clara nessa taxa e cada minuto ocupa cerca de 240 KB
const BITS_PER_SECOND = 32000;
const FORMATS = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];
const EXTENSIONS: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };

export type TRecording = { file: File; duration: number };

const microphoneError = (error: unknown) => {
  if (!window.isSecureContext) return "O navegador só libera o microfone em endereço seguro (https) ou em localhost.";
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "O microfone está bloqueado. Clique no cadeado ao lado do endereço e permita o uso.";
  if (name === "NotFoundError") return "Nenhum microfone foi encontrado neste computador.";
  return "Não foi possível usar o microfone. Veja se outro programa está usando.";
};

/** Grava a voz pelo microfone. Quem chama decide o que fazer com o arquivo pronto. */
export const useRecorder = (maxBytes: number) => {
  const [state, setState] = useState<"idle" | "starting" | "recording" | "full">("idle");
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const session = useRef<{ recorder: MediaRecorder; chunks: Blob[]; seconds: () => number; close: () => void } | null>(
    null
  );
  // muda quando a gravação é cancelada, para ignorar uma permissão que chega tarde
  const attempt = useRef(0);

  const cancel = useCallback(() => {
    attempt.current++;
    session.current?.close();
    session.current = null;
    setState("idle");
  }, []);

  useEffect(() => cancel, [cancel]);

  const start = async () => {
    const mine = ++attempt.current;
    setSeconds(0);
    setLevel(0);
    setState("starting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      if (mine === attempt.current) setState("idle");
      throw { error: microphoneError(error) };
    }
    const stopStream = () => stream.getTracks().forEach((track) => track.stop());
    if (mine !== attempt.current) {
      stopStream();
      return;
    }

    const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
    const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: BITS_PER_SECOND });
    const chunks: Blob[] = [];
    let bytes = 0;
    let startedAt = performance.now();
    let elapsed: number | null = null;
    const secondsNow = () => elapsed ?? (performance.now() - startedAt) / 1000;

    // volume da voz, para a pessoa ver que o microfone está captando
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      setLevel(Math.min(1, Math.max(...samples.map(Math.abs)) * 2));
      setSeconds(secondsNow());
    }, 100);

    recorder.addEventListener("dataavailable", (e) => {
      chunks.push(e.data);
      bytes += e.data.size;
      if (recorder.state === "recording" && bytes > maxBytes * 0.95) {
        elapsed = secondsNow();
        recorder.pause();
        setState("full");
      }
    });
    recorder.addEventListener("start", () => {
      startedAt = performance.now();
    });
    session.current = {
      recorder,
      chunks,
      seconds: secondsNow,
      close: () => {
        clearInterval(timer);
        if (recorder.state !== "inactive") recorder.stop();
        stopStream();
        void context.close();
      },
    };
    recorder.start(1000);
    setState("recording");
  };

  /** Encerra e devolve o áudio. */
  const finish = async (): Promise<TRecording | null> => {
    const current = session.current;
    if (!current) return null;
    const duration = current.seconds();
    // o último trecho só chega depois do evento "stop"; o gravador pode já ter parado se o microfone foi desligado
    const stopped =
      current.recorder.state === "inactive"
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            current.recorder.addEventListener("stop", () => resolve(), { once: true });
          });
    current.close();
    await stopped;
    session.current = null;
    setState("idle");
    const type = current.recorder.mimeType.split(";")[0];
    const stamp = new Date().toLocaleString("sv-SE").replace(/[: ]/g, "-");
    return { file: new File(current.chunks, `audio-${stamp}.${EXTENSIONS[type] ?? "webm"}`, { type }), duration };
  };

  return { state, seconds, level, start, finish, cancel };
};
