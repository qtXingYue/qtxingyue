// ============================================================
//  QT新月 作品集 — main.js
//  全面适配 Astro 5 ClientRouter (View Transitions SPA 路由生命周期)
// ============================================================

import { bindCardFx, bindGlowFocus } from './card-fx.js';
import { api, ApiError } from '../lib/api';

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const CSS_SCROLL_DRIVEN = typeof CSS !== 'undefined' && !!CSS.supports && CSS.supports('animation-timeline: scroll()');

// ═══ TURBO TOP LOADER (毫秒级顶部极速光感进度条) ═══
function getOrCreateTurboLoader() {
  let loader = document.getElementById('turbo-loader');
  if (!loader) {
    loader = document.createElement('div');
    loader.id = 'turbo-loader';
    document.body.appendChild(loader);
  }
  return loader;
}

document.addEventListener('astro:before-preparation', () => {
  const loader = getOrCreateTurboLoader();
  loader.className = 'loading';
});

document.addEventListener('astro:page-load', () => {
  const loader = getOrCreateTurboLoader();
  loader.className = 'completed';
  setTimeout(() => {
    loader.className = '';
  }, 380);
});

// ═══ MOBILE DRAWER (移动端汉堡菜单) ═══
function initDrawer() {
  const hamburger = document.getElementById('hamburger');
  const drawer = document.getElementById('mobileDrawer');
  const backdrop = document.getElementById('drawerBackdrop');
  const closeBtn = document.getElementById('drawerClose');
  if (!hamburger || !drawer) return;

  function openDrawer() {
    hamburger.classList.add('open');
    hamburger.setAttribute('aria-expanded', 'true');
    drawer.classList.add('open');
    if (backdrop) backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    hamburger.classList.remove('open');
    hamburger.setAttribute('aria-expanded', 'false');
    drawer.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
    document.body.style.overflow = '';
  }

  hamburger.onclick = () => {
    if (drawer.classList.contains('open')) closeDrawer();
    else openDrawer();
  };
  if (closeBtn) closeBtn.onclick = closeDrawer;
  if (backdrop) backdrop.onclick = closeDrawer;

  drawer.querySelectorAll('a').forEach(link => {
    link.onclick = () => {
      if (drawer.classList.contains('open')) closeDrawer();
    };
  });
}

// ═══ ENTRANCE ANIMATION (首屏文字逐行浮现) ═══
function runEntrance() {
  const elements = document.querySelectorAll('.load-reveal');
  if (!elements.length) return;
  elements.forEach((el, i) => {
    const raw = Number(el.dataset.loadDelay || i * 50);
    const delay = Math.min(Math.round(raw * 0.35), 180);
    window.setTimeout(() => el.classList.add('entered'), 16 + delay);
  });
}

// ═══ SCROLL PROGRESS + COMPACT HEADER ═══
function updateScroll() {
  const scrollTop = window.scrollY;
  const scrollable = document.documentElement.scrollHeight - window.innerHeight;
  const progressBar = document.getElementById('scrollProgress');
  const siteHeader = document.getElementById('siteHeader');
  const heroVisual = document.querySelector('.hero-visual');

  if (progressBar && !CSS_SCROLL_DRIVEN) {
    progressBar.style.width = `${scrollable > 0 ? Math.min((scrollTop / scrollable) * 100, 100) : 0}%`;
  }
  if (siteHeader) {
    siteHeader.classList.toggle('scrolled', scrollTop > 80);
  }
  const btt = document.getElementById('backToTop');
  if (btt) {
    btt.classList.toggle('visible', scrollTop > 600);
  }
  if (!prefersReducedMotion && scrollTop < window.innerHeight && heroVisual) {
    heroVisual.style.transform = `translateY(${scrollTop * -0.08}px)`;
  }
}
window.addEventListener('scroll', updateScroll, { passive: true });

// ═══ REVEAL ON SCROLL (IntersectionObserver 滚动视差显现) ═══
function initReveal() {
  const revealElements = document.querySelectorAll('.reveal, [data-reveal]');

  if (prefersReducedMotion) {
    revealElements.forEach(el => {
      if (!el.closest('.projects-stack')) el.classList.add('visible');
    });
    document.querySelectorAll('.project-card').forEach(card => card.classList.add('visible'));
    return;
  }

  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const el = entry.target;
        const delay = Math.min(parseInt(el.dataset.revealDelay || '0', 10) || 0, 90);
        if (delay <= 0) {
          el.classList.add('visible');
          el.style.opacity = '';
          el.style.transform = '';
          el.style.filter = '';
        } else {
          setTimeout(() => {
            el.classList.add('visible');
            el.style.opacity = '';
            el.style.transform = '';
            el.style.filter = '';
          }, delay);
        }
        revealObserver.unobserve(el);
      }
    });
  }, { threshold: 0.01, rootMargin: '0px 0px 100px 0px' });

  revealElements.forEach(el => {
    if (!el.closest('.projects-stack')) {
      revealObserver.observe(el);
    }
  });

  // 特写堆叠卡的 transform 由堆叠滚动引擎逐帧直写，绝不能在异步回调里清空 style.transform
  document.querySelectorAll('.project-card').forEach(card => card.classList.add('visible'));

  // Stat number count-up animation
  const statObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const numEl = entry.target.querySelector('.stat-number');
        if (numEl && !numEl.dataset.counted) {
          countUp(numEl);
          numEl.dataset.counted = '1';
        }
        statObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.05, rootMargin: '0px 0px 80px 0px' });
  document.querySelectorAll('.stat-card').forEach(card => statObserver.observe(card));
}

// ═══ COUNT-UP for stat numbers ═══
function countUp(el) {
  const target = el.dataset.countTarget || el.textContent;
  const match = target.match(/^(\d+)(.*)$/);
  if (!match) return;
  const end = parseInt(match[1], 10);
  const suffix = match[2];
  const duration = 680;
  const start = performance.now();
  function tick(now) {
    const p = Math.min((now - start) / duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    el.textContent = Math.round(end * ease) + suffix;
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// ═══ SKILL TAGS (随外层毛玻璃舱同步直显，杜绝先出现空玻璃框再慢速蹦字的割裂延迟) ═══
function initSkillTags() {
  document.querySelectorAll('.skill-category .skill-tag').forEach(tag => {
    tag.style.opacity = '';
    tag.style.transform = '';
  });
}

// ═══ LINE-MASK TITLE REVEAL (行遮罩式标题入场) ═══
let titleMaskObserver = null;
function initTitleMasks() {
  if (prefersReducedMotion || !('IntersectionObserver' in window)) return;
  if (!titleMaskObserver) {
    titleMaskObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('lm-in');
          titleMaskObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.5 });
  }

  document.querySelectorAll('.section-title').forEach(el => {
    if (el.dataset.maskDone) return;
    const text = (el.textContent || '').trim();
    if (!text || el.querySelector('.lm-inner')) { el.dataset.maskDone = '1'; return; }
    el.classList.remove('reveal', 'visible');
    el.classList.add('lm-title');
    el.innerHTML = `<span class="lm-wrap"><span class="lm-inner">${text}</span></span>`;
    el.dataset.maskDone = '1';
    titleMaskObserver.observe(el);
  });
}

// ═══ GSAP + ScrollTrigger (粘性卡片堆叠与进度追踪) ═══
const hasGsap = !!(window.gsap && window.ScrollTrigger);
if (hasGsap) {
  gsap.registerPlugin(ScrollTrigger);
}

function getShouldStack() {
  return !window.matchMedia('(max-width: 860px), (prefers-reduced-motion: reduce)').matches;
}

// ── Card Deck Engine v2：等高同步脱钩 + 接触式二次缓出景深，纯 scrollY 无状态计算，往回滚动 100% 严格可逆 ──
let stackCards = [];
let stackStarts = [];
let stackCardHeight = 400;
let featurePills = [];
let anchorThresholds = [];
let progressRange = [Infinity, -Infinity];
let stackEnabled = false;
let stackResizeObserver = null;
let stackRaf = 0;
const stackLastWrite = new WeakMap();
let progressAnchors = [];
let projectProgress = null;
let projectProgressCount = null;
let projectProgressName = null;
let projectProgressType = null;
let projectProgressDots = null;
let currentProjectIdx = -1;

function setCurrentProjectByIndex(index) {
  if (!progressAnchors.length || index === currentProjectIdx) return;
  if (index < 0 || index >= progressAnchors.length) return;
  currentProjectIdx = index;
  const el = progressAnchors[index];

  stackCards.forEach(card => card.classList.toggle('is-current', card === el));
  const activeFeatureIdx = Math.min(index, Math.max(stackCards.length - 1, 0));
  featurePills.forEach((pill, i) => pill.classList.toggle('is-active', i === activeFeatureIdx));

  const current = String(index + 1).padStart(2, '0');
  const total = String(progressAnchors.length).padStart(2, '0');
  if (projectProgress) {
    const progress = progressAnchors.length > 1 ? index / (progressAnchors.length - 1) : 1;
    projectProgress.style.setProperty('--project-progress-fill', progress.toFixed(3));
    if (el.dataset.accent) {
      projectProgress.setAttribute('data-accent', el.dataset.accent);
    } else {
      projectProgress.removeAttribute('data-accent');
    }
  }
  if (projectProgressCount) projectProgressCount.innerHTML = `<b>${current}</b><small>/ ${total}</small>`;
  if (projectProgressType) projectProgressType.textContent = el.dataset.ppType || '项目';
  if (projectProgressName) projectProgressName.textContent = el.dataset.ppName || '项目作品';
  if (projectProgressDots) {
    projectProgressDots.querySelectorAll('.project-progress-dot').forEach((dot, i) => {
      dot.classList.toggle('active', i === index);
      dot.classList.toggle('completed', i < index);
    });
  }
}

function setProjectsProgressVisible(visible) {
  if (projectProgress) projectProgress.classList.toggle('active', visible);
}

// 读取非 sticky 元素的纯布局文档纵坐标（不受任何入场位移干扰）
function layoutTop(el) {
  let top = 0;
  let cur = el;
  while (cur) {
    top += cur.offsetTop || 0;
    cur = cur.offsetParent;
  }
  return top;
}

// 遍历非 sticky 容器内所有子块（含 .deck-runway 滚程块），精确推算每张卡触达 sticky top 的 scrollY
function measureStack() {
  if (!stackEnabled || !stackCards.length) return;
  const vh = window.innerHeight;
  const stack = stackCards[0].parentElement;
  const stackStyle = getComputedStyle(stack);
  stackCardHeight = stackCards[0].offsetHeight || 400;

  let natural = layoutTop(stack) + (parseFloat(stackStyle.paddingTop) || 0);
  const starts = [];
  Array.from(stack.children).forEach((child) => {
    const cs = getComputedStyle(child);
    if (cs.display === 'none') return;
    natural += parseFloat(cs.marginTop) || 0;
    if (child.classList.contains('project-card')) {
      const stickyTop = parseFloat(cs.top) || 0;
      starts.push(natural - stickyTop);
    }
    natural += child.offsetHeight + (parseFloat(cs.marginBottom) || 0);
  });
  stackStarts = starts;

  anchorThresholds = progressAnchors.map((el) => {
    const cardIdx = stackCards.indexOf(el);
    if (cardIdx >= 0) {
      const contactSpan = Math.min(stackCardHeight * 0.65, 290);
      return stackStarts[cardIdx] - contactSpan * 0.42;
    }
    return layoutTop(el) - vh * 0.42;
  });

  const projectsEl = document.getElementById('projects');
  const lastSection = document.getElementById('projects-more') || projectsEl;
  progressRange = projectsEl && lastSection
    ? [
        layoutTop(projectsEl) - vh * 0.35,
        layoutTop(lastSection) + lastSection.offsetHeight - vh * 0.65,
      ]
    : [Infinity, -Infinity];

  renderStack();
}

function writeCardStyle(card, transform, dim, buriedStr, isBuried) {
  const last = stackLastWrite.get(card);
  if (last && last.t === transform && last.d === dim && last.b === buriedStr) return;
  card.style.transform = transform;
  card.style.setProperty('--stack-dim', dim);
  card.style.setProperty('--buried', buriedStr);
  card.classList.toggle('is-buried', isBuried);
  stackLastWrite.set(card, { t: transform, d: dim, b: buriedStr });
}

function renderStack() {
  stackRaf = 0;
  if (!stackEnabled || !stackStarts.length) return;
  const scrollY = window.scrollY;
  const n = stackCards.length;
  // 紧凑接触窗：后卡真正压入前卡核心区域时才退后；向上回滑一拉开即刻浮现，绝不滞留底层
  const contactSpan = Math.min(stackCardHeight * 0.65, 290);

  for (let i = 0; i < n; i++) {
    const card = stackCards[i];
    if (i === n - 1) {
      writeCardStyle(card, 'none', '0', '0', false);
      continue;
    }

    let buried = 0;
    for (let j = i + 1; j < n; j++) {
      const end = stackStarts[j];
      const start = Math.max(stackStarts[j - 1], end - contactSpan);
      const raw = Math.min(Math.max((scrollY - start) / Math.max(end - start, 1), 0), 1);
      // 幂次曲线 (raw^1.65)：向下压叠起手柔和，向上回滑首帧高斜率即时弹升回亮，且 100% 双向对称无滞后
      buried += raw <= 0 ? 0 : raw >= 1 ? 1 : Math.pow(raw, 1.65);
    }

    if (buried <= 0.002) {
      writeCardStyle(card, 'none', '0', '0', false);
    } else {
      const scale = 1 - buried * 0.036;
      const ty = -buried * 3.5;
      const dim = Math.min(buried * 0.19, 0.54);
      writeCardStyle(
        card,
        `translate3d(0, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
        dim.toFixed(3),
        buried.toFixed(3),
        buried > 0.35,
      );
    }
  }

  let active = 0;
  for (let i = 0; i < anchorThresholds.length; i++) {
    if (scrollY >= anchorThresholds[i]) active = i;
  }
  setCurrentProjectByIndex(active);
  setProjectsProgressVisible(scrollY >= progressRange[0] && scrollY <= progressRange[1]);
}

function scheduleStackRender() {
  if (stackEnabled && !stackRaf) stackRaf = requestAnimationFrame(renderStack);
}
window.addEventListener('scroll', scheduleStackRender, { passive: true });
window.addEventListener('scrollend', scheduleStackRender, { passive: true });

function scrollToDeckCard(idx) {
  const card = stackCards[idx];
  if (!card) return;
  if (stackEnabled && stackStarts[idx] !== undefined) {
    window.scrollTo({
      top: Math.max(0, stackStarts[idx] + 2),
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  } else {
    card.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
  }
}

function initStacking() {
  stackCards = Array.from(document.querySelectorAll('.projects-stack .project-card'));
  featurePills = Array.from(document.querySelectorAll('#featureSwitcher .feature-switch-pill'));
  progressAnchors = Array.from(document.querySelectorAll('[data-pp]'));
  projectProgress = document.getElementById('projectProgress');
  projectProgressCount = document.getElementById('projectProgressCount');
  projectProgressName = document.getElementById('projectProgressName');
  projectProgressType = document.getElementById('projectProgressType');
  projectProgressDots = document.getElementById('projectProgressDots');

  stackEnabled = false;
  if (stackRaf) { cancelAnimationFrame(stackRaf); stackRaf = 0; }
  if (stackResizeObserver) { stackResizeObserver.disconnect(); stackResizeObserver = null; }
  stackStarts = [];
  anchorThresholds = [];

  if (!stackCards.length) return;

  if (projectProgressDots && progressAnchors.length) {
    const sepIdx = progressAnchors.findIndex(el => !el.classList.contains('project-card'));
    projectProgressDots.innerHTML = progressAnchors.map((_, i) =>
      (sepIdx > 0 && i === sepIdx ? '<span class="project-progress-sep" aria-hidden="true"></span>' : '') +
      `<span class="project-progress-dot${i === 0 ? ' active' : ''}" data-project-dot="${i}"></span>`
    ).join('');
  }

  featurePills.forEach((pill, idx) => {
    pill.onclick = (e) => {
      e.preventDefault();
      scrollToDeckCard(idx);
    };
  });

  document.querySelectorAll('[data-deck-jump]').forEach((spine) => {
    spine.onclick = () => {
      const idx = Number(spine.dataset.deckJump);
      if (!Number.isNaN(idx)) scrollToDeckCard(idx);
    };
  });

  if (!getShouldStack()) {
    stackCards.forEach((card) => {
      card.style.top = '';
      card.style.zIndex = '';
      card.style.transform = '';
      card.style.transformOrigin = '';
      card.style.removeProperty('--stack-dim');
      card.style.removeProperty('--buried');
      card.classList.remove('is-current', 'is-buried');
      stackLastWrite.delete(card);
    });
    if (projectProgress) projectProgress.classList.remove('active');
    currentProjectIdx = -1;
    return;
  }

  currentProjectIdx = -1;
  stackCards.forEach((card, i) => {
    card.style.setProperty('--card-i', i);
    card.style.zIndex = `${i + 1}`;
    card.style.transformOrigin = '50% 0%';
    stackLastWrite.delete(card);
  });

  stackEnabled = true;
  measureStack();

  if ('ResizeObserver' in window) {
    let measureQueued = false;
    stackResizeObserver = new ResizeObserver(() => {
      if (measureQueued) return;
      measureQueued = true;
      requestAnimationFrame(() => { measureQueued = false; measureStack(); });
    });
    stackResizeObserver.observe(document.body);
  }
}

// 键盘上下导航
window.addEventListener('keydown', (e) => {
  if (!projectProgress || !projectProgress.classList.contains('active')) return;
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const direction = e.key === 'ArrowDown' ? 1 : -1;
    const targetIdx = Math.min(Math.max(0, currentProjectIdx + direction), progressAnchors.length - 1);
    if (targetIdx !== currentProjectIdx && progressAnchors[targetIdx]) {
      e.preventDefault();
      const el = progressAnchors[targetIdx];
      const cardIdx = stackCards.indexOf(el);
      if (cardIdx >= 0) {
        scrollToDeckCard(cardIdx);
      } else {
        el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
      }
    }
  }
});

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    initStacking();
    if (window.ScrollTrigger) window.ScrollTrigger.refresh();
  }, 300);
});

// ═══ TIMELINE DRAWING ═══
const timelineTriggers = [];
function initTimelines() {
  timelineTriggers.forEach(t => t.kill());
  timelineTriggers.length = 0;

  document.querySelectorAll('.timeline').forEach(tl => {
    const fill = tl.querySelector('.timeline-track-fill');
    const dots = tl.querySelectorAll('.timeline-dot');
    const contents = tl.querySelectorAll('.timeline-content');

    if (fill) {
      if (hasGsap) {
        const tween = gsap.to(fill, {
          height: '100%', ease: 'none',
          scrollTrigger: { trigger: tl, start: 'top 70%', end: 'bottom 60%', scrub: 0.8 }
        });
        if (tween.scrollTrigger) timelineTriggers.push(tween.scrollTrigger);
        timelineTriggers.push(tween);
      } else {
        fill.style.height = '100%';
      }
    }

    tl.querySelectorAll('.timeline-item').forEach((item, i) => {
      const activateItem = () => {
        if (dots[i]) dots[i].classList.add('active');
        setTimeout(() => { if (contents[i]) contents[i].classList.add('active'); }, 150);
      };

      if (hasGsap) {
        timelineTriggers.push(ScrollTrigger.create({
          trigger: item, start: 'top 82%',
          onEnter: activateItem, onEnterBack: activateItem,
          onLeaveBack: () => {
            if (dots[i]) dots[i].classList.remove('active');
            if (contents[i]) contents[i].classList.remove('active');
          }
        }));
      } else {
        const tlObserver = new IntersectionObserver((entries) => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              activateItem();
              tlObserver.unobserve(entry.target);
            }
          });
        }, { threshold: 0.2 });
        const rect = item.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.9) {
          activateItem();
        } else {
          tlObserver.observe(item);
        }
      }
    });
  });
}

// ═══ VIDEO PAUSE OFFSCREEN (hero 滚出视口即暂停背景视频) ═══
function initVideoPause() {
  const hero = document.querySelector('.hero');
  if (!hero || hero.dataset.videoPauseInit || !('IntersectionObserver' in window)) return;
  hero.dataset.videoPauseInit = '1';
  const layers = () => document.querySelectorAll('.bg-video-layer');
  let wasPlaying = false;
  new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        if (wasPlaying) {
          const active = document.querySelector('.bg-video-layer.active') || layers()[0];
          if (active) active.play().catch(() => {});
        }
      } else {
        wasPlaying = Array.from(layers()).some(v => !v.paused && !v.ended);
        if (wasPlaying) layers().forEach(v => v.pause());
      }
    });
  }, { threshold: 0.05 }).observe(hero);
}

// ═══ SMOOTH SCROLL & ANCHORS ═══
function initScrollAnchors() {
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.onclick = (e) => {
      const href = link.getAttribute('href');
      if (!href || href.length < 2) return;
      const target = document.querySelector(href);
      if (target) {
        e.preventDefault();
        const deckIdx = stackCards.indexOf(target);
        if (deckIdx >= 0) {
          scrollToDeckCard(deckIdx);
        } else {
          target.scrollIntoView({ behavior: 'smooth' });
        }
      }
    };
  });

  document.querySelectorAll('a.brand').forEach(brand => {
    brand.onclick = (e) => {
      if (window.location.pathname === '/' || window.location.pathname === '') {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (window.location.hash) {
          history.pushState('', document.title, window.location.pathname + window.location.search);
        }
      }
    };
  });

  const btt = document.getElementById('backToTop');
  if (btt) {
    btt.onclick = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// ═══ MOBILE PROJECT TABS ═══
let mobileTabScrollBound = false;
function updateMobileProjectTabs() {
  if (window.innerWidth > 768) return;
  const tabsContainer = document.getElementById('mobileProjectTabs');
  if (!tabsContainer) return;
  const buttons = tabsContainer.querySelectorAll('.mobile-tab-btn');
  const sections = [
    { target: document.getElementById('projects'), btn: buttons[0] },
    { target: document.querySelector('.projects-stack--feature'), btn: buttons[1] },
    { target: document.getElementById('bandDepth'), btn: buttons[2] },
    { target: document.getElementById('bandIndex'), btn: buttons[3] },
  ].filter(item => item.target && item.btn);
  if (!sections.length) return;

  const scrollPos = window.scrollY + 180;
  let activeIndex = 0;
  sections.forEach((s, idx) => {
    if (s.target.offsetTop <= scrollPos) {
      activeIndex = idx;
    }
  });
  buttons.forEach((b, idx) => {
    b.classList.toggle('active', idx === activeIndex);
  });
}

function initMobileProjectTabs() {
  const tabsContainer = document.getElementById('mobileProjectTabs');
  if (!tabsContainer) return;
  const buttons = tabsContainer.querySelectorAll('.mobile-tab-btn');
  if (!buttons.length) return;

  buttons.forEach(btn => {
    btn.onclick = () => {
      const targetSelector = btn.getAttribute('data-target');
      if (!targetSelector) return;
      const targetEl = document.querySelector(targetSelector);
      if (targetEl) {
        const headerOffset = 110;
        const elementPosition = targetEl.getBoundingClientRect().top;
        const offsetPosition = elementPosition + window.pageYOffset - headerOffset;
        window.scrollTo({
          top: offsetPosition,
          behavior: 'smooth'
        });
      }
    };
  });

  if (!mobileTabScrollBound) {
    mobileTabScrollBound = true;
    let tabScrollTimer = null;
    window.addEventListener('scroll', () => {
      if (window.innerWidth > 768 || tabScrollTimer) return;
      tabScrollTimer = requestAnimationFrame(() => {
        updateMobileProjectTabs();
        tabScrollTimer = null;
      });
    }, { passive: true });
  }
  updateMobileProjectTabs();
}

// ═══ CONTACT FORM ═══
window.handleContactSubmit = async function(e) {
  e.preventDefault();
  const form = document.getElementById('contactForm');
  const msg = document.getElementById('formMsg');
  if (!form || !msg) return;
  msg.className = 'form-msg'; msg.textContent = '发送中...';

  const payload = { name: form.name.value, email: form.email.value, message: form.message.value };
  const bodyText = `来自 ${payload.name} (${payload.email})\n\n${payload.message}`;
  const mailto = `contact@qtxingyue.me?subject=${encodeURIComponent(`QT新月 作品集留言 - ${payload.name}`)}&body=${encodeURIComponent(bodyText)}`;

  try {
    await api.contact(payload);
    msg.textContent = '发送成功！感谢你的留言 ✦';
    form.reset();
  } catch (err) {
    if (err instanceof ApiError) {
      msg.className = 'form-msg error';
      msg.textContent = err.detail || '发送失败';
    } else {
      window.location.href = 'mailto:' + mailto;
      msg.textContent = '已唤起邮件客户端，请手动发送；或尝试通过 GitHub 联系。';
    }
  }
};

// ═══ ANALYTICS HIT ═══
function reportAnalytics() {
  try {
    const payload = JSON.stringify({ path: location.pathname, ref: document.referrer || '' });
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/analytics/hit', new Blob([payload], { type: 'application/json' }));
    } else {
      fetch('/api/analytics/hit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true
      }).catch(() => {});
    }
  } catch (e) {}
}

// ═══ 字体回流兜底 ═══
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => { if (window.ScrollTrigger) window.ScrollTrigger.refresh(); });
}

// ═══ UNIFIED PAGE LOAD LIFECYCLE (Astro 5 ClientRouter 核心生命周期中枢) ═══
function initPageLifecycle() {
  runEntrance();
  initDrawer();
  initReveal();
  initSkillTags();
  initTitleMasks();
  initStacking();
  initTimelines();
  initVideoPause();
  initScrollAnchors();
  initMobileProjectTabs();
  bindCardFx(document, { skipWithin: '.projects-stack' });
  bindGlowFocus(document);
  updateScroll();
  reportAnalytics();
}

// 绑定 Astro 5 视图过渡生命周期
document.addEventListener('astro:page-load', initPageLifecycle);

// 首次 DOM 就绪兜底执行
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPageLifecycle);
} else {
  initPageLifecycle();
}
