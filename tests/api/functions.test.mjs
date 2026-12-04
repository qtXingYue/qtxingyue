import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../../cloudflare/functions/[[path]].js';

/**
 * 轻量 D1 适配器：基于 Node 内置 SQLite，执行真实 SQL 约束与查询。
 */
function createMockD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE visits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT, ip TEXT, ua TEXT, referer TEXT, country TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT, slug TEXT UNIQUE, content TEXT, excerpt TEXT,
      published INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT, original_name TEXT, size INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT, email TEXT, message TEXT, hermes_reply TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE hermes_replies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT, content TEXT, raw TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  return {
    prepare(sql) {
      const runWithArgs = (args) => ({
        async first() {
          return db.prepare(sql).get(...args) ?? null;
        },
        async all() {
          return { results: db.prepare(sql).all(...args) };
        },
        async run() {
          const info = db.prepare(sql).run(...args);
          return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
        },
      });
      return {
        bind(...args) {
          return runWithArgs(args);
        },
        ...runWithArgs([]),
      };
    },
  };
}

/**
 * 轻量 R2 存储适配器：支持 put / head / get (含 range) / delete。
 */
function createMockR2() {
  const store = new Map();
  return {
    async put(key, body, opts = {}) {
      let bytes;
      if (body instanceof Uint8Array) bytes = body;
      else if (typeof body === 'string') bytes = new TextEncoder().encode(body);
      else bytes = new Uint8Array(await new Response(body).arrayBuffer());
      store.set(key, {
        bytes,
        httpMetadata: opts.httpMetadata || {},
        httpEtag: `"etag-${key}"`,
      });
    },
    async head(key) {
      const entry = store.get(key);
      return entry ? { size: entry.bytes.byteLength, httpEtag: entry.httpEtag } : null;
    },
    async get(key, opts = {}) {
      const entry = store.get(key);
      if (!entry) return null;
      const total = entry.bytes.byteLength;
      const range = opts.range;
      const slice = range
        ? entry.bytes.subarray(range.offset, range.offset + range.length)
        : entry.bytes;
      return {
        size: total,
        httpEtag: entry.httpEtag,
        range: range ? { offset: range.offset, length: slice.byteLength } : undefined,
        body: new Blob([slice]).stream(),
        writeHttpMetadata(headers) {
          if (entry.httpMetadata.contentType) {
            headers.set('Content-Type', entry.httpMetadata.contentType);
          }
        },
      };
    },
    async delete(key) {
      store.delete(key);
    },
  };
}

let env;
let ipSeq = 1;

function nextIp() {
  return `198.51.100.${ipSeq++}`;
}

async function call(path, { method = 'GET', body, headers = {}, ip = nextIp(), nextStatus = 200 } = {}) {
  const url = `https://qtxingyue.me${path}`;
  const reqHeaders = new Headers({ 'cf-connecting-ip': ip, ...headers });
  const init = { method, headers: reqHeaders };
  if (body !== undefined) {
    if (body instanceof FormData) {
      init.body = body;
    } else {
      reqHeaders.set('content-type', 'application/json');
      init.body = JSON.stringify(body);
    }
  }
  const request = new Request(url, init);
  return onRequest({
    request,
    env,
    next: async () => new Response('STATIC_NEXT', { status: nextStatus }),
  });
}

async function loginCookie(ip = nextIp()) {
  const res = await call('/api/admin/login', {
    method: 'POST',
    body: { password: 'test-admin-secret' },
    ip,
  });
  assert.equal(res.status, 200);
  const setCookie = res.headers.get('set-cookie') || '';
  assert.match(setCookie, /Path=\//);
  assert.match(setCookie, /HttpOnly/);
  return setCookie.split(';')[0];
}

beforeEach(() => {
  env = {
    ADMIN_PASS: 'test-admin-secret',
    DB: createMockD1(),
    UPLOADS: createMockR2(),
    ASSETS: {
      async fetch(req) {
        const u = new URL(req.url);
        if (u.pathname === '/lab') return new Response('LAB_OK', { status: 200 });
        return new Response('Not Found', { status: 404 });
      },
    },
  };
});

describe('Cloudflare Pages Functions API', () => {
  it('拦截配置文件曝光，并将 .html 请求以 200 透传给静态资产且附加安全头', async () => {
    const tomlRes = await call('/wrangler.toml');
    assert.equal(tomlRes.status, 404);

    const headersFileRes = await call('/_headers');
    assert.equal(headersFileRes.status, 404);

    const htmlRes = await call('/lab.html');
    assert.equal(htmlRes.status, 200);
    assert.equal(await htmlRes.text(), 'LAB_OK');
    assert.equal(htmlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(htmlRes.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(htmlRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(htmlRes.headers.get('strict-transport-security') || '', /max-age=31536000/);
  });

  it('未登录访问后台与统计接口应返回 401，登录与登出 Cookie 及 no-store 头正确生效', async () => {
    const unauth = await call('/api/analytics/summary');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers.get('cache-control'), 'no-store');

    const wrong = await call('/api/admin/login', { method: 'POST', body: { password: 'bad' } });
    assert.equal(wrong.status, 401);

    const cookie = await loginCookie();
    const sessionRes = await call('/api/admin/session', { headers: { cookie } });
    assert.equal(sessionRes.status, 200);
    assert.equal(sessionRes.headers.get('cache-control'), 'no-store');

    const logoutRes = await call('/api/admin/logout', { method: 'POST' });
    assert.equal(logoutRes.status, 200);
    assert.match(logoutRes.headers.get('set-cookie') || '', /Max-Age=0/);
  });

  it('访问上报写入 D1 后，管理员可拉取 PV/UV 汇总', async () => {
    const hitRes = await call('/api/analytics/hit', {
      method: 'POST',
      body: { path: '/projects/yueyi-report.html', ref: 'https://qtxingyue.me/' },
      ip: '203.0.113.10',
    });
    assert.equal(hitRes.status, 200);

    const cookie = await loginCookie();
    const summaryRes = await call('/api/analytics/summary', { headers: { cookie } });
    assert.equal(summaryRes.status, 200);
    const summary = await summaryRes.json();
    assert.equal(summary.total_pv, 1);
    assert.equal(summary.total_uv, 1);
    assert.equal(summary.top_pages[0].path, '/projects/yueyi-report.html');
  });

  it('文章 CRUD、参数校验、Slug 冲突与公开接口全链路正常', async () => {
    const cookie = await loginCookie();

    // 缺少必填字段或非法 slug 应返回 400
    const badRes = await call('/api/admin/articles', {
      method: 'POST',
      headers: { cookie },
      body: { title: '测试', slug: 'bad slug!', content: '<p>hi</p>' },
    });
    assert.equal(badRes.status, 400);

    // 正常创建
    const createRes = await call('/api/admin/articles', {
      method: 'POST',
      headers: { cookie },
      body: { title: '边缘部署笔记', slug: 'edge-notes', excerpt: '摘要', content: '<p>正文内容</p>' },
    });
    assert.equal(createRes.status, 200);

    // 重复 slug 返回 400
    const dupRes = await call('/api/admin/articles', {
      method: 'POST',
      headers: { cookie },
      body: { title: '重复', slug: 'edge-notes', content: '<p>dup</p>' },
    });
    assert.equal(dupRes.status, 400);

    // 公开列表 & 详情
    const listRes = await call('/api/articles');
    assert.equal(listRes.status, 200);
    const list = await listRes.json();
    assert.equal(list.length, 1);
    assert.equal(list[0].slug, 'edge-notes');

    const detailRes = await call('/api/articles/edge-notes');
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    assert.equal(detail.content, '<p>正文内容</p>');

    // 更新不存在的文章返回 404
    const notFoundUpdate = await call('/api/admin/articles/999', {
      method: 'PUT',
      headers: { cookie },
      body: { title: 'x', slug: 'x', content: 'y' },
    });
    assert.equal(notFoundUpdate.status, 404);

    // 删除
    const delRes = await call(`/api/admin/articles/${detail.id}`, {
      method: 'DELETE',
      headers: { cookie },
    });
    assert.equal(delRes.status, 200);
  });

  it('联系表单拒绝空字段与非法邮箱，有效留言入库并可被管理员读取与删除', async () => {
    const emptyRes = await call('/api/contact', {
      method: 'POST',
      body: { name: '  ', email: 'a@b.com', message: 'hi' },
    });
    assert.equal(emptyRes.status, 400);

    const badEmailRes = await call('/api/contact', {
      method: 'POST',
      body: { name: '访客', email: 'not-an-email', message: 'hi' },
    });
    assert.equal(badEmailRes.status, 400);

    const okRes = await call('/api/contact', {
      method: 'POST',
      body: { name: '访客', email: 'guest@example.com', message: '你好，期待交流' },
    });
    assert.equal(okRes.status, 200);

    const cookie = await loginCookie();
    const listRes = await call('/api/admin/contacts', { headers: { cookie } });
    const rows = await listRes.json();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, '访客');
  });

  it('文件上传扩展名白名单校验及 R2 Range 206 分段播放', async () => {
    const cookie = await loginCookie();

    const badForm = new FormData();
    badForm.append('file', new File(['alert(1)'], 'evil.html', { type: 'text/html' }));
    const badRes = await call('/api/admin/upload', { method: 'POST', headers: { cookie }, body: badForm });
    assert.equal(badRes.status, 400);

    const goodForm = new FormData();
    goodForm.append('file', new File(['0123456789'], 'clip.mp4', { type: 'video/mp4' }));
    const upRes = await call('/api/admin/upload', { method: 'POST', headers: { cookie }, body: goodForm });
    assert.equal(upRes.status, 200);
    const { url } = await upRes.json();

    const rangeRes = await call(url, { headers: { range: 'bytes=2-5' } });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-range'), 'bytes 2-5/10');
    assert.match(rangeRes.headers.get('cache-control') || '', /max-age=86400/);
    assert.equal(await rangeRes.text(), '2345');
  });

  it('AI 助手空输入返回 400，流式端点推送 RAG 来源并正常结束', async () => {
    const emptyRes = await call('/api/chat/assistant', { method: 'POST', body: { prompt: '   ' } });
    assert.equal(emptyRes.status, 400);

    const streamRes = await call('/api/chat/assistant/stream', {
      method: 'POST',
      body: { prompt: '介绍一下月忆桌面应用' },
    });
    assert.equal(streamRes.status, 200);
    assert.match(streamRes.headers.get('content-type') || '', /text\/event-stream/);
    const sseText = await streamRes.text();
    assert.match(sseText, /"type":"sources"/);
    assert.match(sseText, /月忆/);
    assert.match(sseText, /data: \[DONE\]/);
  });
});
