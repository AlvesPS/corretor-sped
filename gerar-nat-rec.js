// Extrai das tabelas do PVA EFD-Contribuições (instalado nesta máquina) os códigos de natureza da receita
// (NAT_REC, tabelas 4.3.10 a 4.3.16) e grava entre os marcadores <nat-rec> do sped-engine.js,
// agrupados pelo CST de PIS/COFINS em que cada tabela é usada (M410/M810).
// Uso: node gerar-nat-rec.js ["pasta recursos/tabelas"]   (depois: node atualizar-motor.js)
const fs = require('fs');
const path = require('path');
const dir = process.argv[2] || 'C:/Arquivos de Programas RFB/Programas SPED/EFDContribuicoes/recursos/tabelas';
const POR_CST = {
  '03': ['PROD_MONO_ALIQ_UNID'],
  '04': ['PROD_MONO_ALIQ_DIFER', 'PROD_MONO_ALIQ_UNID'],
  '05': ['PROD_ST'],
  '06': ['PROD_ALIQ_ZERO'],
  '07': ['OPER_COM_ISENCAO'],
  '08': ['OPER_SEM_INCIDENCIA'],
  '09': ['OPER_COM_SUSPENSAO'],
};
function codigos(tabela) {
  let ult = null;
  const re = new RegExp(`\\$SPEDPISCOFINS_${tabela}\\$(\\d+)\\$`);
  for (const n of fs.readdirSync(dir)) { const m = n.match(re); if (m && (!ult || +m[1] > ult.v)) ult = { v: +m[1], n }; }
  if (!ult) throw new Error(`Tabela ${tabela} não encontrada em ${dir}`);
  return fs.readFileSync(path.join(dir, ult.n), 'latin1').split(/\r?\n/).slice(1).map((l) => l.split('|')[0].trim()).filter((c) => /^\d{3}$/.test(c));
}
let js = '  // <nat-rec> gerado por gerar-nat-rec.js (códigos de NAT_REC das tabelas 4.3.10 a 4.3.16 do PVA EFD-Contribuições, por CST). Não editar à mão.\n  const TAB_NAT_REC = {\n';
const resumo = [];
for (const [cst, tabs] of Object.entries(POR_CST)) {
  const cods = [...new Set(tabs.flatMap(codigos))].sort();
  js += `    '${cst}': '${cods.join(',')}',\n`;
  resumo.push(`CST ${cst}: ${cods.length}`);
}
js += '  };\n  // </nat-rec>\n';
const alvo = path.join(__dirname, 'sped-engine.js');
const motor = fs.readFileSync(alvo, 'utf8');
const re = /  \/\/ <nat-rec>[\s\S]*?\/\/ <\/nat-rec>\r?\n/;
if (!re.test(motor)) throw new Error('Marcadores <nat-rec> não encontrados no sped-engine.js');
fs.writeFileSync(alvo, motor.replace(re, () => js));
console.log('NAT_REC gravado no sped-engine.js — ' + resumo.join('; '));
