# Plano 1 — Núcleo: importar e assistir com retomada

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App desktop que faz login no Telegram, importa um canal como curso com estrutura automática (guia → legendas → cronológico) e toca as aulas com streaming, cache em blocos e retomada exata.

**Architecture:** Electron (main em Node/TS) com GramJS por trás de uma interface `TelegramGateway`; SQLite via `node:sqlite`; servidor HTTP local com Range servindo blocos de 1 MB do cache ou do Telegram; renderer React isolado falando só por IPC tipado.

**Tech Stack:** Electron + electron-vite (template react-ts), TypeScript, React, GramJS (`telegram`), `node:sqlite` (`DatabaseSync`), Vitest, electron-builder (`.deb`).

**Spec:** `docs/superpowers/specs/2026-12-01-plataforma-cursos-telegram-design.md`

### Onde este plano se encaixa
O design foi dividido em 4 planos, cada um entregando software usável:
1. **Este plano** — login, importação com prévia (resumo + confirmar), biblioteca, curso com progresso por módulo, player com retomada/velocidade/atalhos/avanço automático, cache em blocos com limite LRU, fallback “abrir no player do sistema”, pacote `.deb`.
2. **Organização e sincronização** — tela de revisão editável (arrastar, renomear, promover/rebaixar, juntar/separar), “Organizar curso” depois, flags `title_locked`/`position_locked`, tombstones, padrões configuráveis (§7.4), sincronização (§8.8), estados de erro de canal (§8.9).
3. **Player avançado e offline** — pré-carga da próxima aula, “Disponibilizar módulo offline”, mini player always-on-top (testar antes: não há suporte em Wayland), configurações de cache.
4. **Materiais** — download sob demanda, junção de `.zip.NNN`, extração, ligação automática (§8.7).

## Global Constraints
- Alvo deste plano: Linux (Ubuntu 24.04, GNOME/Wayland). Windows 11 vem depois com o mesmo código: caminhos sempre via `path.join`/`app.getPath`, nenhuma API exclusiva de um sistema fora do empacotamento.
- Sem sincronização entre computadores.
- Sessão nunca é gravada sem cofre real: no Linux, backend `basic_text` ou cifragem indisponível → erro `NO_SECRET_STORE`.
- Usuário único; nada sai da máquina além das chamadas ao Telegram.
- `api_id`/`api_hash` são informados pelo usuário no primeiro uso; nunca embutidos no código.
- Sessão + credenciais gravadas criptografadas com Electron `safeStorage` em `userData/secrets.bin`.
- Banco em `userData/library.db`; cache em `userData/cache/`.
- Renderer com `contextIsolation: true`, `nodeIntegration: false`; tudo via `window.api` (preload).
- Blocos de download/cache: **1 MB = 1048576 bytes**, alinhados (offset = índice × 1 MB).
- Limite de cache padrão: **5 GB = 5368709120 bytes** (setting `cache.limitBytes`).
- Aula concluída ao atingir **≥ 90 %** da duração; posição salva a cada **5 s**, em `pause`, `ended` e ao fechar.
- Velocidades: 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2 — lembrada por curso.
- Avanço automático: contagem de **5 s**, cancelável.
- Meta de desempenho: vídeo começa a tocar em **< 3 s** em conexão doméstica.
- Textos de UI em português do Brasil.
- `.data/` é material privado do usuário: está no `.gitignore` e nunca é commitado.
- Toda mensagem de commit termina com a linha `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus
1. **`FILE_REFERENCE_EXPIRED`** depois de o app ficar horas aberto: o download deve recarregar a mensagem e continuar sem erro visível — teste em Task 5 (`withFileRefRetry`).
2. **Último bloco parcial** (tamanho do arquivo não múltiplo de 1 MB) e Range no fim do arquivo (`bytes=N-`): resposta 206 com `Content-Range` correto — teste em Task 8.
3. **Pulos rápidos no vídeo** gerando pedidos concorrentes do mesmo bloco: só um download por bloco — teste em Task 7.
4. **Legendas sujas** (CRLF, espaços duplos, emoji, sufixo `- By @…` com espaços variados, linhas vazias): parse igual ao da legenda limpa — teste em Task 2.
5. **`FLOOD_WAIT_X`** durante a importação de um canal grande: espera X s e continua, com progresso visível — teste em Task 5 (`withFloodWait`).

---

## Estrutura de arquivos

```
src/shared/types.ts              tipos compartilhados (main ↔ renderer)
src/shared/api.ts                interface AppApi exposta em window.api
src/main/index.ts                bootstrap Electron, janela, wiring
src/main/paths.ts                caminhos userData/db/cache/secrets
src/main/structure/normalize.ts  normalização de títulos/números
src/main/structure/caption.ts    parse de legenda
src/main/structure/guide.ts      detecção + parse do guia (multi-mensagem)
src/main/structure/classify.ts   cascata guia → legenda → cronológico
src/main/db/migrations.ts        schema SQL versionado (PRAGMA user_version)
src/main/db/library-store.ts     repositório (cursos, árvore, aulas, progresso, cache, settings)
src/main/progress.ts             regras puras de progresso
src/main/telegram/gateway.ts     interface TelegramGateway + tipos
src/main/telegram/retry.ts       withFloodWait, withFileRefRetry
src/main/telegram/gramjs-gateway.ts  implementação GramJS
src/main/telegram/secrets.ts     leitura/gravação criptografada
src/main/import/import-service.ts    coleta → classifica → rascunho → salvar
src/main/media/block-cache.ts    blocos em disco + índice + LRU
src/main/media/media-server.ts   HTTP local com Range
src/main/ipc.ts                  handlers IPC
src/preload/index.ts             contextBridge → window.api
src/renderer/src/App.tsx         roteamento por estado
src/renderer/src/screens/*.tsx   Setup, Login, ChatPicker, ImportPreview, Library, Course, Player
src/renderer/src/lib/keys.ts     tecla → ação do player
src/renderer/src/lib/progress-saver.ts  throttling do salvamento
tests/**                         espelha src/
tests/fixtures/messages.ts       textos reais dos dois cursos
```

---

### Task 1: Projeto base

**Files:**
- Create: projeto electron-vite (react-ts) na raiz, `.gitignore`, `vitest.config.ts`, `tests/smoke.test.ts`, `src/main/paths.ts`

**Interfaces:**
- Produces: `paths: { userData(): string; db(): string; cacheDir(): string; secrets(): string }` em `src/main/paths.ts`; scripts npm `dev`, `build`, `test`, `typecheck`, `dist`.

- [ ] **Step 1:** Na raiz do repositório (já é um repositório git), scaffold com `npm create @quick-start/electron@latest` template `react-ts`; se recusar pasta não vazia, gere numa pasta irmã temporária e mova o conteúdo para a raiz (preservando `.git/`, `.gitignore`, `.prd/`, `docs/` e `.data/`, se existir).
- [ ] **Step 2:** Confira que o `.gitignore` mantém `node_modules/`, `out/`, `dist/`, `.data/`, `*.log`, `.superpowers/`. Instale `telegram`, `vitest`. Script `"test": "vitest run"`.
- [ ] **Step 3:** Escreva `tests/smoke.test.ts`: `import { DatabaseSync } from 'node:sqlite'`; abre `:memory:`, `SELECT 1 AS x` → `expect(row.x).toBe(1)`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Em `src/main/index.ts`, no `app.whenReady`, log temporário `typeof require('node:sqlite').DatabaseSync`. `npm run dev` → janela abre e o console do main mostra `function`. Se o Electron abortar com erro de sandbox (`chrome-sandbox` / user namespaces, restrição do AppArmor no Ubuntu 24.04), pare e consulte o autor: não desative o sandbox por conta própria. Se mostrar erro de `node:sqlite`, a versão de Electron não traz `node:sqlite`: atualize Electron para a mais recente; só se ainda falhar troque por `better-sqlite3` + `electron-builder install-app-deps` (e registre a troca no plano). Remova o log.
- [ ] **Step 6:** Implemente `paths` usando `app.getPath('userData')` (`library.db`, `cache/`, `secrets.bin`).
- [ ] **Step 7:** `npm run typecheck` e `npm test` → sem erros. Commit `chore: scaffold electron-vite app`.

---

### Task 2: Normalização e parse de legenda

**Files:**
- Create: `src/shared/types.ts`, `src/main/structure/normalize.ts`, `src/main/structure/caption.ts`, `tests/fixtures/messages.ts`
- Test: `tests/main/structure/caption.test.ts`

**Interfaces:**
- Produces (em `src/shared/types.ts`):
  ```ts
  export type PathSegment = { level: number; number: string | null; title: string }
  export type ParsedCaption = { code: string | null; number: string | null; title: string; path: PathSegment[] }
  ```
- Produces: `normalizeTitle(s: string): string` (minúsculas, sem acentos via NFD, espaços colapsados, trim, sem `-` ou `–` nas pontas); `splitNumber(s: string): { number: string | null; title: string }` (`^(\d+(?:\.\d+)*)\s*[-–]?\s*(.*)$`); `sameNode(a: {number,title}, b: {number,title}): boolean` (números iguais como inteiro **e** títulos normalizados iguais ou um contém o outro; se algum número é null, só títulos iguais); `parseCaption(text: string): ParsedCaption`.

Regras de `parseCaption`:
- Linhas com `\r?\n`, trim, vazias descartadas.
- 1ª linha: `^#F(\d+)\s+` → `code = 'F' + dígitos` (senão `code=null` e a linha inteira é título). Resto: se casa `^(\d+(?:\.\d+)*)\s*-\s*(.*)$` → `number`, título; remover sufixo `/\s*-\s*By\s+@\S+.*$/i`; trim.
- Linhas seguintes = caminho. `^(=+)\s*(.*)$` → `level = qtd de '=' + 1`; linha sem `=` → `level = 1`. O texto passa por `splitNumber`.
- Linhas que começam com `#` (hashtags soltas) são ignoradas no caminho.

- [ ] **Step 1:** Crie `tests/fixtures/messages.ts` exportando as legendas reais:
  ```ts
  export const CAP_F001 = '#F001 1.1 - Apresentação   - By @xEistibus 💝\n\n01 - Formação Engenheiro de Agentes de IA - Comece por aqui'
  export const CAP_F058 = '#F058 4.1 - Gerando texto com OpenAI e Python\n\nCursos Adicionais\n=02 - Como usar LLMs, MCPs e CursorAI\n==01 - LLMs alternativas - de modelos locais aos principais provedores do mundo\n===4 - Utilizando os modelos pagos GPT da OpenAI'
  export const CAP_FC_F002 = '#F002 Aula 01 - By @xEistibus 💝\n\n01 Bonus FC Juniors\n=01 Level up Juniors'
  ```
- [ ] **Step 2:** Testes:
  - `CAP_F001` → `{ code:'F001', number:'1.1', title:'Apresentação', path:[{level:1, number:'01', title:'Formação Engenheiro de Agentes de IA - Comece por aqui'}] }`
  - `CAP_F058` → `code 'F058'`, `number '4.1'`, título `'Gerando texto com OpenAI e Python'`, path com 4 níveis: `(1,null,'Cursos Adicionais')`, `(2,'02','Como usar LLMs, MCPs e CursorAI')`, `(3,'01','LLMs alternativas - de modelos locais aos principais provedores do mundo')`, `(4,'4','Utilizando os modelos pagos GPT da OpenAI')`.
  - `CAP_FC_F002` → `number null`, título `'Aula 01'`, path `(1,'01','Bonus FC Juniors')`, `(2,'01','Level up Juniors')`.
  - Sujeira: `CAP_F001.replace(/\n/g,'\r\n')` com `'  -  By  @x 🔥'` no lugar do sufixo → mesmo resultado de `CAP_F001`.
  - Sem padrão: `'Aula de hoje'` → `{ code:null, number:null, title:'Aula de hoje', path:[] }`.
  - `sameNode({number:'02',title:'Criando Agentes com Agno'},{number:'2',title:'criando agentes com agno'})` → true; `sameNode({number:'01',title:'A'},{number:'02',title:'A'})` → false.
- [ ] **Step 3:** Rode → FAIL. **Step 4:** Implemente. **Step 5:** Rode → PASS. **Step 6:** Commit `feat: parse lesson captions`.

---

### Task 3: Guia e classificação em cascata

**Files:**
- Create: `src/main/structure/guide.ts`, `src/main/structure/classify.ts`
- Modify: `src/shared/types.ts`, `tests/fixtures/messages.ts`
- Test: `tests/main/structure/guide.test.ts`, `tests/main/structure/classify.test.ts`

**Interfaces:**
- Consumes: `parseCaption`, `splitNumber`, `sameNode` (Task 2).
- Produces (types):
  ```ts
  export type RawMessage = { id: number; date: number; text: string;
    media: null | { kind: 'video' | 'document'; fileName: string | null; mimeType: string; sizeBytes: number; durationSec: number | null } }
  export type ClassifiedBy = 'guide' | 'caption' | 'chronological'
  export type DraftLesson = { messageId: number; code: string | null; number: string | null; title: string;
    durationSec: number; sizeBytes: number; mimeType: string; classifiedBy: ClassifiedBy }
  export type DraftNode = { kind: 'module' | 'section'; number: string | null; title: string; children: DraftNode[]; lessons: DraftLesson[] }
  export type DraftMaterial = { messageId: number; code: string | null; fileName: string; sizeBytes: number }
  export type ClassifiedCourse = { strategy: 'guide' | 'captions' | 'chronological'; modules: DraftNode[]; unassigned: DraftLesson[]; materials: DraftMaterial[] }
  ```
- Produces: `findGuideMessages(msgs: RawMessage[]): RawMessage[]`; `parseGuide(texts: string[]): GuideTree` (`GuideTree = { roots: GuideNode[]; materialCodes: string[] }`, `GuideNode = { level; number; title; lessonCodes: string[]; children: GuideNode[] }`); `classify(msgs: RawMessage[]): ClassifiedCourse`.

Regras:
- **Aula:** `media.kind==='video'` ou `mimeType` começa com `video/`. **Material:** demais documentos (`code` = `#Doc\d+` da legenda, se houver).
- **Guia:** mensagens sem mídia com ≥ 3 tokens `#F\d+` e ao menos uma linha iniciando com `=`; ordenadas por `id`, textos concatenados. Linha `^(=+)` → nível = qtd de `=`; abre nó (fecha os de nível ≥). Linha com hashtags → `#F…` vão para o nó aberto mais profundo (ignoradas se nenhum aberto); `#Doc…` vão para `materialCodes`. Demais linhas ignoradas.
- **Cascata:** com guia, a árvore vem do guia (`classifiedBy:'guide'`); aulas fora do guia com caminho na legenda são encaixadas descendo a árvore com `sameNode` por nível, criando os nós que faltarem (`'caption'`); sem caminho → `unassigned`. Sem guia, mas alguma legenda com caminho → árvore só das legendas (`strategy:'captions'`). Senão → um módulo `{number:null,title:'Aulas'}` com todas as aulas por `id` (`'chronological'`).
- Nível 1 = `module`; demais = `section`.
- **Ordem das aulas** dentro do nó: número do código asc; sem código → por `number` (comparação por partes numéricas); empate → `id`. Ordem dos nós: ordem do guia; nós criados por legenda entram depois, por número.
- Título da aula: da legenda; se vazio, `fileName`; senão `Aula <id>`.

- [ ] **Step 1:** Adicione às fixtures:
  ```ts
  export const GUIDE_ASIMOV = `🏆 GUIA DE NAVEGAÇÃO\n\n🏅 Seja bem-vindo(a). Use os links abaixo para navegar entre os módulos e aulas:\n\nDocuments\n#Doc001\n\n= 01 - Formação Engenheiro de Agentes de IA - Comece por aqui\n#F001 #F002 #F003 #F004\n\n= 02 - Criando Agentes com Agno\n== 01 O que é Agno\n#F005 #F006 #F007 #F008\n\n== 02 Criando Agentes com Agno\n#F009 #F010 #F011\n\n= Cursos Adicionais\n== 02 - Como usar LLMs, MCPs e CursorAI\n=== 01 - LLMs alternativas - de modelos locais aos principais provedores do mundo\n#F040 #F041 #F042`
  export const GUIDE_FC_A = `= 05 Docker\n== 08 Docker Scout\n#F217 #F218\n\n= 06 POO - Orientação a objetos\n== 01 Fundamentos de orientação a objetos\n#F258 #F259`
  export const GUIDE_FC_B = `== 02 Avançando com O.O\n#F270 #F271\n\n= 07 SOLID na prática - Princípios e aplicações em design de software\n== 02 Fundamentos\n#F297`
  export const video = (id: number, text: string): RawMessage => ({ id, date: id, text, media: { kind:'video', fileName:null, mimeType:'video/mp4', sizeBytes: 1000, durationSec: 60 } })
  export const textMsg = (id: number, text: string): RawMessage => ({ id, date: id, text, media: null })
  ```
- [ ] **Step 2:** Testes de `guide.test.ts`:
  - `parseGuide([GUIDE_ASIMOV])`: 3 raízes (`'01'`, `'02'`, `null 'Cursos Adicionais'`); raiz `02` tem 2 filhos; `F009` no filho `'02' 'Criando Agentes com Agno'`; `materialCodes` = `['Doc001']`; o nó nível 3 sob Cursos Adicionais tem `['F040','F041','F042']`.
  - `parseGuide([GUIDE_FC_A, GUIDE_FC_B])`: `F270` está em `06 POO › 02 Avançando com O.O` (seção continua na 2ª mensagem); `F297` em `07 SOLID › 02 Fundamentos`.
  - `findGuideMessages` com `[textMsg(1,GUIDE_FC_A), textMsg(2,'Aviso #F001'), video(3,CAP_F001), textMsg(4,GUIDE_FC_B)]` → ids `[1,4]`.
- [ ] **Step 3:** Testes de `classify.test.ts`:
  - Guia + legendas: `[textMsg(1,GUIDE_ASIMOV), video(10,CAP_F001), video(11, CAP_F058)]` → `strategy 'guide'`; F001 no módulo `01` com `classifiedBy 'guide'`; F058 (fora do guia) em `Cursos Adicionais › 02 › 01 › 4 Utilizando os modelos pagos GPT da OpenAI` (nó nível 4 criado) com `classifiedBy 'caption'`.
  - Só legendas: `[video(10,CAP_FC_F002)]` → `strategy 'captions'`, módulo `01 Bonus FC Juniors` › seção `01 Level up Juniors` › aula `Aula 01`.
  - Cronológico: `[video(5,'b'), video(3,'a')]` → `strategy 'chronological'`, um módulo `'Aulas'`, ordem `[3,5]`.
  - Ordem por código: guia com `#F002 #F001` e vídeos `video(20,'#F001 …')`, `video(10,'#F002 …')` → ordem `F001, F002`.
  - Sem lugar: guia + `video(9,'Aula extra')` → em `unassigned`.
  - Material: mensagem `{media:{kind:'document', fileName:'Formacao…zip.001', mimeType:'application/octet-stream'…}, text:'#Doc001\n\nFormacao….zip.001'}` → `materials[0].code === 'Doc001'` e não é aula.
- [ ] **Step 4:** Rode → FAIL. **Step 5:** Implemente. **Step 6:** Rode → PASS. **Step 7:** Commit `feat: classify course structure from guide and captions`.

---

### Task 4: Banco e regras de progresso

**Files:**
- Create: `src/main/db/migrations.ts`, `src/main/db/library-store.ts`, `src/main/progress.ts`
- Modify: `src/shared/types.ts`
- Test: `tests/main/db/library-store.test.ts`, `tests/main/progress.test.ts`

**Interfaces:**
- Consumes: `ClassifiedCourse` (Task 3).
- Produces (types):
  ```ts
  export type PeerRef = { kind: 'channel' | 'chat'; id: string; accessHash: string | null }
  export type LessonView = { id: string; code: string | null; number: string | null; title: string; durationSec: number; positionSec: number; completed: boolean }
  export type NodeView = { id: string; kind: 'module' | 'section'; number: string | null; title: string; total: number; completed: number; children: NodeView[]; lessons: LessonView[] }
  export type CourseTree = { id: string; title: string; strategy: string; modules: NodeView[]; unassigned: LessonView[] }
  export type CourseCard = { id: string; title: string; total: number; completed: number; resume: { lessonId: string; title: string; positionSec: number } | null }
  export type LessonPlayback = { lessonId: string; courseId: string; peer: PeerRef; messageId: number; mimeType: string; sizeBytes: number;
    durationSec: number; startAtSec: number; speed: number; nextLessonId: string | null; title: string }
  export type CacheEntry = { lessonId: string; sizeBytes: number; totalBlocks: number; present: Uint8Array; bytesCached: number; lastAccess: number }
  ```
- Produces: `class LibraryStore { constructor(dbPath: string)` com métodos `saveImportedCourse(peer: PeerRef, title: string, c: ClassifiedCourse, lastMessageId: number): string`; `listCourses(): CourseCard[]`; `getCourseTree(courseId: string): CourseTree`; `getLessonPlayback(lessonId: string): LessonPlayback`; `saveProgress(lessonId: string, positionSec: number, durationSec: number): { completed: boolean }`; `setCompleted(lessonId: string, completed: boolean): void`; `setCourseSpeed(courseId: string, speed: number): void`; `getCacheEntry(lessonId): CacheEntry | null`; `putCacheEntry(e: CacheEntry): void`; `deleteCacheEntry(lessonId): void`; `listCacheEntriesByLastAccess(): CacheEntry[]`; `getSetting(key: string): string | null`; `setSetting(key: string, value: string): void }`.
- Produces (`progress.ts`): `applyProgress(prevCompleted: boolean, positionSec: number, durationSec: number): { positionSec: number; completed: boolean }` (completa se `pos/dur ≥ 0.9`; nunca “descompleta”); `resumeAt(positionSec: number, durationSec: number, completed: boolean): number` (0 se concluída e `pos ≥ 0.98·dur`, senão `pos`).

Tabelas (via `PRAGMA user_version`, migração 1): `courses(id, peer_json, title, strategy, last_synced_message_id, speed DEFAULT 1, imported_at)`, `nodes(id, course_id, parent_id NULL, kind, number, title, ord)`, `lessons(id, course_id, node_id NULL, message_id, code, number, title, duration_sec, size_bytes, mime_type, ord, classified_by, status DEFAULT 'ok')`, `progress(lesson_id PK, position_sec, completed, completed_at, last_watched_at)`, `materials(id, course_id, message_id, code, file_name, size_bytes)`, `cache_entries(lesson_id PK, size_bytes, total_blocks, present BLOB, bytes_cached, last_access)`, `settings(key PK, value)`. IDs com `crypto.randomUUID()`; `saveImportedCourse` em transação. `nextLessonId` = próxima aula na ordem de leitura da árvore (pré-ordem: aulas do nó, depois filhos); `unassigned` vem depois de tudo. `resume` no card = aula com `last_watched_at` mais recente.

- [ ] **Step 1:** Testes de `progress.test.ts`: `applyProgress(false, 89, 100).completed === false`; `applyProgress(false, 90, 100).completed === true`; `applyProgress(true, 10, 100).completed === true`; `resumeAt(99,100,true) === 0`; `resumeAt(42,100,true) === 42`.
- [ ] **Step 2:** Testes de `library-store.test.ts` (banco `:memory:`, curso salvo a partir de `classify` sobre as fixtures da Task 3, caso “Guia + legendas”):
  - `getCourseTree` reproduz módulos/seções/aulas na mesma ordem; módulo `02` com `total` = aulas da subárvore.
  - `saveProgress(F001, 95, 100)` → `{completed:true}`; `getCourseTree` mostra módulo `01` com `completed === 1`; `listCourses()[0].resume.lessonId` = F001.
  - `getLessonPlayback(F001).nextLessonId` = id da próxima aula na pré-ordem; da última aula → `null`.
  - `setCourseSpeed(c, 1.5)` → `getLessonPlayback(..).speed === 1.5`.
  - Cache: `putCacheEntry` + `getCacheEntry` preservam `present` byte a byte; `listCacheEntriesByLastAccess` em ordem crescente.
- [ ] **Step 3:** Rode → FAIL. **Step 4:** Implemente. **Step 5:** Rode → PASS. **Step 6:** Commit `feat: library store and progress rules`.

---

### Task 5: Gateway do Telegram

**Files:**
- Create: `src/main/telegram/gateway.ts`, `src/main/telegram/retry.ts`, `src/main/telegram/gramjs-gateway.ts`, `src/main/telegram/secrets.ts`
- Test: `tests/main/telegram/retry.test.ts`, `tests/main/telegram/secrets.test.ts`

**Interfaces:**
- Consumes: `RawMessage`, `PeerRef` (Tasks 3–4).
- Produces:
  ```ts
  export type ChatSummary = { peer: PeerRef; title: string; kind: 'channel' | 'group' }
  export type MediaHandle = { sizeBytes: number; mimeType: string; fetchBlock(index: number): Promise<Buffer> }
  export interface TelegramGateway {
    isAuthorized(): Promise<boolean>
    sendCode(phone: string): Promise<void>
    signIn(code: string): Promise<'ok' | 'needs-password'>
    checkPassword(password: string): Promise<void>
    listChats(): Promise<ChatSummary[]>
    iterHistory(peer: PeerRef, onProgress: (fetched: number) => void): AsyncIterable<RawMessage> // do mais antigo ao mais novo
    openMedia(peer: PeerRef, messageId: number): Promise<MediaHandle>
  }
  export function withFloodWait<T>(fn: () => Promise<T>, sleep?: (ms: number) => Promise<void>, onWait?: (sec: number) => void): Promise<T>
  export function withFileRefRetry<T>(fn: () => Promise<T>, refresh: () => Promise<void>): Promise<T>
  export function createGramjsGateway(creds: { apiId: number; apiHash: string; session: string }, onSession: (s: string) => void): Promise<TelegramGateway>
  export function hasSecureStorage(platform: NodeJS.Platform, encryptionAvailable: boolean, linuxBackend: string): boolean
  export const secrets: { load(): { apiId: number; apiHash: string; session: string } | null; save(v: { apiId: number; apiHash: string; session: string }): void; clear(): void }
  ```

- [ ] **Step 1:** Testes de `retry.test.ts`:
  - `withFloodWait`: fn lança `{ errorMessage:'FLOOD_WAIT', seconds: 7 }` uma vez e depois resolve `'ok'` → resultado `'ok'`, `sleep` chamado com `7000`, `onWait` com `7`.
  - `withFloodWait` com outro erro → rejeita com o mesmo erro, sem `sleep`.
  - `withFileRefRetry`: fn lança `{ errorMessage:'FILE_REFERENCE_EXPIRED' }` uma vez → `refresh` chamado 1×, resultado da 2ª chamada; se lançar de novo depois do refresh → rejeita (sem laço infinito).
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente `retry.ts`. **Step 4:** Rode → PASS.
- [ ] **Step 5:** Teste em `secrets.test.ts`: `hasSecureStorage('linux', true, 'gnome_libsecret') === true`; `('linux', true, 'basic_text') === false`; `('linux', true, 'unknown') === false`; `('linux', false, 'gnome_libsecret') === false`; `('win32', true, '') === true`. Rode → FAIL. Implemente `secrets.ts` com `safeStorage.encryptString/decryptString` e JSON em `paths.secrets()`; `save` lança `Error('NO_SECRET_STORE')` sem gravar nada quando `hasSecureStorage` é falso (`getSelectedStorageBackend()` só existe no Linux e só após `ready`). O módulo não pode chamar `safeStorage` na carga, para o teste importá-lo. Rode → PASS.
- [ ] **Step 6:** Implemente `gramjs-gateway.ts`:
  - `TelegramClient(new StringSession(session), apiId, apiHash, { connectionRetries: 5 })`; chama `onSession(client.session.save())` após login bem-sucedido.
  - Login: `client.sendCode({apiId, apiHash}, phone)` guarda `phoneCodeHash`; `signIn` faz `Api.auth.SignIn`; erro `SESSION_PASSWORD_NEEDED` → `'needs-password'`; `checkPassword` usa `client.signInWithPassword`.
  - `listChats`: `getDialogs`, só canais e grupos; `PeerRef` com `accessHash` do entity (o `StringSession` não guarda entidades entre reinícios — sempre reconstrua `Api.InputPeerChannel`/`InputPeerChat` a partir do `PeerRef`).
  - `iterHistory`: `client.iterMessages(inputPeer, { reverse: true })` embrulhado em `withFloodWait`; mapeia vídeo (`message.video` ou documento `video/*`, duração do `DocumentAttributeVideo`) e documento (`fileName` do `DocumentAttributeFilename`).
  - `openMedia`: busca a mensagem por id, monta `Api.InputDocumentFileLocation`; `fetchBlock(i)` = `client.iterDownload({ file: location, offset: bigInt(i * 1048576), requestSize: 1048576, limit: 1, dcId: doc.dcId, fileSize: doc.size })` primeiro item, dentro de `withFileRefRetry` cujo `refresh` busca a mensagem de novo e atualiza `location`.
- [ ] **Step 7:** Verificação manual (script temporário ou via app na Task 10): com credenciais reais, `listChats` retorna o canal “#10 Formação Engenheiro de Agentes de IA - Asimov”; `openMedia(...).fetchBlock(0)` devolve 1048576 bytes. Commit `feat: telegram gateway with gramjs`.

---

### Task 6: Serviço de importação

**Files:**
- Create: `src/main/import/import-service.ts`
- Test: `tests/main/import/import-service.test.ts`

**Interfaces:**
- Consumes: `TelegramGateway` (Task 5), `classify` (Task 3), `LibraryStore` (Task 4).
- Produces:
  ```ts
  export type ImportSummary = { draftId: string; title: string; strategy: string; modules: number; lessons: number; unassigned: number; materials: number }
  export class ImportService {
    constructor(gw: TelegramGateway, store: LibraryStore)
    analyze(chat: ChatSummary, onProgress: (fetched: number) => void): Promise<ImportSummary>
    save(draftId: string): string   // courseId
    discard(draftId: string): void
  }
  ```
- Rascunhos ficam em memória (`Map`); `save` chama `store.saveImportedCourse` com o maior `message_id` coletado.

- [ ] **Step 1:** Testes com gateway falso que emite `[textMsg(1,GUIDE_ASIMOV), video(10,CAP_F001), video(11,CAP_F058), documento #Doc001]`:
  - `analyze` → `{ strategy:'guide', modules:2… }` conforme a árvore (módulos `01`, `Cursos Adicionais`; o `02` do guia sem aulas **não** é contado como módulo com aulas — conte só módulos que têm aula na subárvore), `lessons: 2`, `materials: 1`; `onProgress` chamado com contagem crescente.
  - `save(draftId)` → curso aparece em `store.listCourses()`; `last_synced_message_id = 11`.
  - Canal sem vídeos → `analyze` rejeita com `Error('NO_VIDEOS')`.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente. **Step 4:** Rode → PASS. **Step 5:** Commit `feat: import service`.

> Nota: módulos sem nenhuma aula são descartados na hora de salvar (o guia pode citar aulas que não existem mais). Teste isso no mesmo arquivo.

---

### Task 7: Cache em blocos com LRU

**Files:**
- Create: `src/main/media/block-cache.ts`
- Test: `tests/main/media/block-cache.test.ts`

**Interfaces:**
- Consumes: `LibraryStore` (métodos de cache e `getSetting('cache.limitBytes')`), `MediaHandle` (Task 5).
- Produces:
  ```ts
  export const BLOCK = 1048576
  export class BlockCache {
    constructor(dir: string, store: LibraryStore)
    getBlock(lessonId: string, src: MediaHandle, index: number): Promise<Buffer>  // cache → senão baixa, grava, marca
    prefetch(lessonId: string, src: MediaHandle, fromIndex: number, count: number): void // fundo, sem bloquear
    setActive(lessonId: string | null): void   // aula tocando nunca é removida
    enforceLimit(): void
  }
  ```
- Arquivo esparso `<dir>/<lessonId>.bin` (`fs.open` `'a+'`/`'r+'`, escrita na posição `index*BLOCK`); `present` é um byte por bloco; `lastAccess = Date.now()` a cada leitura. Pedidos concorrentes do mesmo bloco compartilham a mesma `Promise`. `enforceLimit` remove entradas inteiras (arquivo + linha) da mais antiga para a mais nova até `soma(bytesCached) ≤ limite`, pulando a ativa. Último bloco tem `sizeBytes - index*BLOCK` bytes.

- [ ] **Step 1:** Testes (pasta temporária, store `:memory:`, `MediaHandle` falso de 2.5 MB que conta chamadas):
  - `getBlock(0)` duas vezes → `fetchBlock` chamado 1×; conteúdo igual ao da fonte.
  - `Promise.all([getBlock(1), getBlock(1), getBlock(1)])` → `fetchBlock(1)` chamado 1×.
  - Último bloco (índice 2) tem 524288 bytes.
  - Limite 2 MB, duas aulas com 2 blocos cada, a 1ª acessada antes → `enforceLimit` remove a 1ª; com `setActive(1ª)` remove a 2ª.
  - Reabrir `BlockCache` sobre a mesma pasta/store → bloco já baixado não chama `fetchBlock`.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente. **Step 4:** Rode → PASS. **Step 5:** Commit `feat: block cache with lru limit`.

---

### Task 8: Servidor de mídia local

**Files:**
- Create: `src/main/media/media-server.ts`
- Test: `tests/main/media/media-server.test.ts`

**Interfaces:**
- Consumes: `BlockCache` (Task 7), `MediaHandle`.
- Produces:
  ```ts
  export class MediaServer {
    constructor(cache: BlockCache, resolve: (lessonId: string) => Promise<MediaHandle>)
    start(): Promise<void>               // 127.0.0.1, porta 0 (aleatória)
    urlFor(lessonId: string): string     // http://127.0.0.1:<porta>/v/<lessonId>?t=<token>
    stop(): Promise<void>
  }
  ```
- Token aleatório (32 bytes hex) por execução; token errado → 403. `Range: bytes=a-b` / `bytes=a-` → 206 com `Content-Range: bytes a-e/size`, `Accept-Ranges: bytes`, `Content-Type` = mime; para `bytes=a-` sem fim, responde no máximo até o fim do bloco seguinte ao de `a` (≤ 2 MB), o player pede o resto. Sem `Range` → 200 com o arquivo todo em stream. Range inválido → 416. Após servir, `cache.prefetch(lessonId, src, últimoBloco+1, 4)`. `resolve` é memoizado por `lessonId`.

- [ ] **Step 1:** Testes (fonte falsa de 2.5 MB com bytes `i % 251`, `fetch` nativo do Node):
  - `bytes=0-99` → 206, 100 bytes corretos, `Content-Range: bytes 0-99/2621440`.
  - `bytes=2621000-` → 206, 440 bytes, `Content-Range: bytes 2621000-2621439/2621440`.
  - Range cruzando blocos `bytes=1048000-1049000` → 1001 bytes corretos.
  - `bytes=0-` → resposta ≤ 2097152 bytes e `Content-Range` coerente.
  - Token errado → 403; `bytes=9999999-` → 416.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente. **Step 4:** Rode → PASS. **Step 5:** Commit `feat: local media server with range support`.

---

### Task 9: IPC, preload e montagem do main

**Files:**
- Create: `src/shared/api.ts`, `src/main/ipc.ts`
- Modify: `src/main/index.ts`, `src/preload/index.ts`

**Interfaces:**
- Consumes: tudo das Tasks 4–8.
- Produces (`window.api: AppApi`):
  ```ts
  export type AuthStatus = 'needs-credentials' | 'needs-login' | 'ready'
  export interface AppApi {
    auth: { status(): Promise<AuthStatus>; setCredentials(apiId: number, apiHash: string): Promise<void>;
            sendCode(phone: string): Promise<void>; signIn(code: string): Promise<'ok' | 'needs-password'>; checkPassword(pw: string): Promise<void> }
    chats: { list(): Promise<ChatSummary[]> }
    import: { analyze(chat: ChatSummary): Promise<ImportSummary>; save(draftId: string): Promise<string>; discard(draftId: string): Promise<void>;
              onProgress(cb: (fetched: number) => void): () => void }
    library: { list(): Promise<CourseCard[]>; course(id: string): Promise<CourseTree> }
    player: { open(lessonId: string): Promise<LessonPlayback & { url: string }>; saveProgress(lessonId: string, positionSec: number, durationSec: number): Promise<{ completed: boolean }>;
              setCompleted(lessonId: string, completed: boolean): Promise<void>; setSpeed(courseId: string, speed: number): Promise<void>;
              openExternally(lessonId: string): Promise<void> }
  }
  ```
- O `resolve` passado ao `MediaServer` monta o `MediaHandle` com `sizeBytes`/`mimeType` vindos do banco (`getLessonPlayback`) e um `fetchBlock` que só chama `gw.openMedia` (memoizado) quando um bloco realmente falta no cache. Assim, trechos já em cache tocam sem internet.
- `player.open` chama `cache.setActive(lessonId)` e `enforceLimit()`. `openExternally` baixa todos os blocos via `BlockCache` para `os.tmpdir()/<título>.<ext>` e `shell.openPath`. Erros viram `Error` com `message` = código (`NO_VIDEOS`, `PHONE_CODE_INVALID`, `PASSWORD_HASH_INVALID`, `AUTH_KEY_UNREGISTERED`, `NO_SECRET_STORE`…) para a UI traduzir.
- No `index.ts`: cria `LibraryStore(paths.db())`, define `cache.limitBytes = 5368709120` se ausente, `BlockCache(paths.cacheDir())`, `MediaServer` iniciado antes da janela; gateway criado a partir de `secrets.load()` (ou após `setCredentials`).

- [ ] **Step 1:** Implemente `api.ts`, `ipc.ts` (`ipcMain.handle` por método; progresso via `webContents.send('import:progress', n)`), preload com `contextBridge.exposeInMainWorld('api', …)`.
- [ ] **Step 2:** `npm run typecheck` → sem erros; `npm test` → PASS. Commit `feat: wire ipc and main services`.

---

### Task 10: Telas de configuração e login

**Files:**
- Create: `src/renderer/src/App.tsx` (substitui o do template), `src/renderer/src/screens/Setup.tsx`, `src/renderer/src/screens/Login.tsx`

**Interfaces:**
- Consumes: `window.api.auth`.
- `App` decide a tela por `auth.status()`: `needs-credentials` → Setup; `needs-login` → Login; `ready` → Library (Task 12).

- [ ] **Step 1:** Setup: campos `api_id` (número) e `api_hash`, link de texto explicando “crie em my.telegram.org › API development tools”, botão Salvar → `setCredentials`.
- [ ] **Step 2:** Login: telefone (formato internacional) → `sendCode`; código → `signIn`; se `'needs-password'`, campo de senha 2FA → `checkPassword`. Erros traduzidos: código inválido, senha incorreta, número inválido, e `NO_SECRET_STORE` (“Cofre de senhas do sistema indisponível. Desbloqueie o chaveiro e tente de novo; a sessão não foi salva.”); botão para tentar de novo.
- [ ] **Step 3:** Verificação manual: `npm run dev`, preencher com suas credenciais reais → chega na biblioteca vazia; fechar e reabrir o app → vai direto para a biblioteca. Commit `feat: setup and login screens`.

---

### Task 11: Escolher chat e prévia da importação

**Files:**
- Create: `src/renderer/src/screens/ChatPicker.tsx`, `src/renderer/src/screens/ImportPreview.tsx`

**Interfaces:**
- Consumes: `window.api.chats`, `window.api.import`.

- [ ] **Step 1:** ChatPicker: lista com busca por nome; ao escolher → `import.analyze` com barra “N mensagens lidas” via `onProgress`; aviso de espera quando o progresso parar por flood wait é aceitável como “aguardando o Telegram…”.
- [ ] **Step 2:** ImportPreview: resumo “`X` módulos · `Y` aulas · `Z` sem módulo · `W` materiais”, origem (`guia` / `legendas` / `ordem cronológica`), botões “Importar” (`save` → abre o curso) e “Cancelar” (`discard`). Erro `NO_VIDEOS` → “Nenhum vídeo encontrado neste chat” com voltar à lista.
- [ ] **Step 3:** Verificação manual com os canais reais “#10 Formação Engenheiro de Agentes de IA - Asimov” e “#10 Full Cycle 4.0 Juniors”: estratégia `guia`, nº de aulas coerente com o último `#F` do guia. Commit `feat: chat picker and import preview`.

---

### Task 12: Biblioteca e página do curso

**Files:**
- Create: `src/renderer/src/screens/Library.tsx`, `src/renderer/src/screens/Course.tsx`

**Interfaces:**
- Consumes: `window.api.library`, `window.api.player.setCompleted`.

- [ ] **Step 1:** Library: cards com título, barra `completed/total` e botão “Continuar” (abre o player em `resume.lessonId`); botão “Importar curso” → ChatPicker.
- [ ] **Step 2:** Course: módulos com barra própria “`completed`/`total`”; seções recolhíveis (sem barra) em qualquer profundidade; aulas com estado (não vista / % assistido / concluída ✓) e alternância manual de concluída; grupo “Sem módulo” quando `unassigned` não está vazio.
- [ ] **Step 3:** Verificação manual: a árvore do curso Asimov bate com o guia do canal. Commit `feat: library and course screens`.

---

### Task 13: Player

**Files:**
- Create: `src/renderer/src/screens/Player.tsx`, `src/renderer/src/lib/keys.ts`, `src/renderer/src/lib/progress-saver.ts`
- Test: `tests/renderer/keys.test.ts`, `tests/renderer/progress-saver.test.ts`

**Interfaces:**
- Consumes: `window.api.player`.
- Produces: `keyToAction(key: string): 'toggle' | 'back10' | 'fwd10' | 'next' | 'fullscreen' | null` (`' '`→toggle, `ArrowLeft`→back10, `ArrowRight`→fwd10, `n`/`N`→next, `f`/`F`→fullscreen); `class ProgressSaver { constructor(save: (pos: number, dur: number) => void, intervalMs = 5000, now = Date.now); tick(pos: number, dur: number): void /* salva se passaram ≥ intervalMs */; flush(pos: number, dur: number): void /* salva sempre */ }`.

- [ ] **Step 1:** Testes: `keyToAction` para cada tecla acima e `'x'` → null; `ProgressSaver` com relógio falso: `tick` em t=0 salva, t=3000 não, t=5000 salva; `flush` salva sempre.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente. **Step 4:** Rode → PASS.
- [ ] **Step 5:** Player: `<video src={url}>` começando em `startAtSec` (definir `currentTime` no `loadedmetadata`), `playbackRate = speed`; seletor de velocidade (0.5–2) → `setSpeed`; atalhos via `keyToAction` (ignorar quando o foco está num campo de texto); `timeupdate` → `saver.tick`; `pause`/`ended`/`beforeunload` → `saver.flush`; marca ✓ quando `saveProgress` retornar `completed`; no `ended`, sobreposição “Próxima aula em 5…” com Cancelar, depois abre `nextLessonId`; botão voltar ao curso.
- [ ] **Step 6:** Erro do `<video>` (`MEDIA_ERR_SRC_NOT_SUPPORTED`/decode) → mensagem “Este vídeo não pode ser reproduzido aqui” + botão “Baixar e abrir no player do sistema” → `openExternally`.
- [ ] **Step 7:** Verificação manual com aula real do Asimov: começa a tocar em < 3 s; pular para o meio responde; voltar 10 s em trecho já visto é instantâneo; fechar no meio e reabrir → retoma no mesmo segundo pelo “Continuar”; passar de 90 % → ✓ e módulo atualiza a contagem. Commit `feat: player with resume, speed, shortcuts and autoplay`.

---

### Task 14: Pacote Linux e verificação ponta a ponta

**Files:**
- Modify: `electron-builder.yml` (do template)

- [ ] **Step 1:** Configure alvo Linux `deb`, `appId` `local.course-platform`, `productName` “Cursos do Telegram”, `linux.executableName` `course-platform`, `linux.category` `Education`, `linux.maintainer` `Cursos do Telegram <noreply@localhost>` (nenhum e-mail pessoal); sem auto-update, sem assinatura. Não configure o alvo Windows agora.
- [ ] **Step 2:** `npm run build && npm run dist` → `.deb` gerado em `dist/`. Peça ao autor para instalar (`sudo apt install ./dist/<arquivo>.deb`) e abra pelo menu de aplicativos: setup/login funcionam a partir do instalado (`node:sqlite` e GramJS presentes no pacote).
- [ ] **Step 3:** Roteiro manual com os cursos reais: importar Asimov e Full Cycle (guia em 2 mensagens) e um 3º curso; conferir estrutura; assistir 2 aulas seguidas com avanço automático; fechar e retomar; desligar a internet e tocar trecho já em cache. Anote problemas encontrados como itens do Plano 2/3.
- [ ] **Step 4:** Commit `build: linux deb package`.
