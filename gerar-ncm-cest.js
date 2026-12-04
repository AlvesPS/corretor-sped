// Grava a tabela NCM -> CEST (Convênio ICMS 142/18) entre os marcadores <ncm-cest> do sped-engine.js.
// Entrada: arquivo de texto no formato  CEST:NCM NCM NCM,CEST:NCM ...  (CEST com 7 dígitos, NCM com 8).
// Uso: node gerar-ncm-cest.js ncm-cest.txt   (depois: node atualizar-motor.js)
const fs = require('fs');
const path = require('path');
const txt = fs.readFileSync(process.argv[2], 'utf8').trim();
let n = 0;
for (const g of txt.split(',')) {
  const [c, ns] = g.split(':');
  if (!/^\d{7}$/.test(c) || !ns) throw new Error(`Grupo inválido: ${g.slice(0, 40)}`);
  for (const ncm of ns.split(' ')) { if (!/^\d{8}$/.test(ncm)) throw new Error(`NCM inválido: ${ncm}`); n++; }
}
const bloco = '  // <ncm-cest> gerado por gerar-ncm-cest.js (CEST por NCM, Convênio ICMS 142/18). Não editar à mão.\n'
  + `  const TAB_NCM_CEST = '${txt}';\n  // </ncm-cest>\n`;
const alvo = path.join(__dirname, 'sped-engine.js');
const motor = fs.readFileSync(alvo, 'utf8');
const re = /  \/\/ <ncm-cest>[\s\S]*?\/\/ <\/ncm-cest>\r?\n/;
if (!re.test(motor)) throw new Error('Marcadores <ncm-cest> não encontrados no sped-engine.js');
fs.writeFileSync(alvo, motor.replace(re, () => bloco));
console.log(`Tabela NCM -> CEST com ${n} NCMs gravada no sped-engine.js`);
