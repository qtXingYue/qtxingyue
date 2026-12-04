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
  await expect(page.locator('#imageLightbox')).not.toHaveClass(/active/);
  await expect(page.locator('#lightboxCounter')).toContainText('1 /');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#lightboxCounter')).toContainText('2 /');
  await page.keyboard.press('Escape');
  await expect(page.locator('#lightbox')).not.toHaveClass(/open/);
});

test('项目报告页具备完整 SEO、访问打点及无冲突的 ImageCompare 键盘滑块', async ({ page }) => {
  let hitReported = false;
  await page.route('**/api/analytics/hit', async (route) => {
    hitReported = true;
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto('/projects/cartoon-gan-report.html');
  await expect(page.locator('main#main')).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://qtxingyue.me/projects/cartoon-gan-report.html',
  );
  const ldJson = await page.locator('script[type="application/ld+json"]').textContent();
  expect(ldJson).toContain('CreativeWork');
  expect(hitReported).toBe(true);

  const slider = page.locator('.img-compare').first();
  await expect(slider).toHaveAttribute('role', 'slider');
  await expect(slider).toHaveAttribute('aria-valuenow', '50');
  await slider.click();
  // 点击对比滑块绝不误触项目布局的全屏灯箱
  await expect(page.locator('#imageLightbox')).not.toHaveClass(/active/);

  await slider.focus();
  await page.keyboard.press('Home');
  await expect(slider).toHaveAttribute('aria-valuenow', '0');
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuenow', '5');
});

test('教程页仅单个 main 地标、导航激活态与动态 OpenGraph 正确', async ({ page }) => {
  await page.goto('/tutorials.html');
  await expect(page.locator('main')).toHaveCount(1);
  await expect(page.locator('.nav-links a[href="/tutorials.html"]')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', 'https://qtxingyue.me/tutorials.html');
});

test('背景模式切换后刷新持久保持，且 ClickFx Canvas 在 SPA 换页后持续挂载', async ({ page }) => {
  await page.goto('/');
  const bgBtn = page.locator('#bgToggle');
  await expect(bgBtn).toBeVisible();

  const initialMode = await bgBtn.getAttribute('data-bg-mode');
  await bgBtn.click();
  const nextMode = await bgBtn.getAttribute('data-bg-mode');
  expect(nextMode).not.toBe(initialMode);

  await page.reload();
  await expect(page.locator('#bgToggle')).toHaveAttribute('data-bg-mode', nextMode!);

  // ClientRouter 换页后 ClickFx Canvas 依然存在
  await page.locator('.nav-links a[href="/lab.html"]').click();
  await expect(page).toHaveURL(/\/lab\.html/);
  await expect(page.locator('canvas.fx-canvas')).toHaveCount(1);
});

test('404 页面具备 noindex 标记与导航壳层', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expect(page.locator('#siteHeader')).toBeVisible();
  await expect(page.locator('.not-found-actions a[href="/"]')).toBeVisible();
});

test('正式首页已启用满配动效 (01–06) 与 Ctrl+K 面板，不展示实验对比坞，且跨页自动卸载', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-lab-suite', 'flagship');
  await expect(page.locator('#cmdTrigger')).toBeVisible();
  await expect(page.locator('#labDock')).toHaveCount(0);
  await expect(page.locator('#navLinks .lab-nav-pill')).toHaveCount(1);
  await expect(page.locator('#p-15 .pv-yueyi-hud')).toContainText('ZERO UPLOAD');

  await page.keyboard.press('Control+k');
  const backdrop = page.locator('#labCmdBackdrop');
  await expect(backdrop).toHaveClass(/open/);
  await page.locator('#labCmdInput').fill('月忆');
  await expect(page.locator('#labCmdList .lab-cmd-item')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(backdrop).not.toHaveClass(/open/);

  // SPA 跳转到博客页后，首页动效套件状态自动卸载
  await page.locator('.nav-links a[href="/blog.html"]').click();
  await expect(page).toHaveURL(/\/blog\.html/);
  await expect(page.locator('html')).not.toHaveAttribute('data-lab-suite', /.+/);
  await expect(page.locator('#labIndexPreview')).toHaveCount(0);

  await page.goto('/lab.html');
  await expect(page.locator('.lab-card')).toHaveCount(5);
  await expect(page.locator('a.lab-card[href="/lab/exp-04-editorial.html"]')).toBeVisible();
  await expect(page.locator('a.lab-card[href="/lab/exp-05-flagship.html"]')).toBeVisible();
});

test('实验品四 (01–04 精选高定版) 正常挂载胶囊导航、跨卡光晕、胶片预览与月忆 HUD', async ({ page }) => {
  await page.goto('/lab/exp-04-editorial.html');
  await expect(page.locator('html')).toHaveAttribute('data-lab-suite', 'curated');
  await expect(page.locator('#labDock')).toBeVisible();
  await expect(page.locator('#navLinks .lab-nav-pill')).toHaveCount(1);
  await expect(page.locator('.skill-bento-card .lab-prox-border').first()).toHaveCount(1);
  await expect(page.locator('#p-15 .pv-yueyi-hud')).toContainText('WinRT');
  await expect(page.locator('#cmdTrigger')).toHaveCount(0);

  const indexRow = page.locator('.projects-index .project-row').first();
  await indexRow.scrollIntoViewIfNeeded();
  await indexRow.hover();
  await expect(page.locator('#labIndexPreview')).toHaveClass(/is-visible/);
});

test('实验品五 (01–06 满配旗舰版) 保留实验对比坞并支持 Ctrl+K 命令面板检索', async ({ page }) => {
  await page.goto('/lab/exp-05-flagship.html');
  await expect(page.locator('html')).toHaveAttribute('data-lab-suite', 'flagship');
  await expect(page.locator('#labDock')).toBeVisible();
  await expect(page.locator('#cmdTrigger')).toBeVisible();
  await expect(page.locator('#p-15 .pv-yueyi-hud')).toContainText('ZERO UPLOAD');

  await page.keyboard.press('Control+k');
  const backdrop = page.locator('#labCmdBackdrop');
  await expect(backdrop).toHaveClass(/open/);

  await page.locator('#labCmdInput').fill('月忆');
  await expect(page.locator('#labCmdList .lab-cmd-item')).toHaveCount(1);
  await expect(page.locator('#labCmdList .lab-cmd-title')).toContainText('月忆');

  await page.keyboard.press('Escape');
  await expect(backdrop).not.toHaveClass(/open/);
});

test('手机端视口 (390x844) 下特写项目卡片顺序排列，绝不 sticky 重叠或 3D 透视变暗', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const cards = page.locator('.projects-stack--feature .project-card');
  await expect(cards).toHaveCount(4);

  // 滚动至特写项目区，验证渲染样式与垂直流式布局无重叠
  await cards.first().scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(150);

  const metrics = await cards.evaluateAll((els) =>
    els.map((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return {
        position: style.position,
        transformStyle: style.transformStyle,
        filter: style.filter,
        top: rect.top,
        bottom: rect.bottom,
      };
    }),
  );

  for (let i = 0; i < metrics.length; i++) {
    expect(metrics[i].position).toBe('relative');
    expect(metrics[i].transformStyle).toBe('flat');
    expect(metrics[i].filter).toBe('none');
    if (i > 0) {
      expect(metrics[i].top).toBeGreaterThanOrEqual(metrics[i - 1].bottom - 1);
    }
  }
});
