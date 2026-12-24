// Only launched by scripts/e2e_isolated.py against disposable data.
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { chromium } = require('playwright');

const url = process.env.AIROUTE_BROWSER_URL;
const password = process.env.AIROUTE_BROWSER_PASS;
const text = (page, label) => page.getByText(label, { exact: true });

async function admin(page) {
  await page.goto(url + '/#/login');
  await page.locator('form input[type=text]').fill('admin');
  await page.locator('form input[type=password]').fill(password);
  await page.locator('form button[type=submit]').click();
  await text(page, '运营总览').waitFor();
  await page.goto(url + '/#/keys');
  await text(page, '新建密钥').first().click();
  await page.getByPlaceholder('如 个人开发 / Cursor / Claude Code').fill('browser-check');
  await text(page, '¥10').click();
  await text(page, '60').click();
  await text(page, '确认创建').click();
  await text(page, '我已保存，关闭').click();
  await text(page, 'browser-check').waitFor();
  await text(page, '停用').click();
  await text(page, '启用').waitFor();
  console.log('Admin sign-in and key lifecycle passed');
}

async function providers(page) {
  await page.goto(url + '/#/channels');
  await text(page, '接入服务商').click();
  const name = page.getByPlaceholder('gpustack-primary');
  await name.fill('browser-provider');
  await page.getByPlaceholder(/GPUStack服务IP/).fill('http://mock:9002');
  await page.getByPlaceholder(/模型名称.*回车/).fill('browser-model');
  await text(page, '添加').click();
  await text(page, '确认接入').click();
  const row = page.getByRole('row').filter({ hasText: 'browser-provider' });
  const [probe] = await Promise.all([
    page.waitForResponse(r => /channels\/\d+\/test$/.test(r.url())),
    text(row, 'Ping').click(),
  ]);
  assert.equal(probe.status(), 200);
  await text(row, '编辑').click();
  await name.fill('edited-provider');
  await page.locator('form button[type=submit]').click();
  const edited = page.getByRole('row').filter({ hasText: 'edited-provider' });
  await text(edited, '删除').click();
  await text(page, '确认').click();
  await edited.waitFor({ state: 'detached' });

  await page.goto(url + '/#/models');
  const model = page.getByRole('row').filter({ hasText: 'gpt-4o' });
  await text(model, '配置分发').click();
  await page.locator('form input[type=number]').last().fill('0.01');
  await text(page, '保存').click();
  await page.getByText(/路由配置已保存/).waitFor();
  await page.goto(url + '/#/logs');
  await text(page, '网关内核运行日志').click();
  await text(page, '实时已连接').waitFor();
  console.log('Provider lifecycle, model route save and live logs passed');
}

async function layout(page) {
  await page.getByTitle('切换为深色模式').click();
  await text(page, 'EN').click();
  await page.locator('html.dark').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [tab, label] of [['channels', 'Add Channel'], ['reconciliation', 'Custom']]) {
    await page.goto(url + '/#/' + tab);
    await text(page, label).waitFor();
    if (tab === 'reconciliation') {
      await text(page, label).click();
      await text(page, 'Query').waitFor();
    }
    assert.ok(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth), tab);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTitle('Logout').click();
  await page.waitForURL(url + '/#/');
  console.log('Mobile toolbar layout, theme, locale and logout passed');
}

async function register(page) {
  await page.goto(url + '/#/register');
  await page.locator('form input[type=email]').fill('browser@example.com');
  await page.locator('form input[type=text]').fill('browseruser');
  await page.locator('form input[type=password]').fill(password);
  await page.locator('form button[type=submit]').click();
  await text(page, '我已保存，继续').click();
  await page.waitForURL(url + '/#/dashboard');
  await page.goto(url + '/#/channels');
  await page.waitForURL(url + '/#/dashboard');
  assert.equal(await text(page, '渠道管理').count(), 0);
  console.log('Registration and regular-user route guard passed');
}

async function audit(page) {
  const result = await page.evaluate(async () => {
    const data = async path => (await (await fetch('/api/v1/user/' + path)).json()).data;
    const [key] = await data('keys');
    const csrf = document.cookie.match(/(?:^|;\s*)(?:__Host-)?airoute_csrf=([^;]+)/)[1];
    const before = (await data('wallet')).balance;
    for (let i = 0; i < 51; ++i) {
      const response = await fetch('/api/v1/playground/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, 'X-Airoute-Key-ID': String(key.id) },
        body: JSON.stringify({
          model: 'gpt-4o', max_tokens: 32, stream: false,
          messages: [{ role: 'user', content: 'audit ' + i }],
        }),
      });
      if (!response.ok || (await response.json()).choices[0].message.content !== 'backup-ok') {
        throw new Error('Unexpected completion at row ' + i + ', status ' + response.status);
      }
    }
    const after = (await data('wallet')).balance;
    return { delta: before - after, spent: (await data('keys'))[0].used_cost - key.used_cost };
  });
  assert.ok(result.delta > 0 && Math.abs(result.delta - result.spent) < 1e-8, JSON.stringify(result));
  await page.goto(url + '/#/logs');
  await page.getByPlaceholder(/筛选 Trace/).fill('gpt-4o');
  await page.getByText(/筛选结果共 51 条/).waitFor({ timeout: 20000 });
  await text(page, '下一页').click();
  await page.getByText(/第 2 页 · 本页 1 条/).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('logs.page'), '2');
  await page.getByTitle('更多操作').click();
  const [download] = await Promise.all([page.waitForEvent('download'), text(page, '导出 CSV 报表').click()]);
  const csv = await readFile(await download.path(), 'utf8');
  assert.equal(csv.split('\n').filter(line => line.includes('gpt-4o')).length, 51);
  console.log('51 completions, wallet reconciliation, pagination and filtered CSV passed');
}

async function playground(page) {
  await page.goto(url + '/#/playground');
  await page.locator('select:has(option[value="deepseek-reasoner"])').selectOption('deepseek-reasoner');
  await page.getByPlaceholder(/输入消息/).fill('stream');
  await text(page, '发送请求').click();
  await text(page, 'fixture-answer').waitFor();
  await text(page, 'fixture-thinking').waitFor();
  await text(page, 'Embedding 向量').click();
  await page.locator('textarea:visible').fill('embed');
  await text(page, '生成向量').click();
  await text(page, '维度: 2').waitFor();
  console.log('Streaming, reasoning and embeddings passed');
}

async function run() {
  assert.ok(url && password);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const errors = [];
  const newPage = async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.status() >= 400 && !response.url().endsWith('/auth/me')) {
        console.error(response.status(), new URL(response.url()).pathname);
      }
    });
    return page;
  };
  try {
    const operator = await newPage();
    await admin(operator);
    await providers(operator);
    await layout(operator);
    const user = await newPage();
    await register(user);
    await audit(user);
    await playground(user);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
