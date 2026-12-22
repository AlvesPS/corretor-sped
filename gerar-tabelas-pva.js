// Extrai das tabelas externas do PVA EFD ICMS/IPI (instalado nesta máquina) as tabelas que o motor
// usa e grava entre os marcadores <tabelas-pva> do sped-engine.js:
//   TAB_INF_ADIC — 5.2  Informações Adicionais da Apuração (E115), por UF
//   TAB_AJ_DOC   — 5.3  Ajustes/Benefícios/Incentivos de documentos fiscais (C197, C597, D197...), por UF
//   TAB_COD_REC  — Códigos de receita da UF (E116.COD_REC), por UF
//   TAB_CFOP     — CFOP (C170, C190, C590, D190, D590); sem data = desde 01/01/2009
//   TAB_CEST     — Código Especificador da Substituição Tributária (0200.CEST)
// Formato de cada item: CÓDIGO[:DT_INI[-DT_FIM]] (datas ddmmaaaa). Para a 5.3 guarda também uma marca
// "s" nos códigos de crédito de compra do Simples Nacional (usada para sugerir/corrigir códigos inválidos).
// Uso: node gerar-tabelas-pva.js ["pasta TabelasExternas"]   (depois: node atualizar-motor.js)
const fs = require('fs');
const path = require('path');
const dir = process.argv[2] || 'C:/Arquivos de Programas RFB/Programas SPED/Fiscal/recursos/TabelasExternas';

function ultimas(tabela) {
  const ult = {};
  const re = new RegExp(`^SPEDFISCAL_([A-Z]{2}|GLOBAL)\\$${tabela}\\$(\\d+)\\$`);
  for (const n of fs.readdirSync(dir)) {
    const m = n.match(re);
    if (m && (!ult[m[1]] || +m[2] > ult[m[1]].v)) ult[m[1]] = { v: +m[2], n };
  }
  return ult;
}
function linhas(arquivo) {
  return fs.readFileSync(path.join(dir, arquivo), 'latin1').split(/\r?\n/).slice(1).filter((l) => l.includes('|')).map((l) => l.split('|').map((x) => x.trim()));
}
const item = (f, extra = '') => f[0] + (f[2] ? ':' + f[2] + (f[3] ? '-' + f[3] : '') : '') + extra;

let js = '  // <tabelas-pva> gerado por gerar-tabelas-pva.js a partir das tabelas externas do PVA EFD ICMS/IPI.\n';
js += `  // Extraído em ${new Date().toISOString().slice(0, 10)}. Não editar à mão. UF fora da lista = sem tabela publicada.\n`;

const resumo = [];
for (const [nome, tabela, marca] of [['TAB_INF_ADIC', 'INF_ADIC_APUR'], ['TAB_AJ_DOC', 'AJ_BENEF_INCENTIVO', true], ['TAB_COD_REC', 'REC_REF_OBRIGACAO']]) {
  const ult = ultimas(tabela);
  js += `  const ${nome} = {\n`;
  let n = 0;
  for (const uf of Object.keys(ult).filter((u) => u !== 'GLOBAL').sort()) {
    const vistos = new Set();
    const itens = [];
    for (const f of linhas(ult[uf].n)) {
      const k = item(f);
      if (vistos.has(k)) continue; // mesmo código e vigência repetidos com descrições diferentes
      vistos.add(k);
      itens.push(item(f, marca && /SIMPLES NACIONAL/i.test(f[1]) && /CR[EÉ]DITO/i.test(f[1]) ? 's' : ''));
    }
    n += itens.length;
    js += `    ${uf}: '${itens.join(',')}',\n`;
  }
  js += '  };\n';
  resumo.push(`${nome}: ${Object.keys(ult).length} UFs, ${n} códigos`);
}
const cest = ultimas('COD_CEST').GLOBAL;
const cods = linhas(cest.n).map((f) => item(f));
js += `  const TAB_CEST = '${cods.join(',')}';\n`;
resumo.push(`TAB_CEST: ${cods.length} códigos (versão ${cest.v})`);
const cfop = ultimas('CFOP').GLOBAL;
const cfops = [...new Set(linhas(cfop.n).filter((f) => /^\d{4}$/.test(f[0])).map((f) => item(f).replace(':01012009', '')))];
js += `  const TAB_CFOP = '${cfops.join(',')}';\n`;
resumo.push(`TAB_CFOP: ${cfops.length} códigos (versão ${cfop.v})`);
js += '  // </tabelas-pva>\n';

const alvo = path.join(__dirname, 'sped-engine.js');
const motor = fs.readFileSync(alvo, 'utf8');
const re = /  \/\/ <tabelas-pva>[\s\S]*?\/\/ <\/tabelas-pva>\r?\n/;
if (!re.test(motor)) throw new Error('Marcadores <tabelas-pva> não encontrados no sped-engine.js');
fs.writeFileSync(alvo, motor.replace(re, () => js));
console.log(resumo.join('\n') + `\nGravado no sped-engine.js (${(js.length / 1024).toFixed(0)} KB)`);
