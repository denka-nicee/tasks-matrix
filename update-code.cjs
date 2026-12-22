const fs = require('fs');

// 6. src/i18n/en.ts
let en = fs.readFileSync('src/i18n/en.ts', 'utf8');
en = en.replace(/'view\.title': 'Task Matrix'/g, "'view.title': 'Auto Eisenhower Matrix'");
en = en.replace(/'ribbon\.dashboard': 'Open Task Matrix'/g, "'ribbon.dashboard': 'Open Auto Eisenhower Matrix'");
fs.writeFileSync('src/i18n/en.ts', en, 'utf8');

// 7. src/i18n/ru.ts
let ru = fs.readFileSync('src/i18n/ru.ts', 'utf8');
ru = ru.replace(/'view\.title': 'Матрица задач'/g, "'view.title': 'Автоматическая матрица Эйзенхауэра'");
ru = ru.replace(/'ribbon\.dashboard': 'Открыть Task Matrix'/g, "'ribbon.dashboard': 'Открыть автоматическую матрицу Эйзенхауэра'");
fs.writeFileSync('src/i18n/ru.ts', ru, 'utf8');

// 8. Рекурсивно обновим все .ts файлы в src/
function walkDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = dir + '/' + entry.name;
    if (entry.isDirectory()) {
      walkDir(fullPath);
    } else if (entry.name.endsWith('.ts')) {
      let content = fs.readFileSync(fullPath, 'utf8');
      let oldContent = content;
      content = content.replace(/Task Matrix/g, 'Auto Eisenhower Matrix');
      if (content !== oldContent) {
        fs.writeFileSync(fullPath, content, 'utf8');
        console.log('Updated:', fullPath);
      }
    }
  }
}
walkDir('src');

console.log('Updated source files');
