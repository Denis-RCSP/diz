import { spawn } from "node:child_process";

// Gravação via arecord (ALSA/PipeWire), WAV 16 kHz mono 16-bit.
export function startRecorder({ file, mic = "", command = "arecord" }) {
  const args = ["-q", "-f", "S16_LE", "-r", "16000", "-c", "1", "-t", "wav", ...(mic ? ["-D", mic] : []), file];
  const proc = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
    if (stderr.length > 4000) stderr = stderr.slice(-4000);
  });
  const exitPromise = new Promise((resolve) => {
    proc.once("error", (error) => resolve({ code: -1, error, stderr }));
    proc.once("exit", (code, signal) => resolve({ code, signal, stderr }));
  });
  return { proc, file, exitPromise, stderr: () => stderr };
}

export async function waitForSpawn(rec, ms = 250) {
  const result = await Promise.race([
    rec.exitPromise.then((exit) => ({ dead: true, ...exit })),
    new Promise((resolve) => setTimeout(() => resolve("alive"), ms)),
  ]);
  if (result === "alive") return;
  if (result.error) throw new Error(`arecord não iniciou: ${result.error.message}`);
  const detail = (result.stderr || "").trim().split("\n").slice(-2).join(" | ");
  throw new Error(`arecord encerrou ao iniciar (código ${result.code})${detail ? `: ${detail}` : ""}`);
}

export async function stopRecorder(rec, { timeoutMs = 2500 } = {}) {
  try {
    rec.proc.kill("SIGINT");
  } catch {}
  const finished = await Promise.race([
    rec.exitPromise.then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), timeoutMs)),
  ]);
  if (!finished) {
    try {
      rec.proc.kill("SIGKILL");
    } catch {}
    await rec.exitPromise;
  }
}

export async function killRecorder(rec) {
  try {
    rec.proc.kill("SIGKILL");
  } catch {}
  await rec.exitPromise;
}
