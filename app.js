"use strict";

// ===== Configuração =====
// Modelo barato e atual da OpenAI, com suporte a Chat Completions.
const MODELO = "gpt-5.4-mini";
const CHAVE_STORAGE = "openai_api_key";
// Login com Google (fluxo de token no navegador, sem client secret e sem backend).
const GOOGLE_CLIENT_ID = "267355857893-kc1a7891tdrmbn3pat1qu8m8mi1ce0bm.apps.googleusercontent.com";
const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/gmail.readonly",
].join(" ");
const SYSTEM_PROMPT =
  "Você é um assistente prestativo que responde em português do Brasil. " +
  "Use as ferramentas disponíveis quando elas ajudarem a resolver a tarefa " +
  "(por exemplo, para somar números ou converter texto em maiúsculas) e " +
  "depois explique o resultado ao usuário de forma curta.";

// ===== Estado =====
// A API não guarda memória: enviamos o histórico inteiro a cada chamada.
// Ele cresce entre as perguntas e inclui as mensagens "tool".
const historico = [];

// ===== Tools =====
// Registro: nome da tool -> função JS que executa de verdade. Nenhuma usa eval.
const TOOLS = {
  add: ({ a, b }) => {
    if (typeof a !== "number" || typeof b !== "number" || !isFinite(a) || !isFinite(b))
      throw new Error('"a" e "b" precisam ser números.');
    return a + b;
  },
  upper: ({ texto }) => {
    if (typeof texto !== "string") throw new Error('"texto" precisa ser uma string.');
    return texto.toUpperCase();
  },
};

// Descrição de cada tool no formato de function calling da OpenAI.
const TOOL_DEFS = [
  {
    type: "function",
    function: {
      name: "add",
      description: "Soma dois números e devolve o resultado.",
      parameters: {
        type: "object",
        properties: {
          a: { type: "number", description: "Primeiro número" },
          b: { type: "number", description: "Segundo número" },
        },
        required: ["a", "b"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "upper",
      description: "Converte um texto para letras maiúsculas.",
      parameters: {
        type: "object",
        properties: {
          texto: { type: "string", description: "Texto a converter" },
        },
        required: ["texto"],
        additionalProperties: false,
      },
    },
  },
];

// Executa uma tool pedida pelo modelo. Nunca lança: qualquer problema
// (JSON inválido, tool desconhecida, erro interno) vira texto de erro,
// para o modelo poder reagir na próxima volta.
function executarTool(nome, argsJson) {
  let args;
  try {
    args = JSON.parse(argsJson || "{}");
  } catch (e) {
    return "ERRO: argumentos não são um JSON válido (" + e.message + ").";
  }
  if (args === null || typeof args !== "object" || Array.isArray(args))
    return "ERRO: os argumentos devem ser um objeto JSON.";
  if (!Object.hasOwn(TOOLS, nome)) return 'ERRO: a tool "' + nome + '" não existe.';
  try {
    const r = TOOLS[nome](args);
    return typeof r === "string" ? r : JSON.stringify(r);
  } catch (e) {
    return "ERRO ao executar a tool: " + e.message;
  }
}

// ===== Provedor (único ponto específico da OpenAI) =====
// Recebe [{role, content, ...}, ...] e devolve a mensagem do assistente,
// que pode trazer tool_calls: {role, content, tool_calls?}.
// Para trocar de provedor, altere somente esta função.
async function chamarLLM(mensagens) {
  const chave = localStorage.getItem(CHAVE_STORAGE);
  if (!chave) throw new Error("Salve sua chave da API em Preferências antes de enviar mensagens.");

  let resp;
  try {
    resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + chave,
      },
      body: JSON.stringify({ model: MODELO, messages: mensagens, tools: TOOL_DEFS }),
    });
  } catch (e) {
    throw new Error("Não foi possível conectar. Verifique sua conexão com a internet.");
  }

  let dados = null;
  try { dados = await resp.json(); } catch (e) { /* corpo não-JSON */ }

  if (!resp.ok) {
    const codigo = dados && dados.error && dados.error.code;
    const msgApi = dados && dados.error && dados.error.message;
    if (resp.status === 401) throw new Error("Chave de API inválida. Confira e salve novamente em Preferências.");
    if (resp.status === 429 && codigo === "insufficient_quota")
      throw new Error("Sem saldo ou cota esgotada na sua conta da OpenAI. Verifique o faturamento.");
    if (resp.status === 429)
      throw new Error("Limite de uso atingido. Aguarde um pouco e tente novamente.");
    if (resp.status === 404)
      throw new Error("Modelo não encontrado ou sem acesso: " + MODELO + ".");
    if (resp.status >= 500)
      throw new Error("A OpenAI está com problemas no momento. Tente novamente em instantes.");
    throw new Error("Erro " + resp.status + (msgApi ? ": " + msgApi : "."));
  }

  const msg = dados && dados.choices && dados.choices[0] && dados.choices[0].message;
  if (!msg) throw new Error("Resposta inesperada da API.");
  const saida = { role: "assistant", content: typeof msg.content === "string" ? msg.content : "" };
  if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
    saida.tool_calls = msg.tool_calls;
    if (!saida.content) saida.content = null; // a API aceita null quando há tool_calls
  }
  return saida;
}

// ===== Agente =====
// Loop: chama o LLM; se pedir tools, executa todas, devolve os resultados e
// chama de novo; se não pedir, a resposta é a final. `passo(tipo, texto)`
// é um callback para a interface mostrar o que está acontecendo.
async function agent(tarefa, maxVoltas = 3, passo = () => {}) {
  const tamanhoInicial = historico.length; // para desfazer se der erro
  if (historico.length === 0) historico.push({ role: "system", content: SYSTEM_PROMPT });
  historico.push({ role: "user", content: tarefa });

  try {
    for (let volta = 1; volta <= maxVoltas; volta++) {
      passo("volta", "Volta " + volta + " de " + maxVoltas + ": chamando o modelo");
      const resposta = await chamarLLM(historico);
      historico.push(resposta);

      if (!resposta.tool_calls) {
        passo("fim", "Fim: o modelo respondeu sem pedir tools");
        return { texto: resposta.content || "(resposta vazia)", limite: false };
      }

      for (const chamada of resposta.tool_calls) {
        const nome = chamada.function.name;
        const args = chamada.function.arguments;
        passo("tool", "Tool chamada: " + nome + "(" + args + ")");
        const resultado = executarTool(nome, args);
        passo("resultado", "Resultado: " + resultado);
        historico.push({ role: "tool", tool_call_id: chamada.id, content: resultado });
      }
    }
  } catch (e) {
    // Remove tudo desta tarefa: um assistant com tool_calls sem as respostas
    // "tool" correspondentes faria a API rejeitar as próximas chamadas.
    historico.length = tamanhoInicial;
    throw e;
  }

  passo("fim", "Fim: limite de " + maxVoltas + " voltas atingido");
  return {
    texto: "Parei após " + maxVoltas + " voltas sem chegar a uma resposta final. Tente reformular ou simplificar a tarefa.",
    limite: true,
  };
}

// ===== Login com Google =====
// Token e expiração ficam SOMENTE em memória (nunca no localStorage):
// ao recarregar a página é preciso entrar de novo.
let tokenGoogle = null;
let tokenExpiraEm = 0; // ms desde 1970
let emailGoogle = null;
let clienteToken = null;
let pedidoPendente = null; // { promise, resolve, reject } enquanto o popup está aberto

function erroGoogle(tipo) {
  const msgs = {
    popup_failed_to_open: "O navegador bloqueou a janela de login do Google. Permita popups para este site e tente de novo.",
    popup_closed: "Login cancelado: a janela do Google foi fechada.",
    access_denied: "Acesso negado: você não autorizou o app na sua conta Google.",
    scopes: "Você não concedeu todas as permissões pedidas (Drive e Gmail somente leitura). Entre de novo e marque todas.",
    biblioteca: "Não foi possível carregar o login do Google. Verifique a internet ou desative o bloqueador de anúncios.",
    client_id: "Defina o GOOGLE_CLIENT_ID no topo do app.js antes de entrar com Google.",
  };
  return new Error(msgs[tipo] || "Falha no login com Google (" + tipo + ").");
}

function iniciarClienteToken() {
  if (clienteToken) return clienteToken;
  if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.indexOf("COLE_AQUI") === 0) throw erroGoogle("client_id");
  if (!window.google || !google.accounts || !google.accounts.oauth2) throw erroGoogle("biblioteca");

  clienteToken = google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: GOOGLE_SCOPES,
    callback: (resp) => {
      const p = pedidoPendente;
      pedidoPendente = null;
      if (!p) return;
      if (resp.error) return p.reject(erroGoogle(resp.error));
      if (!google.accounts.oauth2.hasGrantedAllScopes(resp, ...GOOGLE_SCOPES.split(" ")))
        return p.reject(erroGoogle("scopes"));
      tokenGoogle = resp.access_token;
      tokenExpiraEm = Date.now() + Number(resp.expires_in) * 1000;
      p.resolve(tokenGoogle);
    },
    error_callback: (err) => {
      const p = pedidoPendente;
      pedidoPendente = null;
      if (p) p.reject(erroGoogle(err && err.type ? err.type : "desconhecido"));
    },
  });
  return clienteToken;
}

// Devolve um access token válido. Se faltar ou estiver perto de expirar (60 s),
// pede um novo ao Google e só retorna depois que ele chegar.
// Deve ser chamada a partir de um clique (ou de algo disparado por um clique),
// senão o navegador pode bloquear o popup.
async function garantirTokenGoogle() {
  if (tokenGoogle && Date.now() < tokenExpiraEm - 60000) return tokenGoogle;
  if (pedidoPendente) return pedidoPendente.promise; // já há um popup aberto
  const cliente = iniciarClienteToken();
  const p = {};
  p.promise = new Promise((resolve, reject) => { p.resolve = resolve; p.reject = reject; });
  pedidoPendente = p;
  try {
    cliente.requestAccessToken({ prompt: emailGoogle ? "" : "select_account" });
  } catch (e) {
    pedidoPendente = null;
    throw erroGoogle("popup_failed_to_open");
  }
  return p.promise;
}

async function buscarEmailGoogle(token) {
  let resp;
  try {
    resp = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: "Bearer " + token },
    });
  } catch (e) {
    throw new Error("Não foi possível buscar os dados da conta Google. Verifique a internet.");
  }
  if (!resp.ok) throw new Error("O Google recusou o token ao buscar a conta (erro " + resp.status + ").");
  const dados = await resp.json();
  if (!dados.email) throw new Error("A conta Google não devolveu um e-mail.");
  return dados.email;
}

async function entrarGoogle() {
  const token = await garantirTokenGoogle();
  emailGoogle = await buscarEmailGoogle(token);
}

function sairGoogle() {
  const token = tokenGoogle;
  tokenGoogle = null;
  tokenExpiraEm = 0;
  emailGoogle = null;
  if (token && window.google && google.accounts && google.accounts.oauth2) {
    try { google.accounts.oauth2.revoke(token, () => {}); } catch (e) { /* o estado local já foi limpo */ }
  }
}

// ===== Menu lateral: recolher / expandir (lembra a escolha) =====
(function () {
  const app = document.getElementById("app");
  document.getElementById("btn-collapse").addEventListener("click", () => {
    const recolhido = app.classList.toggle("is-collapsed");
    try { localStorage.setItem("sidebar-collapsed", recolhido); } catch (e) {}
  });
  try {
    if (localStorage.getItem("sidebar-collapsed") === "true") app.classList.add("is-collapsed");
  } catch (e) {}
})();

// ===== Navegação: mostra a <section data-page> que combina com o #hash =====
(function () {
  const paginas = document.querySelectorAll("[data-page]");
  const links = document.querySelectorAll("[data-link]");

  function mostrar() {
    const rota = location.hash.replace("#", "") || "/";
    const pagina = document.querySelector('[data-page="' + rota + '"]');
    paginas.forEach((p) => { p.hidden = p !== pagina; });
    document.title = (pagina ? pagina.dataset.title : "Página não encontrada") + " · AI Soft Factory";
    links.forEach((link) => {
      const ativo = link.getAttribute("href") === "#" + rota;
      link.classList.toggle("is-active", ativo);
      if (ativo) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  window.addEventListener("hashchange", mostrar);
  mostrar();
})();

// ===== Preferências: chave da API =====
const formChave = document.getElementById("form-chave");
const campoChave = document.getElementById("campo-chave");
const btnRemover = document.getElementById("btn-remover");
const statusChave = document.getElementById("status-chave");

function atualizarStatusChave() {
  const chave = localStorage.getItem(CHAVE_STORAGE);
  if (chave) {
    statusChave.textContent = "Chave salva: ••••••••" + chave.slice(-4);
    btnRemover.hidden = false;
  } else {
    statusChave.textContent = "Nenhuma chave salva.";
    btnRemover.hidden = true;
  }
}

formChave.addEventListener("submit", (e) => {
  e.preventDefault();
  const valor = campoChave.value.trim();
  if (!valor) return;
  localStorage.setItem(CHAVE_STORAGE, valor);
  campoChave.value = ""; // a chave completa nunca fica visível
  mostrarErro("");
  atualizarStatusChave();
});

btnRemover.addEventListener("click", () => {
  localStorage.removeItem(CHAVE_STORAGE);
  atualizarStatusChave();
});

// ===== Chat =====
const listaMsgs = document.getElementById("mensagens");
const erroEl = document.getElementById("erro");
const formChat = document.getElementById("form-chat");
const campoMsg = document.getElementById("campo-msg");
const btnEnviar = document.getElementById("btn-enviar");
const listaPassos = document.getElementById("passos");
const MAX_VOLTAS = 5;

function adicionarMsg(role, texto, extra) {
  const li = document.createElement("li");
  li.className = "msg msg--" + role + (extra ? " msg--" + extra : "");
  li.textContent = texto; // nunca innerHTML
  listaMsgs.appendChild(li);
  listaMsgs.scrollTop = listaMsgs.scrollHeight;
  return li;
}

function mostrarErro(texto) {
  erroEl.textContent = texto;
  erroEl.hidden = !texto;
}

function adicionarPasso(tipo, texto) {
  const li = document.createElement("li");
  li.className = "passo passo--" + tipo;
  li.textContent = texto; // nunca innerHTML
  listaPassos.appendChild(li);
  listaPassos.scrollTop = listaPassos.scrollHeight;
}

async function enviar() {
  const texto = campoMsg.value.trim();
  if (!texto) return;
  if (!localStorage.getItem(CHAVE_STORAGE)) {
    mostrarErro("Salve sua chave da API em Preferências antes de enviar mensagens.");
    return;
  }

  mostrarErro("");
  campoMsg.value = "";
  btnEnviar.disabled = true;
  listaPassos.textContent = ""; // novo painel para esta tarefa
  adicionarMsg("user", texto);
  const aguarde = adicionarMsg("assistant", "Pensando...", "pensando");

  try {
    const r = await agent(texto, MAX_VOLTAS, adicionarPasso);
    aguarde.remove();
    adicionarMsg("assistant", r.texto);
  } catch (e) {
    adicionarPasso("erro", "Erro: " + e.message);
    aguarde.remove();
    mostrarErro(e.message);
    campoMsg.value = texto; // devolve o texto para tentar de novo
  } finally {
    btnEnviar.disabled = false;
    campoMsg.focus();
  }
}

formChat.addEventListener("submit", (e) => { e.preventDefault(); enviar(); });
campoMsg.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    if (!btnEnviar.disabled) enviar();
  }
});

atualizarStatusChave();

// ===== Preferências: conta Google =====
const statusGoogle = document.getElementById("status-google");
const erroGoogleEl = document.getElementById("erro-google");
const btnGoogleEntrar = document.getElementById("btn-google-entrar");
const btnGoogleSair = document.getElementById("btn-google-sair");

function atualizarGoogleUI() {
  const logado = !!emailGoogle;
  statusGoogle.textContent = logado ? "Conectado como " + emailGoogle : "Não conectado.";
  btnGoogleEntrar.hidden = logado;
  btnGoogleSair.hidden = !logado;
}

function erroGoogleUI(texto) {
  erroGoogleEl.textContent = texto;
  erroGoogleEl.hidden = !texto;
}

btnGoogleEntrar.addEventListener("click", async () => {
  erroGoogleUI("");
  btnGoogleEntrar.disabled = true;
  try {
    await entrarGoogle();
  } catch (e) {
    erroGoogleUI(e.message);
  } finally {
    btnGoogleEntrar.disabled = false;
    atualizarGoogleUI();
  }
});

btnGoogleSair.addEventListener("click", () => {
  sairGoogle();
  erroGoogleUI("");
  atualizarGoogleUI();
});

atualizarGoogleUI();
