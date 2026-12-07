# Materiais — Plano de implementação

> **Para quem executa:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Passos usam checkbox (`- [ ]`).

**Meta:** baixar pacotes de materiais do curso quando o usuário pedir, extrair zips, ligar cada arquivo à aula, seção, módulo ou curso por regra automática (corrigível à mão) e mostrar isso na tela Materiais e num painel dentro do Player.

**Arquitetura:** módulo novo `src/main/modules/materials` (dono de `material_files` e `material_packages`, migração v6). Lógica pura e testável sem Telegram (`packages.ts`, `link-rules.ts`, `zip-extract.ts`) sob uma classe `Materials` que orquestra download, extração e ligação. O IPC expõe `materials:*` só com ids; o main resolve caminhos e confere que ficam dentro da pasta do pacote.

**Stack:** Electron + React 19, `node:sqlite`, vitest, `fflate` (leitura de zip em fluxo; `zipSync` só nos testes).

**Spec:** `docs/superpowers/specs/2026-12-07-materiais-design.md`

**Branch:** `feat/materiais`, a partir da `develop`.

## Restrições globais

- Textos de UI em português, no estilo das telas atuais (artifact `Materiais.dc.html`). Código e comentários seguem o idioma do arquivo.
- Tipos do IPC em `src/shared/api.ts` e `src/shared/types.ts`; o preload só repassa (`invoke`). Só códigos de `src/shared/errors.ts` cruzam o IPC. Caminho de disco nunca cruza o IPC.
- Migrações: só acrescentar ao fim de `MIGRATIONS`. Sem FK entre módulos.
- Fronteiras: `materials` pode importar `telegram`, `catalog` e `course-structure` (só `normalizeTitle`, `splitNumber`, `sameNumber`). A tabela `materials` continua do `catalog`.
- Dependência nova só `fflate`, em `dependencies`. Sem binário nativo.
- Download só quando o usuário pede; um pacote por vez, em fila; a fila não segura a reprodução de vídeo.
- Acessibilidade e visual: alvos de 44 px, foco visível, `role="status"` nas mensagens de estado, como nas telas existentes.
- Sem coautoria do Claude nem rodapé "Generated with Claude Code" em commits.
- Verificação a cada tarefa: `npm test`, `npm run typecheck`, `npm run lint`.

## Foco de revisão

- Zip com entrada `../x`, `/etc/x`, `C:\x` ou `a\..\..\x` não escreve fora da pasta do pacote; a extração falha e nada fica no disco (Task 5).
- Zip que descompacta além do teto de entradas ou de bytes é recusado no meio, e a pasta parcial é removida (Task 5).
- Duas aulas com o mesmo número, ou arquivo com número que nenhuma aula tem, não ligam à aula errada: caem na regra da pasta ou no curso (Task 4).
- Uma nova extração do mesmo pacote mantém as ligações feitas à mão (Task 6).
- Uma parte que falha no download deixa o pacote em `failed`, sem pasta nem temporário, e baixar de novo funciona (Task 7).
- `materials:open` com um id que não existe, ou cujo caminho resolvido sai da pasta do pacote, é recusado (Task 7).
- Alvo da ligação apagado ou movido em Organizar curso: o arquivo aparece ligado ao curso, não some (Task 6).
- Nomes com acento, `04.02` contra `4.2` e `.ZIP` em maiúsculas ligam e agrupam como os minúsculos (Tasks 3 e 4).

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/main/modules/materials/packages.ts` (novo) | `groupPackages`: partes viram pacotes |
| `src/main/modules/materials/link-rules.ts` (novo) | `linkFile`: regra automática de ligação |
| `src/main/modules/materials/zip-extract.ts` (novo) | `extractZip`: extração segura em fluxo |
| `src/main/modules/materials/material-files.ts` (novo) | `MaterialFiles`: tabelas `material_files` e `material_packages` |
| `src/main/modules/materials/materials.ts` (novo) | `Materials`: download, extração, ligação, consultas |
| `src/main/modules/materials/index.ts` (novo) | porta pública do módulo |
| `src/main/modules/catalog/catalog-repository.ts` | leituras novas: materiais, peer do curso, caminho da aula |
| `src/main/modules/course-structure/normalize.ts`, `index.ts` | `sameNumber` e exports de normalização |
| `src/shared/types.ts`, `api.ts`, `errors.ts` | tipos, namespace `materials`, códigos |
| `src/renderer/src/materials/link-targets.ts` (novo) | alvos do "Ligar a…", puro |
| `src/renderer/src/screens/Materials.tsx` (novo) | tela Materiais do curso |
| `src/renderer/src/materials/LessonMaterials.tsx` (novo) | painel de materiais no Player |
| `src/renderer/src/styles/materials.css` (novo) | estilos |

---

### Task 1: Base — dependência, migração v6, fronteiras e design commitado

**Files:**
- Modify: `package.json`, `src/main/platform/db/migrations.ts`, `tests/architecture/boundaries.test.ts`, `tests/architecture/tables.test.ts`, `tests/main/platform/db/database.test.ts`, `docs/superpowers/plans/2026-12-05-monolito-modular-roadmap.md`
- Commit também: `docs/superpowers/specs/2026-12-07-materiais-design.md`, este plano

**Interfaces:**
- Produces: tabelas `material_packages(course_id TEXT, name TEXT, dir TEXT NOT NULL, extracted_at INTEGER NOT NULL, PRIMARY KEY (course_id, name))` e `material_files(id TEXT PRIMARY KEY, course_id TEXT NOT NULL, package_name TEXT NOT NULL, rel_path TEXT NOT NULL, link_kind TEXT NOT NULL, link_id TEXT NOT NULL, linked_by TEXT NOT NULL, UNIQUE (course_id, package_name, rel_path))`, ambas do módulo `materials`; `link_kind` é `lesson|node|course`, `linked_by` é `rule|manual`.

- [ ] **Step 1: Criar a branch** `feat/materiais` a partir da `develop` atualizada.
- [ ] **Step 2: Teste que falha.** Em `tests/architecture/tables.test.ts`, `TABLE_OWNERS` ganha `material_packages` e `material_files` (`'module:materials'`); em `boundaries.test.ts`, `ALLOWED_MODULE_DEPS` ganha `materials: ['telegram', 'catalog', 'course-structure']`; em `database.test.ts`, `user_version` passa a 6. Rodar `npx vitest run tests/architecture tests/main/platform` e ver falhar (módulo/versão ausentes).
- [ ] **Step 3: Migração v6** ao fim de `MIGRATIONS` com as duas tabelas acima e `CREATE INDEX material_files_by_link ON material_files (course_id, link_kind, link_id)`. `unitOf` precisa reconhecer `module:materials`: confira `tests/architecture/import-graph.ts` e ajuste só se o nome do módulo vier de uma lista fixa.
- [ ] **Step 4: Instalar `fflate`** (`npm install fflate`), fixando o que o npm resolver; conferir em `package.json` que está em `dependencies`.
- [ ] **Step 5: Roadmap.** Na tabela de regras de dependência do roadmap, acrescentar a linha `materials | telegram, catalog, course-structure`.
- [ ] **Step 6: Verificar** `npm test`, `npm run typecheck`, `npm run lint` passam.
- [ ] **Step 7: Commit** `feat: base do módulo de materiais (migração v6, fronteiras, design e plano)`.

---

### Task 2: Leituras do catálogo e exports de course-structure

**Files:**
- Modify: `src/main/modules/catalog/catalog-repository.ts`, `src/main/modules/catalog/types.ts`, `src/main/modules/catalog/index.ts`, `src/main/modules/course-structure/normalize.ts`, `src/main/modules/course-structure/index.ts`
- Test: `tests/main/modules/catalog/catalog-repository.test.ts`, `tests/main/modules/course-structure/normalize.test.ts` (criar se não existir; senão acrescentar ao teste que cobre `normalize.ts`)

**Interfaces:**
- Produces (catálogo): `type CatalogMaterial = { id: string; messageId: number; fileName: string; sizeBytes: number }`; `CatalogRepository.listMaterials(courseId: string): CatalogMaterial[]` (ordem de `message_id`); `CatalogRepository.getCoursePeer(courseId: string): CoursePeer` (lança `course not found: <id>`); `CatalogRepository.lessonPath(lessonId: string): { courseId: string; nodeIds: string[] }`, com `nodeIds` do nó mais fundo até o módulo (vazio para aula sem módulo; lança `lesson not found: <id>`).
- Produces (course-structure): `sameNumber(a: string, b: string): boolean`, igualdade de números pontuados sem zeros à esquerda (`"04.02"` = `"4.2"`), reaproveitando `integerParts`; `index.ts` exporta `normalizeTitle`, `splitNumber`, `sameNode`, `sameNumber`.

- [ ] **Step 1: Testes que falham.** `sameNumber('04.02', '4.2')` é `true`, `sameNumber('4.2', '4.20')` é `false`, `sameNumber('1', '1.0')` é `false`. No catálogo: `listMaterials` devolve as linhas gravadas por `saveImportedCourse` em ordem de mensagem; `getCoursePeer` devolve o peer salvo; `lessonPath` de uma aula numa seção dentro de um módulo devolve `[idDaSeção, idDoMódulo]`, e de uma aula sem módulo devolve `[]`.
- [ ] **Step 2: Rodar** os testes e ver falhar.
- [ ] **Step 3: Implementar** as quatro funções nas assinaturas acima. `lessonPath` sobe por `nodes.parent_id` a partir de `lessons.node_id`.
- [ ] **Step 4: Rodar** `npm test` e ver passar.
- [ ] **Step 5: Commit** `feat: leituras de materiais no catálogo e sameNumber`.

---

### Task 3: Pacotes a partir das partes

**Files:**
- Create: `src/main/modules/materials/packages.ts`
- Test: `tests/main/modules/materials/packages.test.ts`

**Interfaces:**
- Consumes: `CatalogMaterial` (Task 2).
- Produces: `type PackageKind = 'zip' | 'archive' | 'file'`; `type MaterialPackage = { id: string; name: string; kind: PackageKind; sizeBytes: number; parts: CatalogMaterial[] }`; `groupPackages(rows: CatalogMaterial[]): MaterialPackage[]`. O `id` é o `id` da primeira parte.

- [ ] **Step 1: Testes que falham** (`groupPackages`):
  - `a.zip.001`, `a.zip.002` e `a.zip.003` viram um pacote `name: 'a.zip'`, `kind: 'zip'`, `sizeBytes` somado, partes em ordem numérica mesmo se chegarem embaralhadas.
  - `x.rar.001`/`x.rar.002` e `y.7z` são `kind: 'archive'`; `guia.pdf` é `kind: 'file'` com uma parte.
  - Extensão em maiúsculas (`A.ZIP.001`) agrupa e é `zip`; o `name` mantém o texto original.
  - Sufixo `.001` de um arquivo sem extensão conhecida (`dados.001`) vira pacote `file` chamado `dados`.
  - Duas partes `.002` do mesmo nome (duplicata) ficam as duas, na ordem de `messageId`.
  - A ordem dos pacotes é a da primeira parte de cada um.
- [ ] **Step 2: Rodar** e ver falhar.
- [ ] **Step 3: Implementar** `groupPackages` em `packages.ts` (o sufixo de parte é `/\.(\d{3})$/`).
- [ ] **Step 4: Rodar** e ver passar.
- [ ] **Step 5: Commit** `feat: agrupa partes de materiais em pacotes`.

---

### Task 4: Regra de ligação

**Files:**
- Create: `src/main/modules/materials/link-rules.ts`
- Test: `tests/main/modules/materials/link-rules.test.ts`

**Interfaces:**
- Consumes: `CourseStructure`, `StructureNode`, `StructureLesson` (catálogo); `normalizeTitle`, `splitNumber`, `sameNode`, `sameNumber` (course-structure).
- Produces: `type LinkTarget = { kind: 'lesson' | 'node' | 'course'; id: string }`; `linkFile(relPath: string, structure: CourseStructure): LinkTarget`. `relPath` usa `/`.

Regras, nesta ordem (função pura, sem disco):
1. Escopo: a pasta mais funda do caminho (sem o nome do arquivo) que casa com algum módulo ou seção (`sameNode` sobre `splitNumber(pasta)` contra `{ number, title }` do nó) define o nó de escopo; sem pasta que case, o escopo é o curso inteiro. O número do nome do arquivo vem de `splitNumber(nome sem extensão).number`; se ele casa por `sameNumber` com exatamente uma aula do escopo (aulas do nó e de todos os descendentes), liga à aula.
2. Senão, a pasta mais funda que casa com um nó liga ao nó.
3. Senão, liga ao curso (`{ kind: 'course', id: structure.id }`).

- [ ] **Step 1: Testes que falham** (estrutura montada à mão com módulo `02 - Ferramentas`, seção `03 - MCPs na prática` com aulas `4.1` e `4.2`, e a aula `1.1` num módulo `01 - Comece por aqui`):
  - `'4.2 - MCPs.pdf'` liga à aula `4.2`.
  - `'Ferramentas/MCPs na prática/4.2 - MCPs.pdf'` liga à aula `4.2` (escopo da seção).
  - `'04.02 - MCPs.pdf'` liga à aula `4.2` (zeros à esquerda).
  - `'3.2 Part1.png'`, sem aula `3.2`, cai no curso.
  - Duas aulas com número `5.1` em módulos diferentes: `'5.1 - x.pdf'` não liga a nenhuma e cai no curso; já `'Módulo A/5.1 - x.pdf'`, com a pasta casando com o módulo A, liga à aula de A.
  - `'03 - MCPs na prática/exercicios.zip'`, sem número de aula, liga à seção (nó), e o mesmo em outra caixa e sem acento (`'03 - mcps na pratica/…'`).
  - `'qualquer/coisa.pdf'` e `'Aula 1.pdf'` caem no curso.
  - Pasta `Cursos Adicionais` que não casa com nada não impede a regra 1 de funcionar com `'Cursos Adicionais/4.2 - x.pdf'`.
- [ ] **Step 2: Rodar** e ver falhar.
- [ ] **Step 3: Implementar** `linkFile` em `link-rules.ts`.
- [ ] **Step 4: Rodar** e ver passar.
- [ ] **Step 5: Commit** `feat: regra de ligação de material a aula, seção e curso`.

---

### Task 5: Extração segura de zip

**Files:**
- Create: `src/main/modules/materials/zip-extract.ts`
- Test: `tests/main/modules/materials/zip-extract.test.ts`

**Interfaces:**
- Produces: `type ExtractLimits = { maxEntries: number; maxBytes: number }`; `const DEFAULT_LIMITS: ExtractLimits = { maxEntries: 50_000, maxBytes: 20 * 1024 ** 3 }`; `extractZip(zipPath: string, destDir: string, limits?: ExtractLimits): Promise<string[]>`, que devolve os caminhos relativos (com `/`) dos arquivos escritos, em ordem alfabética.

Contrato: lê o zip em fluxo (`fflate` `Unzip` + `UnzipInflate`, alimentado por `createReadStream`); cria `destDir`; recusa entrada cujo caminho normalizado tenha `..`, comece por `/` ou por letra de unidade (`C:`), ou use `\` como separador de raiz (rejeita com `Error('UNSAFE_ENTRY')`); não extrai diretórios vazios nem lixo (`__pycache__/`, `*.pyc`, `.DS_Store`, `Thumbs.db`, `__MACOSX/`); zip dentro do zip é gravado como arquivo; excedendo `limits`, rejeita com `Error('ARCHIVE_TOO_LARGE')`; em qualquer erro remove `destDir` por inteiro e rejeita (zip corrompido: `Error('BAD_ARCHIVE')`).

- [ ] **Step 1: Testes que falham**, com zips montados por `zipSync` do `fflate` em pasta temporária:
  - extrai `a/b.txt` e `c.pdf` com o conteúdo certo e devolve `['a/b.txt', 'c.pdf']`.
  - `'../fora.txt'`, `'/abs.txt'`, `'C:/x.txt'` e `'a/../../x.txt'` rejeitam com `UNSAFE_ENTRY`, e `destDir` não existe depois, nem o arquivo fora dele.
  - lixo (`__pycache__/m.pyc`, `.DS_Store`, `Thumbs.db`, `__MACOSX/._x`) não aparece na saída nem no disco.
  - um `.zip` dentro do zip sai como arquivo e não é extraído.
  - `maxEntries: 2` com três arquivos rejeita com `ARCHIVE_TOO_LARGE` e remove `destDir`.
  - `maxBytes` pequeno com um arquivo grande descompactado (bytes repetidos, que comprimem bem) rejeita com `ARCHIVE_TOO_LARGE`.
  - arquivo que não é zip rejeita com `BAD_ARCHIVE` e remove `destDir`.
- [ ] **Step 2: Rodar** e ver falhar.
- [ ] **Step 3: Implementar** `extractZip`; a contagem de bytes é a dos descompactados, conferida chunk a chunk; escrever com `createWriteStream` e esperar o fim de cada arquivo antes de seguir.
- [ ] **Step 4: Rodar** e ver passar.
- [ ] **Step 5: Commit** `feat: extração segura de zip em fluxo`.

---

### Task 6: Repositório de arquivos e pacotes

**Files:**
- Create: `src/main/modules/materials/material-files.ts`
- Test: `tests/main/modules/materials/material-files.test.ts`

**Interfaces:**
- Consumes: `Db`; `LinkTarget` (Task 4); `CourseStructure` (catálogo).
- Produces:
  - `type StoredFile = { id: string; courseId: string; packageName: string; relPath: string; link: LinkTarget; linkedBy: 'rule' | 'manual' }`
  - `class MaterialFiles { constructor(db: Db) }` com:
    - `markReady(courseId: string, name: string, dir: string): void`
    - `readyDir(courseId: string, name: string): string | null`
    - `replaceFiles(courseId: string, packageName: string, files: { relPath: string; link: LinkTarget }[]): void` — numa transação, refaz as linhas `rule` e mantém as `manual` pelo `relPath`; um `relPath` que já tinha `manual` mantém a ligação manual e não é duplicado.
    - `listByCourse(courseId: string): StoredFile[]`
    - `get(fileId: string): StoredFile | null`
    - `setManualLink(fileId: string, target: LinkTarget): void`
    - `forTargets(courseId: string, targets: LinkTarget[]): StoredFile[]`
  - `effectiveLink(file: StoredFile, structure: CourseStructure): LinkTarget` (função exportada): devolve a ligação do arquivo, ou `{ kind: 'course', id: structure.id }` se a aula ou o nó alvo não existe mais na estrutura.

- [ ] **Step 1: Testes que falham:** `replaceFiles` grava e `listByCourse` lê; refazer o mesmo pacote com um arquivo a menos e outro a mais mantém as ligações `manual` e troca as `rule`; `setManualLink` marca `linkedBy: 'manual'`; `readyDir` é `null` antes de `markReady`; `effectiveLink` com alvo de aula que não está mais na estrutura devolve o curso, e com alvo existente devolve o próprio; `forTargets` filtra pelo par kind/id.
- [ ] **Step 2: Rodar** e ver falhar.
- [ ] **Step 3: Implementar** `MaterialFiles` e `effectiveLink`.
- [ ] **Step 4: Rodar** e ver passar.
- [ ] **Step 5: Commit** `feat: repositório de arquivos e pacotes de materiais`.

---

### Task 7: Serviço `Materials`

**Files:**
- Create: `src/main/modules/materials/materials.ts`, `src/main/modules/materials/index.ts`
- Modify: `src/shared/types.ts`, `src/shared/errors.ts`, `src/renderer/src/errors/messages.ts`
- Test: `tests/main/modules/materials/materials.test.ts`, `tests/renderer/messages.test.ts`

**Interfaces:**
- Consumes: `CatalogRepository.listMaterials|getCoursePeer|getCourseStructure|lessonPath|getLesson` (Task 2), `groupPackages` (Task 3), `linkFile` (Task 4), `extractZip` (Task 5), `MaterialFiles`/`effectiveLink` (Task 6), `TelegramGateway.openMedia`.
- Produces (em `src/shared/types.ts`):
  - `type MaterialPackageView = { id: string; name: string; kind: 'zip' | 'archive' | 'file'; parts: number; sizeBytes: number; state: 'pending' | 'downloading' | 'ready' | 'failed' }`
  - `type MaterialFileView = { id: string; name: string; relPath: string; packageName: string; link: { kind: 'lesson' | 'node' | 'course'; id: string; label: string }; linkedBy: 'rule' | 'manual' }`
  - `type CourseMaterials = { packages: MaterialPackageView[]; files: MaterialFileView[] }`
  - `type LessonMaterialGroup = { scope: 'lesson' | 'section' | 'module' | 'course'; label: string; files: MaterialFileView[] }`
- Produces (módulo):
  - `type MaterialsDeps = { db: Db; catalog: Pick<CatalogRepository, 'listMaterials' | 'getCoursePeer' | 'getCourseStructure' | 'lessonPath' | 'getLesson'>; gateway: Pick<TelegramGateway, 'openMedia'>; rootDir: string; tmpDir: string }`
  - `class Materials { constructor(deps: MaterialsDeps) }` com `list(courseId: string): CourseMaterials`; `download(packageId: string): void` (enfileira e volta; um por vez); `forLesson(lessonId: string): LessonMaterialGroup[]` (ordem: aula, seção, módulo, curso; grupos vazios omitidos); `link(fileId: string, target: { kind: 'lesson' | 'node' | 'course'; id: string }): void`; `resolve(fileId: string, what: 'file' | 'folder'): string` (caminho absoluto); `stop(): void`.
  - `MaterialsDeps`/`Materials` exportados em `index.ts`.
- Produces (códigos): `MATERIAL_NOT_FOUND: 'none'`, `EXTRACT_FAILED: 'retry'` em `ERROR_ACTIONS`; mensagens: "Este material não está mais no curso." e "Não deu para extrair o pacote. Baixe de novo." (conferidas pelo teste de `messages` que já exige um texto por código).

Contrato de `download`:
- Pasta final `rootDir/<courseId>/<pacote sem sufixo de parte, sanitizado para um nome seguro de pasta>/`; o temporário fica em `tmpDir` e some ao fim, com sucesso ou falha.
- Baixa as partes em ordem por `openMedia(peer, messageId)` e blocos de 1 MiB (constante local `BLOCK = 1048576`), escrevendo no temporário na posição certa.
- `zip`: extrai com `extractZip`, liga cada arquivo com `linkFile` sobre `getCourseStructure(courseId)`, grava com `replaceFiles` e `markReady`. `archive` e `file`: move o temporário para `<pasta>/<nome do pacote>`, grava uma linha com a ligação por `linkFile` do nome e `markReady`.
- Falha em qualquer parte: estado `failed`, sem pasta final nem temporário; `download` de novo tenta do zero. Pacote `ready` ou já na fila não é baixado de novo. Id de pacote desconhecido lança `MATERIAL_NOT_FOUND`.
- `resolve` lança `MATERIAL_NOT_FOUND` para id desconhecido e também se o caminho resolvido (`path.resolve`) não ficar dentro da pasta do pacote; `'folder'` devolve a pasta que contém o arquivo.
- `label` da ligação: `Aula <número> · <título>`, o título do nó (com número, se houver) ou `Materiais do curso`.

- [ ] **Step 1: Testes que falham**, com um gateway falso cujo `openMedia` serve bytes de zips montados por `zipSync` e catálogo real em banco `:memory:`:
  - `list` antes de baixar mostra o pacote `pending` e nenhum arquivo; `download` leva a `ready` (vi.waitFor) e `list` mostra os arquivos com a ligação por regra e `label` certo.
  - pacote em três partes `.001/.002/.003` (zip cortado em três) extrai igual a um zip inteiro.
  - parte que lança no meio: estado `failed`, `rootDir` e `tmpDir` sem sobras; `download` outra vez, agora com sucesso, chega a `ready`.
  - `.rar` e `.pdf` não são extraídos: viram um arquivo na pasta do pacote, ligado pela regra.
  - `forLesson` devolve os grupos na ordem aula, seção, módulo, curso, só os que têm arquivos; aula sem módulo só tem aula e curso.
  - `link` muda a ligação para `manual`, e baixar o pacote de novo (apagando antes o estado `ready` pelo banco) mantém a ligação manual.
  - `resolve` de arquivo existente é um caminho dentro de `rootDir`; id desconhecido lança `MATERIAL_NOT_FOUND`; uma linha adulterada com `rel_path = '../../x'` também lança.
  - pacote cujo alvo de ligação foi apagado em Organizar curso aparece ligado ao curso em `list` e `forLesson`.
  - dois `download` seguidos de pacotes diferentes rodam em fila (o segundo só começa quando o primeiro termina).
- [ ] **Step 2: Rodar** e ver falhar.
- [ ] **Step 3: Implementar** `Materials` em `materials.ts`; a fila é uma cadeia de promessas como a de `Playback.enqueue`; `stop()` impede novos trabalhos e deixa o que está rodando terminar sem tocar o banco depois de fechado.
- [ ] **Step 4: Rodar** `npm test` e ver passar.
- [ ] **Step 5: Commit** `feat: serviço de materiais (download, extração, ligação)`.

---

### Task 8: IPC, preload e raiz de composição

**Files:**
- Modify: `src/shared/api.ts`, `src/preload/index.ts`, `src/main/ipc.ts`, `src/main/index.ts`, `src/main/platform/paths.ts`
- Test: `tests/main/ipc.test.ts`

**Interfaces:**
- Consumes: `Materials` (Task 7).
- Produces (em `AppApi`):
  - `materials.list(courseId: string): Promise<CourseMaterials>`
  - `materials.download(packageId: string): Promise<void>`
  - `materials.forLesson(lessonId: string): Promise<LessonMaterialGroup[]>`
  - `materials.link(fileId: string, kind: 'lesson' | 'node' | 'course', id: string): Promise<void>`
  - `materials.open(fileId: string): Promise<void>` e `materials.openFolder(fileId: string): Promise<void>`
  - Canais: `materials:list`, `materials:download`, `materials:forLesson`, `materials:link`, `materials:open`, `materials:openFolder`.
  - `paths.materialsDir(): string` (`<userData>/materials`).

- [ ] **Step 1: Testes que falham** em `ipc.test.ts`: a lista de canais registrados inclui os seis; cada canal chama o método certo de `materials` com os argumentos na ordem; `materials:open` chama `shell.openPath(materials.resolve(id, 'file'))` e `openFolder` usa `'folder'`; se `openPath` devolve texto de erro, rejeita com `OPEN_FAILED`; `MATERIAL_NOT_FOUND` do serviço atravessa o IPC.
- [ ] **Step 2: Rodar** e ver falhar.
- [ ] **Step 3: Implementar** o namespace em `api.ts`, o `invoke` em `preload/index.ts`, os `handle` em `ipc.ts` (o `Services` ganha `materials: Materials`), a criação em `main/index.ts` (`new Materials({ db, catalog, gateway: connection.gateway, rootDir: paths.materialsDir(), tmpDir: tmpdir() })`, com `materials.stop()` antes de `db.close()` no `will-quit`).
- [ ] **Step 4: Rodar** `npm test` e `npm run typecheck` e ver passar.
- [ ] **Step 5: Commit** `feat: IPC dos materiais`.

---

### Task 9: Alvos do "Ligar a…" (renderer puro)

**Files:**
- Create: `src/renderer/src/materials/link-targets.ts`
- Test: `tests/renderer/link-targets.test.ts`

**Interfaces:**
- Consumes: `CourseTree`, `NodeView`, `LessonView` (`shared/types`).
- Produces: `type LinkOption = { key: string; kind: 'lesson' | 'node' | 'course'; id: string; label: string; depth: 0 | 1 | 2 }`; `linkOptions(tree: CourseTree): LinkOption[]`: primeiro `Materiais do curso` (depth 0), depois cada módulo (depth 0), suas aulas e seções (depth 1) e as aulas das seções (depth 2), em ordem de leitura, depois as aulas sem módulo (depth 1) sob um item `Sem módulo` que não é alvo (por isso só as aulas aparecem, com depth 0). `key` é `kind:id`.

- [ ] **Step 1: Testes que falham:** curso com um módulo, uma seção e uma aula em cada nível mais uma aula sem módulo devolve as opções na ordem e com as profundidades certas; árvore vazia devolve só `Materiais do curso`; o `label` das aulas inclui o código ou número quando existe (usar `heading` de `course-view`).
- [ ] **Step 2: Rodar** e ver falhar.
- [ ] **Step 3: Implementar** `linkOptions`.
- [ ] **Step 4: Rodar** e ver passar.
- [ ] **Step 5: Commit** `feat: alvos do menu Ligar a`.

---

### Task 10: Tela Materiais e botão no Curso

**Files:**
- Create: `src/renderer/src/screens/Materials.tsx`, `src/renderer/src/styles/materials.css`
- Modify: `src/renderer/src/App.tsx`, `src/renderer/src/screens/Course.tsx`, `src/renderer/src/main.tsx`

**Interfaces:**
- Consumes: `window.api.materials.*` (Task 8), `linkOptions` (Task 9), `useRequest`, `ErrorBox`, `formatBytes`.
- Produces: `Materials({ courseId, onBack }): JSX.Element`; view `{ name: 'materials'; courseId: string }` no `App`; `Course` recebe `onMaterials: () => void` e mostra o botão "Materiais" ao lado de "Organizar".

Comportamento (segue `Materiais.dc.html`): título "Materiais" e o texto "Nada é baixado sem você pedir."; um cartão por pacote com nome, partes ("Dividido em N partes…" quando N > 1), tamanho e o botão "Baixar e extrair" / "Baixando…" (desabilitado) / "Tentar de novo" (falhou, com a mensagem "Uma das partes não baixou. Nada foi extraído; confira a conexão.") / pacote pronto sem botão; `.rar` e `.7z` dizem "extraia por fora" e oferecem "Abrir pasta" depois de baixados. Enquanto algum pacote está `downloading`, a tela refaz `materials.list` a cada 1,5 s (mesmo padrão de `useOffline`, sem `setState` síncrono no efeito). "Já extraídos": cada arquivo com a ligação (`link.label`), "Abrir", "Abrir pasta" e um `<select>` "Ligar a…" com `linkOptions` que chama `materials.link` e recarrega; erros pelo `ErrorBox`. Sem materiais: "Este curso não tem materiais."

- [ ] **Step 1: Implementar** a tela, o CSS (reaproveitando `.settings-card`, `.offline-row` e `.btn-ghost`; criar só o que faltar), a view no `App` e o botão no `Course`; importar `materials.css` em `main.tsx`.
- [ ] **Step 2: Verificar** `npm run typecheck` e `npm run lint`.
- [ ] **Step 3: Verificar no app** com `npm run dev`: abrir um curso, entrar em Materiais, ver a lista; se o curso real não tiver material baixável, conferir ao menos o estado vazio e os pacotes `pending`. Anotar no resumo o que não pôde ser exercitado.
- [ ] **Step 4: Commit** `feat: tela Materiais do curso`.

---

### Task 11: Painel de materiais no Player e documentação

**Files:**
- Create: `src/renderer/src/materials/LessonMaterials.tsx`
- Modify: `src/renderer/src/screens/Player.tsx`, `src/renderer/src/styles/materials.css`, `README.md`, `docs/domain-analysis.md`, `docs/superpowers/plans/2026-12-05-monolito-modular-roadmap.md`

**Interfaces:**
- Consumes: `window.api.materials.forLesson|open|openFolder`, `LessonMaterialGroup`.
- Produces: `LessonMaterials({ lessonId }): JSX.Element | null`, que não renderiza nada (nem o `aside`) enquanto não há grupo; com grupos, um `<aside className="gb glass" aria-label="Materiais">` com um bloco por grupo (título do grupo: "Desta aula", "Desta seção", "Deste módulo", "Do curso") e, por arquivo, o nome com "Abrir" e "Abrir pasta". Os botões não tomam o foco do vídeo (`onMouseDown` com `preventDefault`, como o painel da seção).

- [ ] **Step 1: Implementar** o painel e montá-lo no `Player` abaixo do painel "Nesta seção"; erro ao abrir mostra `describeError` numa linha de alerta no próprio painel.
- [ ] **Step 2: Documentação.** README: seção curta de Materiais (baixa só quando você pede, extrai zip, liga por número da aula e por pasta, `.rar`/`.7z` ficam como arquivo). `domain-analysis.md`: o contexto Materiais deixa de ser "futuro" e ganha módulo, tabelas e arestas. Roadmap: nota de que o módulo `materials` foi adicionado depois das fases 1–6.
- [ ] **Step 3: Verificação final.** `npm test`, `npm run typecheck`, `npm run lint` passam; `npm run dev` e abrir uma aula de um curso com material extraído para ver o painel (ou anotar que não foi possível sem a pasta real).
- [ ] **Step 4: Commit** `feat: materiais na aula e documentação`.

---

## Autorrevisão

- **Cobertura da spec:** download só sob pedido e estados (T7, T10); partes e extração (T3, T5, T7); lixo oculto e zip em zip (T5); ligação por regra e corrigível (T4, T6, T7, T10); painel na aula (T11); abrir sem internet (T7 `resolve`, T8 `shell.openPath`); `.rar`/`.7z` como arquivo (T3, T7, T10); ligação cujo alvo some volta ao curso (T6, T7); só ids no IPC (T7, T8); fronteiras e migração (T1).
- **Desvios do design, para conferir:** a tabela guarda só arquivos (sem `is_dir`; "Abrir pasta" abre a pasta que contém o arquivo); `material_packages` guarda só pacotes `ready`; o `unitOf` do teste de fronteiras pode precisar reconhecer o módulo novo (T1).
- **Consistência de tipos:** `CatalogMaterial`, `MaterialPackage`, `LinkTarget`, `StoredFile` e as views compartilhadas têm uma só definição, nas tasks 2, 3, 4, 6 e 7; as tasks 8 a 11 só as consomem.
- **Fora do plano, de propósito:** validar a regra com a pasta real do curso, que ainda não está nesta máquina; os testes usam zips gerados.
