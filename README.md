# Corretor SPED

Corrige arquivos da **EFD ICMS/IPI** e da **EFD-Contribuições** e lista as pendências antes da validação no PVA.

## Como usar

Abra o link do sistema no navegador, arraste os arquivos `.txt` do SPED e baixe os corrigidos.

- **Nada é enviado para a internet.** A página traz só o programa; a leitura e a correção dos arquivos acontecem dentro do navegador de quem usa.
- **Ajustes por cliente:** salvos pelo CNPJ, no navegador de cada pessoa. Use "Exportar clientes" / "Importar clientes" para copiar entre computadores.
- **Pasta por empresa:** no Chrome e no Edge o corrigido é salvo direto em `Pasta escolhida\Nome da empresa\`. Nos outros navegadores é baixado um `.zip` já separado em pastas por empresa.
- A assinatura digital é removida do arquivo corrigido: **assine novamente no PVA** antes de transmitir.

## Arquivos

| Arquivo | O que é |
| --- | --- |
| `index.html` | O sistema completo (tela + motor embutido). É o que o link abre. |
| `sped-engine.js` | Motor de validação e correção (fonte). |
| `atualizar-motor.js` | Copia o `sped-engine.js` para dentro do `index.html`: `node atualizar-motor.js`. |
| `exemplos/` | Arquivos de exemplo com dados fictícios. |

## Atualizar

1. Altere o `sped-engine.js` (regras) ou o `index.html` (tela).
2. Rode `node atualizar-motor.js`.
3. Faça commit e push na branch `main`. Em poucos minutos o link já mostra a versão nova (os usuários apertam F5).
