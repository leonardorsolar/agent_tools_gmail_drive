"use strict";

// ===== Configuração =====
// Modelo barato e atual da OpenAI, com suporte a Chat Completions.
const MODELO = "gpt-5.4-mini";
const CHAVE_STORAGE = "openai_api_key";

// ===== Estado =====
// A API não guarda memória: enviamos o histórico inteiro a cada pergunta.
const historico = [];

// ===== Provedor (único ponto específico da OpenAI) =====
// Recebe [{role, content}, ...] e devolve a mensagem do assistente: {role, content}.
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
      body: JSON.stringify({ model: MODELO, messages: mensagens }),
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
  if (!msg || typeof msg.content !== "string") throw new Error("Resposta inesperada da API.");
  return { role: "assistant", content: msg.content };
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
  adicionarMsg("user", texto);
  historico.push({ role: "user", content: texto });
  const aguarde = adicionarMsg("assistant", "Pensando...", "pensando");

  try {
    const resposta = await chamarLLM(historico);
    historico.push(resposta);
    aguarde.remove();
    adicionarMsg("assistant", resposta.content);
  } catch (e) {
    historico.pop(); // tira a pergunta que falhou para não duplicar ao reenviar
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
