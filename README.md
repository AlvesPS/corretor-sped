<div align="center">

<img src="docs/logo.svg" alt="" width="88">

# Corretor SPED

**Corrige arquivos da EFD ICMS/IPI e da EFD-Contribuições e lista o que falta, antes da validação no PVA.**

[![Abrir o sistema](https://img.shields.io/badge/Abrir_o_sistema-1f5fbf?style=for-the-badge&logo=googlechrome&logoColor=white)](https://alvesps.github.io/corretor-sped/)
&nbsp;
[![Ver exemplo](https://img.shields.io/badge/Ver_um_exemplo-ffffff?style=for-the-badge&logo=checkmarx&logoColor=1f5fbf)](https://alvesps.github.io/corretor-sped/?exemplo)

![Versão](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Falvesps.github.io%2Fcorretor-sped%2Fversion.json&query=%24.versao&label=vers%C3%A3o&color=1f5fbf)
![Processamento local](https://img.shields.io/badge/processamento-100%25_local-1d7a46)
![Sem instalação](https://img.shields.io/badge/instala%C3%A7%C3%A3o-nenhuma-687187)

<img src="docs/resultado.png" alt="Resultado da correção de um SPED de exemplo" width="860">

</div>

---

## Por que usar

- **Menos idas e voltas no PVA.** O que tem regra clara é corrigido automaticamente. O que depende do ERP ou do documento fiscal vira uma lista de pendências, com a linha do arquivo e a orientação.
- **Seguro para dados de clientes.** O arquivo SPED **nunca sai do computador**: a página traz só o programa, e a leitura e a correção acontecem dentro do navegador.
- **Pronto para escritório.** Ajustes salvos por CNPJ de cada cliente, arquivos corrigidos organizados em pastas por empresa e relatório em CSV.
- **Sem instalar nada.** Funciona em qualquer navegador moderno, pelo link.

## O que ele corrige

| Escrituração | Correções automáticas |
| --- | --- |
| **Ambas** | Formatos de campos (CNPJ, CPF, CEP, IE, datas, valores) · ordem e abertura/encerramento de blocos · totalizadores X990 e bloco 9 · cadastros sem uso (0150, 0190, 0200, 0400, 0450, 0460) · notas canceladas, denegadas e inutilizadas |
| **EFD ICMS/IPI** | Recálculo opcional do C100 pelos C190 e da apuração E110 · conferência de chaves de NF-e |
| **EFD-Contribuições** | CST de crédito com alíquota zero → CST 70 (erro *"Deverá existir um M100/M500"*) · monofásicos com crédito → CST 70 · CFOP sem direito a crédito → CST 98 · recálculo do bloco M (M100/M105, M500/M505, M200/M600, M205/M605) com o **impacto fiscal** em destaque |

Cada correção que altera valores pode ser ligada ou desligada, por cliente.

## Como usar

1. Abra **[alvesps.github.io/corretor-sped](https://alvesps.github.io/corretor-sped/)** e salve nos favoritos.
2. Arraste um ou mais arquivos `.txt`. O tipo (ICMS/IPI ou Contribuições) e o cliente são reconhecidos sozinhos.
3. Revise as pendências e baixe o corrigido. Ele também é salvo na pasta da empresa ou baixado num `.zip` por empresa.
4. Importe no PVA, valide e **assine novamente** antes de transmitir. A assinatura digital é removida na correção.

> [!IMPORTANT]
> O Corretor SPED não substitui a validação no PVA da Receita Federal nem a revisão de um profissional contábil. Confira sempre o banner de impacto fiscal antes de transmitir.

## Achou um erro que ele ainda não corrige?

Abra um chamado em **[Erro ou aviso novo do PVA](https://github.com/AlvesPS/corretor-sped/issues/new?template=novo-erro-pva.yml)** com a mensagem do PVA. Não anexe o arquivo SPED nem dados de clientes: o repositório é público.

## Para quem mantém o sistema

| Arquivo | O que é |
| --- | --- |
| `index.html` | O sistema completo: tela e motor embutido. É o que o link abre. |
| `sped-engine.js` | Motor de validação e correção (as regras). |
| `atualizar-motor.js` | Embute o motor no `index.html` e gera o `version.json`. |
| `gerar-leiaute.js` | Gera a tabela de campos dos Guias Práticos dentro do motor, a partir do catálogo de regras (`node gerar-leiaute.js catalogo_erros_sped.json`). |
| `gerar-tabelas-pva.js` | Extrai as tabelas 5.2, 5.3, códigos de receita e CEST do PVA EFD ICMS/IPI instalado para dentro do motor (`node gerar-tabelas-pva.js`). |
| `gerar-ncm-cest.js` | Grava a tabela NCM → CEST dentro do motor a partir de uma lista `CEST:NCM NCM,...` (`node gerar-ncm-cest.js ncm-cest.txt`). |
| `gerar-nat-rec.js` | Extrai os códigos de natureza da receita (tabelas 4.3.10 a 4.3.16) do PVA EFD-Contribuições instalado para dentro do motor (`node gerar-nat-rec.js`). |
| `version.json` | Versão publicada. A página avisa os usuários quando ela muda. |
| `exemplos/` | SPEDs fictícios usados na demonstração. |

Para publicar uma atualização:

1. Altere as regras e suba a `VERSION` no `sped-engine.js`.
2. Rode `node atualizar-motor.js`.
3. Registre a mudança no [CHANGELOG](CHANGELOG.md).
4. Faça push na `main`. Em 1 a 2 minutos o GitHub Pages publica, e quem estiver com a página aberta recebe o aviso de versão nova.

## Licença

© 2026 Gabriel Alves. Todos os direitos reservados. O código está visível para consulta; o uso é permitido pelo link oficial. Veja a [LICENSE](LICENSE).
