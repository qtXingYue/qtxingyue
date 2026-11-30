import { test, expect } from '@playwright/test';

// 开屏遮罩会挡住点击，测试环境直接标记「已看过」
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('qtx:splash-v1', '1');
    } catch (_) {
      /* ignore */
    }
  });
});

test('首页正常渲染且标题正确', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/QT新月/);
  await expect(page.locator('h1').first()).toContainText('新月');
  // 关键区块存在
  await expect(page.locator('#projects')).toBeVisible();
});

test('主题切换可往返，刷新后保持', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const toggle = page.locator('[data-theme-toggle]').first();

  await expect(toggle).toBeVisible();
  await html.evaluate((el) => el.setAttribute('data-theme', 'dark'));

  await toggle.click();
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('站内跳转后主题不丢失且开关仍可用', async ({ page }) => {
  await page.goto('/');
  const html = page.locator('html');
  const toggle = page.locator('[data-theme-toggle]').first();

  await html.evaluate((el) => el.setAttribute('data-theme', 'dark'));
  await toggle.click();
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.goto('/blog.html');
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.locator('[data-theme-toggle]').first().click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
});

test('架构报告页包含最新章节', async ({ page }) => {
  await page.goto('/projects/portfolio-report.html');
  // 断言结构性的东西，而不是易变的具体文案（文案会随架构演进修改）
  await expect(page.locator('.arch-diagram')).toBeVisible();
  await expect(page.locator('.arch-diagram')).toContainText('Pages Functions');
  await expect(page.locator('.stats-strip')).toBeVisible();
  await expect(page.locator('body')).toContainText('迁移纪实');
});

test('首页特写项目数量与进度条分隔点对齐', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.projects-legend')).toContainText('4 篇特写');
  await expect(page.locator('.projects-stack--feature .project-card')).toHaveCount(4);

  // 第 4 个进度点之后（#bandDepth 之前）才是分隔线，保证 4 篇特写不被劈开
  const sepIndex = await page.evaluate(() => {
    const dots = document.getElementById('projectProgressDots');
    if (!dots) return -1;
    return Array.from(dots.children).findIndex((el) => el.classList.contains('project-progress-sep'));
  });
  expect(sepIndex).toBe(4);
});

test('SPA 跳转到博客页可正常拉取文章，且文章静态页正文完整', async ({ page }) => {
  await page.route('**/api/articles', async (route) => {
    await route.fulfill({
      json: [
        {
          id: 1,
          title: '最爱电影分享：《你的名字》',
          slug: 'your-name',
          excerpt: '动漫电影随笔',
          created_at: '2026-07-18 16:22:04',
        },
      ],
    });
  });

  await page.goto('/');
  await page.locator('.nav-links a[href="/blog.html"]').click();
  await expect(page).toHaveURL(/\/blog\.html/);
  await expect(page.locator('.article-card')).toContainText('你的名字');

  await page.goto('/blog/your-name.html');
  await expect(page.locator('article.article-detail')).toContainText('似曾相识的悸动');
});

test('AI 助手浮窗交互、降级富文本安全渲染与 ESC 关闭', async ({ page }) => {
  await page.route('**/api/chat/assistant/stream', async (route) => {
    await route.abort();
  });
  await page.route('**/api/chat/assistant', async (route) => {
    await route.fulfill({
      json: {
        ok: true,
        reply: '**代表项目**：点击查看 [月忆](/projects/yueyi-report)<img src=x onerror="window.__xss=1">',
      },
    });
  });

  await page.goto('/');
  await page.locator('#aiTriggerBtn').click();
  await expect(page.locator('#aiPanel')).toHaveClass(/active/);

  await page.locator('.quick-chip').first().click();
  const lastBubble = page.locator('#aiMessages .message-bubble.assistant').last();
  await expect(lastBubble).toContainText('代表项目');
  await expect(lastBubble.locator('a[href="/projects/yueyi-report"]')).toBeVisible();
  await expect(lastBubble.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__xss ?? null)).toBeNull();

  await page.keyboard.press('Escape');
  await expect(page.locator('#aiPanel')).not.toHaveClass(/active/);
});

test('联系表单提交可正确反馈状态', async ({ page }) => {
  await page.route('**/api/contact', async (route) => {
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto('/');
  await page.locator('#contactName').fill('测试访客');
  await page.locator('#contactEmail').fill('test@example.com');
  await page.locator('#contactMessage').fill('你好，这是一条自动测试留言');
  await page.locator('#contactForm button[type="submit"]').click();

  await expect(page.locator('#formMsg')).toContainText('发送成功');
});

test('AI 画廊点击卡片可打开大图灯箱并支持键盘切换', async ({ page }) => {
  await page.goto('/projects/ai-gallery.html');
  const firstCard = page.locator('.gallery-card').first();
  await expect(firstCard).toBeVisible();
  await firstCard.click();

  await expect(page.locator('#lightbox')).toHaveClass(/open/);
  await expect(page.locator('#lightboxCounter')).toContainText('1 /');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#lightboxCounter')).toContainText('2 /');
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox')).not.toHaveClass(/open/);
});
