// Bundles src/ into the two files people actually open: game.html and launcher.html.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(root, f), 'utf8');
const pkg = JSON.parse(rd('package.json')), FONT = new Function(rd('src/font-data.js') + ';return FONT')(), font = require('./font.js')(FONT).toString('base64');
const fill = (s, map) => s.replace(/\{\{(\w+)\}\}/g, (m, k) => { if (!(k in map)) throw new Error('unknown placeholder ' + m); return map[k]; });
const js = ['font-data', 'sprites', 'atlas', 'data', 'sim', 'net', 'audio', 'render', 'ui', 'main'].map(f => rd(`src/${f}.js`)).join('\n');
if (/<\/script/i.test(js)) throw new Error('source contains a closing script tag');
new Function(js); // syntax check before anything is written
const base = { VERSION: pkg.version, FONT: font, REPO: pkg.repo, BRANCH: pkg.branch };
const out = { 'game.html': fill(rd('src/game.html'), { ...base, CSS: fill(rd('src/style.css'), base), JS: js }) };
if (fs.existsSync(path.join(root, 'src/launcher.html'))) out['launcher.html'] = fill(rd('src/launcher.html'), base);
for (const f in out) { fs.writeFileSync(path.join(root, f), out[f]); console.log(f.padEnd(14), (out[f].length / 1024).toFixed(0) + ' KB', 'v' + pkg.version); }
