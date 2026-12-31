// Diz — compilador determinístico de fala para contrato de prompt (pt-BR).
// Sem LLM: apenas regras, segmentação e uma árvore de no máximo 1 pergunta.

const VERBS = {
  criar: ["cria", "crie", "criar"],
  fazer: ["faz", "faça", "faca", "fazer"],
  corrigir: ["corrige", "corrija", "corrigir", "conserta", "conserte", "consertar"],
  arrumar: ["arruma", "arrume", "arrumar"],
  resolver: ["resolve", "resolva", "resolver"],
  refatorar: ["refatora", "refatore", "refatorar"],
  revisar: ["revisa", "revise", "revisar"],
  analisar: ["analisa", "analise", "analisar"],
  explicar: ["explica", "explique", "explicar"],
  pesquisar: ["pesquisa", "pesquise", "pesquisar"],
  comparar: ["compara", "compare", "comparar"],
  instalar: ["instala", "instale", "instalar"],
  desinstalar: ["desinstala", "desinstale", "desinstalar"],
  configurar: ["configura", "configure", "configurar"],
  remover: ["remove", "remova", "remover"],
  apagar: ["apaga", "apague", "apagar"],
  deletar: ["deleta", "delete", "deletar", "exclui", "exclua", "excluir"],
  escrever: ["escreve", "escreva", "escrever"],
  traduzir: ["traduz", "traduza", "traduzir"],
  resumir: ["resume", "resuma", "resumir"],
  listar: ["lista", "liste", "listar"],
  testar: ["testa", "teste", "testar"],
  rodar: ["roda", "rode", "rodar", "executa", "execute", "executar"],
  montar: ["monta", "monte", "montar"],
  implementar: ["implementa", "implemente", "implementar"],
  adicionar: ["adiciona", "adicione", "adicionar", "acrescenta", "acrescente", "acrescentar"],
  atualizar: ["atualiza", "atualize", "atualizar"],
  melhorar: ["melhora", "melhore", "melhorar"],
  otimizar: ["otimiza", "otimize", "otimizar"],
  documentar: ["documenta", "documente", "documentar"],
  planejar: ["planeja", "planeje", "planejar"],
  gerar: ["gera", "gere", "gerar"],
  converter: ["converte", "converta", "converter"],
  migrar: ["migra", "migre", "migrar"],
  publicar: ["publica", "publique", "publicar"],
  subir: ["sobe", "suba", "subir"],
  enviar: ["envia", "envie", "enviar", "manda", "mande", "mandar"],
  baixar: ["baixa", "baixe", "baixar"],
  abrir: ["abre", "abra", "abrir"],
  ler: ["lê", "leia", "le", "ler"],
  encontrar: ["encontra", "encontre", "encontrar", "acha", "ache", "achar"],
  procurar: ["procura", "procure", "procurar"],
  verificar: ["verifica", "verifique", "verificar", "confere", "confira", "conferir"],
  validar: ["valida", "valide", "validar"],
  depurar: ["depura", "depure", "depurar", "debuga", "debugar"],
  mostrar: ["mostra", "mostre", "mostrar"],
  salvar: ["salva", "salve", "salvar", "guarda", "guarde", "guardar"],
  copiar: ["copia", "copie", "copiar"],
  mover: ["move", "mova", "mover"],
  renomear: ["renomeia", "renomeie", "renomear"],
  resetar: ["reseta", "resete", "resetar"],
  formatar: ["formata", "formate", "formatar"],
  limpar: ["limpa", "limpe", "limpar"],
  ajustar: ["ajusta", "ajuste", "ajustar"],
  perguntar: ["pergunta", "pergunte", "perguntar"],
  entender: ["entende", "entenda", "entender"],
  descobrir: ["descobre", "descubra", "descobrir"],
  preparar: ["prepara", "prepare", "preparar"],
  calcular: ["calcula", "calcule", "calcular"],
  medir: ["mede", "meça", "meca", "medir"],
};

const VERB_LOOKUP = new Map();
for (const [infinitive, forms] of Object.entries(VERBS)) {
  for (const form of [infinitive, ...forms]) VERB_LOOKUP.set(form, infinitive);
}

const DANGER_VERBS = new Set([
  "apagar", "deletar", "remover", "publicar", "subir", "enviar",
  "instalar", "desinstalar", "migrar", "sobrescrever", "resetar",
  "formatar", "limpar",
]);

const FIX_VERBS = new Set([
  "corrigir", "arrumar", "resolver", "revisar", "ajustar", "melhorar", "verificar",
]);

const FILLER_PREFIX = /^(?:(?:diz|ok|okay|então|entao|bom|tipo assim|olha|escuta|ei|vamos lá|vamos la)[,.\s]+)+/i;
const POLITE_PREFIX = /^(?:por favor[, ]+|preciso que(?: você| voce| vc)?\s+|quero que(?: você| voce| vc)?\s+|você pode\s+|voce pode\s+|vc pode\s+|pode\s+|me ajuda(?: a| pra)?\s+|ajuda(?: a| pra)?\s+|vamos\s+)/i;
const LEADING_CONNECTOR = /^(?:e|mas|então|entao|aí|ai|também|tambem|depois)\s+/i;

const OUT_OF_SCOPE_RE = /^(?:fora do escopo|deixe como est[aá]|n[aã]o (?:mexa|mexe|altere|altera|toque|toca|apague|apaga|delete|deleta|remova|remove|exclua|exclui|modifique|modifica|mude|muda|quebre|quebra|suba|publique))\b/i;
const ACCEPTANCE_RE = /^(?:tem que|t[eê]m que|precisa(?: que)?\b|deve(?: ser)?\b|garanta que|garante que|no final|quando terminar|aceito(?: quando)?\b|crit[eé]rio\b|o resultado (?:deve|tem que|precisa))/i;
const CONTEXT_RE = /^(?:porque|j[aá] que|pois|contexto\b|atualmente|hoje\b|o problema\b|o erro\b|isso (?:est[aá]|acontece)|estou\b|tô\b|o projeto\b|nesse projeto|neste projeto|no projeto\b|no arquivo\b|na pasta\b|no diret[oó]rio\b|a id[eé]ia [eé])/i;
const RESTRICTION_RE = /^(?:sem\b|n[aã]o\b|nao\b|nunca\b|s[óo]\b|somente\b|apenas\b|exceto\b|evite\b|menos\b|offline\b|local\b|em portugu[eê]s\b|pt-?br\b|usando s[óo]|com s[óo])/i;

const SEM_SPLIT_RE = /\s+(?=sem\s+(?:[a-záéíóúâêôãõç]+(?:ar|er|ir|ando|endo|indo)\b|internet\b|nuvem\b|acesso\b|depend[eê]ncias?\b|conex[aã]o\b|proxy\b|senha\b|login\b))/i;
const COMMA_MARKER_SPLIT_RE = /,\s*(?=(?:mas\s+)?(?:sem|n[aã]o|nao|s[óo]|somente|apenas|exceto|evite|nunca|tem que|t[eê]m que|precisa|deve|garanta|garante|porque|j[aá] que|pois|fora do escopo|deixe como est[aá]))/i;
function splitOnE(chunk) {
  const pieces = chunk.split(/\s+e\s+/i);
  if (pieces.length === 1) return [chunk];
  const out = [pieces[0]];
  for (let i = 1; i < pieces.length; i++) {
    const w = pieces[i].split(/\s+/)[0]?.toLowerCase().replace(/[,.!?;:]+$/g, "") || "";
    const startsClause = VERB_LOOKUP.has(w) || /^(?:sem|n[aã]o|nao|s[óo]|somente|apenas|tem|t[eê]m|precisa|deve|garanta|garante|porque|j[aá]|pois)$/.test(w);
    if (startsClause) out.push(pieces[i]);
    else out[out.length - 1] += ` e ${pieces[i]}`;
  }
  return out;
}

const VAGUE_OBJECT_RE = /^(?:isso|isto|aquilo|tudo|algo|alguma coisa|ele|ela|eles|elas|o arquivo|a pasta|o projeto|o erro|esse erro|este erro|o bug|o problema|esse problema|o c[oó]digo|esse c[oó]digo|o texto|esse texto|o documento|esse documento)(?:\s+(?:a[ií]|aqui|ali))?$/i;
const VAGUE_STANDALONE_RE = /^(?:isso|isto|aquilo|ele|ela|eles|elas|tudo|esse erro|este erro|o erro|o bug|o problema|esse problema|esse bug)(?:\s+(?:a[ií]|aqui|ali|mesmo))?$/i;

const INTERROGATIVE_RE = /^(?:qual|quais|como|onde|quando|por que|porque\?|porqu[eê]|o que|quem|quanto|quantos|quantas|ser[aá] que|posso|d[aá] para|tem como|vale a pena|e se)\b/i;

function stripTrailingPunct(s) {
  return s.replace(/[\s.!?;:]+$/g, "").trim();
}

function stripLeadingConnector(s) {
  let out = s.trim();
  for (let i = 0; i < 2; i++) {
    const next = out.replace(LEADING_CONNECTOR, "");
    if (next === out) break;
    out = next;
  }
  return out;
}

function stripPolite(s) {
  let out = s.trim();
  for (let i = 0; i < 3; i++) {
    const next = out.replace(POLITE_PREFIX, "");
    if (next === out) break;
    out = next;
  }
  return out;
}

function capitalize(s) {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function lowerFirst(s) {
  if (!s) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function cleanFiller(text) {
  return text.replace(/\s+/g, " ").trim().replace(FILLER_PREFIX, "").trim();
}

export function isQuestion(text) {
  const t = text.trim();
  return /\?\s*$/.test(t) || INTERROGATIVE_RE.test(t);
}

// Converte a primeira palavra verbal (imperativo → infinitivo) e verbos
// coordenados após " e ". Determinístico, sem sinônimos inventados.
export function normalizeSentence(raw) {
  let s = stripTrailingPunct(stripLeadingConnector(raw));
  s = stripTrailingPunct(stripPolite(s));
  if (!s) return "";
  const words = s.split(/\s+/);
  const first = words[0].toLowerCase().replace(/[,.!?;:]+$/g, "");
  const inf = VERB_LOOKUP.get(first);
  if (inf) {
    const suffix = words[0].slice(first.length);
    words[0] = capitalize(inf) + suffix;
  } else {
    words[0] = capitalize(words[0]);
  }
  s = words.join(" ");
  // verbos coordenados: " e salva ..." → " e salvar ..."
  s = s.replace(/\s+e\s+([a-záéíóúâêôãõç]+)\b/gi, (match, word) => {
    const inf2 = VERB_LOOKUP.get(word.toLowerCase());
    return inf2 ? ` e ${inf2}` : match;
  });
  return s;
}

function splitSegments(text) {
  const sentences = text.split(/(?<=[.!?;])\s+/).map((x) => x.trim()).filter(Boolean);
  const segments = [];
  for (const sentence of sentences) {
    const parts = sentence
      .split(COMMA_MARKER_SPLIT_RE)
      .flatMap((chunk) => chunk.split(SEM_SPLIT_RE))
      .flatMap((chunk) => splitOnE(chunk));
    for (const part of parts) {
      let seg = stripTrailingPunct(part.replace(/^,\s*/, ""));
      seg = stripLeadingConnector(seg);
      seg = seg.replace(/^(?:mas)\s+/i, "");
      if (seg) segments.push(seg);
    }
  }
  return segments;
}

function classify(segment) {
  if (OUT_OF_SCOPE_RE.test(segment)) return "outOfScope";
  if (ACCEPTANCE_RE.test(segment)) return "acceptance";
  if (CONTEXT_RE.test(segment)) return "context";
  if (RESTRICTION_RE.test(segment)) return "restriction";
  return "objective";
}

function startsWithKnownVerb(segment) {
  let s = stripLeadingConnector(segment);
  s = stripPolite(s);
  const first = s.split(/\s+/)[0]?.toLowerCase().replace(/[,.!?;:]+$/g, "") || "";
  return VERB_LOOKUP.has(first);
}

function bulletize(segment) {
  const s = stripTrailingPunct(segment).replace(/^,\s*/, "");
  return capitalize(s);
}

function pickQuestion(text, objectiveRaw) {
  const segments = objectiveRaw.map((s) => stripTrailingPunct(stripLeadingConnector(stripPolite(s)))).filter(Boolean);
  if (segments.length === 0) return null;
  const firstNorm = normalizeSentence(segments[0]);
  const firstVerb = firstNorm.split(/\s+/)[0]?.toLowerCase() || "";
  const rest = segments[0].replace(/^\S+/, "").trim();

  if (DANGER_VERBS.has(firstVerb)) {
    const vague = !rest || VAGUE_OBJECT_RE.test(rest) || rest.split(/\s+/).length < 2;
    if (vague) {
      return {
        kind: "danger",
        title: `"${firstVerb}" pode ser irreversível — em quê exatamente?`,
        description: "Descreva o alvo/limite ou deixe vazio para assumir e seguir: apenas preparar um plano e pedir confirmação antes de executar.",
        placeholder: "Ex.: apagar só os .tmp de /tmp/projeto   (Enter vazio = assumir e seguir)",
        defaultAssumption: "Não executar ação destrutiva ou externa sem confirmação; apenas preparar um plano e pedir confirmação.",
      };
    }
  }

  if (FIX_VERBS.has(firstVerb) && (!rest || VAGUE_STANDALONE_RE.test(rest))) {
    return {
      kind: "vague_target",
      title: "qual arquivo, erro ou objetivo exato?",
      description: "Deixe vazio para assumir e seguir: investigar pelo contexto da sessão atual antes de agir.",
      placeholder: "Ex.: o erro 500 em src/login.ts   (Enter vazio = assumir e seguir)",
      defaultAssumption: "Investigar pelo contexto da sessão atual (arquivos e conversa abertos) antes de agir.",
    };
  }

  const hasVerb = objectiveRaw.some((s) => startsWithKnownVerb(s) || /^(?:preciso|quero|pode|vamos)\b/i.test(s.trim()));
  if (!hasVerb && !isQuestion(text)) {
    const snippet = stripTrailingPunct(objectiveRaw.join(" ")).slice(0, 80);
    return {
      kind: "missing_verb",
      title: `o que você quer com "${snippet}"?`,
      description: "Diga a ação (explicar, corrigir, implementar…) ou deixe vazio para assumir e seguir: analisar e propor a melhor ação.",
      placeholder: "Ex.: explicar / corrigir / implementar   (Enter vazio = assumir e seguir)",
      defaultAssumption: `Analisar e propor a melhor ação para: ${snippet}`,
    };
  }
  return null;
}

function renderPrompt(state) {
  const lines = [];
  const heading = state.intent === "pergunta" ? "Pergunta" : "Objetivo";
  lines.push(`## ${heading}`, "", state.objective || state.original, "");
  if (state.context.length) {
    lines.push("## Contexto", "");
    for (const c of state.context) lines.push(`- ${c}`);
    lines.push("");
  }
  if (state.restrictions.length) {
    lines.push("## Restrições", "");
    for (const c of state.restrictions) lines.push(`- ${c}`);
    lines.push("");
  }
  if (state.acceptance.length) {
    lines.push("## Critérios de aceite", "");
    for (const c of state.acceptance) lines.push(`- ${c}`);
    lines.push("");
  }
  if (state.outOfScope.length) {
    lines.push("## Fora de escopo", "");
    for (const c of state.outOfScope) lines.push(`- ${c}`);
    lines.push("");
  }
  if (state.assumptions.length) {
    lines.push("## Suposições", "");
    for (const c of state.assumptions) lines.push(`- ${c}`);
    lines.push("");
  }
  lines.push("## Pedido original", "", `"${state.original}"`, "");
  return lines.join("\n").replace(/\n+$/, "\n");
}

function buildState(transcript) {
  const original = String(transcript || "").replace(/\s+/g, " ").trim();
  const cleaned = cleanFiller(original);
  const question = isQuestion(cleaned) || isQuestion(original);
  const segments = splitSegments(cleaned);
  const buckets = { objective: [], context: [], restriction: [], acceptance: [], outOfScope: [] };
  for (const seg of segments) buckets[classify(seg)].push(seg);

  let objective = "";
  if (buckets.objective.length) {
    const norms = buckets.objective.map(normalizeSentence).filter(Boolean);
    if (norms.length === 1) {
      objective = norms[0];
    } else {
      objective = norms.reduce((acc, cur, i) => {
        if (i === 0) return cur;
        const firstWord = cur.split(/\s+/)[0]?.toLowerCase() || "";
        const isVerb = [...VERB_LOOKUP.values()].includes(firstWord);
        return acc + (isVerb ? " e " : "; ") + lowerFirst(cur);
      }, "");
    }
  }
  if (!objective && question) objective = capitalize(cleaned);
  if (!objective) objective = capitalize(cleaned);

  const state = {
    original,
    cleaned,
    intent: question ? "pergunta" : "pedido",
    objective,
    context: buckets.context.map(bulletize),
    restrictions: buckets.restriction.map(bulletize),
    acceptance: buckets.acceptance.map(bulletize),
    outOfScope: buckets.outOfScope.map(bulletize),
    assumptions: [],
    question: null,
    answered: false,
  };

  if (!question) {
    state.question = pickQuestion(cleaned, buckets.objective);
  }
  return { state, buckets };
}

// Compila a transcrição num contrato de prompt. Quando há ambiguidade de alto
// impacto retorna `question` (no máximo 1) e um prompt provisório com a
// suposição padrão — o chamador pode aplicar a resposta com applyAnswer().
export function compile(transcript) {
  const { state } = buildState(transcript);
  if (state.question) state.assumptions.push(state.question.defaultAssumption);
  return { ...state, prompt: renderPrompt(state) };
}

export function applyAnswer(compiled, answer) {
  const state = {
    ...compiled,
    context: [...compiled.context],
    restrictions: [...compiled.restrictions],
    assumptions: [...compiled.assumptions],
  };
  const q = compiled.question;
  const text = (answer ?? "").trim();
  if (!q) {
    return { ...state, prompt: renderPrompt(state) };
  }
  // remove a suposição padrão provisória
  state.assumptions = state.assumptions.filter((a) => a !== q.defaultAssumption);
  if (!text) {
    // Enter vazio / Esc: assume e segue
    if (q.kind === "missing_verb" && q.defaultAssumption) {
      state.objective = q.defaultAssumption;
      state.assumptions.push("Ação não informada; assumido o objetivo acima.");
    } else {
      state.assumptions.push(q.defaultAssumption);
    }
    state.answered = false;
  } else {
    state.answered = true;
    if (q.kind === "missing_verb") {
      if (startsWithKnownVerb(text) || /^(?:preciso|quero|pode|vamos)\b/i.test(text)) {
        state.objective = normalizeSentence(text);
        state.context.unshift(`Pedido original: "${state.original}"`);
      } else {
        state.objective = `Analisar e propor a melhor ação para: ${state.original}`;
        state.context.unshift(`Esclarecimento do usuário: ${text}`);
      }
    } else {
      state.context.push(`Esclarecimento do usuário: ${stripTrailingPunct(text)}`);
    }
  }
  return { ...state, prompt: renderPrompt(state) };
}
