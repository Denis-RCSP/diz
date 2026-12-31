import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createDiz } from "../plugin/lib/app.js";

const hasMic = (() => {
  const r = spawnSync("arecord", ["-l"], { encoding: "utf8" });
  return r.status === 0 && /placa|card/i.test(r.stdout || "");
})();

const ROOT = path.resolve(import.meta.dirname, "..");

function makeFixture(fakeText, dialogAnswer) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "diz-test-"));
  const fakePython = path.join(tmp, "fake-python.sh");
  // ignora os argumentos e devolve uma transcrição fixa, como o asr.py faria
  fs.writeFileSync(
    fakePython,
    `#!/bin/sh\nprintf '%s\\n' '${JSON.stringify({ text: fakeText, duration: 1.0, elapsed: 0.1 })}'\n`,
    { mode: 0o755 },
  );
  const state = { toasts: [], buffers: "", submissions: 0, dialogCalls: [], dialogs: 0 };
  const input = {
    focused: true,
    isDestroyed: false,
    insertText(t) {
      state.buffers += t;
    },
    gotoBufferEnd() {},
  };
  const layers = [];
  const context = {
    options: {},
    keymap: {
      layer(factory) {
        layers.push(factory());
      },
      commands: () => [{ id: "prompt.submit" }],
      mode: { current: () => "base" },
      dispatch(id) {
        if (id === "prompt.submit") state.submissions += 1;
      },
    },
    renderer: { currentFocusedRenderable: input, requestRender() {} },
    ui: {
      router: { current: () => ({ type: "session" }) },
      toast: {
        show(o) {
          state.toasts.push(o);
        },
      },
      dialog: {
        async prompt(o) {
          state.dialogs += 1;
          state.dialogCalls.push(o);
          if (typeof dialogAnswer === "function") return dialogAnswer(o);
          return dialogAnswer;
        },
      },
    },
  };
  return { tmp, fakePython, context, state, layers };
}

async function runFlow({ fakeText, dialogAnswer, autoSubmit = true }) {
  const fx = makeFixture(fakeText, dialogAnswer);
  const prevCache = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = fx.tmp;
  try {
    const diz = createDiz(fx.context, {
      home: ROOT,
      python: fx.fakePython,
      autoSubmit,
      maxRecordMs: 10000,
    });
    await diz.toggle(); // começa a gravar
    await new Promise((r) => setTimeout(r, 700));
    await diz.toggle(); // para, transcreve, compila, insere
    while (true) {
      const last = fx.state.toasts.at(-1);
      if (last && !/Gravando|Transcrevendo/.test(last.message)) break;
      await new Promise((r) => setTimeout(r, 30));
    }
    return { ...fx, toasts: fx.state.toasts };
  } finally {
    if (prevCache === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = prevCache;
    fs.rmSync(fx.tmp, { recursive: true, force: true });
  }
}

test("home padrão do plugin aponta para a raiz do projeto (.. / ..)", async () => {
  const prevHome = process.env.DIZ_HOME;
  const prevPy = process.env.DIZ_PYTHON;
  delete process.env.DIZ_HOME;
  delete process.env.DIZ_PYTHON;
  try {
    const fx = makeFixture("x", "");
    const diz = createDiz(fx.context, {});
    assert.equal(diz.options.home, ROOT);
    assert.equal(diz.options.python, path.join(ROOT, ".venv", "bin", "python"));
    diz.dispose();
  } finally {
    if (prevHome !== undefined) process.env.DIZ_HOME = prevHome;
    if (prevPy !== undefined) process.env.DIZ_PYTHON = prevPy;
  }
});

test("tui.js registra /diz, /diz-cancel e a tecla alt+v", async () => {
  const fx = makeFixture("x", "");
  process.env.DIZ_HOME = ROOT;
  const { default: plugin } = await import("../plugin/tui.js");
  assert.equal(plugin.id, "diz");
  const dispose = plugin.setup(fx.context);
  assert.equal(fx.layers.length, 1);
  const cmds = fx.layers[0].commands;
  const toggle = cmds.find((c) => c.id === "diz.toggle");
  const cancel = cmds.find((c) => c.id === "diz.cancel");
  assert.equal(toggle.slash.name, "diz");
  assert.equal(toggle.bind, "alt+v");
  assert.equal(toggle.palette, true);
  assert.equal(cancel.slash.name, "diz-cancel");
  assert.equal(typeof toggle.run, "function");
  await dispose();
});

test("fluxo fala → prompt → submit sem pergunta", { skip: !hasMic }, async () => {
  const r = await runFlow({ fakeText: "cria um script para copiar arquivos e roda os testes" });
  assert.equal(r.state.dialogs, 0);
  assert.match(r.state.buffers, /## Objetivo\n\nCriar um script para copiar arquivos e rodar os testes\n/);
  assert.match(r.state.buffers, /## Pedido original/);
  assert.equal(r.state.submissions, 1);
  assert.ok(r.state.toasts.some((t) => t.variant === "success"));
});

test("fluxo com pergunta de intenção: resposta vazia assume e segue", { skip: !hasMic }, async () => {
  const r = await runFlow({ fakeText: "o login do app", dialogAnswer: "" });
  assert.equal(r.state.dialogs, 1);
  assert.equal(r.state.dialogCalls.length, 1);
  assert.match(r.state.dialogCalls[0].title, /^Diz — o que você quer com/);
  assert.match(r.state.buffers, /## Suposições/);
  assert.match(r.state.buffers, /Analisar e propor a melhor ação para: o login do app/);
  assert.equal(r.state.submissions, 1);
});

test("fluxo com pergunta de intenção: resposta vira objetivo", { skip: !hasMic }, async () => {
  const r = await runFlow({ fakeText: "o login do app", dialogAnswer: "corrige o erro 500 no login" });
  assert.equal(r.state.dialogs, 1);
  assert.match(r.state.buffers, /## Objetivo\n\nCorrigir o erro 500 no login\n/);
  assert.equal(r.state.submissions, 1);
});

test("autoSubmit=false insere sem enviar", { skip: !hasMic }, async () => {
  const r = await runFlow({ fakeText: "explica o arquivo README", dialogAnswer: "", autoSubmit: false });
  assert.match(r.state.buffers, /## Objetivo\n\nExplicar o arquivo README/);
  assert.equal(r.state.submissions, 0);
});
