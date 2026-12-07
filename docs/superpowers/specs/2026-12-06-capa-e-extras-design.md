# Foto do chat nos cards e aviso de mensagens fora do curso

Data: 2026-12-06. Estado: aguardando aprovação.

## Intenção

1. O card de um curso mostra a foto do chat do Telegram. Sem foto (ou só a padrão do Telegram), continua a capa gerada (iniciais + gradiente, `cover.ts`).
2. Vídeos de propaganda no fim do chat (caso real: "Hora de Codar - Claude Code", mensagens 115 e 116, "Black Friday 11.11…") deixam de virar módulos e seções do curso. Ficam de fora, e a tela "organizar o curso" avisa o usuário, que pode incluí-los se quiser.

Por quê: o curso importado fica poluído com módulos de marketing (ex.: "💱Todos os cursos na nossa BLACKFRIDAY…"), e as telas de importação e biblioteca ficam anônimas, todas iguais.

## Metas / não metas

- Meta: o usuário vê a foto no seletor de chats, na tela de importação e na biblioteca.
- Meta: nenhum texto promocional vira módulo/seção sem o usuário escolher.
- Não meta: detectar propaganda por palavras. Não meta: sincronizar mudança de foto depois (a foto é buscada uma vez).
- Anti-meta: sumir com uma aula legítima sem o usuário saber. Por isso o que é ignorado sempre aparece no aviso.

## Abordagens consideradas

Propaganda: (A) cauda sem código depois da última aula do guia; (B) lista de palavras; (C) tudo que o guia não lista. **Escolhida: A** (decisão do usuário): não depende de palavras, e o aviso cobre o risco de pegar um bônus legítimo.

Foto: buscar só da conversa escolhida na análise e guardar em disco com o curso (escolhido, é minha escolha de como), em vez de baixar fotos de todos os chats de uma vez.

## Design

### 1. Extras fora do curso (`course-structure`)

- Só vale quando há guia (`strategy` `guide`). Seja `lastListed` o maior `messageId` entre as aulas colocadas pelo guia (`classifiedBy: 'guide'`). Um vídeo com `messageId > lastListed`, sem código `#F`, é **extra**: não entra em módulo, seção nem em "sem módulo".
- `ClassifiedCourse` ganha `extras: DraftLesson[]` (ordem por `messageId`). `classify` não cria nós a partir da legenda dos extras.
- `ImportSummary` ganha `extras: { messageId: number; title: string }[]`, com o título tirado da primeira linha da legenda (ou do nome do arquivo).
- A contagem de aulas e o erro `NO_VIDEOS` não contam extras.
- Cursos sem guia: nada muda.

### 2. Incluir os extras

- `ImportPreview` mostra, abaixo dos números, um aviso com a lista: "N mensagens fora do curso (provável propaganda): …", com um botão "Incluir como aulas sem módulo" e a opção de manter ignoradas (padrão). A escolha é feita antes de Importar.
- `import.save(draftId, { includeExtras: boolean })`: com `true`, os extras entram em `unassigned`, com `classifiedBy: 'chronological'`, e viram aulas sem módulo. Com `false`, são descartados.
- Não precisa de migração: extras ignorados não são gravados.

### 3. Foto do chat

- Gateway: `TelegramReader.chatPhoto(peer): Promise<Buffer | null>` (miniatura pequena do perfil via GramJS; `null` sem foto, com foto vazia ou erro tolerável como `PEER_ID_INVALID`).
- Seletor de chats: o card pede `chats.photo(chatId)` aos poucos, só para as linhas visíveis, com cache em memória no main (por id). Falha ou `null` mantém iniciais.
- Importação: `analyze` busca a foto do chat escolhido junto da análise; `ImportSummary.coverDataUrl: string | null` para a tela. No `save`, o arquivo vai para `<userData>/covers/<courseId>.jpg`, e `courses` ganha a coluna `cover_path TEXT` (migração nova, nula por padrão). Falha ao baixar a foto não falha a importação.
- Biblioteca: `CourseCard.coverUrl: string | null` (data URL lida do arquivo; miniaturas pequenas). Cursos sem `cover_path` mostram a capa gerada.
- Foto padrão do Telegram: nesse caso o Telegram devolve "sem foto", então vale o fallback; nenhuma checagem de imagem.

### 4. Cursos já importados (minha decisão, a confirmar)

Ao abrir a biblioteca já conectado, buscar em segundo plano a foto dos cursos sem `cover_path` e sem tentativa registrada, uma vez, com limite de uma busca por vez. Registrar a tentativa (`cover_checked_at`) para não repetir quando o chat não tem foto.

## Restrições

- Sem tocar em `package.json`/versão. Seguir o modelo existente: IPC tipado em `src/shared/api.ts`, testes em `tests/main/...` e `tests/renderer/...`.
- Respeitar FloodWait (`withFloodWait`) nas chamadas de foto.

## Fica para quem constrói

Tamanho exato da miniatura, estilo CSS do avatar/capa (usar o que já existe em `.chat-avatar` e `.cover`), texto exato do aviso, ordem das telas na importação.

## Pontos que decidi sozinho (marcar se discordar)

- Extras só existem em curso com guia.
- O aviso fica na tela de importação, antes de importar, não na tela do curso.
- Cursos antigos recebem foto em segundo plano, sem reimport.
