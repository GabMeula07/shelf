<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/digital/lockups/shelf-stacked-white.svg">
    <img src="brand/digital/lockups/shelf-stacked-mono-1b3b36.svg" alt="Shelf" width="180">
  </picture>
</p>

<p align="center">
  Seus cursos do Telegram, organizados.<br>
  Transforme canais e grupos da sua própria conta em cursos com progresso, retomada e streaming sob demanda.
</p>

<p align="center">
  <a href="https://github.com/GabMeula07/shelf/releases/latest"><img alt="Última release" src="https://img.shields.io/github/v/release/GabMeula07/shelf?include_prereleases&color=1B3B36"></a>
  <a href="https://github.com/GabMeula07/shelf/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/GabMeula07/shelf/ci.yml?branch=main&label=CI"></a>
  <a href="LICENSE"><img alt="Licença MIT" src="https://img.shields.io/badge/licen%C3%A7a-MIT-C86D3B"></a>
</p>

<p align="center">
  <img src="docs/images/biblioteca.png" alt="Biblioteca do Shelf, com o curso em andamento e a lista de cursos" width="820">
</p>

> **Aviso de propósito:** O **Shelf** é uma ferramenta open-source exclusivamente voltada à **organização pessoal de estudos**. **Nós não hospedamos, armazenamos, indexamos, compartilhamos ou distribuímos nenhum arquivo, vídeo ou curso.** O aplicativo não tem qualquer vínculo ou intuito relacionado à pirataria: ele apenas se conecta diretamente à **sua própria conta do Telegram** (com suas próprias credenciais de API) para ler chats aos quais você já tem acesso e organizá-los localmente no seu computador.

---

## Status do projeto

O núcleo do aplicativo já está **funcional para uso diário** (login, importação de chats, organização automática e manual, biblioteca local e player com cache e retomada). O front foi refeito a partir do protótipo de telas e usa a identidade visual do **Shelf**.

---

## O que o Shelf faz hoje

- **Conexão direta e privada com o Telegram:** usa suas próprias credenciais (`api_id` e `api_hash` do [my.telegram.org](https://my.telegram.org)) via MTProto (`gramjs`). Credenciais e sessão ficam criptografadas localmente no cofre de senhas do sistema operacional (`safeStorage`).
- **Estruturação automática de cursos:** ao analisar um canal ou grupo, infere módulos, seções, aulas e materiais a partir de mensagens-guia, legendas ou ordem cronológica, mostrando uma prévia antes de importar.
- **Organização manual:** no curso, o botão **Organizar** deixa renomear módulos, seções e aulas, mover tudo por arrastar e soltar (ou pelo menu "Mover para…", que também funciona só com o teclado), criar módulos e apagar módulos sem perder nenhuma aula. As edições são salvas na hora e o progresso das aulas movidas continua intacto.
- **Biblioteca local offline:** catálogo e progresso ficam salvos em um banco SQLite local (`node:sqlite`), permitindo consultar cursos e retomar aulas já em cache sem depender de conexão constante.
- **Materiais ligados à aula certa:** em **Materiais**, o curso lista os documentos do chat (pdf, zip, partes `.001`, `.002`…). Nada é baixado sem você pedir; o Shelf junta as partes, extrai o zip e liga cada arquivo à aula pelo número no nome (`4.2 - …pdf` vai para a aula 4.2) ou pela pasta (módulo ou seção). Na aula, o painel **Materiais** mostra o que está ligado a ela, à seção, ao módulo e ao curso. Uma ligação errada se corrige em "Ligar a…". Arquivos `.rar` e `.7z` são baixados, mas ficam para você extrair por fora (**Abrir pasta**).
- **Cache e módulos offline:** em **Configurações** você vê o uso e ajusta o limite do cache de vídeo (mínimo de 1 GB), baixa módulos inteiros para assistir sem conexão (eles não contam no limite) e sai da conta do Telegram sem perder biblioteca nem progresso.
- **Player integrado com retomada:**
  - salva automaticamente o ponto onde você parou e marca a aula como concluída ao atingir 90% da duração (ou manualmente);
  - controle de velocidade (`0.5×` a `2×`) salvo por curso;
  - atalhos de teclado: `Espaço` (pausar/reproduzir), `←` / `→` (±10 s), `N` (próxima aula), `F` (tela cheia);
  - avanço automático com contagem regressiva para a próxima aula;
  - opção de baixar e abrir no player do sistema caso o vídeo use algum codec não suportado pelo Chromium.
- **Streaming sob demanda com cache em blocos:** reproduz aulas via servidor HTTP local (`127.0.0.1`) baixando blocos de 1 MiB conforme você assiste, com cache LRU em disco (limite padrão de 5 GB).

<p align="center">
  <img src="docs/images/curso.png" alt="Tela de um curso, com módulos, seções e o progresso de cada aula" width="820">
</p>

---

## Como instalar

Baixe o instalador da versão mais recente na página de **[Releases](https://github.com/GabMeula07/shelf/releases/latest)**.

### Linux — pacote `.deb` (Debian, Ubuntu e derivados)

```bash
sudo apt install ./shelf_<versão>_amd64.deb
```

_(Caso prefira usar `dpkg`: `sudo dpkg -i shelf_<versão>_amd64.deb && sudo apt-get install -f`.)_

> **Requisito no Linux:** para salvar sua sessão do Telegram com segurança, é necessário ter um cofre de senhas ativo e desbloqueado no ambiente gráfico (`gnome-keyring` / `libsecret` ou `kwallet`).
>
> Se você usava o pacote antigo (`course-platform`), o `apt` o substitui automaticamente. Seus cursos e seu progresso continuam onde estavam.

### Windows — instalador `.exe`

Execute `Shelf-Setup-<versão>.exe` e siga o assistente.

> O instalador **ainda não é assinado digitalmente**, então o Windows SmartScreen pode avisar sobre um "editor desconhecido". Clique em **Mais informações › Executar assim mesmo**. Cada release traz um `SHA256SUMS.txt` para você conferir o arquivo baixado.

---

### Rodar a partir do código-fonte (desenvolvimento)

#### Pré-requisitos

- **Node.js 22+** (obrigatório por causa do módulo nativo `node:sqlite`) e **npm**
- **Git**
- **Linux:** serviço de chaveiro ativo (`gnome-keyring` ou `kwallet`) para o `safeStorage` do Electron

#### Passos

```bash
git clone https://github.com/GabMeula07/shelf.git
cd shelf
npm install
npm run dev
```

Para gerar os instaladores localmente (o `.exe` só pode ser gerado no Windows):

```bash
npm run dist       # .deb, no Linux
npm run dist:win   # .exe, no Windows
```

Os arquivos gerados ficam na pasta `dist/`. As releases oficiais são geradas pelo GitHub Actions (veja [CONTRIBUTING.md](CONTRIBUTING.md)).

---

## Como usar pela primeira vez

1. Acesse [my.telegram.org](https://my.telegram.org), entre com sua conta e abra **API development tools** para criar um aplicativo e obter seu `api_id` e `api_hash`.
2. Abra o **Shelf** e informe o `api_id` e o `api_hash` na tela de **Configuração**.
3. Faça login com seu número de telefone no formato internacional (ex.: `+55 11 91234-5678`), digite o código recebido no Telegram e, se aplicável, sua senha de verificação em duas etapas (2FA).
4. Na **Biblioteca**, clique em **Importar curso**, escolha o canal ou grupo que deseja organizar, aguarde a análise das mensagens e confirme na prévia.

---

## Como contribuir

Contribuições são muito bem-vindas — melhorias no player, suporte a outros sistemas operacionais e evolução da detecção de estrutura de cursos. O fluxo de branches e de releases está em [CONTRIBUTING.md](CONTRIBUTING.md).

1. Faça um fork do repositório e crie uma branch a partir da `develop` (`git checkout -b feat/minha-melhoria develop`).
2. Antes de abrir o Pull Request (para a `develop`), garanta que todos os testes, checagens de tipo e lint estejam passando:

```bash
npm test
npm run typecheck
npm run lint
```

### Estrutura rápida do projeto

- `src/main/modules/` — módulos do processo principal (`course-structure`, `learning`, `catalog`, `import`, `playback`, `telegram`, `identity`), isolados por fronteiras verificadas automaticamente em `tests/architecture/`.
- `src/main/platform/` — integração com Electron, SQLite, migrações, caminhos e ciclo de vida.
- `src/shared/` — tipos e contratos IPC compartilhados com a interface.
- `src/preload/` — exposição segura de `window.api`.
- `src/renderer/` — interface em React, com o CSS em `src/renderer/src/styles/`.

---

## Licença

Este projeto é distribuído sob a licença [MIT](LICENSE).
