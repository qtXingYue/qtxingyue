import { test, expect, type Page } from '@playwright/test';

const experiment = '/lab/exp-07-smoked-lilac.html';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('qtx:splash-v1', '1');
    localStorage.setItem('qtx:bg-mode', 'off');
  });
});

async function ready(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

test('实验七首次输出即包含方案标记，卡片顶部简化且对比按钮恢复正式版排版', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const response = await page.goto(experiment);
  expect(await response!.text()).toContain('data-lab-palette="smoked-lilac"');
  await ready(page);
  const first = page.locator('.project-card').first();
  const spine = first.locator('.deck-spine');
  await expect(spine.locator('.deck-spine-refined').first()).toBeVisible();
  await expect(spine.locator('.deck-spine-name')).toHaveText('多平台广告数据');
  await expect(spine.locator('.deck-spine-order')).toHaveText('01');
  await expect(spine.locator('.deck-spine-left')).toBeHidden();
  await expect(spine.locator('.deck-spine-kpi')).toBeHidden();
  await expect(spine.locator('.deck-spine-action')).toBeHidden();
  await expect(page.locator('.refined-intro')).toBeVisible();
  await expect(page.locator('.hero-role')).toBeHidden();
  await expect(page.locator('.projects-stack')).toHaveAttribute('data-deck-layout', 'stack');

  await page.locator('#labPaletteToggle').click();
  await expect(page.locator('.refined-intro')).toBeHidden();
  await expect(page.locator('.hero-role')).toBeVisible();
  await expect(spine.locator('.deck-spine-left')).toBeVisible();
  await expect(spine.locator('.deck-spine-refined').first()).toBeHidden();
  await expect(page.locator('#labPaletteToggle')).toHaveText('查看实验版');
  await page.locator('#labPaletteToggle').click();
  await expect(page.locator('.refined-intro')).toBeVisible();

  await page.locator('#featureSwitcher a').last().click();
  await expect(page.locator('.project-card').last()).toHaveClass(/is-current/);
  await expect(spine.locator('.deck-spine-action')).toBeVisible();
  await spine.focus();
  await page.keyboard.press('Enter');
  await expect(first).toHaveClass(/is-current/);
});

for (const viewport of [
  { width: 320, height: 740 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1440, height: 1000 },
]) {
  test(`实验七 ${viewport.width}×${viewport.height} 明暗主题无横向溢出、内容裁切或控件遮挡`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(experiment);
    for (const theme of ['dark', 'light']) {
      if (theme === 'light') await page.locator('[data-theme-toggle]').click();
      await ready(page);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      const geometry = await page.locator('.project-card').evaluateAll(cards => cards.map(card => {
        const rect = card.getBoundingClientRect();
        const body = card.querySelector('.project-card-body')!.getBoundingClientRect();
        const link = card.querySelector('.project-link')!.getBoundingClientRect();
        return { cardBottom: rect.bottom, linkBottom: link.bottom, bodyWidth: body.width, linkWidth: link.width };
      }));
      for (const box of geometry) {
        expect(box.linkBottom).toBeLessThanOrEqual(box.cardBottom - 1);
        expect(box.linkWidth).toBeLessThanOrEqual(box.bodyWidth + 1);
      }
      const dock = (await page.locator('#labPaletteDock').boundingBox())!;
      const ai = (await page.locator('#aiTriggerBtn').boundingBox())!;
      const overlaps = dock.x < ai.x + ai.width && dock.x + dock.width > ai.x
        && dock.y < ai.y + ai.height && dock.y + dock.height > ai.y;
      expect(overlaps).toBe(false);
      await expect(page.locator('#labPaletteToggle')).toBeVisible();
    }
  });
}

test('实验七跨页退出与重新进入时隔离完整，正式首页保持原有内容和样式', async ({ page }) => {
  await page.goto(experiment);
  await page.locator('#labPaletteToggle').click();
  await page.locator('.brand').click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('html')).not.toHaveAttribute('data-lab-palette');
  await expect(page.locator('.refined-intro')).toHaveCount(0);
  await expect(page.locator('.deck-spine-refined')).toHaveCount(0);
  await expect(page.locator('.hero-role')).toBeVisible();
  await page.goBack();
  await expect(page.locator('html')).toHaveAttribute('data-lab-palette', 'smoked-lilac');
  await expect(page.locator('#labPaletteToggle')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#labPaletteDock a').click();
  await expect(page).toHaveURL(/\/lab.html$/);
  await expect(page.locator('html')).not.toHaveAttribute('data-lab-palette');
});

test('实验七减少动态效果时使用普通排列，切换方案保持字体放大后的内容完整', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(experiment);
  await expect(page.locator('.projects-stack')).toHaveAttribute('data-deck-layout', 'flow');
  await page.evaluate(() => { document.documentElement.style.fontSize = '24px'; });
  for (let i = 0; i < 2; i++) {
    await page.locator('#labPaletteToggle').click();
    await ready(page);
    const clipped = await page.locator('.project-card').evaluateAll(cards => cards.some(card =>
      card.querySelector('.project-link')!.getBoundingClientRect().bottom > card.getBoundingClientRect().bottom));
    expect(clipped).toBe(false);
  }
});

test('实验七背景切换保留静态模式，手机首屏先显示主标题且主题切换清理完成', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(experiment);
  await expect(page.locator('#bgVideoStack')).toHaveCSS('opacity', '0');
  await expect(page.locator('#bgLab')).toHaveCSS('opacity', '0');
  const title = (await page.locator('.hero-name').boundingBox())!;
  const profile = (await page.locator('.hero-card').boundingBox())!;
  expect(title.y).toBeLessThan(profile.y);
  await page.locator('[data-theme-toggle]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).not.toHaveClass(/theme-transitioning/);
  await page.locator('[data-theme-toggle]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).not.toHaveClass(/theme-transitioning/);
  await page.locator('#bgToggle').click();
  await expect(page.locator('#bgVideoStack')).toHaveClass(/on/);
  await expect(page.locator('#bgVideoStack')).toHaveCSS('opacity', '0.16');
  await page.locator('#bgToggle').click();
  await expect(page.locator('#bgLab')).toHaveClass(/on/);
  await expect(page.locator('#bgLab')).toHaveCSS('opacity', '0.16');
  await page.locator('#bgToggle').click();
  await expect(page.locator('#bgVideoStack')).toHaveCSS('opacity', '0');
  await expect(page.locator('#bgLab')).toHaveCSS('opacity', '0');
});
