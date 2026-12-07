# Materiais — design

**Data:** 2026-12-07 · **Spec-mãe:** [`2026-12-01-plataforma-cursos-telegram-design.md`](2026-12-01-plataforma-cursos-telegram-design.md) §7.1, §8.7 · **Tela:** artifact "Cursos do Telegram — protótipo de telas", `Materiais.dc.html`

## Intenção

Quem assiste um curso precisa **achar o arquivo certo da aula certa**: o PDF `4.2 - …` quando está na aula 4.2, a pasta de exercícios quando está naquela seção. Hoje o app só grava os documentos do chat (tabela `materials`) e nunca os lê. O trabalho é baixar o pacote quando o usuário pedir, extrair, ligar cada arquivo à aula, à seção, ao módulo ou ao curso, e mostrar isso **dentro da aula**.

O dado real manda no desenho: na biblioteca do usuário os 4 materiais gravados são `.zip.001` com nome de curso. O nome do pacote não diz a que aula pertence; os arquivos úteis só aparecem depois de extrair. Por isso a ligação acontece na extração.

## Objetivos

- Baixar só quando o usuário pede, com estados "baixando", "ok" e "falhou", e continuar assistindo enquanto baixa.
- Juntar partes `.001`, `.002`… em ordem e extrair zip. Zip dentro de zip fica como arquivo.
- Ligar cada arquivo extraído por regra automática e guardar a ligação.
- Na aula (Player), um painel mostra os materiais ligados a ela, à sua seção e ao seu módulo. Na tela Materiais do curso, a lista completa, com "Abrir", "Abrir pasta" e "Ligar a…".
- Corrigir uma ligação errada à mão, e a correção sobrevive a uma nova extração.
- Abrir arquivos e pastas depois de extraídos funciona sem internet.

## Fora de escopo

- Extrair `.rar` e `.7z` (inclusive em partes): são baixados e mostrados como arquivo, com "Abrir pasta".
- Arrastar para ligar (a v1 usa o menu "Ligar a…"), sincronização de materiais novos, remover pacote extraído, busca dentro dos arquivos.
- Ligar por conteúdo do arquivo; só nome e pasta contam.

## Anti-objetivos (falha mesmo que "funcione")

- Baixar algo sem o usuário pedir.
- Um zip escrever fora da pasta do pacote (`..`, caminho absoluto, link simbólico).
- Uma extração falha deixar meio pacote no disco, ou uma nova extração apagar ligação feita à mão.
- O renderer receber ou mandar caminho de disco: só ids cruzam o IPC.
- Segurar a reprodução de vídeo por causa do download.

## Restrições

- Fronteiras do monolito modular continuam passando. Módulo novo `materials`, dono da tabela `material_files`; a tabela `materials` continua do `catalog`, que passa a expor a leitura.
- Arestas novas: `materials` → `telegram`, `catalog`, `course-structure` (só a normalização de texto). O roadmap e o teste de fronteiras ganham essa linha.
- Migração v6 no `migrations.ts`; sem FK entre módulos.
- Os quatro comandos passam: `npm test`, `typecheck:node`, `typecheck:web`, `lint`.

## Abordagens consideradas

1. **Ligar na extração e guardar (escolhida).** Uma linha por arquivo em `material_files`, com a ligação e quem a fez (`rule` ou `manual`). Permite corrigir à mão e mostrar na aula com uma consulta barata.
2. Escanear a pasta a cada abertura, sem guardar. Sem tabela, mas sem correção manual e com a regra rodando toda vez.
3. Só baixar, extrair e "Abrir pasta". Não resolve achar o arquivo da aula.

## Decisões

**Pacote.** As linhas de `materials` do curso agrupam-se pelo nome sem o sufixo de parte (`.001`, `.part1`…). Um grupo é um pacote. Só `ready` é guardado (tabela `material_packages`, com a pasta de extração); `pending`, `downloading` e `failed` vivem na memória do main.

**Download.** Cada parte vem por `openMedia` e blocos de 1 MiB, escritas em ordem num arquivo temporário. Zip: extrai do temporário e apaga. Se qualquer parte falha, nada é extraído e o temporário some. Documento que não é arquivo compactado (pdf, docx…) é baixado direto, e a ligação usa o nome dele. Um pacote por vez, em fila.

**Onde fica.** `<userData>/materials/<courseId>/<pacote>/…`. Usa o id do curso, não o título, para não depender de caracteres do nome.

**Extração (minha escolha de biblioteca).** `fflate` (JS puro, leitura em fluxo, sem binário nativo, funciona no Windows), com `zipSync` só nos testes para gerar zips. Recusa entradas com `..`, caminho absoluto ou barra invertida de raiz, e para acima de um teto de entradas e de bytes descompactados. Lixo oculto não é extraído: `__pycache__/`, `*.pyc`, `.DS_Store`, `Thumbs.db`, `__MACOSX/`.

**Regras de ligação**, do mais ao menos confiável, pura e testável sem Telegram:
1. O nome do arquivo começa com um número `X` ou `X.Y`. Se as pastas do caminho casam com um módulo ou seção (número e título normalizados), a busca fica dentro dele; senão, no curso todo. Se exatamente uma aula tem esse `number`, liga à aula. Se há mais de uma, passa para a regra 2.
2. A pasta mais funda do caminho casa com um módulo ou seção por número e título normalizados: liga ao nó.
3. O resto liga ao curso ("Materiais do curso").

**Tabela `material_files` (v6).** `id`, `course_id`, `package_id`, `rel_path` (só arquivos; "Abrir pasta" abre a pasta do arquivo), `link_kind` (`lesson`|`node`|`course`), `link_id`, `linked_by`. Uma nova extração do mesmo pacote refaz as linhas `rule` e mantém as `manual` pelo `rel_path`.

**Quando a estrutura muda.** Se o usuário apaga ou move o alvo em Organizar curso, a ligação que ficou sem alvo volta para o curso na hora de ler.

**Tela e navegação.** Em Curso, um botão "Materiais" abre a tela Materiais (pacotes pendentes com "Baixar e extrair" e estado; "Já extraídos" com a ligação de cada item). No Player, o painel "Materiais" mostra primeiro o ligado à aula, depois à seção e ao módulo. "Ligar a…" abre uma escolha agrupada (curso, módulo, seção, aula). Acessibilidade e visual seguem as telas existentes.

**IPC.** Só ids: `materials:list(courseId)`, `materials:download(packageId)`, `materials:forLesson(lessonId)`, `materials:open(fileId)`, `materials:openFolder(fileId)`, `materials:link(fileId, kind, id)`. O main resolve o caminho e confere que ele está dentro da pasta do pacote antes de chamar o `shell`.

## O que fica para quem constrói

- Mostrar o progresso do download (bytes ou partes) além do estado.
- O texto exato dos avisos, seguindo o artifact.
- O teto de entradas e de bytes da extração.
- Conferir que o importador grava todas as partes de um pacote. A biblioteca real só tem a parte `.001` de cada um, o que pode ser só um zip pequeno ou partes descartadas.
- Validar a regra de ligação com um curso real assim que a pasta de exemplo estiver nesta máquina. Até lá os testes usam zips gerados com nomes no padrão `4.2 - Algo.pdf`.
