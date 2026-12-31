#!/usr/bin/env bash
# Diz — instalador idempotente (Linux). Uso: bash install.sh
set -euo pipefail

DIZ_HOME="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODEL="${DIZ_MODEL:-small}"
echo "[diz] projeto em: $DIZ_HOME"

need() {
  command -v "$1" >/dev/null 2>&1 || { echo "[diz] ERRO: falta '$1'. Instale e rode de novo."; exit 1; }
}
need uv
need python3
need node
need ffmpeg
need arecord

# 1) ambiente Python isolado + faster-whisper
if [ ! -x "$DIZ_HOME/.venv/bin/python" ]; then
  echo "[diz] criando venv em $DIZ_HOME/.venv"
  uv venv --python 3.12 "$DIZ_HOME/.venv"
fi
uv pip install --quiet --python "$DIZ_HOME/.venv/bin/python" faster-whisper
echo "[diz] faster-whisper ok"

# 2) modelo ASR (usa cache do Hugging Face; baixa se faltar)
"$DIZ_HOME/.venv/bin/python" "$DIZ_HOME/engine/asr.py" --download --model "$MODEL"

# 3) microfone mudo? (PipeWire)
if command -v wpctl >/dev/null 2>&1; then
  if wpctl get-volume @DEFAULT_AUDIO_SOURCE@ 2>/dev/null | grep -qi MUTED; then
    echo "[diz] ATENÇÃO: microfone padrão está MUDO. Rode: wpctl set-mute @DEFAULT_AUDIO_SOURCE@ 0"
  else
    echo "[diz] microfone padrão não está mudo"
  fi
else
  echo "[diz] aviso: wpctl não encontrado (sem PipeWire?); verifique o mic com arecord -l"
fi

# 4) registrar o plugin TUI no opencode.jsonc global
CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}/opencode/opencode.jsonc"
if command -v opencode >/dev/null 2>&1; then
  python3 - "$CONFIG" "$DIZ_HOME/plugin" <<'PY'
import json, os, re, sys
cfg, plugin = sys.argv[1], sys.argv[2]
if not os.path.exists(cfg):
    os.makedirs(os.path.dirname(cfg), exist_ok=True)
    with open(cfg, "w") as f:
        f.write('{\n  "$schema": "https://opencode.ai/config.json",\n  "plugins": [' + json.dumps(plugin) + ']\n}\n')
    print(f"[diz] config criada: {cfg}")
    sys.exit(0)
s = open(cfg).read()
if plugin in s:
    print(f"[diz] plugin já registrado em {cfg}")
    sys.exit(0)
m = re.search(r'"plugins"\s*:\s*\[(.*?)\]', s, re.S)
if m:
    inner = m.group(1)
    body = inner.rstrip()
    sep = "" if body.strip() == "" or body.endswith(",") else ","
    newline = "\n" if "\n" in inner else ""
    addition = sep + newline + ("    " if newline else "") + json.dumps(plugin) + newline
    if newline and inner.endswith("\n  "):
        # mantém o fechamento alinhado
        addition = sep + "\n    " + json.dumps(plugin) + "\n  "
        inner = inner[:-3] if inner.endswith("\n  ") else inner
    s = s[:m.start()] + '"plugins": [' + inner + addition + "]" + s[m.end():]
else:
    idx = s.rstrip().rfind("}")
    prefix = s[:idx].rstrip()
    if not prefix.endswith("{") and not prefix.endswith(","):
        prefix += ","
    s = prefix + '\n  "plugins": [' + json.dumps(plugin) + "]\n" + s[idx:]
with open(cfg, "w") as f:
    f.write(s)
print(f"[diz] plugin registrado em {cfg}")
PY
else
  echo "[diz] aviso: 'opencode' não está no PATH; plugin não registrado."
  echo "[diz] adicione manualmente \"$DIZ_HOME/plugin\" ao array \"plugins\" de $CONFIG"
fi

# 5) testes (compilador + fluxo TUI simulado; testes de áudio são pulados sem microfone)
echo "[diz] rodando testes..."
node --test "$DIZ_HOME/tests/"*.test.mjs 2>&1 | grep -E "^(ℹ (tests|pass|fail|skipped)|✖)" || true

echo "[diz] instalação concluída."
echo "[diz] Abra o OpenCode e use /diz (ou alt+v): fale, pressione de novo para parar."
