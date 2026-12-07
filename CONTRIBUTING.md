# Contribuindo com o Shelf

## Branches

| Branch     | Para quê                                                                 |
| ---------- | ------------------------------------------------------------------------ |
| `main`     | Sempre estável. Só recebe a `develop` quando vai sair uma release.       |
| `develop`  | Integração do trabalho em andamento. É a base de todo Pull Request.      |
| `feat/*`   | Funcionalidades novas, criadas a partir da `develop`.                    |
| `fix/*`    | Correções, criadas a partir da `develop`.                                |
| `chore/*`  | Manutenção, CI, documentação.                                            |
| `hotfix/*` | Correção urgente de algo já lançado: sai da `main` e volta para as duas. |

Fluxo normal: `feat/x` → PR para `develop` → (quando for lançar) PR de `develop` para `main` → tag.

## Antes de abrir um Pull Request

```bash
npm run typecheck
npm run lint
npm test
```

O CI (`.github/workflows/ci.yml`) roda os mesmos comandos mais o build em todo PR e push para `main` e `develop`.

## Commits

Em português, no estilo [Conventional Commits](https://www.conventionalcommits.org/pt-br/): `feat(player): ...`, `fix(front): ...`, `docs: ...`, `chore: ...`.

## Como sair uma release

1. Escreva os destaques da versão em `docs/releases/v1.1.0.md` (o nome é a tag). Fale do que muda para quem usa, por tela ou fluxo, e não de arquivos. O `v1.1.0.md` serve de modelo.
2. Abra um PR de `develop` para `main` e faça o merge.
3. Na `main`, crie e envie a tag da versão:

   ```bash
   git checkout main && git pull
   git tag v1.1.0
   git push origin v1.1.0
   ```

4. O workflow `.github/workflows/release.yml` roda sozinho: confere tipos, lint e testes, gera o `.deb` (Linux) e o `.exe` (Windows), calcula o `SHA256SUMS.txt` e publica tudo em **Releases**, com as notas: seus destaques, o bloco de instalação (`.github/release-install.md`) e a lista de PRs gerada pelo GitHub. Sem o arquivo em `docs/releases/`, a release sai só com a instalação e a lista de PRs.

A versão do app vem da tag (`v1.1.0` → `1.1.0`); não é preciso mexer no `package.json`. Tags com hífen (`v1.2.0-beta.1`) saem como **pré-release**.

O instalador do Windows ainda não é assinado digitalmente. Para assinar no futuro, o certificado entra como _secret_ do repositório (`CSC_LINK` e `CSC_KEY_PASSWORD`) e o `CSC_IDENTITY_AUTO_DISCOVERY` deixa de ser `false` no workflow.

## Por que o `package.json` ainda se chama `course-platform`

O campo `name` define a pasta de dados do app (`~/.config/course-platform` no Linux, `%APPDATA%\course-platform` no Windows) e a chave do cofre de senhas onde fica a sessão do Telegram. Renomeá-lo faria quem já usa o app perder a biblioteca e precisar entrar de novo. O nome que as pessoas veem (instalador, menu, janela, pacote) é **Shelf**, definido em `electron-builder.yml`.
