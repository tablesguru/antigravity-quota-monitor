import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Quota Monitor', version: '1.1.0' }, {});

let currentData = null;
let isLoading = false;
let errorMessage = null;
let autoRefreshMs = 60_000;
let refreshTimer = null;
let tickTimer = null;

const WINDOW_CONFIG = {
  '5h': {
    label: '5 часов',
    segments: 5,
    durationMs: 5 * 60 * 60 * 1000,
  },
  weekly: {
    label: 'Неделя',
    segments: 7,
    durationMs: 7 * 24 * 60 * 60 * 1000,
  },
};

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function getBucketMetrics(bucket) {
  const cfg = WINDOW_CONFIG[bucket.window] || {
    label: bucket.name || bucket.window || 'Лимит',
    segments: 5,
    durationMs: 5 * 60 * 60 * 1000,
  };

  const remainingFraction = clamp(bucket.remaining_fraction ?? 1, 0, 1);
  const usedPct = clamp((1 - remainingFraction) * 100, 0, 100);

  let remainingMs = null;
  let elapsedPct = null;
  if (bucket.reset_time) {
    const target = new Date(bucket.reset_time).getTime();
    if (!Number.isNaN(target)) {
      remainingMs = Math.max(0, target - Date.now());
      elapsedPct = clamp((1 - remainingMs / cfg.durationMs) * 100, 0, 100);
    }
  }

  return { cfg, usedPct, elapsedPct, remainingMs };
}

function formatResetCountdown(remainingMs, windowType) {
  if (remainingMs === null) return '—';
  const totalSec = Math.max(0, Math.floor(remainingMs / 1000));
  if (totalSec === 0) return 'сейчас';

  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);

  if (windowType === '5h' && days === 0) {
    return `${hours}:${String(mins).padStart(2, '0')}`;
  }
  if (days > 0) return `${days}д ${hours}ч`;
  if (hours > 0) return `${hours}ч ${mins}м`;
  return `${mins}м`;
}

function formatUpdatedAt(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getBarColorClass(usedPct, elapsedPct) {
  if (usedPct >= 90) return 'danger';
  if (elapsedPct !== null && usedPct - elapsedPct > 5) return 'warning';
  return 'pace-blue';
}

function renderPaceDelta(usedPct, elapsedPct) {
  if (elapsedPct === null) return '';
  const diff = Math.round(elapsedPct - usedPct);
  if (diff > 0) {
    return `<span class="pace-badge surplus">запас ${diff}%</span>`;
  }
  if (diff < 0) {
    return `<span class="pace-badge deficit">перерасход ${Math.abs(diff)}%</span>`;
  }
  return `<span class="pace-badge even">в темпе</span>`;
}

function renderSegmentedBar(usedPct, elapsedPct, segments, colorClass) {
  const segSpan = 100 / segments;
  const segsHtml = Array.from({ length: segments }, (_, i) => {
    const segStart = i * segSpan;
    const localFill = clamp(((usedPct - segStart) / segSpan) * 100, 0, 100);
    return `
      <div class="seg-track">
        <div class="seg-fill ${colorClass}" style="width: ${localFill.toFixed(2)}%"></div>
      </div>
    `;
  }).join('');

  const tickHtml =
    elapsedPct !== null
      ? `<div class="pace-line" style="left: ${elapsedPct.toFixed(2)}%" title="Нормальный темп расхода: ${Math.round(elapsedPct)}%"></div>`
      : '';

  return `
    <div class="seg-bar-wrap">
      <div class="seg-bar">${segsHtml}</div>
      ${tickHtml}
    </div>
  `;
}

function render() {
  const root = document.getElementById('root');
  if (!root) return;

  const groups = currentData?.groups ?? [];
  const fetchedAt = currentData?.fetched_at;

  const headerHtml = `
    <header class="header">
      <div class="title-wrap">
        <span class="dot ${isLoading ? 'loading' : errorMessage ? 'err' : 'live'}"></span>
        <h1>Лимиты</h1>
      </div>
      <div class="controls">
        <select id="interval-select" class="select" title="Автообновление">
          <option value="0" ${autoRefreshMs === 0 ? 'selected' : ''}>Выкл</option>
          <option value="30000" ${autoRefreshMs === 30000 ? 'selected' : ''}>30с</option>
          <option value="60000" ${autoRefreshMs === 60000 ? 'selected' : ''}>1м</option>
          <option value="300000" ${autoRefreshMs === 300000 ? 'selected' : ''}>5м</option>
        </select>
        <button id="refresh-btn" class="btn" ${isLoading ? 'disabled' : ''} title="Обновить сейчас">
          <span class="spin-icon ${isLoading ? 'spinning' : ''}">↻</span>
        </button>
      </div>
    </header>
  `;

  let bodyHtml = '';
  if (errorMessage) {
    bodyHtml = `
      <div class="card error-card">
        <div class="error-title">Не удалось получить квоты</div>
        <div class="error-text">${escapeHtml(errorMessage)}</div>
      </div>
    `;
  } else if (!currentData && isLoading) {
    bodyHtml = `<div class="empty">Загружаю лимиты…</div>`;
  } else if (groups.length === 0) {
    bodyHtml = `<div class="empty">Нет данных по квотам</div>`;
  } else {
    bodyHtml = groups
      .map((group) => {
        const buckets = [...(group.buckets ?? [])].sort((a, b) => {
          if (a.window === '5h' && b.window !== '5h') return -1;
          if (b.window === '5h' && a.window !== '5h') return 1;
          return 0;
        });

        const bucketsHtml = buckets
          .map((b) => {
            const { cfg, usedPct, elapsedPct, remainingMs } = getBucketMetrics(b);
            const usedRounded = Math.round(usedPct);
            const colorClass = getBarColorClass(usedPct, elapsedPct);
            const countdown = formatResetCountdown(remainingMs, b.window);

            return `
              <div class="bucket">
                <div class="bucket-top">
                  <span class="bucket-label">${escapeHtml(cfg.label)}</span>
                  <span class="bucket-pct">${usedRounded}%</span>
                </div>
                ${renderSegmentedBar(usedPct, elapsedPct, cfg.segments, colorClass)}
                <div class="bucket-meta">
                  <span class="reset-info">
                    <span class="reset-icon">↻</span>
                    <span>через ${escapeHtml(countdown)}</span>
                  </span>
                  ${renderPaceDelta(usedPct, elapsedPct)}
                </div>
              </div>
            `;
          })
          .join('');

        const modelsText = (group.description || '').replace(/^Models within this group:\s*/i, '');

        return `
          <section class="card">
            <div class="group-header">
              <h2>${escapeHtml(group.name)}</h2>
            </div>
            <div class="buckets">${bucketsHtml}</div>
            ${modelsText ? `<div class="models-list">${escapeHtml(modelsText)}</div>` : ''}
          </section>
        `;
      })
      .join('');
  }

  const footerHtml = `
    <footer class="footer">
      <span>${fetchedAt ? `Обновлено ${escapeHtml(formatUpdatedAt(fetchedAt))}` : ''}</span>
      <span class="legend">
        <span class="legend-tick"></span> темп окна
      </span>
    </footer>
  `;

  root.innerHTML = `${headerHtml}<main class="main">${bodyHtml}</main>${footerHtml}`;

  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', () => refreshQuotas());
  }

  const select = document.getElementById('interval-select');
  if (select) {
    select.addEventListener('change', (e) => {
      autoRefreshMs = Number(e.target.value) || 0;
      scheduleAutoRefresh();
    });
  }
}

function scheduleAutoRefresh() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (autoRefreshMs > 0) {
    refreshTimer = setInterval(() => {
      if (!isLoading) refreshQuotas();
    }, autoRefreshMs);
  }
}

async function refreshQuotas() {
  if (isLoading) return;
  isLoading = true;
  errorMessage = null;
  render();
  try {
    const res = await app.callServerTool({
      name: 'fetch_quotas',
      arguments: {},
    });
    if (res?.isError) {
      errorMessage = res.content?.[0]?.text || 'Ошибка выполнения agy usage';
    } else if (res?.structuredContent) {
      currentData = res.structuredContent;
      if (currentData.error) {
        errorMessage = currentData.error;
      }
    }
  } catch (err) {
    errorMessage = err?.message || String(err);
  } finally {
    isLoading = false;
    render();
  }
}

function applyContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

app.ontoolinput = () => {
  if (!currentData) {
    isLoading = true;
    render();
  }
};

app.ontoolresult = (result) => {
  isLoading = false;
  if (result?.isError) {
    errorMessage = result.content?.[0]?.text || 'Ошибка получения квот';
  } else if (result?.structuredContent) {
    currentData = result.structuredContent;
    errorMessage = currentData.error || null;
  }
  render();
};

app.onhostcontextchanged = (ctx) => {
  applyContext(ctx);
};

async function init() {
  render();
  await app.connect();
  applyContext(app.getHostContext());
  scheduleAutoRefresh();
  // Re-render every 30s so countdowns and pace lines advance smoothly.
  tickTimer = setInterval(() => {
    if (currentData && !isLoading) render();
  }, 30_000);
  setTimeout(() => {
    if (!currentData && !isLoading && !errorMessage) {
      refreshQuotas();
    }
  }, 800);
}

init().catch((err) => {
  errorMessage = err?.message || String(err);
  render();
});
