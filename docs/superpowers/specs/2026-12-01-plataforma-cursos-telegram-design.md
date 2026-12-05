# Design — Plataforma de Cursos via Telegram (desktop, self-hosted)

**Data:** 01/12/2026 · **Origem:** `.prd/prd_plataforma_de_cursos_via_telegram.md` + sessão de brainstorming
**Status:** aprovado em 01/12/2026 · **Revisado em 05/12/2026:** Linux primeiro, Windows 11 depois (§3, §6, §8.4, §9, §10)

Legenda: itens marcados *(decisão do autor)* foram definidos pelo Gabriel; *(proposta)* foram propostos na conversa e aceitos sem objeção; *(escolha do designer)* foram decididos neste documento e podem ser revistos.

---

## 1. Intenção e porquê

Há 3+ cursos completos guardados em canais do Telegram. Assistir pelo chat é linear e confuso: perde-se o ponto onde parou, não há visão de progresso e vídeos se misturam com materiais e avisos. O app transforma um canal/grupo em um curso com estrutura, player com retomada e progresso — **sem baixar tudo para o disco e sem servidor na nuvem**.

**Sucesso:** importar os 3+ cursos, organizá-los e concluir pelo menos o primeiro módulo de um deles em até 2 semanas, sem abrir o Telegram para achar a próxima aula.
**Sinal de fracasso:** lentidão para iniciar/avançar vídeo ou ordem de aulas confusa nos primeiros dias, levando de volta ao Telegram.

## 2. Objetivos, não-objetivos, anti-objetivos

**Objetivos (v1)**
1. Login com a conta pessoal do Telegram.
2. Importar canal/grupo → prévia da estrutura → revisão/edição → salvar.
3. Estrutura curso › módulo (com progresso) › seções aninhadas › aulas.
4. Leitura automática da estrutura (guia fixado → legendas → cronológico).
5. Player completo com retomada exata, velocidade, atalhos, avanço automático, mini player e cache.
6. Materiais: baixar sob demanda, juntar partes, extrair e ligar a módulos/seções/aulas.
7. Sincronizar aulas novas sem perder progresso nem correções manuais.

**Não-objetivos (ficam para depois)** *(decisão do autor)*: anotações/marcadores, busca, estatísticas de estudo, classificação por IA, distribuição do instalador para terceiros, versão web/multiusuário, edição de vídeo, sincronização entre computadores.

**Anti-objetivos** — mesmo funcionando, é fracasso se:
- o vídeo demora a começar ou trava ao pular (meta: < 3 s para começar a tocar numa conexão doméstica; pular para trecho já em cache é instantâneo);
- uma sincronização desfaz organização feita à mão ou zera progresso;
- o app baixa cursos inteiros sem o usuário pedir;
- a ordem das aulas diverge da ordem do curso original sem o usuário perceber.

## 3. Restrições e contexto

- **Plataforma:** Linux (Ubuntu 24.04, GNOME/Wayland) primeiro; Windows 11 depois, com o mesmo código *(decisão do autor)*. macOS não deve ser impedido, mas não é testado.
- **Sem sincronização entre computadores:** cada instalação tem sua própria biblioteca, organização e progresso. Sincronizar fica para outro momento *(decisão do autor)*.
- **Continua Electron:** Rust/Tauri foi reavaliado em 05/12/2026 e descartado, para não ter dois motores de vídeo diferentes (WebKitGTK no Linux, WebView2 no Windows) *(decisão do autor)*.
- **Usuário único, tudo local.** Nenhum serviço externo além do próprio Telegram.
- **Credenciais de API:** no primeiro uso o usuário informa o próprio `api_id`/`api_hash` (my.telegram.org). Nada embutido no código *(proposta)*.
- **Canais com conteúdo protegido** (“restringir salvamento”): o Telegram Desktop bloqueia captura de tela no canal de exemplo. O app atua como cliente MTProto e baixa mídia pela API, como qualquer cliente faz para exibir; não depende de encaminhar/exportar mensagens.
- **Formatos de vídeo:** no canal de exemplo as aulas são vídeos nativos (miniatura + duração), tocáveis no Chromium. Vídeos em formato não suportado (ex.: MKV/HEVC enviados como arquivo) não são convertidos na v1 — ver §8.6.

## 4. Abordagens consideradas

| | Abordagem | Prós | Contras |
|---|---|---|---|
| **A ✅** | **Electron + TypeScript + GramJS + SQLite** | Uma linguagem só; controle total do streaming e do cache (o maior risco do PRD); player do Chromium; empacotamento simples | Instalador ~100 MB, mais RAM |
| B | Tauri + motor Python (Telethon) | Instalador leve; Telethon muito maduro; Python familiar | Dois runtimes para empacotar (Rust + Python congelado) — atrito alto justamente na meta futura de distribuir; player via WebView2 |
| C | Electron + TDLib | Cache/sessão/download parcial prontos | Streaming vira “caixa-preta” (pede download a partir do byte X e espera); cache inteligente difícil de controlar; binários nativos no Windows |

**Escolhida: A** *(decisão do autor)*, porque dá controle direto sobre o ponto de maior risco (reprodução) com o menor custo de empacotamento.

## 5. Arquitetura

```
┌──────────────── Electron main (Node/TS) ────────────────┐
│ TelegramService (GramJS)  — sessão, listar chats,        │
│                              ler mensagens, baixar bytes │
│ LibraryStore (SQLite)     — cursos, estrutura, progresso │
│ ImportPipeline            — coleta → classifica → prévia │
│ StructureParser           — guia / legendas / cronológico│
│ MediaServer (HTTP local)  — vídeo com Range requests     │
│ CacheManager              — blocos em disco, LRU, offline│
│ MaterialsService          — baixar, juntar, extrair, ligar│
└───────────────▲──────────────────────────────────────────┘
                │ IPC tipado (preload/contextBridge)
┌───────────────┴──────── Renderer (React) ───────────────┐
│ Biblioteca · Curso/Módulo · Player · Revisão de import   │
│ Login/Setup · Configurações                              │
└──────────────────────────────────────────────────────────┘
```

- **MediaServer** *(escolha do designer)*: servidor HTTP em `127.0.0.1` com porta aleatória e token por sessão na URL; o `<video>` do renderer aponta para `http://127.0.0.1:<porta>/v/<lessonId>?t=<token>`. Responde `Range` servindo do cache e, no que faltar, buscando do Telegram em blocos.
- **Renderer isolado** (contextIsolation on, sem Node no renderer); toda ação passa por IPC.
- Framework de UI dentro do renderer (React é a sugestão), gerenciador de estado e biblioteca de componentes ficam a critério de quem construir.

## 6. Modelo de dados (SQLite)

- **Account**: api_id, sessão criptografada (Electron `safeStorage`, cofre do sistema: libsecret/GNOME Keyring no Linux, o do Windows no Windows). Sem cofre disponível (backend `basic_text` no Linux), o app avisa e **não grava** a sessão.
- **Course**: chat_id, access_hash, título, foto, `last_synced_message_id`, data de importação, `source_strategy` (guide|captions|chronological|manual).
- **Node** (árvore): id, course_id, parent_id, `kind` (module|section), número de origem (ex. “02”), título, ordem, `user_overridden` (bool). Módulos são os nós de primeiro nível; seções podem aninhar em qualquer profundidade.
- **Lesson**: id, course_id, node_id, message_id, código (`F058`), número (`4.1`), título, duração, tamanho, mime, referência de mídia do Telegram, ordem, `classified_by` (guide|caption|chronological|manual), `user_overridden`, `status` (ok|unavailable).
- **Progress**: lesson_id, posição (s), concluída (bool), concluída_em, última_vez_assistida.
- **Material**: id, course_id, origem (message_id(s) das partes), caminho local após extração, `linked_to` (lesson|node|course), `linked_by` (rule|manual).
- **CacheEntry**: lesson_id, mapa de blocos presentes, bytes, último acesso, `pinned_offline`.
- **Settings**: limite de cache (padrão 5 GB), pasta de dados, velocidade padrão por curso.

Regra central: **o que o usuário mudou à mão nunca é reescrito por reclassificação ou sincronização.** *(escolha do designer)*
- A proteção é **por atributo**, não pela linha inteira: `user_overridden` vira um conjunto de flags `title_locked`, `position_locked` (pai + ordem). Renomear uma aula não impede que o guia a mova; mover à mão impede.
- **Exclusões manuais viram registros de exclusão** (tombstones por `message_id` ou por número+título do nó). Releitura do guia não ressuscita nada que o usuário apagou.
- Nós criados à mão nunca são tocados pela leitura automática.

## 7. Leitura automática da estrutura

### 7.1 O que é aula e o que é material
- **Aula:** mensagem com vídeo (mídia de vídeo, ou documento com mime `video/*`).
- **Material:** qualquer outro documento (zip, `.zip.001`, pdf, docx…). Fotos e textos soltos são ignorados, exceto o guia.

### 7.2 Estratégia em cascata
1. **Guia fixado** — mensagem fixada (ou, se não houver, a mensagem com mais hashtags de aula) contendo linhas com prefixo `=`. Formato observado:
   ```
   = 01 - Formação Engenheiro de Agentes de IA - Comece por aqui
   #F001 #F002 #F003 #F004
   = 02 - Criando Agentes com Agno
   == 01 O que é Agno
   #F005 #F006 #F007 #F008
   == 02 Criando Agentes com Agno
   #F009 … #F017
   ```
   - Nº de `=` = nível (1 = módulo, 2+ = seção aninhada).
   - Linha de hashtags atribui aulas (por código) ao último nó aberto.
   - `#Doc001` etc. = materiais.
   - **O guia pode estar dividido em várias mensagens** quando o curso é grande (observado no curso “Full Cycle 4.0 Juniors”, que vai até `#F316`+). Detecção: o conjunto de mensagens que contêm linhas com `=` e hashtags de aula (a fixada é só ponto de partida). Elas são concatenadas em ordem de `message_id` e lidas como um guia só; a última seção aberta numa mensagem continua na seguinte.
2. **Legendas** — usado quando não há guia, e para completar aulas que o guia não cita. Formato observado:
   ```
   #F058 4.1 - Gerando texto com OpenAI e Python
   Cursos Adicionais
   =02 - Como usar LLMs, MCPs e CursorAI
   ==01 - LLMs alternativas - de modelos locais aos principais provedores do mundo
   ===4 - Utilizando os modelos pagos GPT da OpenAI
   ```
   - 1ª linha: código (`#F\d+`), número (`\d+(\.\d+)*`) **opcional**, título; remover sufixos tipo `- By @usuario`. Há cursos em que o título é genérico e sem número `X.Y` (ex.: `#F002 Aula 01 - By @xEistibus` com caminho `01 Bonus FC Juniors` / `=01 Level up Juniors`); nesse caso o título exibido é o da legenda, e a ligação de materiais por `X.Y` (§8.7 regra 1) simplesmente não se aplica.
   - Linhas seguintes = caminho na árvore. Linha sem `=` antes de linhas com `=` (ex. “Cursos Adicionais”) é tratada como nó de nível 1 e desloca os demais um nível para baixo. Isso diverge do guia (onde aparece como `= Cursos Adicionais`); a reconciliação casa nós pelo **número + título normalizado** (minúsculas, sem acento, espaços colapsados).
3. **Cronológico** — sem guia nem padrão nas legendas: um único módulo “Aulas”, em ordem de `message_id`.

**Grupos com Tópicos (modo fórum)** *(escolha do designer)*: fora da v1. Um grupo fórum é importado como chat comum (todas as mensagens, cascata acima). Se aparecer um curso assim, tópico → módulo vira uma quarta estratégia numa versão seguinte.

### 7.3 Ordem
Por código numérico (`F001 < F002`); sem código, por número de aula; empate e restante por `message_id`.

### 7.4 Padrões configuráveis *(escolha do designer)*
Os padrões (prefixo de código `#F`, prefixo de material `#Doc`, marcador de nível `=`, sufixo de autor) ficam numa **configuração de padrões por curso**, com padrão default igual ao observado. A tela de revisão permite ajustar o prefixo e reprocessar. Isso dá flexibilidade sem IA na v1.

## 8. Fluxos

### 8.1 Primeiro uso
`api_id`/`api_hash` → telefone → código → senha 2FA (se houver) → biblioteca vazia. Erros mostram mensagem clara e permitem repetir.

### 8.2 Importação
1. Lista de canais/grupos (busca por nome).
2. Coleta de todas as mensagens (metadados apenas, sem baixar mídia), com barra de progresso; respeita `FLOOD_WAIT` com espera e aviso.
3. Classificação (§7) → **tela de revisão**:
   - resumo: “4 módulos · 87 aulas · 3 sem módulo · 6 materiais”;
   - árvore editável: arrastar aulas/seções, renomear, criar/excluir módulo, **promover seção a módulo** e rebaixar módulo a seção, juntar/separar;
   - cada aula mostra a origem da classificação (guia / legenda / cronológico);
   - aulas não classificadas aparecem num grupo “Sem módulo”.
4. Salvar → curso aparece na biblioteca. Edições feitas aqui marcam `user_overridden`.
5. A mesma tela de edição fica acessível depois, a qualquer momento (“Organizar curso”).

### 8.3 Biblioteca e curso
- Biblioteca: cards de curso com progresso geral e botão “Continuar” (última aula/posição).
- Curso: lista de módulos com barra própria (“7/22”); dentro, seções recolhíveis e aulas com estado (não vista / em andamento com % / concluída).

```
Formação Engenheiro de Agentes de IA        ▓▓▓░░░░░ 31%
 ├ 01 Comece por aqui                        4/4 ✓
 ├ 02 Criando Agentes com Agno               7/22
 │    ▸ 01 O que é Agno        F005 … F008
 │    ▸ 02 Criando Agentes     F009 … F017
 │    ▸ 03 Deploy com Agno     F018 … F026
 ├ 03 PROJETO - Agente de criação de conteúdo 0/7
 └ Cursos Adicionais                          0/…
```

Progresso só existe em curso e módulo; seções não têm barra *(proposta)*.

### 8.4 Player
- Velocidade 0,5×–2× (lembrada por curso); atalhos: espaço, ←/→ ±10 s, `N` próxima, `F` tela cheia.
- Posição salva a cada ~5 s e ao fechar; reabrir o app leva à mesma aula e segundo.
- Concluída automaticamente ao passar de 90%; pode desmarcar/marcar à mão.
- Fim da aula → contagem de 5 s para a próxima (cancelável).
- **Mini player sempre visível** (janela pequena always-on-top) para assistir ao lado do editor. **Ressalva:** o Electron não suporta always-on-top em Wayland; antes de construir o mini player, testar alternativas no Linux (rodar via XWayland ou Picture-in-Picture do Chromium).
- Painel lateral da aula: materiais ligados a ela / à seção / ao módulo.

### 8.5 Cache
- Blocos de 1 MB alinhados (exigência da API de download do Telegram), gravados em arquivo esparso por aula + mapa de blocos.
- Tocar/pular: MediaServer serve do cache; o que faltar busca com prioridade a partir do ponto pedido e baixa à frente (read-ahead).
- Pré-carga do início (~10 MB) da próxima aula enquanto a atual toca.
- Limite total (padrão 5 GB, ajustável); remoção LRU por último acesso; aulas de módulos marcados offline não são removidas e **não contam** para o limite (mostradas à parte nas configurações). A aula em reprodução nunca é removida.
- Há aulas longas (1h–2h, provavelmente 1–3 GB cada): o cache guarda os blocos realmente assistidos, não o arquivo inteiro, para que poucas aulas longas não esgotem o limite.
- **“Disponibilizar módulo offline”**: baixa completo todas as aulas do módulo; indicador de progresso; desfazer libera o espaço.

### 8.6 Vídeo que não toca
Se o `<video>` falhar (codec/contêiner não suportado): mensagem clara + opção “Baixar e abrir no player do sistema”. Sem conversão na v1.

### 8.7 Materiais
- Lista de materiais do curso; download só quando o usuário pede, para `<pasta de dados>/<curso>/materiais/`.
- Partes `.zip.001`, `.zip.002`… são baixadas todas, concatenadas em ordem e extraídas.
- Zips dentro do zip **não** são extraídos em cascata (aparecem como arquivo).
- **Só zip na v1** *(escolha do designer)*: `.rar`/`.7z` (inclusive em partes) são baixados e mostrados como arquivo, com “abrir pasta” para o usuário extrair com a ferramenta dele. Suporte embutido a 7-Zip fica para depois.
- Ocultar lixo: `__pycache__/`, `*.pyc`, `.DS_Store`, `Thumbs.db`.
- **Ligação automática** (melhor esforço), do mais confiável ao menos confiável:
  1. arquivo com prefixo `X.Y` (ex. `4.2 - MCPs….pdf`, `3.2 Part1.png`) → aula de número `X.Y` dentro do nó cujo caminho casa com as pastas acima;
  2. pasta cujo número + título normalizado casa com um módulo/seção → material daquele nó (ex. `Cursos Adicionais/02 - Como usar LLMs…/03 - MCPs na prática…`);
  3. resto → “Materiais do curso”.
- Abrir arquivo/pasta no gerenciador de arquivos do sistema; ligações editáveis manualmente (arrastar).
- Exemplo real extraído em `.data/Cursos/09 - Doação/Asimov/…` serve de fixture de teste. A pasta não está no git nem na máquina Linux: precisa ser copiada antes do plano de materiais.

### 8.8 Sincronização
- Botão “Sincronizar” por curso (e, opcional, ao abrir o curso).
- Busca mensagens com id > `last_synced_message_id`; classifica só as novas; relê o guia se ele foi editado e aplica apenas a nós/aulas **não** marcados `user_overridden`.
- Aulas novas sem lugar claro → “Sem módulo” com destaque “novas”.
- Mensagem apagada no canal → aula fica `unavailable` (cinza), progresso preservado.

### 8.9 Estados vazios e erros
- Canal sem vídeos: “Nenhum vídeo encontrado neste chat” + voltar à lista.
- Sessão expirada/revogada: tela de reautenticação; dados locais intactos.
- Sem internet: biblioteca, progresso e aulas em cache/offline continuam acessíveis; o resto mostra estado “offline”.
- Canal que o usuário deixou / perdeu acesso: curso mantido, aulas não-cacheadas indisponíveis, aviso no card.

## 9. Testes
- **StructureParser** com testes unitários sobre textos reais (guia e legendas) dos cursos “Formação Engenheiro de Agentes de IA - Asimov” e “Full Cycle 4.0 Juniors” (texto copiado das mensagens na primeira etapa da construção, com o app já logado ou à mão); casos: guia em uma e em duas mensagens, guia ausente, legendas sem padrão, legenda sem número `X.Y`, linha de caminho sem `=`, divergência guia × legenda, aulas sem código.
- **Ligação de materiais** testada contra a árvore em `.data/`.
- **MediaServer/Cache** com testes de Range (início, meio, fim, blocos parcialmente presentes) usando uma fonte de bytes falsa no lugar do Telegram.
- Verificação manual de ponta a ponta com os 3 cursos reais.

## 10. Empacotamento
`electron-builder` gerando pacote `.deb` para Linux. O instalador NSIS para Windows é configurado e verificado quando o app for testado no Windows. Sem auto-update e sem assinatura de código na v1.

## 11. Deixado para quem construir
- Visual e layout das telas (respeitando os fluxos acima), biblioteca de componentes, gerenciador de estado.
- Estrutura de pastas do código, ORM/driver SQLite (sugestão: `better-sqlite3`), formato do IPC.
- Tamanho exato de read-ahead, paralelismo de downloads, valores finos de heurística (ex. limiar de “mais hashtags” para achar o guia).
- Política de logs locais.
