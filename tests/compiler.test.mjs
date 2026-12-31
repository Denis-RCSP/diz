import test from "node:test";
import assert from "node:assert/strict";
import { compile, applyAnswer, normalizeSentence, isQuestion } from "../plugin/lib/compiler.js";

test("pedido simples: objetivo vira infinitivo, sem pergunta", () => {
  const r = compile("Diz, cria um script para fazer backup da pasta documentos e salva no diretório atual.");
  assert.equal(r.intent, "pedido");
  assert.equal(r.question, null);
  assert.match(r.objective, /^Criar um script para fazer backup da pasta documentos e salvar no diret[oó]rio atual\.?$/);
  assert.match(r.prompt, /## Objetivo/);
  assert.match(r.prompt, /## Pedido original/);
});

test("restrição com 'sem' e ação coordenada", () => {
  const r = compile("corrige o erro de login sem mexer no banco de dados e roda os testes");
  assert.equal(r.question, null);
  assert.match(r.objective, /Corrigir o erro de login/);
  assert.match(r.objective, /rodar os testes/);
  assert.ok(r.restrictions.some((x) => /sem mexer no banco de dados/i.test(x)), JSON.stringify(r.restrictions));
  assert.match(r.prompt, /## Restrições/);
});

test("critério de aceite e fora de escopo", () => {
  const r = compile("implementa o relatório em PDF. Tem que funcionar offline. Não mexe no arquivo config.yaml.");
  assert.equal(r.question, null);
  assert.ok(r.acceptance.some((x) => /funcionar offline/i.test(x)), JSON.stringify(r.acceptance));
  assert.ok(r.outOfScope.some((x) => /mexe no arquivo config\.yaml/i.test(x)), JSON.stringify(r.outOfScope));
  assert.match(r.prompt, /## Critérios de aceite/);
  assert.match(r.prompt, /## Fora de escopo/);
});

test("pergunta não gera pergunta extra", () => {
  const r = compile("como faço para instalar o docker sem usar sudo?");
  assert.equal(r.intent, "pergunta");
  assert.equal(r.question, null);
  assert.match(r.prompt, /## Pergunta/);
  assert.ok(r.restrictions.some((x) => /sem usar sudo/i.test(x)));
});

test("frase sem verbo gera no máximo 1 pergunta e usa suposição padrão", () => {
  const r = compile("o login do app");
  assert.equal(r.question?.kind, "missing_verb");
  assert.match(r.prompt, /## Suposições/);
  const answered = applyAnswer(r, "");
  assert.match(answered.prompt, /## Objetivo\n\nAnalisar e propor a melhor ação para: o login do app/);
  assert.match(answered.prompt, /Ação não informada; assumido o objetivo acima\./);
});

test("resposta à pergunta de verbo ausente vira objetivo", () => {
  const r = compile("o login do app");
  const answered = applyAnswer(r, "corrige o erro 500 no login");
  assert.match(answered.prompt, /## Objetivo\n\nCorrigir o erro 500 no login/);
  assert.match(answered.prompt, /Pedido original/);
  assert.ok(answered.answered);
});

test("ação destrutiva com alvo vago pergunta (danger)", () => {
  const r = compile("apaga isso");
  assert.equal(r.question?.kind, "danger");
  const assumed = applyAnswer(r, "");
  assert.match(assumed.prompt, /não executar ação destrutiva/i);
});

test("ação destrutiva com alvo específico não pergunta", () => {
  const r = compile("apaga os arquivos .tmp da pasta /tmp/build");
  assert.equal(r.question, null);
  assert.match(r.objective, /^Apagar os arquivos .tmp da pasta \/tmp\/build/);
});

test("conserta isso pergunta alvo exato", () => {
  const r = compile("conserta isso");
  assert.equal(r.question?.kind, "vague_target");
  const answered = applyAnswer(r, "o erro de parse em src/app.ts");
  assert.match(answered.prompt, /Esclarecimento do usuário: o erro de parse em src\/app\.ts/);
});

test("conserta o erro de login é específico o bastante", () => {
  const r = compile("conserta o erro de login");
  assert.equal(r.question, null);
});

test("normalização de verbos", () => {
  assert.equal(normalizeSentence("faça um resumo do arquivo"), "Fazer um resumo do arquivo");
  assert.equal(normalizeSentence("cria a pasta e salva o arquivo"), "Criar a pasta e salvar o arquivo");
  assert.equal(isQuestion("qual é a diferença?"), true);
  assert.equal(isQuestion("explica a diferença"), false);
});

test("texto curto sem verbo pergunta o que fazer", () => {
  const r = compile("backup das fotos");
  assert.equal(r.question?.kind, "missing_verb");
  assert.match(r.question.title, /backup das fotos/);
});
