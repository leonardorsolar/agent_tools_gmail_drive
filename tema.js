"use strict";
// Tema: "system" (segue o sistema), "light" ou "dark". Carregado no <head>
// para aplicar o tema salvo antes de desenhar a página (evita piscar).
(function () {
  const root = document.documentElement;

  function aplicar(tema) {
    if (tema === "light" || tema === "dark") root.setAttribute("data-theme", tema);
    else root.removeAttribute("data-theme");
  }

  let salvo = "system";
  try { salvo = localStorage.getItem("theme") || "system"; } catch (e) {}
  aplicar(salvo);

  document.addEventListener("DOMContentLoaded", () => {
    const botoes = document.querySelectorAll("[data-theme-option]");
    function marcar(tema) {
      botoes.forEach((b) => {
        const ativo = b.dataset.themeOption === tema;
        b.classList.toggle("is-active", ativo);
        b.setAttribute("aria-pressed", ativo);
      });
    }
    botoes.forEach((b) =>
      b.addEventListener("click", () => {
        const tema = b.dataset.themeOption;
        aplicar(tema);
        marcar(tema);
        try { localStorage.setItem("theme", tema); } catch (e) {}
      })
    );
    marcar(salvo);
  });
})();
