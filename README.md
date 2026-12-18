# Agent Manager v1

Agente de chat no navegador (HTML, CSS e JS puros, sem backend) que usa a API da OpenAI e acessa o Google Drive e o Gmail do usuário por meio de *tools*.

## O que faz

- **Chat com agente**: loop de tool calling com modelo `gpt-5.4-mini` e passos visíveis na conversa.
- **Google Drive**: busca arquivos (`buscar_arquivos`) e lê documentos (`ler_documento`).
- **Gmail (somente leitura)**: busca e-mails (`buscar_emails`) e lê mensagens (`ler_email`).
- **Escrita com confirmação**: cria documentos (`criar_documento`) e rascunhos de e-mail (`criar_rascunho_email`) só depois que o usuário confirma. Nada é enviado.
- **Indicador de conexão do Google**: sempre visível no rodapé do menu lateral, acima de "Preferências". Mostra o "G" do Google e se está conectado ou não.
- **Preferências**: chave da OpenAI, tema (claro, escuro ou sistema) e login ou logout do Google.
- **Segurança**: Markdown renderizado com `marked` + `DOMPurify`, CSP restritiva e conteúdo de arquivos e e-mails tratado como dado, não como instrução.

## Estrutura

| Arquivo | Função |
|---|---|
| `index.html` | Layout, menu lateral e páginas |
| `style.css` | Estilos e temas |
| `app.js` | Agente, tools, login Google e interface |
| `tema.js` | Alternância de tema |
| `vendor/` | `marked` e `DOMPurify` locais |
| `docs/` | Registro das etapas realizadas |

## Como usar

1. Sirva a pasta por HTTP local, por exemplo `python3 -m http.server 8000`, e abra `http://localhost:8000`.
2. Em **Preferências**, informe a chave da OpenAI e clique em **Entrar com Google**.
3. Volte ao **Chat** e peça, por exemplo: "resuma meus e-mails de hoje" ou "crie um documento com o resumo do arquivo X".

## Escopos Google usados

`drive.readonly`, `gmail.readonly`, `drive.file` (criar arquivos) e `gmail.compose` (criar rascunhos). O login é feito no navegador, sem client secret.

## Etapas

Veja o histórico em [docs/tarefas-realizadas.md](docs/tarefas-realizadas.md).
