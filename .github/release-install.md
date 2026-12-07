## Instalar

| Sistema                            | Arquivo                       | Como                                             |
| ---------------------------------- | ----------------------------- | ------------------------------------------------ |
| Linux (Debian, Ubuntu e derivados) | `shelf_{{VERSION}}_amd64.deb` | `sudo apt install ./shelf_{{VERSION}}_amd64.deb` |
| Windows                            | `Shelf-Setup-{{VERSION}}.exe` | Execute e siga o assistente                      |

O instalador do Windows ainda não é assinado digitalmente, então o SmartScreen pode avisar. Escolha **Mais informações → Executar assim mesmo**.

Para conferir o download, compare com o `SHA256SUMS.txt` desta página:

```bash
sha256sum -c --ignore-missing SHA256SUMS.txt
```
