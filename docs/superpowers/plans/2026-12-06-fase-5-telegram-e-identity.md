# Fase 5: Telegram e Identity. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar os dois contextos genéricos:
- `telegram` vira uma ACL que só traduz;
- `identity` passa a ser dono das credenciais, da sessão e do status do login;
- o renderer deixa de ver qualquer identidade do Telegram (`PeerRef`, `accessHash`).

Nada muda para o usuário.

**Architecture:**
- **Gateway dividido:** o `gramjs-gateway.ts` (395 linhas, seis assuntos) é dividido por assunto: ciclo de vida do cliente, login, leitura e arquivos. `createGramjsGateway` continua sendo a entrada, e o teste dele passa sem mudar.
- **A regra "vídeo, então aula"** fica só em `course-structure`. A ACL só diz se o Telegram marcou o documento como vídeo.
- **`modules/identity`** recebe o cofre (`secrets`, `secure-storage`) e uma classe `Identity` com `status` e `setCredentials`. Identity não pode importar telegram (só `telegram → identity` é permitido), então declara a própria porta `Account`, que a raiz de composição liga ao `TelegramConnection`.
- **Chat com id opaco:** o renderer passa a receber `ChatSummary = { id, title, kind }`. O `PeerRef` (com `accessHash`) sai do `shared/` e fica no telegram, e o `import` guarda o mapa id → chat.
- **Os valores gravados não mudam:** `PeerRef.kind` continua `'channel' | 'chat'`, o mesmo do `peer_json` no banco. São dois vocabulários em dois contextos: o Telegram endereça por `channel`/`chat`, e a tela mostra `canal`/`grupo` (um supergrupo é `peer.kind: 'channel'`, mas `kind: 'group'`).

**Tech Stack:** TypeScript, Electron 44, GramJS 2.26.22, React 19, vitest.

**Spec:** [`docs/domain-analysis.md`](../../domain-analysis.md):
- problemas 9 e 11;
- a aresta Telegram→Structure da matriz de coesão;
- os contextos 6 e 7.

Roadmap: [`2026-12-05-monolito-modular-roadmap.md`](2026-12-05-monolito-modular-roadmap.md).

**Branch:** `refactor/fase-5-telegram-e-identity`, a partir da `main` em `fe6f996`. Linha de base: 400 testes em 44 arquivos; typecheck, lint e build limpos.

## Global Constraints

- **Nada muda para o usuário:** login, lista de chats (`canal`/`grupo`), importação, reprodução, textos e botões.
- **Schema e dados gravados intactos:** `user_version` 1, e o `peer_json` com `kind: 'channel' | 'chat'`. Um curso de grupo básico importado antes desta fase continua tocando, e reimportá-lo continua dando `ALREADY_IMPORTED`.
- **`ALLOWED_MODULE_DEPS` não muda:** `telegram → identity` passa a ser usado, e nenhuma aresta nova entra. `KNOWN_VIOLATIONS` e `KNOWN_TABLE_VIOLATIONS` continuam vazias. S1, R9 e R10 continuam verdes.
- **Ao fim de toda tarefa** passam `npm test`, `npm run typecheck:node`, `npm run typecheck:web`, `npx eslint --max-warnings 0 .` e `npx electron-vite build`.
- **Fora do escopo:**
  - publicar ao renderer o "próximo passo do login" no lugar de códigos (`Login.tsx` continua comparando `'NO_SECRET_STORE'`);
  - a política "sem cofre: logOut e fecha o cliente", que fica no `persisting` do `TelegramConnection` porque depende do prazo da conexão;
  - qualquer mudança de schema (fase 6).
- **Mover com `git mv`.** Os testes espelham o código.
- **Não commitar** `brand/` nem `out/`. Use `git add` com caminhos.
- Commits em português, terminando com `Co-Authored-By: Claude <modelo> <noreply@anthropic.com>`.

## Review Focus

1. **Bibliotecas antigas continuam valendo.** Um curso de grupo básico (`peer.kind: 'chat'`) gravado antes continua tocando e é reconhecido como já importado. Pinado pelo `lesson-fixture.ts` (peer `kind: 'chat'`) e por um teste de `findCourseByPeer` com `kind: 'chat'` (Task 4).
2. **Sem cofre, o login não "dá certo" sem salvar a sessão.** O `NO_SECRET_STORE` lançado pelo cofre dentro do `signedIn()` continua chegando à tela, e o cliente é descartado. Pinado pelos testes `logs out, closes and uses a fresh client next time` do `connection.test.ts`, que precisam seguir verdes depois da Task 3.
3. **Sessão caída e sem rede:** o status continua `ready` sem rede e `needs-login` só com um "não autorizado" explícito. Os testes de `status` migram literais para `identity` (Task 3).
4. **Documento com mime `video/*` e sem atributo de vídeo** continua sendo aula (Task 2).
5. **Chat desconhecido:** um `analyze` com id que o `listChats` não devolveu falha com `UNKNOWN` e não lê histórico (Task 4).

---

## Mapa de arquivos

| Arquivo | Tarefa | Mudança |
| --- | --- | --- |
| `src/main/modules/telegram/gramjs-{client,auth,reader,files}.ts` | 1 | Novos: pedaços de `gramjs-gateway.ts` |
| `src/main/modules/telegram/gateway.ts` | 1, 4 | Interface em fatias. Recebe `PeerRef` e `TelegramChat` |
| `src/main/modules/telegram/gramjs-reader.ts`, `course-structure/classify.ts` | 2 | Regra "vídeo, então aula" |
| `src/main/modules/identity/{index,identity,secrets,secure-storage}.ts` | 3 | Novo módulo. `secrets` e `secure-storage` vêm do telegram |
| `src/main/modules/telegram/connection.ts` | 3 | Perde `status` e `setCredentials`, e usa o `SecretStore` do identity |
| `src/main/modules/import/import-service.ts` | 4 | `listChats` e o mapa id → chat |
| `src/shared/{types,api}.ts`, `ChatPicker.tsx` | 4 | `ChatSummary` com `id`, sem `PeerRef` |
| `tests/architecture/shared-types.test.ts` | 4 | Guarda: `accessHash` fora de shared, renderer e preload |
| `src/main/ipc.ts`, `src/main/index.ts` | 3, 4 | `auth:*` → identity; `chats:list` → import |

---

### Task 1: Dividir o `gramjs-gateway.ts` por assunto (só mover)

**Files:**
- Create: `src/main/modules/telegram/gramjs-client.ts`. Recebe `trackingSocket`, `Sockets`, `TrackedSocket`, `Sender`, `ClientInternals`, `receivedAt`, `CLIENT_CLOSED`, `NoReleaseTimers`, `shutdown`, `connectWithin`, `CONNECT_TIMEOUT_MS` e uma função `openClient(creds, onFloodWait): Promise<GramjsContext>`, que cria o `TelegramClient`, conecta e lança `TELEGRAM_CONNECT_FAILED`.
- Create: `src/main/modules/telegram/gramjs-auth.ts` (`isAuthorized`, `sendCode`, `signIn`, `checkPassword`, `logOut`, `LOGGED_OUT_ERRORS`), `gramjs-reader.ts` (`toInputPeer`, `toChatSummary`, `toTelegramMessage`, `documentOf`, `listChats`, `iterHistory`) e `gramjs-files.ts` (`fetchDocument`, `openMedia`, `BLOCK_BYTES`).
- Modify: `src/main/modules/telegram/gramjs-gateway.ts`. Fica só `createGramjsGateway`, que abre o contexto e junta as três fatias.
- Modify: `src/main/modules/telegram/gateway.ts`.

**Interfaces:**
- Produces (`gramjs-client.ts`):

  ```ts
  export type GramjsContext = {
    client: TelegramClient
    session: StringSession
    sockets: Sockets
    apiId: number
    apiHash: string
    onFloodWait?: (seconds: number) => void
  }
  ```

- Cada fatia é uma fábrica, e o `pending` do login fica dentro da fatia de auth:
  - `gramjsAuth(ctx, onSession): TelegramAuth`;
  - `gramjsReader(ctx): TelegramReader`;
  - `gramjsFiles(ctx): TelegramFiles`.
- Produces (`gateway.ts`):
  - `TelegramAuth = { isAuthorized; sendCode; signIn; checkPassword; logOut? }`;
  - `TelegramReader = { listChats; iterHistory }`;
  - `TelegramFiles = { openMedia }`;
  - `TelegramGateway = TelegramAuth & TelegramReader & TelegramFiles & { close?; lastReceivedAt? }`.

  Os nomes, assinaturas e comentários dos métodos são os de hoje.

- [ ] **Step 1:** Run `npx vitest run tests/main/modules/telegram/gramjs-gateway.test.ts`. Expected: PASS (linha de base).
- [ ] **Step 2:** Divida os arquivos. O comentário que documenta cada campo privado do GramJS vai junto com o código que o usa.
- [ ] **Step 3:** Run o mesmo teste. Expected: PASS **sem mudar uma linha do teste**: `git diff --stat tests/` vazio. É a prova de que nada mudou de sentido.
- [ ] **Step 4:** Run os cinco comandos. `wc -l src/main/modules/telegram/gramjs-*.ts`: nenhum arquivo passa de ~150 linhas.
- [ ] **Step 5: Commit:** `refactor: gateway do GramJS dividido em cliente, login, leitura e arquivos`

---

### Task 2: "Vídeo, então aula" num lugar só

Hoje a regra aparece duas vezes: `gramjs-gateway.ts` marca `kind: 'video'` por atributo **ou** por mime, e `classify.isLesson` repete o mime. A ACL deve só traduzir: `kind: 'video'` passa a significar "o Telegram marcou como vídeo", e quem decide se é aula é o `course-structure`.

**Files:**
- Modify: `src/main/modules/telegram/gramjs-reader.ts` (`toTelegramMessage`)
- Modify: `src/main/modules/telegram/gateway.ts`. O doc do `kind` em `TelegramMessage` diz: "`'video'` quando o Telegram marcou o documento como vídeo (DocumentAttributeVideo); o resto é `'document'`. Quem decide o que é aula é o course-structure."
- Modify: `tests/main/modules/telegram/gramjs-gateway.test.ts`

**Interfaces:**
- `toTelegramMessage`: `kind: video ? 'video' : 'document'`. Sai o `|| doc.mimeType.startsWith('video/')`. `durationSec` não muda, porque já dependia só do atributo.
- `classify.isLesson` não muda. Ele já aceita `kind === 'video' || mimeType.startsWith('video/')`, e o teste `treats a video/* document as a lesson and falls back for its title` já cobre o documento com mime de vídeo.

- [ ] **Step 1: Teste em `gramjs-gateway.test.ts` (`describe('iterHistory')`):** `reports a video mime without the video attribute as a document`. Uma mensagem com documento `video/mp4` sem `DocumentAttributeVideo` sai com `media.kind === 'document'`, `mimeType: 'video/mp4'` e `durationSec: null`.
- [ ] **Step 2:** Run. Expected: FAIL (hoje sai `'video'`).
- [ ] **Step 3:** Mude o `toTelegramMessage`. Confira que nada mais lê `media.kind`: `grep -rn "media.kind\|kind === 'video'" src/main` só encontra `classify.ts`.
- [ ] **Step 4:** Run os cinco comandos. Expected: PASS, com os testes de `classify` intactos.
- [ ] **Step 5: Commit:** `refactor: a ACL do Telegram só traduz o tipo de mídia; aula é decisão do course-structure`

---

### Task 3: `modules/identity`, dono das credenciais e da sessão

**Files:**
- Move: `src/main/modules/telegram/secrets.ts` → `src/main/modules/identity/secrets.ts`
- Move: `src/main/modules/telegram/secure-storage.ts` → `src/main/modules/identity/secure-storage.ts`
- Move: `tests/main/modules/telegram/secrets.test.ts` e `secrets-store.test.ts` → `tests/main/modules/identity/` (acerte o `vi.mock('electron')` e os caminhos)
- Create: `src/main/modules/identity/{index,identity}.ts` e `tests/main/modules/identity/identity.test.ts`
- Modify: `src/main/modules/telegram/connection.ts` e `tests/main/modules/telegram/connection.test.ts`
- Modify: `src/main/ipc.ts`, `tests/main/ipc.test.ts`, `src/main/index.ts`

**Interfaces:**
- Produces (`modules/identity/index.ts`):

  ```ts
  export type Secrets = { apiId: number; apiHash: string; session: string }
  export type SecretStore = { load(): Secrets | null; save(value: Secrets): void; clear(): void }
  /** O que o identity precisa de uma conta no Telegram; quem implementa é a raiz de composição. */
  export type Account = {
    isAuthorized(): Promise<boolean>
    sendCode(phone: string): Promise<void>
    signIn(code: string): Promise<'ok' | 'needs-password'>
    checkPassword(password: string): Promise<void>
    /** Descarta a conexão atual: a próxima chamada conecta com as credenciais novas. */
    reset(): void
  }
  export class Identity {
    constructor(store: SecretStore, account: Account)
    status(): Promise<AuthStatus>
    setCredentials(apiId: number, apiHash: string): void
    sendCode(phone: string): Promise<void>
    signIn(code: string): Promise<'ok' | 'needs-password'>
    checkPassword(password: string): Promise<void>
  }
  export { secrets } // o SecretStore real, sobre o safeStorage do Electron
  ```

  - `status` e `setCredentials` são os de `TelegramConnection` hoje, com `this.close()` trocado por `account.reset()`, e `STATUS_TIMEOUT_MS = 8000` vai junto.
  - `sendCode`, `signIn` e `checkPassword` só repassam para `account`.
- `TelegramConnection`:
  - perde `status` e `setCredentials`;
  - recebe `SecretStore` (`import type` de `../identity`);
  - `Secrets` passa a vir de lá.

  O `persisting` (sem cofre: `logOut`, fecha e relança) **fica**.
- `index.ts`: `const identity = new Identity(secrets, { ...pick(connection.gateway, auth methods), reset: () => connection.close() })`. Os métodos são passados como funções (`(phone) => connection.gateway.sendCode(phone)` etc.).
- `ipc.ts`: `auth:status`, `auth:setCredentials`, `auth:sendCode`, `auth:signIn` e `auth:checkPassword` → `identity`. `Services` ganha `identity`.

- [ ] **Step 1:** `git mv` de `secrets.ts`, `secure-storage.ts` e dos dois testes. O `index.ts` do telegram deixa de exportar `secrets`, e o `index.ts` da raiz importa `secrets` de `./modules/identity`. Run os cinco comandos. Expected: PASS.
- [ ] **Step 2: Testes de `identity.test.ts`**, movidos **literais** de `connection.test.ts`:
  - o `describe('status')` inteiro: os seis testes, com o fake de conexão trocado por um `Account` falso que devolve as mesmas respostas;
  - `reports a missing keyring when saving credentials`;
  - `rejects malformed credentials`.

  Acrescente:
  - `setCredentials resets the account`: depois de salvar, `account.reset` foi chamado uma vez;
  - `passes the login steps to the account`: `signIn('123')` devolve o que o `account.signIn` devolve.
- [ ] **Step 3:** Run `npx vitest run tests/main/modules/identity`. Expected: FAIL (`Identity` não existe).
- [ ] **Step 4:** Implemente o `Identity`, tire `status`/`setCredentials` do `TelegramConnection` e os testes correspondentes do `connection.test.ts` (eles agora vivem no identity). Religue o `index.ts` e o `ipc.ts`. No `ipc.test.ts`, os fakes de `auth:*` passam a ser `services.identity.*`. Acrescente um teste: `auth:signIn routes to identity`.
- [ ] **Step 5:** Run os cinco comandos. Expected: PASS. Os testes `logs out, closes and uses a fresh client next time` e `still closes and reports the keyring when logging out fails or hangs` do `connection.test.ts` continuam verdes sem mudar as asserções. Eles provam o Review Focus 2.
- [ ] **Step 6: Commit:** `refactor: módulo identity dono das credenciais, da sessão e do status do login`

---

### Task 4: O renderer não vê mais a identidade do Telegram

**Files:**
- Modify: `src/main/modules/telegram/gateway.ts`. Recebe `PeerRef` (sai de `shared/types.ts`) e `TelegramChat = { peer: PeerRef; title: string; kind: 'channel' | 'group' }`. `listChats(): Promise<TelegramChat[]>`.
- Modify: `src/main/modules/telegram/{gramjs-reader,connection}.ts`, `index.ts` (exporta `PeerRef` e `TelegramChat`)
- Modify: `src/main/modules/catalog/types.ts`. Declara o próprio `CoursePeer = { kind: 'channel' | 'chat'; id: string; accessHash: string | null }`, com a mesma forma do `peer_json` gravado, e troca o `PeerRef` de `shared` por ele.
- Modify: `src/main/modules/import/import-service.ts` e o teste dele
- Modify: `src/shared/types.ts`, `src/shared/api.ts`, `src/renderer/src/screens/ChatPicker.tsx`, `src/main/ipc.ts`, `tests/main/ipc.test.ts`
- Modify: `tests/architecture/shared-types.test.ts`
- Modify: `docs/superpowers/plans/2026-12-05-monolito-modular-roadmap.md`

**Interfaces:**
- Produces (`shared/types.ts`):

  ```ts
  /** Um chat que pode virar curso. `id` é opaco para a tela. */
  export type ChatSummary = { id: string; title: string; kind: 'channel' | 'group' }
  ```

  `PeerRef` sai do arquivo.
- Produces (`ImportService`):
  - `listChats(): Promise<ChatSummary[]>`: chama `gw.listChats()` e guarda `id → TelegramChat`, com `id = \`${peer.kind}:${peer.id}\`` (sem `accessHash`). Uma nova lista substitui o mapa.
  - `analyzeLatest(chat: ChatSummary, listeners)` resolve `chat.id` pelo mapa. Um id desconhecido lança `new Error('CHAT_NOT_FOUND')`, que não é um código publicado e chega à tela como `UNKNOWN`, sem ler histórico.
  - O `analyze(chat: TelegramChat, ...)` interno passa a receber o chat do Telegram.
- `ipc.ts`: `chats:list` → `imports.listChats()`. Nenhum canal fala mais com `connection.gateway`.
- Guarda nova em `shared-types.test.ts`: `it('S2: accessHash não aparece em shared, renderer nem preload')`. Ela varre `src/shared`, `src/renderer` e `src/preload` com `\baccessHash\b`, fora de comentários.

- [ ] **Step 1: Testes**
  - `import-service.test.ts`, num `describe('chats')`:
    - `lists chats with an opaque id and no Telegram identity`: o resultado é `[{ id: 'channel:123', title: 'Asimov', kind: 'channel' }]`, e `JSON.stringify` dele não contém `accessHash`;
    - `analyzes a listed chat by its id`;
    - `rejects an unlisted chat without reading history`: rejeita com `CHAT_NOT_FOUND`, e `iterHistory` não foi chamado.
  - Os testes de `analyzeLatest` existentes passam a chamar `await imports.listChats()` antes. O fake do gateway ganha `listChats`.
  - `catalog-repository.test.ts`: `finds a basic group course stored with kind chat`. Grave com `{ kind: 'chat', id: '7', accessHash: null }`; `findCourseByPeer` do mesmo peer o encontra.
  - `shared-types.test.ts`: S2, mais um caso sintético em que um comentário com `accessHash` não conta.
  - `ipc.test.ts`: `chats:list routes to the import session`.
- [ ] **Step 2:** Run `npx vitest run tests/main/modules/import tests/main/modules/catalog tests/architecture tests/main/ipc.test.ts`. Expected: FAIL (`listChats` não existe; S2 acha `accessHash` em `shared/types.ts`).
- [ ] **Step 3:** Implemente. No `ChatPicker.tsx`, a chave da lista vira `chat.id`, e o resto da tela não muda (`chat.title` e `chat.kind`).
- [ ] **Step 4:** Run os cinco comandos. Expected: PASS. S1 continua verde sem `PeerRef` em `shared/types.ts`. `grep -rn "accessHash\|PeerRef" src/shared src/renderer src/preload` não devolve nada. `grep -rn "connection.gateway" src/main/ipc.ts` também não.
- [ ] **Step 5:** Atualize o roadmap:
  - fase 5 ✅, com o link e a branch;
  - linha de base com a contagem de testes atual;
  - remova a pendência "`auth:*` e `chats:list` chamam `connection.gateway`";
  - registre no glossário (ou nas pendências) que `PeerRef.kind` (`channel`/`chat`, como o Telegram endereça) e `ChatSummary.kind` (`channel`/`group`, o que a tela mostra) são de propósito dois vocabulários em dois contextos;
  - acrescente nas pendências os quatro pontos menores deixados na fase 4, que hoje só estão na descrição da PR #4:
    - um `CANCELLED` da análise ainda atual deixaria a tela presa em "analisando";
    - `ImportService.analyze()` público cria rascunhos fora da regra "um por vez";
    - a ordem `errorMessage`/`message` em `telegramErrorCode` não tem teste;
    - não há teste automático da corrida no `ChatPicker`.
- [ ] **Step 6: Commit:** `refactor: chat com id opaco; PeerRef e accessHash fora do contrato com o renderer`

---

## Ao terminar a fase

**Verificação manual, que fica com o usuário.** Rode `npm run dev` e confira:
- [ ] Configurar as credenciais (api_id e api_hash) leva ao login.
- [ ] Login com código, e com senha de duas etapas.
- [ ] Fechar e abrir o app mantém a sessão.
- [ ] Uma sessão encerrada em outro aparelho manda de volta ao login, e os cursos continuam.
- [ ] A lista de chats mostra `canal` e `grupo` como antes.
- [ ] Um curso de **grupo** importado antes desta fase continua tocando, e tentar importá-lo de novo diz que já está na biblioteca.
