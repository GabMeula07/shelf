# Shelf

Organizador pessoal de estudos para desktop que transforma canais e grupos do seu próprio Telegram em cursos estruturados — com acompanhamento de progresso, retomada automática e streaming sob demanda.

> **Aviso de propósito:** O **Shelf** é uma ferramenta open-source exclusivamente voltada à **organização pessoal de estudos**. **Nós não hospedamos, armazenamos, indexamos, compartilhamos ou distribuímos nenhum arquivo, vídeo ou curso.** O aplicativo não tem qualquer vínculo ou intuito relacionado à pirataria: ele apenas se conecta diretamente à **sua própria conta do Telegram** (com suas próprias credenciais de API) para ler chats aos quais você já tem acesso e organizá-los localmente no seu computador.

---

## Status do projeto

O núcleo do aplicativo já está **funcional para uso diário** (login, importação de chats, organização automática, biblioteca local e player com cache e retomada).

O projeto está em transição de identidade: a interface atual ainda passa por uma **refatoração completa de frontend** para adotar a nova marca **Shelf**, por isso alguns nomes internos e pacotes atuais ainda aparecem como `course-platform` ou `Cursos do Telegram`.

---

## O que o Shelf faz hoje

- **Conexão direta e privada com o Telegram:** usa suas próprias credenciais (`api_id` e `api_hash` do [my.telegram.org](https://my.telegram.org)) via MTProto (`gramjs`). Credenciais e sessão ficam criptografadas localmente no cofre de senhas do sistema operacional (`safeStorage`).
- **Estruturação automática de cursos:** ao analisar um canal ou grupo, infere módulos, seções, aulas e materiais a partir de mensagens-guia, legendas ou ordem cronológica, mostrando uma prévia antes de importar.
- **Biblioteca local offline:** catálogo e progresso ficam salvos em um banco SQLite local (`node:sqlite`), permitindo consultar cursos e retomar aulas já em cache sem depender de conexão constante.
- **Player integrado com retomada:**
  - salva automaticamente o ponto onde você parou e marca a aula como concluída ao atingir 90% da duração (ou manualmente);
  - controle de velocidade (`0.5×` a `2×`) salvo por curso;
  - atalhos de teclado: `Espaço` (pausar/reproduzir), `←` / `→` (±10 s), `N` (próxima aula), `F` (tela cheia);
  - avanço automático com contagem regressiva para a próxima aula;
  - opção de baixar e abrir no player do sistema caso o vídeo use algum codec não suportado pelo Chromium.
- **Streaming sob demanda com cache em blocos:** reproduz aulas via servidor HTTP local (`127.0.0.1`) baixando blocos de 1 MiB conforme você assiste, com cache LRU em disco (limite padrão de 5 GB).

---

## Como instalar

### Opção 1 — Pacote `.deb` (Debian, Ubuntu e derivados)

1. Baixe o arquivo `.deb` mais recente na página de **Releases** do repositório (atualmente nomeado como `course-platform_<versão>_amd64.deb`).
2. Instale pelo terminal:

```bash
sudo apt install ./course-platform_1.0.0_amd64.deb
```

*(Caso prefira usar `dpkg`: `sudo dpkg -i course-platform_1.0.0_amd64.deb && sudo apt-get install -f`.)*

> **Requisito no Linux:** para salvar sua sessão do Telegram com segurança, é necessário ter um cofre de senhas ativo e desbloqueado no ambiente gráfico (`gnome-keyring` / `libsecret` ou `kwallet`).

---

### Opção 2 — Rodar a partir do código-fonte (Desenvolvimento)

#### Pré-requisitos

- **Node.js 22+** (obrigatório por causa do módulo nativo `node:sqlite`) e **npm**
- **Git**
- **Linux:** serviço de chaveiro ativo (`gnome-keyring` ou `kwallet`) para o `safeStorage` do Electron

#### Passos

```bash
git clone https://github.com/GabMeula07/course-platform.git
cd course-platform
npm install
npm run dev
```

Para gerar o pacote `.deb` localmente:

```bash
npm run build
npm run dist
```

O instalador gerado ficará na pasta `dist/`.

---

## Como usar pela primeira vez

1. Acesse [my.telegram.org](https://my.telegram.org), entre com sua conta e abra **API development tools** para criar um aplicativo e obter seu `api_id` e `api_hash`.
2. Abra o **Shelf** e informe o `api_id` e o `api_hash` na tela de **Configuração**.
3. Faça login com seu número de telefone no formato internacional (ex.: `+55 11 91234-5678`), digite o código recebido no Telegram e, se aplicável, sua senha de verificação em duas etapas (2FA).
4. Na **Biblioteca**, clique em **Importar curso**, escolha o canal ou grupo que deseja organizar, aguarde a análise das mensagens e confirme na prévia.

---

## Como contribuir

Contribuições são muito bem-vindas — especialmente para a refatoração da interface do **Shelf**, melhorias no player, suporte a outros sistemas operacionais e evolução da detecção de estrutura de cursos.

1. Faça um fork do repositório e crie uma branch para a sua alteração (`git checkout -b feat/minha-melhoria`).
2. Antes de abrir o Pull Request, garanta que todos os testes, checagens de tipo e lint estejam passando:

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
- `src/renderer/` — interface em React (alvo da próxima refatoração visual).

---

## Licença

Este projeto é distribuído sob a licença [MIT](LICENSE).
