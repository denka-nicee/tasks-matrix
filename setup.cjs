const fs = require('fs');

// 1. manifest.json
let m = fs.readFileSync('manifest.json', 'utf8');
m = m.replace(/"id": "task-matrix-eisenhower"/, '"id": "auto-eisenhower-matrix"');
m = m.replace(/"name": "Task Matrix"/, '"name": "Auto Eisenhower Matrix"');
m = m.replace(/"description": "Eisenhower matrix and auto-sorted task lists from your Markdown notes\."/g, '"description": "Auto-Eisenhower matrix and auto-sorted task lists from your Markdown notes."');
m = m.replace(/"version": "1\.2\.0"/, '"version": "1.3.0"');
fs.writeFileSync('manifest.json', m, 'utf8');

// 2. package.json
let p = fs.readFileSync('package.json', 'utf8');
p = p.replace(/"name": "task-matrix-eisenhower"/, '"name": "auto-eisenhower-matrix"');
p = p.replace(/"description": "Eisenhower matrix and auto-sorted task lists for Obsidian\."/g, '"description": "Auto-Eisenhower matrix and auto-sorted task lists for Obsidian."');
p = p.replace(/"version": "1\.2\.0"/, '"version": "1.3.0"');
fs.writeFileSync('package.json', p, 'utf8');

// 3. versions.json
let v = fs.readFileSync('versions.json', 'utf8');
v = v.replace(/"1\.2\.0": "1\.13\.0"/, '"1.2.0": "1.13.0",\n\t"1.3.0": "1.13.0"');
fs.writeFileSync('versions.json', v, 'utf8');

console.log('Updated config files');
