import { test, expect, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('qtx:splash-v1', '1');
    localStorage.setItem('qtx:bg-mode', 'off');
  });
});

async function settleLayout(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

test('移动菜单页内跳转会关闭菜单并解除滚动锁，支持焦点循环和 Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const drawer = page.locator('#mobileDrawer');
  const trigger = page.locator('#hamburger');
  await expect(drawer).toHaveAttribute('inert', '');
  await trigger.click();
  await expect(page.locator('#drawerClose')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(drawer.locator('a').last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#drawerClose')).toBeFocused();
  await drawer.locator('a[href="#projects"]').click();
  await expect(drawer).not.toHaveClass(/open/);
  await expect(drawer).toHaveAttribute('inert', '');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(drawer).not.toHaveClass(/open/);
});

test('移动菜单跨页导航和切换桌面宽度后不会遗留滚动锁', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#hamburger').click();
  await page.locator('#mobileDrawer a[href="/blog.html"]').click();
  await expect(page).toHaveURL(/\/blog\.html/);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
  await page.locator('#hamburger').click();
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect(page.locator('#mobileDrawer')).not.toHaveClass(/open/);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('短屏、手机和桌面之间切换时堆叠布局与状态正确恢复', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/');
  const stack = page.locator('.projects-stack--feature');
  const cards = stack.locator('.project-card');
  await expect(stack).toHaveAttribute('data-deck-layout', 'stack');
  await page.locator('#featureSwitcher a').last().click();
  await expect(cards.last()).toHaveClass(/is-current/);

  for (const viewport of [{ width: 1280, height: 500 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await expect(stack).toHaveAttribute('data-deck-layout', 'flow');
    await expect(page.locator('#featureBand')).toBeHidden();
    await expect(page.locator('#projectProgress')).not.toHaveClass(/active/);
    const boxes = await cards.evaluateAll(elements => elements.map(el => ({
      position: getComputedStyle(el).position,
      top: el.getBoundingClientRect().top,
      bottom: el.getBoundingClientRect().bottom,
      dim: (el as HTMLElement).style.getPropertyValue('--stack-dim'),
    })));
    boxes.forEach((box, index) => {
      expect(box.position).toBe('relative');
      expect(box.dim).toBe('');
      if (index) expect(box.top).toBeGreaterThanOrEqual(boxes[index - 1].bottom);
    });
  }
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect(stack).toHaveAttribute('data-deck-layout', 'stack');
  await expect(cards.first()).toHaveCSS('position', 'sticky');
});

for (const viewport of [
  { width: 900, height: 650 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
]) {
  test(`特写卡在 ${viewport.width}×${viewport.height} 下内容和详情链接完整可见`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await settleLayout(page);
    const geometry = await page.locator('.projects-stack .project-card').evaluateAll(elements => elements.map(el => {
      const card = el.getBoundingClientRect();
      const body = el.querySelector('.project-card-body')!.getBoundingClientRect();
      const link = el.querySelector('.project-link')!.getBoundingClientRect();
      return { top: card.top, bottom: card.bottom, bodyTop: body.top, linkBottom: link.bottom };
    }));
    for (const box of geometry) {
      expect(box.bodyTop).toBeGreaterThanOrEqual(box.top);
      expect(box.linkBottom).toBeLessThanOrEqual(box.bottom - 4);
    }
  });
}

test('字体放大时卡片自动扩高或转为普通排列，恢复字体后重新堆叠', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto('/');
  await settleLayout(page);
  const stack = page.locator('.projects-stack--feature');
  await expect(stack).toHaveAttribute('data-deck-layout', 'stack');
  await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
  await expect(stack).toHaveAttribute('data-deck-layout', 'flow');
  const clipped = await stack.locator('.project-card').evaluateAll(elements => elements.some(el =>
    el.querySelector('.project-link')!.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom - 4));
  expect(clipped).toBe(false);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await expect(stack).toHaveAttribute('data-deck-layout', 'stack');
});

test('卡片交接两端平缓、状态不抢跑，往回滚动的同一位置完全复原', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/');
  await settleLayout(page);
  const starts = await page.locator('.projects-stack').evaluate(stack => {
    let natural = stack.getBoundingClientRect().top + window.scrollY;
    const positions: number[] = [];
    for (const child of Array.from(stack.children) as HTMLElement[]) {
      const style = getComputedStyle(child);
      if (style.display === 'none') continue;
      natural += parseFloat(style.marginTop) || 0;
      if (child.classList.contains('project-card')) positions.push(natural - parseFloat(style.top));
      natural += child.offsetHeight + (parseFloat(style.marginBottom) || 0);
    }
    return positions;
  });
  const first = page.locator('.projects-stack .project-card').first();
  const second = page.locator('.projects-stack .project-card').nth(1);
  const height = await first.evaluate(el => (el as HTMLElement).offsetHeight);
  const span = Math.min(height * 0.65, 290);
  async function sample(y: number) {
    await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), y);
    await settleLayout(page);
    return first.evaluate(el => ({
      buried: Number((el as HTMLElement).style.getPropertyValue('--buried')),
      transform: (el as HTMLElement).style.transform,
    }));
  }
  const early = await sample(starts[1] - span + 8);
  const middle = await sample(starts[1] - span / 2);
  const late = await sample(starts[1] - 8);
  await expect(first).toHaveClass(/is-current/);
  expect(early.buried).toBeLessThan(0.005);
  // Scroll positions round to device pixels while layout positions can be fractional.
  expect(Math.abs(middle.buried - 0.5)).toBeLessThan(0.01);
  expect(late.buried).toBeGreaterThan(0.995);
  await sample(starts[1] + 2);
  await expect(second).toHaveClass(/is-current/);
  expect(await sample(starts[1] - span / 2)).toEqual(middle);
  expect((await sample(starts[1] - span - 2)).buried).toBe(0);
});

test('卡片顶部展开按钮可使用键盘操作，自动描边动画在空闲时暂停', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/');
  const cards = page.locator('.projects-stack .project-card');
  await page.locator('#featureSwitcher a').last().click();
  await expect(cards.last()).toHaveClass(/is-current/);
  await expect.poll(() => cards.nth(2).evaluate(el => Number((el as HTMLElement).style.getPropertyValue('--buried')))).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('deck-desktop.png') });
  const restore = cards.first().getByRole('button', { name: /展开/ });
  await restore.focus();
  await page.keyboard.press('Enter');
  await expect(cards.first()).toHaveClass(/is-current/);
  await expect.poll(() => cards.first().evaluate(el => Number((el as HTMLElement).style.getPropertyValue('--buried')))).toBe(0);
  await page.locator('#cmdTrigger').focus();
  await page.mouse.move(0, 0);
  expect(await cards.first().evaluate(el => getComputedStyle(el, '::before').animationPlayState)).toBe('paused');
});

test('减少动态效果设置即时停用堆叠，导航与返回顶部使用即时滚动', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/');
  const stack = page.locator('.projects-stack');
  await expect(stack).toHaveAttribute('data-deck-layout', 'stack');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(stack).toHaveAttribute('data-deck-layout', 'flow');
  await page.evaluate(() => {
    const originalIntoView = Element.prototype.scrollIntoView;
    const originalScroll = window.scrollTo.bind(window);
    (window as any).__behaviors = [];
    Element.prototype.scrollIntoView = function(options) {
      (window as any).__behaviors.push(typeof options === 'object' ? options.behavior : options);
      originalIntoView.call(this, options);
    };
    window.scrollTo = function(options: any) {
      (window as any).__behaviors.push(options.behavior);
      originalScroll(options);
    };
  });
  await page.locator('#navLinks a[href="#contact"]').click();
  await expect(page.locator('#backToTop')).toHaveClass(/visible/);
  await page.locator('#backToTop').click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.evaluate(() => (window as any).__behaviors)).toEqual(['instant', 'instant']);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(stack).toHaveAttribute('data-deck-layout', 'stack');
});
