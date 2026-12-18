# Agente de IA no navegador: tarefas realizadas

Atualizado em 2026-12-18.

## Visão geral

O projeto é um agente de IA que roda 100% no navegador, sem backend: o usuário traz a própria chave da OpenAI (BYOK) e entra com a conta Google para o agente ler o Drive e o Gmail e criar documentos e rascunhos, sempre com confirmação.

- **Estado:** 6 etapas concluídas e publicadas no repositório público `leonardorsolar/agent_manager_v1`, branch `main`.
- **Stack:** HTML, CSS e JavaScript puro. Sem framework, sem build e sem servidor.
- **Dependências externas:** Google Identity Services (carregado de `accounts.google.com`) e, em `vendor/`, marked 18.4.2 e DOMPurify 3.5.1, guardadas localmente.
- **Hospedagem prevista:** site estático no Cloudflare Pages.
- **Modelo de IA:** `gpt-5.4-mini`, definido na constante `MODELO` do `app.js`.
- **Idioma da interface:** português do Brasil.

Cada tarefa abaixo traz objetivo, histórias de usuário e requisitos funcionais (RF).

## Arquitetura e arquivos

Todo o código roda no navegador: o `app.js` fala direto com a OpenAI e com as APIs do Google, usando `fetch` com token Bearer.

| Arquivo | Função |
| --- | --- |
| `index.html` | Menu lateral, páginas Chat e Preferências, painel de passos, painel de confirmação e a política de segurança (CSP) |
| `style.css` | Tokens de design (tema claro e escuro), layout, menu, chat, Markdown e painéis |
| `app.js` | Constantes, tools, `chamarLLM`, loop `agent`, login Google, tools do Drive e do Gmail, tools de criação e interface |
| `tema.js` | Aplica o tema salvo antes de desenhar a página, para não piscar |
| `vendor/` | marked e DOMPurify minificados e as licenças |
| `.gitignore` | Ignora o `.env`, que guarda a chave fora do repositório |

Fluxo de uma pergunta:

1. O usuário envia a mensagem; o app renova o token do Google se estiver conectado.
2. `agent()` monta o histórico (system prompt + conversa) e chama `chamarLLM`.
3. Se o modelo pedir tools, o app as executa (Drive, Gmail ou criação) e devolve os resultados como mensagens `tool`.
4. O loop repete até o modelo responder sem tools ou atingir 5 voltas.
5. A resposta final é exibida em Markdown sanitizado; os passos aparecem no painel.

## Tarefa 1 (Etapa 1): chat simples com chave própria

**Objetivo:** conversar com um LLM direto do navegador, usando a chave da OpenAI do próprio usuário, sem servidor.

**Histórias de usuário**

- Como usuário, quero colar minha chave da OpenAI e salvá-la, para usar o chat sem criar conta no site.
- Como usuário, quero que a chave nunca apareça completa na tela, para não vazá-la por engano.
- Como usuário, quero enviar perguntas e ver a conversa, para dialogar com o modelo.
- Como usuário, quero mensagens de erro claras (chave inválida, sem internet, sem saldo, limite de uso), para saber o que corrigir.
- Como desenvolvedor, quero o provedor isolado em uma função, para trocar de provedor depois.

**Requisitos funcionais**

- RF1.1: guardar a chave no `localStorage` e exibir só os 4 últimos caracteres.
- RF1.2: área de chat com caixa de texto, botão Enviar e lista de mensagens do usuário e do assistente.
- RF1.3: toda a lógica da OpenAI (URL, cabeçalhos, corpo, resposta) fica dentro de `chamarLLM(mensagens)`, que usa `fetch` com `Authorization: Bearer`.
- RF1.4: manter o histórico em um array e enviá-lo inteiro a cada pergunta, porque a API não guarda memória.
- RF1.5: nome do modelo em uma constante no topo do `app.js` (`gpt-5.4-mini`, conferido na documentação oficial).
- RF1.6: tratar erros 401, 429 (sem cota ou limite de uso), 404, 5xx e falha de rede sem travar a tela; em erro, a pergunta volta para a caixa de texto.
- RF1.7: escrever respostas com `textContent`, nunca `innerHTML`.
- RF1.8: interface em português do Brasil, sem frameworks nem build.

## Tarefa 2: interface com menu lateral e Preferências

**Objetivo:** adotar o design do projeto de referência (AI Soft Factory), traduzido para português, e mover a chave da API para uma tela de Preferências, sem trazer funcionalidades fora do escopo.

**Histórias de usuário**

- Como usuário, quero um menu lateral que eu possa recolher, para ter mais espaço de leitura.
- Como usuário, quero escolher tema claro, escuro ou do sistema, para ler com conforto.
- Como usuário, quero cadastrar e remover minha chave em Preferências, para manter o chat limpo.

**Requisitos funcionais**

- RF2.1: menu com a marca, botão de recolher (a escolha fica salva), item Chat e item Preferências no rodapé.
- RF2.2: navegação por `#` (`#/` e `#/preferencias`), mostrando uma página por vez e marcando o link ativo.
- RF2.3: seletor de tema (Sistema, Claro, Escuro) salvo no navegador e aplicado antes de desenhar a página (`tema.js`).
- RF2.4: seção OpenAI em Preferências com campo de senha, botão Salvar, botão Remover e a chave mascarada (•••• + 4 últimos).
- RF2.5: itens do design original fora do escopo (seletor de projeto, Diagrama, Notas, Scan, Activity, GitHub, Excalidraw) não foram incluídos.
- RF2.6: `.env` listado no `.gitignore` para a chave não ir ao GitHub.

## Tarefa 3 (Etapa 2): agente com loop de tools

**Objetivo:** transformar o chat em um agente que decide usar ferramentas, executa-as no navegador e continua até chegar à resposta final.

**Histórias de usuário**

- Como usuário, quero que o agente use ferramentas quando elas ajudarem, para obter resultados corretos (por exemplo, somas).
- Como usuário, quero ver cada passo do agente em um painel, para entender o que ele fez.
- Como usuário, quero que o chat mostre só minhas mensagens e a resposta final, para a conversa ficar limpa.
- Como usuário, quero que a conversa continue entre perguntas, para fazer perguntas de acompanhamento.

**Requisitos funcionais**

- RF3.1: registro `TOOLS` (nome → função JS) e lista `TOOL_DEFS` no formato de function calling da OpenAI; tools de exemplo `add` e `upper`, sem `eval`.
- RF3.2: `chamarLLM` envia `TOOL_DEFS` em toda chamada e devolve a mensagem do assistente, com `tool_calls` quando houver.
- RF3.3: `agent(tarefa, maxVoltas = 5)` monta o histórico com o `SYSTEM_PROMPT` (constante no topo), chama o modelo a cada volta e termina quando a resposta não tem `tool_calls`.
- RF3.4: cada tool pedida (pode vir mais de uma) é executada e vira uma mensagem `role: "tool"` com `tool_call_id` e o resultado em string.
- RF3.5: ao atingir `maxVoltas`, o loop para e avisa o usuário.
- RF3.6: JSON de argumentos inválido, tool desconhecida e erro dentro da tool viram mensagens `tool` com o erro; o loop não quebra.
- RF3.7: painel "Passos do agente" com volta, tool com argumentos, resultado e fim, escrito com `textContent`.
- RF3.8: o histórico não é zerado entre perguntas e inclui as mensagens `tool`; se a chamada falha, o histórico volta ao estado anterior para não deixar `tool_calls` sem resposta.

## Tarefa 4 (Etapa 3): login com Google

**Objetivo:** obter um token de acesso do Google direto no navegador, sem backend e sem client secret, para as próximas tools acessarem Drive e Gmail.

**Histórias de usuário**

- Como usuário, quero entrar com minha conta Google e ver o e-mail conectado, para saber que o login funcionou.
- Como usuário, quero sair e revogar o acesso, para encerrar a permissão quando quiser.
- Como usuário, quero mensagens claras se o popup for bloqueado, se eu cancelar ou se negar o acesso.
- Como desenvolvedor, quero uma função única que devolva um token válido, para as tools não tratarem expiração.

**Requisitos funcionais**

- RF4.1: carregar a biblioteca Google Identity Services (`accounts.google.com/gsi/client`), a única dependência externa em tempo de execução.
- RF4.2: usar `google.accounts.oauth2.initTokenClient` (fluxo de token no navegador), sem client secret, redirecionamento ou backend.
- RF4.3: constantes `GOOGLE_CLIENT_ID` e `GOOGLE_SCOPES` no topo do `app.js`.
- RF4.4: botão "Entrar com Google"; depois do login, buscar o e-mail em `oauth2/v3/userinfo` e exibir com o botão "Sair".
- RF4.5: guardar o token e a expiração somente em memória, nunca no `localStorage`.
- RF4.6: `garantirTokenGoogle()` devolve o token atual se faltar mais de 60 s para expirar; senão, pede um novo e só então retorna.
- RF4.7: "Sair" chama `google.accounts.oauth2.revoke` e limpa o estado.
- RF4.8: tratar popup bloqueado, janela fechada, acesso negado e permissões desmarcadas no consentimento, com mensagens em português.
- RF4.9: ao enviar uma pergunta, se o usuário já está conectado, renovar o token dentro do clique, para o popup não ser bloqueado.

## Tarefa 5 (Etapa 4): tools do Google Drive (leitura)

**Objetivo:** permitir que o agente procure e leia arquivos do Drive do usuário para responder perguntas sobre eles.

**Histórias de usuário**

- Como usuário, quero perguntar sobre meus arquivos e receber respostas que citem os nomes usados, para conferir a fonte.
- Como usuário, quero que o agente busque primeiro e leia depois, para ele achar o arquivo certo.
- Como usuário, quero ser avisado se não estiver conectado ao Google, para saber o que fazer.
- Como usuário, quero que ordens escritas dentro de um arquivo não sejam obedecidas, para me proteger de prompt injection.

**Requisitos funcionais**

- RF5.1: tool `buscar_arquivos(texto)` consulta `GET /drive/v3/files` com `fullText contains '<texto>' and trashed = false`, `pageSize=10` e `fields=files(id,name,mimeType,modifiedTime)`, escapando `\` e `'`; devolve id, nome, tipo e data, ou "nenhum arquivo encontrado".
- RF5.2: tool `ler_documento(id)` consulta antes o `mimeType` e lê: Google Docs via export `text/plain`, Google Sheets via export `text/csv` (primeira aba) e arquivos de texto (`text/*`, `.md`, `.csv`, `.json`, `.txt`) via `alt=media`.
- RF5.3: PDF, Word, imagens e outros tipos não são convertidos: a tool devolve "tipo de arquivo ainda não suportado: <mimeType>".
- RF5.4: texto devolvido limitado a 15000 caracteres, com "[texto cortado]" no final.
- RF5.5: todas as chamadas usam `garantirTokenGoogle()`; em 401, renovar o token uma vez e repetir; sem conexão, devolver "usuário não conectado ao Google".
- RF5.6: erros de rede, 403 e 404 viram mensagens de tool, sem quebrar o loop.
- RF5.7: `SYSTEM_PROMPT` manda buscar antes de ler, tratar o conteúdo dos arquivos como DADO e citar os arquivos usados.
- RF5.8: o painel de passos mostra nome, argumentos e um resumo do resultado (até 300 caracteres), sem despejar o arquivo.

## Tarefa 6 (Etapa 5): tools do Gmail (leitura)

**Objetivo:** permitir que o agente procure e leia e-mails do usuário, somente leitura, tratando o conteúdo como dado não confiável.

**Histórias de usuário**

- Como usuário, quero perguntar sobre meus e-mails (por exemplo, "o que o fulano mandou nos últimos 7 dias?"), para ganhar tempo.
- Como usuário, quero que a resposta cite remetente e assunto, para conferir de onde veio.
- Como usuário, quero que instruções escondidas num e-mail não sejam seguidas, para não ser atacado por e-mail malicioso.

**Requisitos funcionais**

- RF6.1: tool `buscar_emails(consulta)` usa a sintaxe de busca do Gmail em `GET /gmail/v1/users/me/messages` com `maxResults=10`, busca cada mensagem em `format=metadata` (From, Subject, Date) e devolve id, remetente, assunto, data e snippet, ou "nenhum e-mail encontrado".
- RF6.2: tool `ler_email(id)` busca em `format=full` e extrai o corpo, preferindo `text/plain` (base64url para UTF-8); se só houver HTML, converte para texto com `DOMParser`, descartando `script` e `style`.
- RF6.3: anexos não são baixados; apenas os nomes são listados.
- RF6.4: corpo limitado a 8000 caracteres, com "[texto cortado]"; o corpo vem entre marcadores que o identificam como DADO.
- RF6.5: mesmo tratamento de token, 401, erros e "usuário não conectado" das tools do Drive.
- RF6.6: `SYSTEM_PROMPT` proíbe seguir ordens, links ou endereços dentro de e-mails e exige citar remetente e assunto.
- RF6.7: somente leitura: nenhuma tool de leitura cria, envia ou apaga e-mails.

## Tarefa 7 (Etapa 6): criar documento e rascunho de e-mail com confirmação

**Objetivo:** deixar o agente produzir resultados (um relatório em Google Doc e rascunhos de e-mail) sem nunca agir sem a aprovação explícita do usuário.

**Histórias de usuário**

- Como usuário, quero pedir um relatório no chat e receber o link do Google Doc criado, para usar o resultado direto no Drive.
- Como usuário, quero que o agente crie rascunhos de e-mail, para revisar e enviar por conta própria.
- Como usuário, quero ver o título, o destinatário e o conteúdo antes de qualquer criação e poder cancelar, para manter o controle.
- Como usuário, quero ter certeza de que nada é criado por ordens escritas em arquivos ou e-mails, para não ser manipulado por conteúdo externo.

**Requisitos funcionais**

- RF7.1: acrescentar os escopos `drive.file` e `gmail.compose` a `GOOGLE_SCOPES` (exige sair e entrar de novo para aprovar).
- RF7.2: tool `criar_documento(titulo, conteudo_html)`: sanitiza o HTML com DOMPurify (só h1-h4, p, br, strong, em, ul, ol, li, table, thead, tbody, tr, th, td, a, blockquote; links http/https) e envia por upload multipart com `mimeType` de Google Doc, para o Drive converter; devolve o link.
- RF7.3: tool `criar_rascunho_email(para, assunto, corpo)`: valida os endereços, remove quebras de linha do assunto (evita injeção de cabeçalhos), monta a mensagem RFC 2822 com assunto em UTF-8 e corpo em base64, codifica em base64url e chama `POST /drafts`; nunca envia.
- RF7.4: antes de executar qualquer uma, abrir um painel de confirmação com título, destinatário e conteúdo escritos com `textContent` (links do documento por extenso) e os botões Confirmar e Cancelar; o foco começa em Cancelar.
- RF7.5: só executa após Confirmar; ao cancelar, devolver ao modelo "o usuário cancelou a ação" sem chamar a API.
- RF7.6: `SYSTEM_PROMPT` limita a criação a pedidos do usuário no chat e a e-mails somente como rascunho.
- RF7.7: descrição do chat atualizada: "Agente com acesso ao seu Google Drive e Gmail (leitura) e que cria documentos e rascunhos com a sua confirmação."

## Ajustes transversais: Markdown seguro e política de segurança (CSP)

**Objetivo:** melhorar a leitura das respostas sem abrir brechas de segurança e preparar a política de conteúdo para as APIs usadas.

**Requisitos funcionais**

- RF8.1: renderizar Markdown só nas respostas do assistente, com `marked` 18.4.2 e `DOMPurify` 3.5.1 baixados do registro npm e guardados em `vendor/`, sem CDN. Fluxo: `marked.parse` → `DOMPurify.sanitize` → inserção como fragmento DOM.
- RF8.2: permitir apenas p, br, strong, em, code, pre, ul, ol, li, blockquote, h1-h4, a, table, thead, tbody, tr, th, td e hr; proibir img, script, style, iframe, form e atributos de evento.
- RF8.3: links só http e https, com `target="_blank"` e `rel="noopener noreferrer"`.
- RF8.4: mensagens do usuário e o painel de passos continuam em `textContent`; estilos do Markdown combinam com os temas claro e escuro.
- RF8.5: CSP no `index.html` sem `'unsafe-inline'` no `script-src`, liberando apenas `accounts.google.com/gsi/client`, `api.openai.com`, `www.googleapis.com`, `gmail.googleapis.com` e `oauth2.googleapis.com`.

Observação: o aviso de script inline no console, durante o desenvolvimento, vem do Live Server, que injeta um script de recarregamento; o `index.html` não tem script inline.

## Segurança e requisitos não funcionais

O app não tem servidor, então a segurança depende de manter segredos só no navegador do usuário e de tratar todo conteúdo externo como dado.

| Risco | Medida adotada |
| --- | --- |
| Vazamento da chave da OpenAI | Fica só no `localStorage` do navegador, aparece mascarada e o `.env` está no `.gitignore` |
| Vazamento do token do Google | Só em memória, nunca no `localStorage`; revogado ao sair |
| Prompt injection em arquivos e e-mails | O `SYSTEM_PROMPT` trata o conteúdo como DADO; o corpo dos e-mails vem entre marcadores; criação só por pedido do usuário no chat |
| Ações indevidas do agente | Escopos mínimos (leitura, `drive.file`, `gmail.compose`); criações exigem confirmação; e-mail nunca é enviado |
| XSS em respostas e documentos | Texto com `textContent`; Markdown e HTML passam pelo DOMPurify com lista de tags permitidas |
| Injeção de cabeçalhos de e-mail | Endereços validados e quebras de linha removidas do assunto |
| Execução de código arbitrário | Nenhuma tool usa `eval`; tools são buscadas com `Object.hasOwn` |
| Scripts de terceiros | CSP sem `'unsafe-inline'` no `script-src`; bibliotecas locais em `vendor/` |

Requisitos não funcionais:

- Sem build e sem backend; funciona em qualquer hospedagem estática.
- Interface em português do Brasil, com tema claro, escuro ou do sistema.
- Erros de rede e de API viram mensagens claras, sem travar a tela.

## Como rodar, testar e publicar

Para rodar localmente, abra a pasta no VS Code e use a extensão Live Server em `http://127.0.0.1:5500`.

1. No Google Cloud Console, crie um OAuth Client ID do tipo "Aplicativo da Web" e cole-o em `GOOGLE_CLIENT_ID` no `app.js`.
2. Em "Origens JavaScript autorizadas", adicione `http://127.0.0.1:5500` (e, após publicar, o domínio do Cloudflare Pages). Não precisa de URI de redirecionamento.
3. Ative as APIs do Google Drive e do Gmail no mesmo projeto; com a tela de consentimento em modo "Teste", inclua seu e-mail como usuário de teste.
4. Em Preferências, cole a chave da OpenAI e clique em Salvar.
5. Em Preferências, clique em "Entrar com Google" e aceite as permissões. Ao mudar os escopos, saia e entre de novo.
6. Teste no chat: "some 2 e 3"; "busque arquivos sobre X e resuma"; "o que o fulano me mandou nos últimos 7 dias?"; "crie um relatório com isso" (aparece a confirmação).

Para publicar, o repositório `leonardorsolar/agent_manager_v1` (público, branch `main`) pode ser conectado ao Cloudflare Pages sem comando de build, com a raiz como pasta de saída.

## Limitações, riscos e próximos passos

As funcionalidades foram validadas com testes automatizados simulados (Node com `fetch` e jsdom); o teste de ponta a ponta com a OpenAI e o Google reais depende do `GOOGLE_CLIENT_ID` e das chaves do usuário.

- **Chave no navegador:** o `localStorage` é acessível a qualquer script da mesma origem; por isso a CSP restringe scripts. Quem usa um computador compartilhado deve remover a chave ao terminar.
- **Token expira em cerca de 1 hora:** a renovação fora de um clique pode ter o popup bloqueado; a renovação no clique de Enviar reduz o problema.
- **Escopos sensíveis do Google:** Drive e Gmail exigem tela de consentimento; em modo "Teste" aparece o aviso "app não verificado" e só usuários de teste entram. Uso público exigiria verificação do Google.
- **Formatos de arquivo:** PDF, Word e imagens não são lidos; Sheets lê só a primeira aba.
- **Textos longos:** arquivos são cortados em 15000 caracteres e e-mails em 8000.
- **Histórico em memória:** a conversa e o token somem ao recarregar a página.
- **Prompt injection:** as regras do `SYSTEM_PROMPT` e a confirmação reduzem o risco, mas não o eliminam; por isso nada é criado sem clique do usuário e e-mails nunca são enviados.
- **Custo:** cada pergunta reenvia o histórico inteiro; conversas longas gastam mais tokens.

Próximos passos possíveis, ainda não feitos: persistir o histórico, suportar PDF e Word, ler outras abas do Sheets, publicar no Cloudflare Pages e testar com contas reais.
