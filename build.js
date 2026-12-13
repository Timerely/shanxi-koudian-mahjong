/**
 * 构建脚本：给所有 ES 模块的 import 追加版本号，强制浏览器拉新文件
 *
 * GitHub Pages 对 .js 缓存很顽固（transferSize=0 表示直接用本地缓存），
 * 改完前端刷新页面可能仍跑旧模块。
 *
 * 做法：把版本号写进 src/.version，import 时统一加 ?v=xxx
 * 运行：node build.js
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, 'src');
const VERSION_FILE = path.join(SRC, '.version');

// 读取或生成版本号
let version = process.argv[2];
if (!version) {
  try {
    version = fs.readFileSync(VERSION_FILE, 'utf8').trim();
  } catch {
    version = '';
  }
}
if (!version) {
  const d = new Date();
  version = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}-1`;
}
fs.writeFileSync(VERSION_FILE, version + '\n');

let changed = 0;
function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) { walk(p); continue; }
    if (!f.endsWith('.js')) continue;

    let src = fs.readFileSync(p, 'utf8');
    const orig = src;

    // import ... from './xxx.js'  →  './xxx.js?v=VERSION'
    src = src.replace(
      /(from\s+['"])(\.\.?\/[^'"]+?\.js)(['"])/g,
      (m, a, path, b) => {
        if (path.includes('?v=')) return m;
        return `${a}${path}?v=${version}${b}`;
      }
    );
    // import('./xxx.js') 动态导入
    src = src.replace(
      /(import\(\s*['"])(\.\.?\/[^'"]+?\.js)(['"])/g,
      (m, a, path, b) => {
        if (path.includes('?v=')) return m;
        return `${a}${path}?v=${version}${b}`;
      }
    );

    if (src !== orig) {
      fs.writeFileSync(p, src);
      changed++;
      console.log('  ✓', path.relative(__dirname, p));
    }
  }
}

console.log(`版本号: ${version}`);
walk(SRC);
console.log(`已更新 ${changed} 个文件的 import`);

// 同步 index.html 的入口版本号
const idxPath = path.join(__dirname, 'index.html');
let idx = fs.readFileSync(idxPath, 'utf8');
idx = idx.replace(/main\.js\?v=[0-9a-zA-Z-]+/, `main.js?v=${version}`);
fs.writeFileSync(idxPath, idx);
console.log(`index.html 入口已指向 main.js?v=${version}`);
