// Copia o sped-engine.js para dentro do index.html, para que a página funcione
// sozinha (um único arquivo, sem depender de outros arquivos ao lado).
// Uso: node atualizar-motor.js   (rodar sempre que alterar o sped-engine.js)
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const motor = fs.readFileSync(path.join(dir, 'sped-engine.js'), 'utf8').replace(/<\/script/gi, '<\/script');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
const re = /<script id="motor">[\s\S]*?<\/script>/;
if (!re.test(html)) throw new Error('Marcador <script id="motor"> não encontrado no index.html');
fs.writeFileSync(path.join(dir, 'index.html'), html.replace(re, () => `<script id="motor">\n${motor}\n</script>`));
console.log('Motor embutido no index.html');
