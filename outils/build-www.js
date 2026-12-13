// Fabrique www/index.html : la version PC (web/app.html) sans recettes + les ajouts mobiles.
const fs = require('fs');
const lire = f => fs.readFileSync(f, 'utf8');
let h = lire('web/app.html')
  .replace('__DATA__', () => lire('web/vide.json').replace(/</g, '\\u003c'))
  .replace('viewport" content="width=device-width,initial-scale=1"', 'viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"')
  .replace('\ninit();\n', '\nconst pret = init();\n')
  .replace('</style>', () => lire('web/mobile.css') + '</style>')
  .replace('</body>', () => '<script>\n' + lire('web/mobile.js') + '</script></body>');
if (!h.includes('const pret = init()')) throw new Error('init() introuvable dans web/app.html');
fs.mkdirSync('www', { recursive: true });
fs.writeFileSync('www/index.html', h);
