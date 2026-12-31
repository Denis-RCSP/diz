import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compile, applyAnswer } from "./compiler.js";
import { transcribeFile } from "./asr.js";
import { startRecorder, waitForSpawn, stopRecorder, killRecorder } from "./audio.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_HOME = path.resolve(HERE, "../..");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function createDiz(context, rawOptions = {}) {
  const options = {
    home: rawOptions.home || process.env.DIZ_HOME || DEFAULT_HOME,
    python: rawOptions.python || process.env.DIZ_PYTHON || "",
    model: rawOptions.model || process.env.DIZ_MODEL || "small",
    threads: Number(rawOptions.threads || process.env.DIZ_THREADS || 4),
    mic: rawOptions.mic || process.env.DIZ_MIC || "",
    hotkey: rawOptions.hotkey || "alt+v",
    autoSubmit: rawOptions.autoSubmit !== false,
    maxRecordMs: Number(rawOptions.maxRecordMs || 180000),
    asrTimeoutMs: Number(rawOptions.asrTimeoutMs || 90000),
    keepAudio: Boolean(rawOptions.keepAudio ?? process.env.DIZ_KEEP_AUDIO === "1"),
  };
  if (!options.python) options.python = path.join(options.home, ".venv", "bin", "python");
  const asrScript = rawOptions.asrScript || path.join(options.home, "engine", "asr.py");
  const cacheDir = process.env.XDG_CACHE_HOME
    ? path.join(process.env.XDG_CACHE_HOME, "diz")
    : path.join(os.homedir(), ".cache", "diz");
  const audioDir = path.join(cacheDir, "audio");
  const logFile = path.join(cacheDir, "diz.log");

  let recording = null;
  let busy = false;
  let disposed = false;
  let autoStopTimer = null;
  let activeFile = null;

  function log(...parts) {
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      fs.appendFileSync(logFile, `${new Date().toISOString()} ${parts.map(String).join(" ")}\n`);
    } catch {}
  }

  function toast(message, variant = "info", extra = {}) {
    if (disposed) return;
    try {
      context.ui.toast.show({ title: "Diz", message, variant, ...extra });
    } catch {}
  }

  function routeType() {
    try {
      return context.ui.router?.current?.()?.type;
    } catch {
      return undefined;
    }
  }

  function promptReady() {
    const input = context.renderer?.currentFocusedRenderable;
    const route = routeType();
    let canSubmit = false;
    try {
      canSubmit = Boolean(context.keymap?.commands?.().some((c) => c.id === "prompt.submit"));
    } catch {}
    return Boolean(
      input &&
        ["home", "session"].includes(route) &&
        canSubmit &&
        context.keymap?.mode?.current?.() === "base" &&
        input.focused &&
        !input.isDestroyed &&
        typeof input.insertText === "function" &&
        typeof input.gotoBufferEnd === "function",
    );
  }

  function appendToPrompt(text) {
    if (!promptReady()) {
      throw new Error("Foque o prompt do OpenCode (tela inicial ou sessão, modo normal) antes de usar o Diz.");
    }
    const input = context.renderer.currentFocusedRenderable;
    input.gotoBufferEnd();
    input.insertText(text);
    context.renderer.requestRender();
  }

  function clearTimer() {
    if (autoStopTimer) {
      clearTimeout(autoStopTimer);
      autoStopTimer = null;
    }
  }

  function cleanupAudio(file) {
    if (!file || options.keepAudio) return;
    try {
      fs.rmSync(file, { force: true });
    } catch {}
  }

  async function begin() {
    const route = routeType();
    if (!["home", "session"].includes(route)) {
      toast("Abra o prompt do OpenCode (tela inicial ou uma sessão) para usar o Diz.", "warning");
      return;
    }
    fs.mkdirSync(audioDir, { recursive: true });
    const file = path.join(audioDir, `diz-${Date.now()}.wav`);
    const rec = startRecorder({ file, mic: options.mic });
    rec.startedAt = Date.now();
    recording = rec; // reserva o toggle antes do spawn confirmar
    try {
      await waitForSpawn(rec);
    } catch (error) {
      if (recording === rec) recording = null;
      cleanupAudio(file);
      throw error;
    }
    if (disposed) {
      recording = null;
      await killRecorder(rec);
      cleanupAudio(file);
      return;
    }
    activeFile = file;
    autoStopTimer = setTimeout(() => {
      if (recording === rec) void finish(true);
    }, options.maxRecordMs);
    toast("Gravando… pressione a tecla de novo (ou /diz) para parar.", "info", { duration: 6000 });
    log("gravando", file);
  }

  async function finish(auto = false) {
    const rec = recording;
    if (!rec) return;
    recording = null;
    clearTimer();
    busy = true;
    const file = rec.file;
    log("parando", file);
    try {
      if (!auto && Date.now() - rec.startedAt < 300) {
        toast("Gravação muito curta — segure e fale.", "warning");
        await stopRecorder(rec);
        cleanupAudio(file);
        return;
      }
      await stopRecorder(rec);
      let size = 0;
      try {
        size = fs.statSync(file).size;
      } catch {}
      if (size <= 2000) {
        throw new Error("Gravação vazia. Verifique o microfone (wpctl status / arecord -l).");
      }
      toast("Transcrevendo…", "info", { duration: 10000 });
      log("transcrevendo", JSON.stringify({ size, python: options.python, script: asrScript }));
      const asr = await transcribeFile({
        python: options.python,
        script: asrScript,
        wav: file,
        model: options.model,
        threads: options.threads,
        timeoutMs: options.asrTimeoutMs,
      });
      const transcript = String(asr.text || "").trim();
      log("transcricao", JSON.stringify({ transcript, asr }));
      if (!transcript) {
        toast("Não entendi nada (áudio sem fala ou microfone mudo?).", "warning");
        return;
      }

      const compiled = compile(transcript);
      let final = compiled;
      let question = null;
      let answer;
      if (compiled.question) {
        question = compiled.question;
        log("pergunta", JSON.stringify({ kind: question.kind, title: question.title }));
        try {
          answer = await context.ui.dialog.prompt({
            title: `Diz — ${question.title}`,
            description: `${question.description}  (Esc ou Enter vazio = assumir e seguir)`,
            placeholder: question.placeholder,
          });
        } catch (error) {
          log("dialogo falhou", error?.message || error);
          answer = undefined;
        }
        final = applyAnswer(compiled, answer ?? "");
        // o diálogo devolve o foco ao prompt; pequeno respiro para o editor reassumir
        await sleep(120);
      }

      appendToPrompt(final.prompt);
      if (options.autoSubmit) {
        await sleep(40);
        context.keymap.dispatch("prompt.submit");
      }

      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(
          path.join(cacheDir, "last.json"),
          JSON.stringify(
            { ts: new Date().toISOString(), transcript, question, answer, answered: final.answered, prompt: final.prompt, asr },
            null,
            2,
          ),
        );
      } catch {}
      log("enviado", JSON.stringify({ autoSubmit: options.autoSubmit, chars: final.prompt.length }));
      const short = compiled.objective.length > 60 ? `${compiled.objective.slice(0, 57)}…` : compiled.objective;
      toast(`${options.autoSubmit ? "Prompt enviado" : "Prompt inserido"}: ${short}`, "success", { duration: 5000 });
    } finally {
      cleanupAudio(file);
      activeFile = null;
      busy = false;
    }
  }

  async function toggle() {
    if (disposed) return;
    if (busy) {
      toast("Diz ocupado — aguarde a transcrição/pergunta terminar.", "warning");
      return;
    }
    try {
      if (recording) {
        await finish();
      } else {
        await begin();
      }
    } catch (error) {
      log("erro", error?.message || error, error?.stack || "");
      toast(error?.message || String(error), "error", { duration: 9000 });
    }
  }

  async function cancel() {
    if (!recording) return;
    const rec = recording;
    recording = null;
    clearTimer();
    await killRecorder(rec);
    cleanupAudio(rec.file);
    activeFile = null;
    log("cancelado");
    toast("Gravação cancelada.", "info");
  }

  function dispose() {
    disposed = true;
    clearTimer();
    if (recording) {
      const rec = recording;
      recording = null;
      void killRecorder(rec).then(() => cleanupAudio(rec.file));
    }
    if (activeFile && !options.keepAudio) {
      try {
        fs.rmSync(activeFile, { force: true });
      } catch {}
    }
  }

  // Mantém o fluxo de processamento isolado para testes (toggle em andamento).
  const runFinish = finish;
  async function toggleAndWait() {
    await toggle();
    while (busy) await sleep(20);
  }

  return { options, toggle, toggleAndWait, finish: runFinish, cancel, dispose, _internal: { finish, begin } };
}
