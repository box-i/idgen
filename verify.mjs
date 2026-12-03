// 本地运行时验证：系统 Chrome 加载构建产物，确认能生成、没有任何网络/剪贴板/弹窗副作用、侧栏已去掉，并出截图。
// 用法：node verify.mjs   产物在 _verify/（desktop.png / mobile.png / result.json）
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'C:/Users/admin/recharge-demo/node_modules/playwright-core');
const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '_verify');
mkdirSync(OUT, { recursive: true });
const url = 'file:///' + resolve(HERE, 'index.html').replace(/\\/g, '/');

const results = [];
const check = (ok, msg) => { results.push({ ok, msg }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  // 副作用全部打桩并计数：公网版不该发起任何网络请求 / 写剪贴板 / 开新窗口
  await page.addInitScript(() => {
    window.__stubs = { fetch: 0, clipboard: 0, open: 0 };
    window.fetch = () => { window.__stubs.fetch++; return Promise.reject(new Error('stubbed')); };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => { window.__stubs.clipboard++; return Promise.resolve(); } }, configurable: true });
    window.open = () => { window.__stubs.open++; return null; };
  });
  const consoleErrors = [], pageErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(String(e)));

  await page.goto(url);
  await page.waitForSelector('#tbody tr');
  const firstId = () => page.$eval('#tbody tr .row-copy', el => el.dataset.id);

  check((await page.title()).includes('身份证号生成器'), `标题：${await page.title()}`);
  check((await page.$eval('h1', el => el.textContent.trim())) === '身份证号生成器', 'h1 = 身份证号生成器');
  check((await page.$$('.side, #sideNav')).length === 0, '侧栏导航已移除');
  check((await page.$$('section.view')).length === 1, '页面只剩 1 个视图');
  check(await page.$eval('#view-idgen', el => el.classList.contains('active')), '身份证视图为激活态');

  const rows0 = await page.$$eval('#tbody tr', trs => trs.length);
  check(rows0 >= 1, `打开即自动生成 ${rows0} 行`);
  const id0 = await firstId();
  check(/^\d{17}[\dX]$/.test(id0), `首行号码格式合法：${id0}`);

  await page.click('#gen');
  await page.waitForTimeout(300);
  const rows1 = await page.$$eval('#tbody tr', trs => trs.length);
  const id1 = await firstId();
  check(rows1 >= 1, `点击生成后 ${rows1} 行`);
  check(id1 !== id0, `去重生效：再次生成号码不同（${id0} → ${id1}）`);
  const toast = await page.$eval('#toast', el => el.textContent.trim());
  check(toast.length > 0, `点击生成有回执提示：${toast}`);

  // 校验码算法复算：页面上前 20 行全部应通过 GB 11643-1999 加权 mod-11
  const ids = await page.$$eval('#tbody tr .row-copy', els => els.slice(0, 20).map(el => el.dataset.id));
  const W = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2], MAP = '10X98765432';
  const bad = ids.filter(id => MAP[id.slice(0, 17).split('').reduce((s, ch, i) => s + (+ch) * W[i], 0) % 11] !== id[17]);
  check(bad.length === 0, `校验码复算 ${ids.length} 个全部通过${bad.length ? '，异常：' + bad.join(',') : ''}`);

  await page.screenshot({ path: resolve(OUT, 'desktop.png'), fullPage: true });
  const cols = await page.$eval('.shell', el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  check(cols === 1, `桌面布局 .shell 为单列（${cols}）`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), '桌面无横向溢出');

  for (const w of [1280, 390]) {
    await page.setViewportSize({ width: w, height: w === 390 ? 844 : 800 });
    await page.waitForTimeout(200);
    const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
    check(scrollW <= w + 1, `宽度 ${w}px 无整页横向溢出（scrollWidth=${scrollW}）`);
    if (w === 390) {
      // 整页不溢出的同时，表格必须仍能在 .tablebox 内部滚动（而不是被压扁）
      const tb = await page.$eval('.tablebox', el => ({ sw: el.scrollWidth, cw: el.clientWidth, ox: getComputedStyle(el).overflowX }));
      check(tb.sw > tb.cw && tb.ox === 'auto', `表格在 .tablebox 内横向滚动（内容 ${tb.sw} > 可视 ${tb.cw}）`);
      await page.screenshot({ path: resolve(OUT, 'mobile.png'), fullPage: true });
    } else {
      await page.screenshot({ path: resolve(OUT, 'laptop-1280.png'), fullPage: true });
    }
  }

  const stubs = await page.evaluate(() => window.__stubs);
  check(stubs.fetch === 0 && stubs.clipboard === 0 && stubs.open === 0, `无副作用调用：fetch=${stubs.fetch} clipboard=${stubs.clipboard} open=${stubs.open}`);
  check(consoleErrors.length === 0, `控制台无报错${consoleErrors.length ? '：' + consoleErrors.join(' | ') : ''}`);
  check(pageErrors.length === 0, `无未捕获异常${pageErrors.length ? '：' + pageErrors.join(' | ') : ''}`);

  const failed = results.filter(r => !r.ok).length;
  writeFileSync(resolve(OUT, 'result.json'), JSON.stringify({ url, total: results.length, failed, results }, null, 2));
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  process.exitCode = failed ? 1 : 0;
} finally {
  await browser.close();
}
