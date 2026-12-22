const fs = require('fs');
const path = require('path');

function updateFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  let oldContent = content;
  content = content.replace(/Task Matrix/g, 'Auto Eisenhower Matrix');
  content = content.replace(/task-matrix-eisenhower/g, 'auto-eisenhower-matrix');
  if (content !== oldContent) {
    fs.writeFileSync(filePath, content, 'utf8');
    return true;
  }
  return false;
}

function walkDir(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkDir(fullPath));
    } else if (entry.name.endsWith('.md') || entry.name.endsWith('.ts') || entry.name.endsWith('.json')) {
      results.push(fullPath);
    }
  }
  return results;
}

const dirs = ['human-tests', 'reports', 'tests'];
let updated = 0;
for (const dir of dirs) {
  if (fs.existsSync(dir)) {
    const files = walkDir(dir);
    for (const file of files) {
      if (updateFile(file)) {
        updated++;
        console.log('Updated:', file);
      }
    }
  }
}
console.log('Total updated:', updated);
