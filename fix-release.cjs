const fs = require('fs');
const path = '.github/workflows/release.yml';
let content = fs.readFileSync(path, 'utf8');
content = content.replace(/Task Matrix: Eisenhower matrix/g, 'Auto Eisenhower Matrix: Eisenhower matrix');
fs.writeFileSync(path, content, 'utf8');
console.log('Updated release.yml');
