const fs = require('fs');

// 4. README.md
let readme = fs.readFileSync('README.md', 'utf8');
readme = readme.replace(/# Task Matrix/g, '# Auto Eisenhower Matrix');
readme = readme.replace(/!\[Task Matrix dashboard\]/g, '![Auto Eisenhower Matrix dashboard]');
readme = readme.replace(/Enable \*\*Task Matrix\*\*/g, 'Enable **Auto Eisenhower Matrix**');
readme = readme.replace(/Settings → Task Matrix → General/g, 'Settings → Auto Eisenhower Matrix → General');
readme = readme.replace(/Opens or focuses the Task Matrix view/g, 'Opens or focuses the Auto Eisenhower Matrix view');
fs.writeFileSync('README.md', readme, 'utf8');

// 5. USER_GUIDE.md
let userguide = fs.readFileSync('USER_GUIDE.md', 'utf8');
userguide = userguide.replace(/# Task Matrix — руководство пользователя/g, '# Auto Eisenhower Matrix — руководство пользователя');
userguide = userguide.replace(/Настройки → Сторонние плагины → Task Matrix/g, 'Настройки → Сторонние плагины → Auto Eisenhower Matrix');
userguide = userguide.replace(/Настройки → Task Matrix → Основные/g, 'Настройки → Auto Eisenhower Matrix → Основные');
fs.writeFileSync('USER_GUIDE.md', userguide, 'utf8');

console.log('Updated docs');
