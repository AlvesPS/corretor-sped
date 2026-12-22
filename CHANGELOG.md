# O que mudou

Todas as mudanças do Corretor SPED, da mais nova para a mais antiga.
A versão em uso aparece no rodapé do sistema.

## 1.9.3 — 22/12/2026

### Correção
- **C190 com CST x20/x70 sem redução de base:** quando a nota já tinha uma linha com o CST de destino, a correção não era feita e a advertência do PVA continuava. Agora as duas linhas são somadas. O total da nota não muda.

## 1.9.2 — 22/12/2026

### Novas correções
- **CFOP de entrada que não existe (1106, 2106, 2108…):** é o CFOP de venda do fornecedor com o primeiro dígito trocado. Vira 1102/2102 no C170 e no C190 quando o item é mercadoria para revenda (0200 tipo 00) e não tem ST. Os valores não mudam e a troca aparece em "Conferir". Qualquer outro CFOP fora da tabela do PVA passa a ser apontado como erro.
- **Frete do CT-e (D100):** IND_FRT 3 e 4, que só existem na NF-e, viram 0 e 1.
- **Item sem uso (0200):** número de nota ou de endereço igual ao código do item não conta mais como uso. Vale também para participante, unidade, natureza, informação complementar e observação.

### Novo aviso
- **Participante sem CNPJ/CPF (0150 da EFD ICMS/IPI):** apontado como erro, com as notas em que é usado. O número tem de vir do documento.

### Tabelas
- Tabela de CFOP incluída e tabelas de ajuste e de receita atualizadas pelo PVA.

## 1.9.1 — 22/12/2026

### Novas correções
- **Versão do leiaute (0000 da EFD ICMS/IPI):** corrige "A versão de leiaute apresentada não é válida para o período informado". O COD_VER passa a ser o do ano do período, pela tabela de versões do PVA (2025 = 019, 2026 = 020, 2027 = 021).
- **Município do contador (0100):** COD_MUN vazio é preenchido com o código IBGE pela faixa do CEP do escritório. Vale para Belo Horizonte, região metropolitana e principais cidades de MG. CEP de outro lugar continua como pendência. Código já informado nunca é trocado.

## 1.9.0 — 04/12/2026

### Conferir antes de transmitir
- **Destaque no resultado:** cada arquivo mostra quantas correções mudam o **imposto** (recálculo da apuração, E116/E316, alíquota pelo regime, bloco M, créditos) e quantas mudam a **classificação fiscal** (CST, CFOP, participante pela chave, natureza da receita, códigos de ajuste). Também aparece na linha da empresa ("p/ conferir").
- **Nova aba "Conferir":** lista só essas correções e os impactos no imposto a recolher, com antes → depois e a linha no arquivo corrigido.
- **Relatório para conferência:** uma página para imprimir ou salvar em PDF, com essas correções, uma coluna para marcar o que foi conferido e espaço para "Conferido por" e data. Serve para guardar junto com o arquivo transmitido.
- O relatório CSV ganhou a marcação "muda imposto" ou "muda classificação" em cada correção.
- Correções de forma e estrutura (totalizadores, formatos, cadastros sem uso, MES_REF) não entram na conferência.

## 1.8.4 — 04/12/2026

### Conferência corrigida
- **C100 duplicado:** a mesma nota informada uma vez como entrada e outra como saída (por exemplo, nota própria) não é mais acusada como duplicidade. O PVA só considera repetido o documento com a mesma operação e o mesmo emitente. O erro era falso e aparecia em arquivos que o PVA valida sem erro.

## 1.8.3 — 04/12/2026

### Correção ajustada
- **NAT_REC com zeros perdidos (M410/M810):** antes de procurar um código irmão que começa igual, o sistema procura na tabela do CST o código com os mesmos dígitos e os zeros que faltam. Exemplo: "20" vira 002 (revenda de fármacos e perfumarias, alíquota zero), e não mais 202 (perfumaria do fabricante). Conferido com um arquivo já validado no PVA, que usa o 002.

## 1.8.2 — 04/12/2026

### Novas correções
- **Alíquota do CST 01 pelo regime (EFD-Contribuições):** corrige "Devem ser informadas alíquotas básicas para operações com CST = 01, de acordo com o indicador da incidência tributária no período". No regime cumulativo (0110 = 2), CST 01 com 1,65%/7,6% passa a 0,65%/3%, e no não cumulativo é o contrário. O valor do item e o total da nota são recalculados, e o bloco M é refeito pelos documentos. Isso também corrige "Não deverá existir um registro M210/M610 para Código de Contribuição Social e Alíquota não informados nos documentos".
- **MES_REF das obrigações:** E116, E250 e E316 sem MES_REF (campo obrigatório) passam a ter o mês do período. O E316 criado pelo sistema já sai com ele.

### Tela
- Os links para o GitHub e para "O que mudou" saíram do rodapé.

## 1.8.1 — 04/12/2026

### Novas correções
- **CFOP com primeiro dígito diferente na mesma nota:** corrige "CFOP inválido. O primeiro caracter do CFOP deve ser o mesmo para todos os itens do documento". Os itens (C170 e C190) passam a ter o dígito do destino da operação: participante da mesma UF da empresa = 1/5, de outra UF = 2/6, do exterior = 3/7. Os C190 que ficam iguais são somados.
- **NAT_REC inválido no M410/M810 (EFD-Contribuições):** corrige "Tamanho do campo inválido/incorreto" e código inexistente. O código é conferido na tabela do CST (4.3.10 a 4.3.16 do PVA). Quando dá para saber o código certo (com zeros à esquerda, ou um único código do mesmo CST que começa igual, como 20 → 202), ele é corrigido e os valores são somados. Sem como saber, aponta o erro.
- **E316 pelo E310 (DIFAL/FCP):** corrige "A soma dos campos VL_RECOL_DIFAL, DEB_ESP_DIFAL, VL_RECOL_FCP e DEB_ESP_FCP deve ser igual à soma do campo VL_OR dos registros filhos E316". Com um único E316, o valor dele acompanha o E310. Sem nenhum E316, ele é criado com o código de receita nacional da GNRE (100102 DIFAL / 100129 FCP por operação; 100110 / 100137 por apuração quando a empresa tem IE na UF pelo 0015) e vencimento no último dia do período. Fica um aviso para conferir com a guia paga.

### Ajuste
- M210/M610 sem documentos com aquele CST/alíquota passa de erro para aviso: o PVA não acusa erro nesse caso.

## 1.8.0 — 04/12/2026

### Novas correções
- **CEST pelo NCM:** CEST inválido no 0200 é trocado pelo CEST que corresponde ao NCM do item (tabela do Convênio ICMS 142/18). Sem correspondência, o campo fica vazio, como antes.
- **CST x70 sem redução na entrada:** com CFOP de entrada com substituição tributária (1401 a 1411, 2401 a 2411) vira x60; nas demais entradas, x00. Na saída, vira x10. CST x20 sem redução continua virando x00.
- **C101/D101 em operação dentro do estado:** o registro de partilha do ICMS (EC 87/15) é retirado quando o participante é da mesma UF da empresa.
- **0205 retirado:** o histórico de alteração do item é retirado do arquivo.
- **0150 sem CNPJ:** o CNPJ/CPF é preenchido pela chave da NF-e. Se o mesmo participante aparece em notas com CNPJs diferentes, é criado um participante para cada CNPJ.
- **Quantidade de campos:** registros com campos a menos são completados; campos vazios a mais no fim são retirados. Se os campos a mais têm conteúdo, continua como pendência.
- **EFD-Contribuições:**
  - C111 cujo processo não está no 1010/1020 é retirado.
  - C175, C501 e C505 repetidos (mesmo CST, CFOP/conta e alíquotas) são somados num só.

### Conferência corrigida
- C500 da EFD-Contribuições: o participante passa a ser lido no campo certo. Antes, aparecia um erro falso de participante inexistente.

### Ajustes
- Os novos ajustes vêm ligados e são ligados uma vez nos clientes já cadastrados.

## 1.7.0 — 04/12/2026

### Todos os ajustes ligados
- **"Recalcular C100 pela soma dos C190" e "Recalcular apuração" passam a vir ligados**, como todos os outros ajustes.
- Ao abrir a nova versão, a página liga **uma vez** todos os ajustes no "padrão para clientes novos" e em todos os clientes já cadastrados no navegador. Depois disso, quem quiser pode desligar algum ajuste de um cliente em "⚙ Ajustes".
- Quando o recálculo da apuração muda o ICMS a recolher, aparece no impacto fiscal (e o E116 acompanha, quando há uma única obrigação).

## 1.6.0 — 04/12/2026

### Novas correções
- **CPF/CNPJ fictício no 0150:** CPF ou CNPJ com todos os dígitos iguais (ex.: 00000000000 de "consumidor final") fica vazio. Corrige o erro do PVA "CPF inválido".
- **Participante pela chave da NF-e:** nota de terceiros cujo participante não tem o CNPJ da chave passa a usar o participante do 0150 que tem esse CNPJ. Corrige "O CNPJ/CPF da chave do documento eletrônico não confere com o CNPJ/CPF do participante informado". Sem participante com o CNPJ da chave, aponta o erro.
- **E116 conferido pela tabela de códigos de receita da UF (PVA):** E116 zerado com código inválido e sem ICMS a recolher é retirado. Com valor, aponta o erro "Código inválido. Utilizar código da Tabela de Código de Receitas da UF do informante" com a orientação.

### Nova conferência
- **0100 sem COD_MUN:** aponta o erro "Campo obrigatório" do município do contabilista.

### Manutenção
- `gerar-tabelas-pva.js` também extrai a tabela de códigos de receita por UF e aceita arquivos com quebra de linha do Windows (o `gerar-leiaute.js` também).

## 1.5.3 — 03/12/2026

### Nova correção
- **CST com redução de base sem valor de redução:** C190 com CST terminado em 20 ou 70 e VL_RED_BC zerado passa para o CST sem redução (070 → 010, 170 → 110, 020 → 000), junto com os itens C170 do mesmo grupo na nota. Valores não mudam. Tira a advertência do PVA "O valor do campo deve ser maior que zero, se os dois últimos dígitos do CST_ICMS = 20 ou 70". Pode ser desligada nas opções.

### Melhoria
- **Linha igual à do PVA:** pendências e correções mostram a linha no arquivo corrigido (a mesma que o PVA mostra). A linha do arquivo original aparece ao passar o mouse e no relatório CSV, que agora tem as duas colunas.

## 1.5.2 — 03/12/2026

### Nova conferência
- **VL_RED_BC com CST terminado em 20 ou 70:** aponta, como aviso, os analíticos (C190, C590, C320, C390, C690, D190, D590) com redução de base zerada — a advertência do PVA "O valor do campo deve ser maior que zero, se os dois últimos dígitos do CST_ICMS = 20 ou 70". O valor da redução vem do XML da nota, então não é preenchido automaticamente; a advertência não impede a transmissão.

## 1.5.1 — 03/12/2026

### Correção
- **E116 acompanha o E110:** corrige o erro do PVA "O somatório dos campos 'Valor da obrigação a recolher' dos registros E116 não é igual à soma dos campos 'Valor total de ICMS a recolher' e 'Valores recolhidos ou a recolher, extra-apuração' do registro E110".
  - Quando o E110 está coerente e há uma única obrigação (E116 com COD_OR 000), o valor do E116 é igualado ao ICMS a recolher; aparece no impacto fiscal para conferir o DAE/guia.
  - Nos demais casos (várias obrigações, outros códigos), só aponta a pendência.

## 1.5.0 — 03/12/2026

### Novas correções
- **Código de ajuste do C197/C597/D197/D737 conferido pela tabela 5.3 da UF (PVA):** código inexistente ou fora da vigência vira pendência, com sugestão de códigos de mesmo efeito. Quando a descrição fala em crédito do Simples Nacional e só há um código vigente desse tipo, o código é trocado (ex.: MG10000034 → MG10990505), sem mudar valores.
- **CEST do 0200 conferido pela tabela do PVA:** código que não existe ou não está vigente é retirado (o campo é opcional; o erro do PVA some).
- **E110 com os ajustes dos documentos:** VL_AJ_CREDITOS e VL_AJ_DEBITOS passam a ser a soma dos ajustes de operação própria do C197/C597/D197/D737, como o PVA confere. Se o ICMS a recolher mudar, aparece no impacto fiscal.

### Tela de resultados
- **Resultados agrupados por empresa:** uma linha por empresa, em ordem alfabética, com a situação de cada arquivo (ICMS/IPI e Contribuições). Clique no nome para ver os detalhes.
- **Escolha o que baixar:** marque as empresas e use "Baixar selecionadas"; cada empresa também tem o seu botão "Baixar".
- Busca por nome ou CNPJ, filtro por situação (com erros, com avisos, sem pendências), "Expandir/Recolher todas" e "Limpar".

### Manutenção
- `gerar-tabelas-pva.js` extrai do PVA instalado as tabelas 5.2, 5.3 e CEST usadas pelo motor.

## 1.4.1 — 03/12/2026

### Correção
- **Vários arquivos de uma vez:** ao selecionar mais de um arquivo em "Escolher arquivos", só o primeiro era carregado. Agora todos são processados (também ao arrastar).

## 1.4.0 — 03/12/2026

### Novas correções
- **M210/M610 conferidos com os documentos:** corrige o erro do PVA "Deverá existir um registro M210/M610 para cada Código de Contribuição Social e Alíquota informados nos documentos com CST de 01 a 05" e as diferenças em VL_REC_BRT e VL_BC_CONT.
  - Soma os itens com CST 01 e 02 (A170, C170, C175, C181/C185, D201/D205) por código de contribuição (01/51, 02/52) e alíquota, como o PVA faz.
  - Cria as linhas que faltam, acerta receita e base, recalcula a contribuição e o M200/M600. Se o valor a recolher mudar, aparece no impacto fiscal.
  - Com ajustes, diferimento, alíquota por quantidade, cooperativa ou outros registros de receita no arquivo, só aponta a pendência.
- **COD_VER do 0000 com 3 dígitos:** "20" vira "020" (erro "A versão de leiaute apresentada não é válida para o período").
- **E115 com código inválido é removido mesmo com valor:** o PVA nunca aceita o código. Um aviso mostra o valor que deixou de ser declarado e os códigos vigentes da UF.

### Ajustes
- IND_FRT 3 e 4 do C100 (EFD ICMS/IPI) não geram mais aviso: a lista do catálogo estava desatualizada.

## 1.3.1 — 03/12/2026

### Visual
- **Logo própria:** o "S" entre as barras "|" do formato SPED, no cabeçalho, no ícone da aba do navegador e na imagem de prévia do link.

## 1.3.0 — 03/12/2026

### Novas validações
- **Campos conferidos pelos Guias Práticos:** o sistema agora confere o leiaute de 468 registros (EFD ICMS/IPI 3.2.4 e EFD-Contribuições 1.35): tipo numérico, casas decimais, tamanho e valores válidos de cada campo (ex.: IND_PGTO, TIPO_ITEM, COD_SIT, COD_MOD, IND_FRT).
  - Aparece como aviso em "Leiaute (Guia Prático)", com a página do Guia para conferir. Não altera nada no arquivo.
  - Registros com quantidade de campos diferente do Guia (outra versão de leiaute) não são conferidos, para evitar alarme falso.
  - Problema repetido em muitas linhas é mostrado 3 vezes, com o total.
  - Pode ser desligado por cliente em "Conferir campos pelo Guia Prático".

## 1.2.0 — 03/12/2026

### Novas correções
- **E115 — código de informação adicional da apuração:** o código agora é conferido na tabela 5.2 da UF do contribuinte (as mesmas tabelas do PVA EFD ICMS/IPI), inclusive a vigência no período.
  - Código de outra UF, inexistente ou vencido com **valor zero**: o E115 é removido.
  - UF sem tabela publicada (ex.: SP, CE, PE): o E115 é removido, como manda o Guia Prático.
  - Código inválido **com valor**: vira pendência, mostrando os códigos vigentes da UF para corrigir no ERP.
  - Corrige o erro do PVA "Código inválido. Utilizar código da Tabela de Informações Adicionais da Apuração - Valores Declaratórios". Registro só declaratório: nenhum imposto é alterado.

## 1.1.0 — 03/12/2026

### Novidades
- **Aviso de versão nova:** quando sair uma atualização, aparece um aviso com o botão "Atualizar agora".
- **Exemplo de demonstração:** o link "ou veja funcionando com um arquivo de exemplo" mostra o sistema corrigindo um SPED fictício, sem cadastrar cliente nem baixar nada.
- Ícone, descrição e imagem de prévia ao compartilhar o link (WhatsApp, Teams, e-mail).
- Rodapé com link para o código, para esta lista de mudanças e com os créditos.

## 1.0.0 — 03/12/2026

Primeira versão publicada.

### Correções automáticas
- Formatos de campos (CNPJ, CPF, CEP, IE, datas e valores), ordem dos blocos, blocos ausentes e totalizadores (X990, bloco 9).
- Cadastros sem uso (0150, 0190, 0200, 0400, 0450, 0460) e notas canceladas, denegadas e inutilizadas.
- **EFD-Contribuições:**
  - CST de crédito (50–56) com alíquota zero → CST 70, sem diferença fiscal. Corrige o erro "Deverá existir um M100/M500".
  - Monofásicos com crédito → CST 70, com o crédito retirado.
  - CFOP sem direito a crédito (bonificação, brinde, amostra, comodato etc.) → CST 98.
  - Recálculo do bloco M: M100/M105, M500/M505, M200/M600 e M205/M605.
  - Banner com o impacto fiscal das correções.

### Para o escritório
- **Ajustes por cliente**, guardados pelo CNPJ. A filial usa os ajustes da matriz. Dá para exportar e importar a lista de clientes.
- **Pasta por empresa:** no Chrome e no Edge salva direto em `Pasta\Empresa\`. Nos outros navegadores baixa um `.zip` já separado por empresa.
- Relatório de pendências em CSV.
