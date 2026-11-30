// ═══ 博客页：文章列表 + 详情（数据来自 Sakura Backend /api/articles）═══
// 从旧 public/blog.html 迁入。escapeHtml / slug 编码 / content 清理三段
// 是安全边界，逐字保留；tilt 光晕换用与主站共用的 card-fx。
import { bindCardFx } from './card-fx.js';
import { api } from '../lib/api';

// HTML 转义：防止文章标题/摘要里的特殊字符破坏结构或触发 XSS
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

async function loadArticles(list) {
  try {
    const articles = await api.articles();

    if (!articles.length) {
      list.innerHTML = `
        <div class="blog-empty reveal visible">
          <div class="blog-empty-icon">📝</div>
          <h3>还没有文章</h3>
          <p>去 <a href="/admin">管理后台</a> 写第一篇文章吧</p>
        </div>`;
      return;
    }

    // 卡片做成指向静态页的真实链接（SEO 可抓取），点击时仍拦截走 SPA 详情
    list.innerHTML = '';
    articles.forEach(a => {
      const card = document.createElement('a');
      card.className = 'article-card';
      card.href = '/blog/' + encodeURIComponent(a.slug || '') + '.html';
      card.dataset.slug = a.slug || '';   // slug 存在属性里，不拼进 HTML
      card.innerHTML =
        `<div class="article-date">${escapeHtml(a.created_at?.slice(0, 10))}</div>` +
        `<h2 class="article-title">${escapeHtml(a.title)}</h2>` +
        (a.excerpt ? `<p class="article-excerpt">${escapeHtml(a.excerpt)}</p>` : '') +
        `<div class="article-readmore">阅读全文 →</div>`;
      list.appendChild(card);
    });
    bindCardFx(list, { tiltSelector: '.article-card', glowSelector: '.article-card', tiltMax: 6, accentShadow: false });
  } catch (e) {
    list.innerHTML = `<div class="blog-empty"><div class="blog-empty-icon">⚠️</div><h3>加载失败</h3><p>后端服务可能未启动</p></div>`;
  }
}

async function loadArticle(slug, list, detail, content) {
  try {
    const a = await api.article(slug);
    list.style.display = 'none';
    detail.classList.add('open');
    content.innerHTML =
      `<h1>${escapeHtml(a.title)}</h1>` +
      `<div class="meta">${escapeHtml(a.created_at?.slice(0, 10))} · ${escapeHtml(a.created_at?.slice(11, 16) || '')}</div>`;
    // 必须先在 DOMParser 的惰性文档里净化再导入——直接 innerHTML 会让
    // <img onerror> 在 remove() 之前就触发（图片在节点未挂载时也会加载）。
    const doc = new DOMParser().parseFromString(a.content || '', 'text/html');
    doc.querySelectorAll('script, iframe, object, embed').forEach(el => el.remove());
    doc.querySelectorAll('*').forEach(el => {
      for (const attr of [...el.attributes]) {
        if (/^(on|srcdoc|formaction)/i.test(attr.name)) el.removeAttribute(attr.name);
        else if ((attr.name === 'href' || attr.name === 'src') && /^\s*(?:javascript|vbscript):|^\s*data:text\/html/i.test(attr.value)) el.removeAttribute(attr.name);
      }
    });
    const body = document.createElement('div');
    body.className = 'body';
    body.append(...doc.body.childNodes);
    content.appendChild(body);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (e) {
    alert('文章加载失败');
  }
}

function backToList(list, detail) {
  detail.classList.remove('open');
  list.style.display = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function initBlog() {
  const list = document.getElementById('articleList');
  const detail = document.getElementById('articleDetail');
  const content = document.getElementById('articleContent');
  if (!list || !detail || !content) return;
  if (list.dataset.blogInit) return;
  list.dataset.blogInit = '1';

  // 事件委托：列表点击统一处理，避免给每张卡绑 onclick
  list.addEventListener('click', e => {
    const card = e.target.closest('.article-card');
    if (card) { e.preventDefault(); loadArticle(card.dataset.slug, list, detail, content); }
  });
  detail.addEventListener('click', e => {
    if (e.target.closest('.back-btn')) backToList(list, detail);
  });
  loadArticles(list);
}

// 适配 ClientRouter SPA 路由切换
document.addEventListener('astro:page-load', initBlog);
if (document.readyState !== 'loading') initBlog();
