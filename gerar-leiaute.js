// Gera, a partir do catálogo de regras dos Guias Práticos (catalogo_erros_sped.json), a tabela
// compacta de leiaute que o motor usa para conferir tipo, tamanho, casas decimais e valores válidos
// de cada campo. Grava entre os marcadores <leiaute-guia> do sped-engine.js.
// Uso: node gerar-leiaute.js caminho/do/catalogo_erros_sped.json   (depois: node atualizar-motor.js)
const fs = require('fs');
const path = require('path');
const cat = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const TIPO = { fiscal: 'ICMS', contribuicoes: 'CONTRIB' };
const campos = { ICMS: {}, CONTRIB: {} };
const paginas = { ICMS: {}, CONTRIB: {} };
const versoes = {};

for (const r of cat.regras) {
  if (r.natureza !== 'Restrição da tabela de campos') continue;
  const m = r.instrucao_documentada.match(/^Campo (\d+) \(([^)]*)\): tipo ([CN]); tamanho ([^;]+); casas decimais ([^.]+)\./);
  if (!m) continue;
  const t = TIPO[r.escrituracao];
  versoes[t] = r.versao_fonte;
  const n = +m[1];
  if (n < 2) continue; // REG
  const tam = m[4].trim();
  const dec = m[5].trim();
  const reg = r.registro;
  const spec = m[2].replace(/\s+/g, '') + ' ' + m[3] + (/^\d+/.test(tam) ? parseInt(tam, 10) : '') + (/\*/.test(tam) && /^\d+/.test(tam) ? '*' : '') + (/^\d+$/.test(dec) ? '.' + +dec : '');
  const L = (campos[t][reg] = campos[t][reg] || {});
  (L[n] = L[n] || []).push(spec);
  if (!paginas[t][reg]) paginas[t][reg] = r.pagina_pdf;
}

// Valores válidos documentados ("Valores Válidos: [0, 1]")
const valores = { ICMS: {}, CONTRIB: {} };
for (const r of cat.regras) {
  if (r.natureza !== 'Instrução de campo' || !r.campo_numero || +r.campo_numero < 2) continue;
  const m = r.instrucao_documentada.match(/Valores? [Vv]álidos?:?\s*\[([^\]]+)\]/);
  if (!m) continue;
  const bruto = m[1].replace(/[“”"’']/g, '');
  const itens = (bruto.includes(';') ? bruto.split(';') : bruto.split(/,|\s+e\s+|\.\s/)).map((x) => x.trim()).filter(Boolean);
  if (!itens.length || itens.some((x) => !/^[0-9A-Z,]{1,6}$/.test(x))) continue;
  (valores[TIPO[r.escrituracao]][r.registro] = valores[TIPO[r.escrituracao]][r.registro] || {})[+r.campo_numero] = itens.join(';');
}

// Correções de listas desatualizadas no catálogo (conferidas em arquivos aceitos pelo PVA).
// Chave: 'ESCRITURAÇÃO REG campo' → valores válidos, ou null para não conferir o campo.
const AJUSTES = {
  'ICMS C100 17': '0;1;2;3;4;9', // IND_FRT: 3 e 4 válidos desde 2018 (transporte próprio do remetente/destinatário)
};
for (const [k, v] of Object.entries(AJUSTES)) {
  const [t, reg, n] = k.split(' ');
  const o = (valores[t][reg] = valores[t][reg] || {});
  if (v === null) delete o[+n]; else o[+n] = v;
}

// Saída: REG: [página, qtd. de campos, 'NOME TIPO[tam][*][.dec][=v1;v2]|...'] — posição i da lista = campo i+2
let js = '  // <leiaute-guia> gerado por gerar-leiaute.js a partir do catálogo dos Guias Práticos\n';
js += `  // (EFD ICMS/IPI ${versoes.ICMS}, EFD-Contribuições ${versoes.CONTRIB}). Não editar à mão.\n`;
js += `  const GUIA_VERSAO = { ICMS: '${versoes.ICMS}', CONTRIB: '${versoes.CONTRIB}' };\n  const LEIAUTE_GUIA = {\n`;
for (const t of ['ICMS', 'CONTRIB']) {
  js += `    ${t}: {\n`;
  for (const reg of Object.keys(campos[t]).sort()) {
    const L = campos[t][reg];
    const max = Math.max(...Object.keys(L).map(Number));
    const lista = [];
    for (let n = 2; n <= max; n++) {
      const s = L[n] && L[n].length === 1 ? L[n][0] : ''; // posição duplicada no PDF = ambígua, não confere
      const v = s && valores[t][reg] && valores[t][reg][n];
      lista.push(s + (v ? '=' + v : ''));
    }
    js += `      '${reg}': [${paginas[t][reg]}, ${max}, '${lista.join('|')}'],\n`;
  }
  js += '    },\n';
}
js += '  };\n  // </leiaute-guia>\n';

const alvo = path.join(__dirname, 'sped-engine.js');
const motor = fs.readFileSync(alvo, 'utf8');
const re = /  \/\/ <leiaute-guia>[\s\S]*?\/\/ <\/leiaute-guia>\r?\n/;
if (!re.test(motor)) throw new Error('Marcadores <leiaute-guia> não encontrados no sped-engine.js');
fs.writeFileSync(alvo, motor.replace(re, () => js));
const nReg = Object.keys(campos.ICMS).length + Object.keys(campos.CONTRIB).length;
console.log(`Leiaute de ${nReg} registros gravado no sped-engine.js (${(js.length / 1024).toFixed(0)} KB)`);
