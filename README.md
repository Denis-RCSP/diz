# Diz — fala → prompt estruturado → OpenCode executa

Repositório: <https://github.com/Denis-RCSP/diz> (licença MIT).

Plugin do **OpenCode V2** (TUI 2.5.1+) que transforma uma fala em pt-BR num prompt
estruturado e já o envia para a sessão atual. 100% local, sem LLM:

```
alt+v  ou  /diz  →  grava (arecord)  →  transcreve (faster-whisper small, CPU)
     →  compila contrato determinístico  →  ≤1 pergunta (Esc = assume e segue)
     →  insere no prompt e envia (prompt.submit)
```

## Estado verificado (31/12/2026)

- **18/18 testes** passando (`node --test tests/*.test.mjs`): compilador (12) e
  fluxo TUI simulado com gravação real de `arecord` (6).
- **Fim a fim na TUI real** (dirigida por pty): `/diz` registrado no autocomplete,
  gravação, transcrição, compilação, inserção e envio funcionaram; a sessão
  "Script de cópia e testes" foi criada em `/tmp/opencode/tui-probe`.
- **Pergunta de intenção**: fala "o login do app" → diálogo
  `Diz — o que você quer com "O login do app"?` → Esc assumiu e seguiu.
- **Latência observada** (CPU, i7-1165G7, 4 threads, sistema em uso):
  10 s de áudio → parada até envio ≈ **3,0 s** (carga 1,0 s + transcrição 1,7 s);
  fluxo com pergunta ≈ 2,2 s do log da pergunta até o envio.
- **Mic**: o microfone padrão (DMIC Tiger Lake) estava **MUDO**; foi desmutado com
  `wpctl set-mute @DEFAULT_AUDIO_SOURCE@ 0`. O teste acústico usou TTS → alto-falante
  → microfone (a transcrição saiu exata). **Fala humana real ainda não foi testada.**

## Instalação

Pré-requisitos: Linux, `uv`, `node` (≥20), `python3`, `ffmpeg`, `arecord`, `opencode` V2.
Opcional: `wpctl` (PipeWire) para checar o mute do microfone.

```bash
# numa máquina nova:
git clone https://github.com/Denis-RCSP/diz.git ~/diz
bash ~/diz/install.sh
# nesta máquina (já instalado em /home/infra/diz):
bash /home/infra/diz/install.sh
```

O instalador é idempotente: cria `.venv` com `faster-whisper`, garante o modelo
`small` no cache do Hugging Face, avisa se o microfone estiver mudo e registra
`/home/infra/diz/plugin` no array `plugins` de `~/.config/opencode/opencode.jsonc`.
Depois, reinicie a TUI do OpenCode (a config recarrega a quente no servidor, mas a
TUI carrega plugins TUI ao iniciar).

**Para uma instalação nova do OpenCode em outra máquina**, use o prompt pronto em
[`INSTALL_PROMPT.md`](INSTALL_PROMPT.md).

### Fallback de ditado puro (recomendação A, também instalado)

`@hxnnxs/opencode-voice` 0.2.4 foi instalado em `~/.config/opencode/opencode.jsonc`
(`ctrl+r`, `/voice`, `/voice-submit`, `/voice-settings`) com o engine `whisper.cpp`
e o modelo `ggml-small.bin` em `~/.cache/opencode-voice/`. É o "ditado cru" (sem
compilação nem pergunta); o Diz é o fluxo completo. Na primeira TUI pode aparecer o
seletor de modelo do plugin de voz — o `Whisper Small` já está baixado.

## Uso

| Ação | Como |
|---|---|
| Gravar / parar e enviar | `alt+v` ou `/diz` (toggle) |
| Cancelar gravação | `/diz-cancel` |
| Ver última transcrição/pergunta/prompt | `~/.cache/diz/last.json` |
| Log de diagnóstico | `~/.cache/diz/diz.log` |

Fluxo: primeiro toque começa a gravar (toast "Gravando…"), o segundo para; o Diz
transcreve, compila e envia. Se houver ambiguidade de alto impacto ele faz **no
máximo uma** pergunta (`Enter` vazio ou `Esc` = assume e segue).

Formato do prompt compilado (seções vazias são omitidas):

```markdown
## Objetivo        (ou ## Pergunta)
## Contexto
## Restrições
## Critérios de aceite
## Fora de escopo
## Suposições
## Pedido original   (transcrição literal, âncora de fidelidade)
```

### Opções

Via objeto no array `plugins` do `opencode.jsonc` (suportado pelo código, não
testado via JSONC) ou variáveis de ambiente equivalentes:

| Opção JSON | Env | Padrão | Efeito |
|---|---|---|---|
| `home` | `DIZ_HOME` | raiz do projeto | onde ficam `.venv` e `engine/asr.py` |
| `python` | `DIZ_PYTHON` | `<home>/.venv/bin/python` | intérprete do ASR |
| `model` | `DIZ_MODEL` | `small` | modelo faster-whisper |
| `threads` | `DIZ_THREADS` | `4` | threads de CPU (8 foi mais lento que 4 nestes testes) |
| `mic` | `DIZ_MIC` | padrão do sistema | dispositivo `arecord -D` |
| `hotkey` | — | `alt+v` | tecla de toggle |
| `autoSubmit` | — | `true` | `false` insere sem enviar |
| `maxRecordMs` | — | `180000` | parada automática da gravação |
| `keepAudio` | `DIZ_KEEP_AUDIO=1` | `false` | mantém o WAV em `~/.cache/diz/audio` |

```jsonc
{
  "plugins": [
    "@hxnnxs/opencode-voice",
    { "package": "/home/infra/diz/plugin", "options": { "autoSubmit": true, "hotkey": "alt+v" } }
  ]
}
```

## Como funciona (arquivos)

| Arquivo | Papel |
|---|---|
| `plugin/tui.js` | entrypoint TUI V2 (`{ id, setup }`): camada `keymap` com `/diz`, `/diz-cancel`, `alt+v` |
| `plugin/lib/app.js` | orquestra gravação → ASR → compilador → pergunta → inserção no prompt → `prompt.submit` |
| `plugin/lib/compiler.js` | compilador determinístico pt-BR + árvore de 1 pergunta (`danger`, `vague_target`, `missing_verb`) |
| `plugin/lib/audio.js` | `arecord` WAV 16 kHz mono + parada graciosa (SIGINT) |
| `plugin/lib/asr.js` | chama `engine/asr.py` e lê o JSON |
| `engine/asr.py` | faster-whisper local (int8, CPU, `language=pt`, VAD, beam 3) |
| `tests/` | testes do compilador e do fluxo TUI simulado (Node test runner) |
| `install.sh` | instalador idempotente |
| `INSTALL_PROMPT.md` | prompt para colar numa instalação nova do OpenCode |

O compilador **não inventa requisitos**: ele segmenta e classifica o que foi falado
(objetivo vira infinitivo, ex.: "cria" → "Criar"), extrai restrições/critérios/fora
de escopo por marcadores (`sem`, `não mexa`, `tem que`, `precisa`, `porque`…), e
sempre preserva o pedido original. Regras heurísticas: frases muito complexas podem
ser classificadas de forma imperfeita — por isso o texto original fica no prompt.

## Limitações e notas

- ASR local usa `faster-whisper small` do cache HF (`~/.cache/huggingface/hub`),
  ~464 MB; sem GPU (driver quebrado), roda em CPU. Em máquina sem cache, o primeiro
  uso baixa o modelo (ou rode `engine/asr.py --download`).
- A inserção exige o prompt focado (tela inicial ou sessão, sem diálogo aberto);
  se falhar, o Diz mostra um toast de erro e registra em `diz.log`.
- O áudio gravado é apagado após o processamento (salvo `DIZ_KEEP_AUDIO=1`).

## Testes

```bash
cd /home/infra/diz
node --test tests/*.test.mjs
```

## Desinstalar

1. Remova a linha `"/home/infra/diz/plugin"` do array `plugins` em
   `~/.config/opencode/opencode.jsonc`.
2. Opcional: `opencode plugin remove @hxnnxs/opencode-voice` (remove o fallback de ditado).
3. Opcional: apague `/home/infra/diz` e `~/.cache/diz`.
