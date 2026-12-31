import { execFile } from "node:child_process";

// Executa engine/asr.py e devolve { text, duration, elapsed, ... }.
export function transcribeFile({ python, script, wav, model = "small", threads = 4, timeoutMs = 90000 }) {
  return new Promise((resolve, reject) => {
    execFile(
      python,
      [script, wav, "--model", model, "--threads", String(threads)],
      { timeout: timeoutMs, maxBuffer: 1024 * 1024, env: { ...process.env } },
      (error, stdout, stderr) => {
        if (error) {
          const detail = String(stderr || error.message || "").trim().split("\n").slice(-3).join(" | ");
          reject(new Error(`Transcrição falhou: ${detail || error.code || "erro desconhecido"}`));
          return;
        }
        const line = String(stdout || "").trim().split("\n").filter(Boolean).pop() || "{}";
        try {
          resolve(JSON.parse(line));
        } catch {
          reject(new Error(`Transcrição retornou saída inválida: ${line.slice(0, 200)}`));
        }
      },
    );
  });
}
