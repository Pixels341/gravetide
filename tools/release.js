// node tools/release.js [version] ["what changed"]: bump, build, test, commit, push. Launchers update on their next start.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), root = path.join(__dirname, '..');
const run = (c, ...a) => execFileSync(c, a, { cwd: root, stdio: 'inherit' }), file = path.join(root, 'package.json'), before = fs.readFileSync(file, 'utf8'), pkg = JSON.parse(before);
const next = process.argv[2] || pkg.version.replace(/\d+$/, n => +n + 1); if (!/^\d+\.\d+\.\d+$/.test(next)) { console.error('Version must look like 1.2.3'); process.exit(1); }
try { fs.writeFileSync(file, before.replace(`"version": "${pkg.version}"`, `"version": "${next}"`)); run('node', 'tools/build.js'); run('node', 'tools/nettest.js'); }
catch (e) { fs.writeFileSync(file, before); console.error('\nNot released: the build or test failed.'); process.exit(1); }
run('git', 'add', '-A'); run('git', 'commit', '-m', `Release ${next}`, ...(process.argv[3] ? ['-m', process.argv[3]] : [])); run('git', 'push'); console.log(`\nReleased ${next}.`);
