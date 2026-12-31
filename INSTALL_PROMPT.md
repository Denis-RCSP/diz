# Prompt para futuras instalações do OpenCode

Copie o bloco abaixo e cole como primeira mensagem de uma sessão nova do OpenCode
(num computador novo, ou depois de reinstalar o OpenCode). Ele instala e **verifica**
o Diz (fala em pt-BR → prompt estruturado → OpenCode executa) e o ditado de fallback.

> O projeto está em <https://github.com/Denis-RCSP/diz> (MIT). O prompt clona o
> repositório em `~/diz` se a pasta ainda não existir; não recria o código de memória.

```text
Você vai instalar e VERIFICAR o Diz neste computador: um plugin do OpenCode V2 que
transforma fala em pt-BR num prompt estruturado e já o envia para a sessão (100% local,
sem LLM e sem nuvem). Responda em pt-BR. Só declare algo como funcionando depois de ver
a saída real do comando; o que não puder verificar, diga que não foi verificado.

## Resultado esperado no fim
1. Projeto Diz em ~/diz (ou /home/infra/diz, ou o caminho que o usuário indicar), com
   .venv contendo faster-whisper e o modelo `small` disponível no cache do Hugging Face.
2. Plugin TUI `diz` registrado no array "plugins" de ~/.config/opencode/opencode.jsonc
   (caminho absoluto da pasta `plugin` do projeto) e carregado pelo OpenCode.
3. Microfone padrão captando (não mudo).
4. Testes passando: node --test tests/*.test.mjs.
5. (Opcional, recomendado como fallback) @hxnnxs/opencode-voice instalado via
   `opencode plugin add @hxnnxs/opencode-voice` + engine whisper.cpp.

## Passos
1. Confira os pré-requisitos: `uv`, `node` (>=20), `python3`, `ffmpeg`, `arecord`,
   `opencode` (v2). Se faltar algum, pare e diga exatamente qual falta e como instalar
   no sistema; não invente.
2. Localize a pasta do Diz (procure em ~/diz e /home/infra/diz). Se não existir, clone o
   repositório: `git clone https://github.com/Denis-RCSP/diz.git ~/diz`. Se não
   houver rede, peça ao usuário para copiar a pasta do projeto (não recrie de memória).
3. Rode `bash <pasta-do-diz>/install.sh`. Se falhar, mostre o erro real e só então
   tente o passo manual correspondente:
   - `uv venv --python 3.12 <diz>/.venv && uv pip install --python <diz>/.venv/bin/python faster-whisper`
   - `<diz>/.venv/bin/python <diz>/engine/asr.py --download --model small`
   - inserir "<diz>/plugin" no array "plugins" de ~/.config/opencode/opencode.jsonc
   - `cd <diz> && node --test tests/*.test.mjs`
4. Verifique o carregamento do plugin:
   `opencode api get /api/plugin --param location.directory=$HOME`
   Procure a entrada com "id":"diz", source "local" e state "active". Se não aparecer,
   rode `/reload` na TUI do OpenCode ou reinicie o OpenCode e verifique de novo.
5. Confira o microfone:
   - Se existir `wpctl`: `wpctl get-volume @DEFAULT_AUDIO_SOURCE@`; se aparecer MUTED,
     rode `wpctl set-mute @DEFAULT_AUDIO_SOURCE@ 0`.
   - Teste de captura: `arecord -q -D default -f S16_LE -r 16000 -c 1 -d 2 /tmp/mic.wav`
     e confirme que o arquivo tem mais de 10 kB (se der erro, relate o erro real; não
     tente consertar driver de áudio por conta própria).
6. Rode os testes do projeto: `cd <diz> && node --test tests/*.test.mjs`.
   Todos os testes de compilador devem passar; os testes que gravam áudio são pulados
   automaticamente se não houver microfone.
7. (Fallback de ditado puro, opcional) `opencode plugin add @hxnnxs/opencode-voice` e
   `npx @hxnnxs/opencode-voice engine install whisper.cpp`. Avise que, na primeira
   abertura da TUI, esse plugin pode mostrar um seletor de modelo; escolha "Whisper Small"
   (ou deixe para depois — o Diz não depende dele).
8. Peça ao usuário para abrir (ou reiniciar) a TUI do OpenCode, digitar `/diz` ou apertar
   `alt+v`, falar uma frase (ex.: "crie um script para copiar arquivos e rode os testes"),
   apertar `/diz` ou `alt+v` de novo e confirmar o que viu. O esperado: toast
   "Gravando…" → "Transcrevendo…" → prompt estruturado inserido e enviado na sessão; se
   a fala for ambígua (ex.: "o login do app"), aparece uma única pergunta do Diz (Enter
   vazio ou Esc = assume e segue).
9. Relate no final: o que foi instalado, as saídas reais das verificações, e o que ficou
   pendente de teste humano (fala real no microfone).

## Regras
- NÃO use LLM nem serviço de nuvem para transcrever: o Diz usa faster-whisper local no
  .venv do projeto.
- NÃO altere outras configurações além de: array "plugins" do opencode.jsonc, mute do
  microfone padrão e a instalação do fallback @hxnnxs/opencode-voice.
- NÃO apague arquivos do usuário; não faça commit/push; não desmute alto-falante.
- Se algo falhar, pare no ponto com o erro real; não mascare falha como sucesso.

## Uso diário (para o usuário)
- `/diz` ou `alt+v`: inicia/para a gravação e envia o prompt compilado.
- `/diz-cancel`: cancela a gravação em andamento.
- Diagnóstico: ~/.cache/diz/diz.log; última transcrição/pergunta/prompt: ~/.cache/diz/last.json.
- Opções (via objeto em "plugins" no opencode.jsonc ou env): DIZ_MODEL/DIZ_THREADS/DIZ_MIC/DIZ_HOME/DIZ_PYTHON; opções JSON: autoSubmit, hotkey, maxRecordMs, keepAudio (ver README.md do projeto).
```
