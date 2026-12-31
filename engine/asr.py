#!/usr/bin/env python3
"""Diz ASR — transcrição local pt-BR com faster-whisper.

Uso:
  asr.py <arquivo.wav> [--model small] [--threads 4] [--lang pt]
  asr.py --download [--model small]

Saída: uma linha JSON em stdout ({"text": ...}). Logs/erros vão para stderr.
"""
import argparse
import json
import os
import sys
import time
import wave

import numpy as np

SAMPLE_RATE = 16000


def eprint(*args):
    print(*args, file=sys.stderr, flush=True)


def read_wav(path):
    with wave.open(path, "rb") as w:
        channels = w.getnchannels()
        width = w.getsampwidth()
        rate = w.getframerate()
        frames = w.readframes(w.getnframes())
    if width == 2:
        data = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0
    elif width == 4:
        data = np.frombuffer(frames, dtype=np.int32).astype(np.float32) / 2147483648.0
    elif width == 1:
        data = (np.frombuffer(frames, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
    else:
        raise ValueError(f"Formato WAV não suportado (sampwidth={width})")
    if channels > 1:
        data = data.reshape(-1, channels).mean(axis=1)
    if rate != SAMPLE_RATE and len(data) > 1:
        n = max(1, int(round(len(data) * SAMPLE_RATE / rate)))
        data = np.interp(np.linspace(0, len(data) - 1, n), np.arange(len(data)), data).astype(np.float32)
    return data


def load_model(model_name, threads, local_only):
    from faster_whisper import WhisperModel

    return WhisperModel(
        model_name,
        device="cpu",
        compute_type="int8",
        cpu_threads=threads,
        local_files_only=local_only,
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audio", nargs="?", help="arquivo WAV de entrada")
    ap.add_argument("--model", default=os.environ.get("DIZ_MODEL", "small"))
    ap.add_argument("--threads", type=int, default=int(os.environ.get("DIZ_THREADS", "4")))
    ap.add_argument("--lang", default=os.environ.get("DIZ_LANG", "pt"))
    ap.add_argument("--download", action="store_true", help="baixa/valida o modelo e sai")
    args = ap.parse_args()

    if args.download:
        t0 = time.time()
        try:
            load_model(args.model, args.threads, local_only=True)
            source = "cache"
        except Exception:
            eprint(f"[diz-asr] modelo '{args.model}' não está em cache; baixando...")
            load_model(args.model, args.threads, local_only=False)
            source = "download"
        print(json.dumps({"download": "ok", "model": args.model, "source": source, "elapsed": round(time.time() - t0, 2)}))
        return

    if not args.audio:
        ap.error("informe o arquivo de áudio ou use --download")

    audio = read_wav(args.audio)
    duration = len(audio) / SAMPLE_RATE
    if len(audio) == 0 or duration < 0.25 or float(np.max(np.abs(audio))) < 0.0015:
        print(json.dumps({"text": "", "duration": round(duration, 2), "elapsed": 0.0, "reason": "silencio"}))
        return

    t0 = time.time()
    try:
        model = load_model(args.model, args.threads, local_only=True)
    except Exception:
        # primeira execução sem cache: baixa o modelo (precisa de rede)
        eprint(f"[diz-asr] modelo '{args.model}' não está em cache; baixando...")
        model = load_model(args.model, args.threads, local_only=False)
    t1 = time.time()
    segments, info = model.transcribe(
        audio,
        language=args.lang,
        beam_size=3,
        vad_filter=True,
        condition_on_previous_text=False,
        no_speech_threshold=0.6,
    )
    text = " ".join(s.text.strip() for s in segments).strip()
    t2 = time.time()
    print(
        json.dumps(
            {
                "text": text,
                "duration": round(duration, 2),
                "load": round(t1 - t0, 2),
                "elapsed": round(t2 - t1, 2),
                "model": args.model,
                "lang": info.language,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        eprint(f"[diz-asr] erro: {exc}")
        sys.exit(1)
