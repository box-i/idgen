// 公网版构建脚本：从本地「测试工具集」完整版裁剪出【仅含身份证生成器】的单页。
// 源文件含公司内网接口（IP / 路径 / 表名），绝不能原样上传；本脚本按结构标记裁剪并做敏感信息断言。
// 用法：node build.mjs [源文件路径]   默认读桌面的 身份证号生成器.html，输出到同目录 index.html
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(process.argv[2] || 'C:/Users/admin/Desktop/身份证号生成器.html');
const OUT = resolve(HERE, 'index.html');
const REPO_URL = 'https://github.com/box-i/idgen';

const raw = readFileSync(SRC, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
let text = raw.replace(/\r\n/g, '\n');
const beforeLines = text.split('\n').length;

// ---------- 小工具：每一步替换/裁剪都必须恰好命中，否则直接失败 ----------
function replaceOnce(from, to, label) {
  const n = text.split(from).length - 1;
  if (n !== 1) throw new Error(`[build] 「${label}」期望命中 1 处，实际 ${n} 处`);
  text = text.replace(from, () => to);
}
function replaceReOnce(re, to, label) {
  const m = text.match(new RegExp(re.source, `g${re.flags.replace('g', '')}`));
  if (!m || m.length !== 1) throw new Error(`[build] 「${label}」期望命中 1 处，实际 ${m ? m.length : 0} 处`);
  text = text.replace(re, () => to);
}
function cutLines(startLine, endLine, label, { includeEnd = false } = {}) {
  const lines = text.split('\n');
  const starts = lines.map((l, i) => (l === startLine ? i : -1)).filter(i => i >= 0);
  if (starts.length !== 1) throw new Error(`[build] 「${label}」起点期望唯一，实际 ${starts.length} 处`);
  const s = starts[0];
  let e = -1, hits = 0;
  for (let i = s + 1; i < lines.length; i++) if (lines[i] === endLine) { hits++; if (e < 0) e = i; }
  if (hits < 1) throw new Error(`[build] 「${label}」终点未找到`);
  lines.splice(s, e - s + (includeEnd ? 1 : 0));
  text = lines.join('\n');
  return e - s + (includeEnd ? 1 : 0);
}

// ---------- 1. 头部：标题 / 描述 / 不进搜索引擎 ----------
replaceReOnce(/<title>[^<]*<\/title>/, '<title>身份证号生成器 · 测试数据（非真实号码）</title>', 'title');
// 顶栏「证件卡」logo 改成自带的 SVG 图标（data URI，零请求），避免浏览器去要 /favicon.ico 得到 404
const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
  + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#7c3aed"/></linearGradient></defs>'
  + '<rect width="24" height="24" rx="6" fill="url(#g)"/>'
  + '<g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
  + '<rect x="3.5" y="6" width="17" height="12" rx="2.5"/><circle cx="9" cy="12" r="1.8"/>'
  + '<path d="M6.5 16c.6-1.5 1.6-2.2 2.5-2.2s1.9.7 2.5 2.2"/><path d="M14.5 10h4M14.5 12.5h3M14.5 15h2.4"/></g></svg>';
replaceOnce(
  '<meta name="viewport" content="width=device-width, initial-scale=1.0">\n',
  '<meta name="viewport" content="width=device-width, initial-scale=1.0">\n'
  + '<meta name="description" content="身份证号生成器（测试数据）：按 GB 11643-1999 校验规则生成可通过标准校验的 18 位测试号码，'
  + '支持省份、年龄段、认证结果（第 17 位）筛选与本地去重。纯前端本地生成，不上传任何数据。">\n'
  + '<meta name="robots" content="noindex">\n'
  + `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(FAVICON_SVG)}">\n`,
  'meta description / robots / icon',
);
replaceOnce('<head>\n', '<head>\n<!-- 本文件由 build.mjs 自动生成，请勿手改；要改请改源文件后重新构建 -->\n', '生成标记');

// ---------- 2. 顶栏：单一工具的标题与副标题 ----------
replaceOnce('<h1>测试工具集</h1>', '<h1>身份证号生成器</h1>', 'h1');
replaceReOnce(/<p>身份证号生成[^<]*<\/p>/, '<p>联调 / 接口测试 / 演示用测试数据 · 纯前端本地生成，不上传任何数据</p>', '副标题');

// ---------- 3. 去掉侧栏导航（只剩一个工具，侧栏没有存在意义） ----------
const navLines = cutLines('  <nav class="side" id="sideNav">', '  </nav>', '侧栏导航', { includeEnd: true });
replaceOnce(
  '.shell{display:grid;grid-template-columns:200px minmax(0,1fr);',
  '.shell{display:grid;grid-template-columns:minmax(0,1fr);',
  'shell 单列',
);

// ---------- 4. 去掉 4 个内网工具视图（老账号 / 解绑 / 激活 / 换绑） ----------
const viewLines = cutLines('  <!-- ============ 老账号生成器 ============ -->', '  </div><!-- /content -->', '内网工具视图');

// ---------- 5. 去掉内网工具 JS（视图切换 ~ 账号激活状态变更），保留前面身份证生成逻辑与末尾事件绑定 ----------
const jsLines = cutLines('/* ================= 工具视图切换 ================= */', '/* ================= 事件 ================= */', '内网工具 JS');

// ---------- 6. 失败提示去掉「请联系旧梦」：公网访客不认识维护人，也没有联系渠道 ----------
replaceReOnce(/const OWNER='[^']*';\n/, '', 'OWNER 常量');
replaceReOnce(
  /function failToast\(what,reason\)\{[^\n]*\}/,
  "function failToast(what,reason){ toast(what+'失败'+(reason?'：'+reason:''),'err'); }",
  'failToast 去联系人',
);
replaceReOnce(/失败提示要读完原因和「请联系旧梦」，停留最久/, '失败提示要读完原因，停留最久', 'TOAST_MS 注释');
replaceReOnce(/「X失败：原因，请联系旧梦」/, '「X失败：原因」', 'failToast 注释');

// ---------- 7. 页脚补一条公网说明：纯前端、数据不出浏览器、源码地址 ----------
replaceOnce(
  '          <li>仅限系统联调、接口测试、演示等非生产场景。禁止用于实名认证欺骗或任何违法违规用途。</li>\n',
  '          <li>仅限系统联调、接口测试、演示等非生产场景。禁止用于实名认证欺骗或任何违法违规用途。</li>\n'
  + `          <li>本站为纯前端静态页面（<a href="${REPO_URL}" target="_blank" rel="noopener" style="color:var(--brand-ink)">源码</a>），`
  + '生成与去重记录全部在浏览器本地完成，不向任何服务器发送数据。</li>\n',
  '页脚公网说明',
);

// ---------- 8. 窄屏修复：.res 是 grid 子项，默认 min-width:auto 会被定宽表格撑到最小内容宽（约 923px），
//                .tablebox 自己的 overflow-x:auto 永远触发不了，变成整页溢出。放开后由 .tablebox 内部滚动，表格布局不动 ----------
replaceOnce(
  '</style>',
  '  /* 公网版补充：放开 grid 子项的最小宽度，让 .tablebox 的横向滚动在窄屏生效 */\n'
  + '  .content,.res{min-width:0}\n'
  + '  /* 公网版补充（仅窄屏）：顶栏标签不参与挤压、放不下就整组换行，避免被压成竖排单字 */\n'
  + '  @media(max-width:960px){\n'
  + '    header{flex-wrap:wrap}\n'
  + '    .head-tag{margin-left:auto}\n'
  + '    .pill{white-space:nowrap}\n'
  + '  }\n'
  + '</style>',
  '窄屏 min-width 修复',
);

// ---------- 断言：产物里绝不能残留任何内网信息 / 网络请求 ----------
const BANNED = [
  [/10\.\d{1,3}\.\d{1,3}\.\d{1,3}/, '内网 IP'],
  [/\/urs\/|oldacct|testunbind|query_table|UNACTIVE_TBL|tbl_change_phone/i, '内网接口路径 / 表名'],
  [/老账号|解绑|换绑|激活状态|内网|通行证|旧梦|战盟|\bdyt\b/, '内网工具相关文案'],
  [/sideNav|switchView|VIEW_KEYS|callApi|netGet|showResult|OWNER/, '内网工具 JS 残留'],
  [/\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/, '网络请求'],
];
for (const [re, label] of BANNED) {
  const m = text.match(re);
  if (m) throw new Error(`[build] 断言失败：产物残留「${label}」→ ${JSON.stringify(m[0])}`);
}

// 所有 $('xxx') / getElementById('xxx') 引用的 id 必须真实存在（防止裁掉节点后 JS 空引用）
const ids = new Set([...text.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const refs = new Set([
  ...[...text.matchAll(/\$\('([A-Za-z0-9_-]+)'\)/g)].map(m => m[1]),
  ...[...text.matchAll(/getElementById\('([A-Za-z0-9_-]+)'\)/g)].map(m => m[1]),
]);
const missing = [...refs].filter(id => !ids.has(id));
if (missing.length) throw new Error(`[build] 断言失败：JS 引用了不存在的 id → ${missing.join(', ')}`);

// 脚本语法只解析不执行
const scripts = [...text.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length !== 2) throw new Error(`[build] 期望 2 个 <script> 块，实际 ${scripts.length}`);
for (const s of scripts) new vm.Script(s);

const out = text.replace(/\n/g, eol);
writeFileSync(OUT, out);
const afterLines = out.split(eol === '\r\n' ? /\r?\n/ : '\n').length;
console.log(JSON.stringify({
  src: SRC, out: OUT, bytes: Buffer.byteLength(out),
  lines: { before: beforeLines, after: afterLines },
  removed: { nav: navLines, views: viewLines, js: jsLines },
  checks: { banned: 'ok', idRefs: `${refs.size} 个 id 引用全部存在`, syntax: `${scripts.length} 个 script 解析通过` },
}, null, 2));
