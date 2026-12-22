const fs = require('fs');

// 1. manifest.json
let m = fs.readFileSync('manifest.json', 'utf8');
m = m.replace(/"version": "1\.3\.0"/, '"version": "1.3.1"');
fs.writeFileSync('manifest.json', m, 'utf8');

// 2. package.json
let p = fs.readFileSync('package.json', 'utf8');
p = p.replace(/"version": "1\.3\.0"/, '"version": "1.3.1"');
fs.writeFileSync('package.json', p, 'utf8');

// 3. versions.json
let v = fs.readFileSync('versions.json', 'utf8');
v = v.replace(/"1\.3\.0": "1\.13\.0"/, '"1.3.0": "1.13.0",\n\t"1.3.1": "1.13.0"');
fs.writeFileSync('versions.json', v, 'utf8');

console.log('Bumped to 1.3.1');
