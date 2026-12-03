// Copia o sped-engine.js para dentro do index.html, para que a página funcione
// sozinha (um único arquivo, sem depender de outros arquivos ao lado), e grava o
// version.json que a página publicada consulta para avisar "nova versão disponível".
// Uso: node atualizar-motor.js   (rodar sempre que alterar o sped-engine.js)
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const fonte = fs.readFileSync(path.join(dir, 'sped-engine.js'), 'utf8');
const motor = fonte.replace(/<\/script/gi, '<\/script');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const re = /<script id="motor">[\s\S]*?<\/script>/;
if (!re.test(html)) throw new Error('Marcador <script id="motor"> não encontrado no index.html');
fs.writeFileSync(path.join(dir, 'index.html'), html.replace(re, () => `<script id="motor">\n${motor}\n</script>`));

const versao = (fonte.match(/const VERSION = '([^']+)'/) || [])[1];
if (!versao) throw new Error('VERSION não encontrada no sped-engine.js');
fs.writeFileSync(path.join(dir, 'version.json'), JSON.stringify({ versao, data: new Date().toISOString().slice(0, 10) }) + '\n');
console.log(`Motor v${versao} embutido no index.html e version.json atualizado`);
