/* 3UP Сметы — движок авторизации, IN/OUT математики СУП, версий, рейт-карты и экспорта XLSX */
import {
  UNITS,
  PROJECT_TYPES,
  PROJECT_STATUSES,
  PAYMENT_STATUSES,
  SECTION_COLORS,
  INITIAL_RATE_CARD,
  uid,
  makeRow,
  makeEstimateSettings,
  buildTemplateSections,
  createDemoProjects,
} from './data.js';

// ==================== STORAGE KEYS & AUTH ====================
const KEY_PROJECTS = '3up_smeta_projects_v1';
const KEY_RATECARD = '3up_smeta_ratecard_v1';
const KEY_USERS = '3up_smeta_users_v1';
const KEY_SESSION = '3up_smeta_session_v1';
const KEY_THEME = '3up_smeta_theme_v1';

// Pre-seeded account requested by Roma: roma.kult.team (and roma@kult.team alias), password 1..8
// SHA-256('12345678') = ef797c8118f02dfb649607dd5d3f8c7623048c9c063d532cc95c5ed7a898a64f
const DEFAULT_PASS_HASH = 'ef797c8118f02dfb649607dd5d3f8c7623048c9c063d532cc95c5ed7a898a64f';
const DEFAULT_USERS = [
  {
    name: 'Роман Машарин',
    email: 'roma.kult.team',
    aliases: ['roma.kult.team', 'roma@kult.team', 'roma@cult.team'],
    passHash: DEFAULT_PASS_HASH,
    role: 'Продюсер',
  },
];

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function getUsers() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY_USERS) || '[]');
    return [...DEFAULT_USERS, ...saved];
  } catch {
    return [...DEFAULT_USERS];
  }
}

function saveCustomUser(user) {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(KEY_USERS) || '[]'); } catch {}
  saved.push(user);
  localStorage.setItem(KEY_USERS, JSON.stringify(saved));
}

function getSession() {
  try { return JSON.parse(localStorage.getItem(KEY_SESSION) || 'null'); } catch { return null; }
}

// ==================== APP STATE ====================
const state = {
  user: null,
  view: 'projects',
  projects: [],
  rateCard: [],
  activeProjectId: null,
  activeEstimateId: null,
  statusFilter: 'all',
  projectSearch: '',
  rcSearch: '',
  tableMode: 'out', // 'out' | 'inPlan' | 'both' | 'inFact' | 'payment'
  showEmpty: false,
  showOvertime: false,
  showFormulas: false,
};

function getActiveLayers() {
  return {
    out: state.tableMode === 'out' || state.tableMode === 'both',
    inPlan: state.tableMode === 'inPlan' || state.tableMode === 'both',
    inFact: state.tableMode === 'inFact',
    payment: state.tableMode === 'payment',
  };
}

function setTableMode(mode) {
  state.tableMode = mode;
  document.querySelectorAll('.layer-btn[data-mode]').forEach((b) => {
    const active = b.dataset.mode === mode;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  });
}

function loadStore() {
  try {
    const rawP = localStorage.getItem(KEY_PROJECTS);
    state.projects = rawP ? JSON.parse(rawP) : createDemoProjects();
    if (!rawP) saveProjects();
  } catch {
    state.projects = createDemoProjects();
  }
  try {
    const rawR = localStorage.getItem(KEY_RATECARD);
    state.rateCard = rawR ? JSON.parse(rawR) : structuredClone(INITIAL_RATE_CARD);
    if (!rawR) saveRateCard();
  } catch {
    state.rateCard = structuredClone(INITIAL_RATE_CARD);
  }
  if (state.projects.length) {
    state.activeProjectId = state.projects[0].id;
    state.activeEstimateId = state.projects[0].estimates[0]?.id || null;
  }
}

function saveProjects() {
  localStorage.setItem(KEY_PROJECTS, JSON.stringify(state.projects));
}

function saveRateCard() {
  localStorage.setItem(KEY_RATECARD, JSON.stringify(state.rateCard));
}

// ==================== SUP MATH ENGINE ====================
function num(v) {
  if (typeof v === 'string') {
    const cleaned = v.replace(/[\s\u00A0\u202F]+/g, '').replace(',', '.');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function calcLayer(layer, taxMode = 'grossup') {
  const qty = Math.max(0, num(layer.qty));
  const mult = Math.max(0, num(layer.mult === undefined ? 1 : layer.mult));
  const rate = Math.max(0, num(layer.rate));
  const otH = Math.max(0, num(layer.otHours));
  const otR = Math.max(0, num(layer.otRate));
  const tax = Math.min(90, Math.max(0, num(layer.tax)));

  const subtotal = Math.round(qty * mult * (rate + otH * otR));
  let total = subtotal;
  if (tax > 0 && subtotal > 0) {
    total = taxMode === 'grossup'
      ? Math.ceil(subtotal / (1 - tax / 100))
      : Math.ceil(subtotal * (1 + tax / 100));
  }
  return { subtotal, total, taxAmount: total - subtotal };
}

export function calcEstimate(est) {
  const s = est.settings || makeEstimateSettings();
  const taxMode = s.taxMode || 'grossup';

  let outBase = 0;
  let inBase = 0;
  let factBase = 0;
  let paidTotal = 0;
  const sectionTotals = [];

  for (const sec of est.sections) {
    let sOut = 0, sIn = 0, sFact = 0, sPaid = 0, activeRows = 0;
    for (const row of sec.rows) {
      const co = calcLayer(row.out, taxMode);
      const ci = calcLayer(row.inPlan, taxMode);
      const cf = calcLayer(row.inFact, taxMode);
      const paid = Math.max(0, num(row.payment?.paidAmount));
      sOut += co.total;
      sIn += ci.total;
      sFact += cf.total;
      sPaid += paid;
      if (co.total > 0 || ci.total > 0 || cf.total > 0) activeRows++;
    }
    outBase += sOut;
    inBase += sIn;
    factBase += sFact;
    paidTotal += sPaid;
    sectionTotals.push({ code: sec.code, title: sec.title, out: sOut, inPlan: sIn, inFact: sFact, paid: sPaid, activeRows });
  }

  // OUT chain (exact SUP order): base -> contingency -> markup -> credit -> net (before VAT) -> VAT -> gross
  const outCont = Math.ceil(outBase * (num(s.outContingencyPct) / 100));
  const outAfterCont = outBase + outCont;
  const outMarkup = Math.ceil(outAfterCont * (num(s.outMarkupPct) / 100));
  const outAfterMarkup = outAfterCont + outMarkup;
  const outCredit = Math.ceil(outAfterMarkup * (num(s.outCreditMonths) * num(s.outCreditRatePct) / 100));
  const outNet = outAfterMarkup + outCredit;
  const outVat = Math.round(outNet * (num(s.vatPct) / 100));
  const outGross = outNet + outVat;

  // IN chain (exact SUP order): base -> reserve -> agency fee (% of IN base) -> financing -> total full IN
  const inReserve = Math.ceil(inBase * (num(s.inReservePct) / 100));
  const inAgencyFee = Math.ceil(inBase * (num(s.inAgencyFeePct) / 100));
  const inBeforeCred = inBase + inReserve + inAgencyFee;
  const inCredit = Math.ceil(inBeforeCred * (num(s.inCreditMonths) * num(s.inCreditRatePct) / 100));
  const inTotal = inBeforeCred + inCredit;

  // Margin (always on comparable ex-VAT base: OUT до НДС - полная IN ПЛАН)
  const marginRub = outNet - inTotal;
  const marginPct = outNet > 0 ? (marginRub / outNet) * 100 : 0;

  // Target margin math (default 20%)
  const targetPct = Math.max(0, Math.min(90, num(s.targetMarginPct)));
  const maxAllowedIn = Math.floor(outNet * (1 - targetPct / 100));
  const minRequiredOut = inTotal > 0 ? Math.ceil(inTotal / (1 - targetPct / 100)) : 0;
  const deltaToTargetIn = maxAllowedIn - inTotal; // positive = cushion, negative = need to cut IN

  return {
    outBase, outCont, outMarkup, outCredit, outNet, outVat, outGross,
    inBase, inReserve, inAgencyFee, inCredit, inTotal,
    factBase, paidTotal,
    marginRub, marginPct, targetPct, maxAllowedIn, minRequiredOut, deltaToTargetIn,
    sectionTotals,
  };
}

// ==================== FORMATTERS ====================
const fmtInt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
function rub(v) { return `${fmtInt.format(Math.round(v || 0))}\u00A0₽`; }
function pct(v) { return `${(v || 0).toFixed(1).replace('.', ',')}%`; }
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function marginClass(m, target = 20) {
  if (m >= target) return 'ok';
  if (m >= Math.max(10, target - 5)) return 'warn';
  return 'bad';
}
function initials(name) {
  const parts = String(name || '3U').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '')).toUpperCase();
}

let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

// ==================== HELPERS: ACTIVE PROJECT / ESTIMATE ====================
function getActiveProject() {
  return state.projects.find((p) => p.id === state.activeProjectId) || null;
}
function getActiveEstimate() {
  const p = getActiveProject();
  if (!p) return null;
  return p.estimates.find((e) => e.id === state.activeEstimateId) || p.estimates[0] || null;
}
function getPrimaryEstimate(p) {
  return p.estimates.find((e) => e.isPrimary) || p.estimates[0] || null;
}

// ==================== RENDER: SIDEBAR ====================
function renderSidebar() {
  const list = document.getElementById('project-list');
  const q = state.projectSearch.trim().toLowerCase();
  const filtered = state.projects.filter((p) => {
    if (state.statusFilter !== 'all' && p.status !== state.statusFilter) return false;
    if (q && !(p.name.toLowerCase().includes(q) || p.client.toLowerCase().includes(q) || p.type.toLowerCase().includes(q))) return false;
    return true;
  });

  if (!filtered.length) {
    list.innerHTML = `<div style="padding:16px 8px;color:var(--fg-3);font-size:12px;">Проекты не найдены</div>`;
    return;
  }

  list.innerHTML = filtered.map((p) => {
    const est = getPrimaryEstimate(p);
    const calc = est ? calcEstimate(est) : null;
    const mc = calc ? marginClass(calc.marginPct, calc.targetPct) : 'ok';
    const active = p.id === state.activeProjectId ? 'active' : '';
    return `
      <div class="proj-item ${active}" data-proj-id="${p.id}" role="button" tabindex="0">
        <div class="proj-item-top">
          <span class="proj-item-name">${esc(p.name)}</span>
          <button type="button" class="proj-del-btn" data-del-proj="${p.id}" title="Удалить проект" aria-label="Удалить проект">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          </button>
        </div>
        <div class="proj-item-client">${esc(p.client)} · ${esc(p.type)}</div>
        <div class="proj-item-nums">
          <span>${calc ? rub(calc.outNet) : '—'}</span>
          <span class="margin-dot ${mc}">${calc ? pct(calc.marginPct) : '—'}</span>
        </div>
      </div>
    `;
  }).join('');

  list.querySelectorAll('[data-proj-id]').forEach((card) => {
    const selectProject = () => {
      state.view = 'projects';
      state.activeProjectId = card.dataset.projId;
      const p = getActiveProject();
      state.activeEstimateId = getPrimaryEstimate(p)?.id || null;
      document.getElementById('sidebar').classList.remove('open');
      renderAll();
    };
    card.addEventListener('click', selectProject);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectProject();
      }
    });
  });

  list.querySelectorAll('[data-del-proj]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const proj = state.projects.find((x) => x.id === btn.dataset.delProj);
      if (proj) confirmDeleteProject(proj);
    });
  });
}

// ==================== RENDER: WORKSPACE HEADER & TABS ====================
function renderProjectHeader(p, est) {
  const stObj = PROJECT_STATUSES.find((s) => s.id === p.status) || PROJECT_STATUSES[0];
  const badge = document.getElementById('proj-status-badge');
  badge.textContent = stObj.label;
  badge.dataset.status = p.status;
  document.getElementById('proj-client-label').textContent = p.client;
  document.getElementById('proj-type-label').textContent = p.type;
  document.getElementById('proj-name-heading').textContent = p.name;
  document.getElementById('mobile-title').textContent = p.name;

  const dl = document.getElementById('proj-deadline-label');
  const dlSep = document.getElementById('proj-deadline-sep');
  if (p.deadline) {
    const [y, m, d] = p.deadline.split('-');
    dl.textContent = `Сдача ${d}.${m}.${y}`;
    dl.hidden = false; dlSep.hidden = false;
  } else {
    dl.hidden = true; dlSep.hidden = true;
  }

  // Estimate tabs
  const tabsEl = document.getElementById('estimate-tabs');
  tabsEl.innerHTML = p.estimates.map((e) => {
    const kindLabel = e.isPrimary ? 'Главная' : (e.kind === 'addcost' ? 'Допкост' : (e.kind === 'option' ? 'Опция' : 'Версия'));
    const kindCls = e.isPrimary ? 'primary' : (e.kind === 'addcost' ? 'addcost' : '');
    const active = e.id === est.id ? 'active' : '';
    return `
      <button type="button" class="est-tab ${active}" data-est-id="${e.id}">
        <span>${esc(e.name)}</span>
        <span class="est-kind ${kindCls}">${kindLabel}</span>
      </button>
    `;
  }).join('');

  tabsEl.querySelectorAll('[data-est-id]').forEach((b) => {
    b.addEventListener('click', () => {
      state.activeEstimateId = b.dataset.estId;
      renderWorkspace();
    });
  });

  document.getElementById('snap-count').textContent = String(est.snapshots?.length || 0);
  document.getElementById('btn-make-primary').hidden = !!est.isPrimary;
  document.getElementById('btn-del-estimate').disabled = p.estimates.length <= 1;
}

// ==================== RENDER: ECONOMICS STRIP & DISTRIBUTION ====================
function renderEconomics(p, est, calc) {
  document.getElementById('kpi-out-net').textContent = rub(calc.outNet);
  document.getElementById('kpi-vat-lbl').textContent = `${num(est.settings.vatPct)}%`;
  document.getElementById('kpi-out-gross').textContent = rub(calc.outGross);
  document.getElementById('kpi-vat-rub').textContent = `НДС ${rub(calc.outVat)}`;
  document.getElementById('kpi-in-plan').textContent = rub(calc.inTotal);

  const capEl = document.getElementById('kpi-cap-diff');
  if (p.clientCap > 0) {
    const diff = p.clientCap - calc.outNet;
    if (diff >= 0) {
      capEl.textContent = `Запас до потолка ${rub(diff)}`;
      capEl.className = 'stat-sub under-cap';
    } else {
      capEl.textContent = `Выше потолка на ${rub(-diff)}`;
      capEl.className = 'stat-sub over-cap';
    }
  } else {
    capEl.textContent = `Продюсер: ${p.producer || '—'}`;
    capEl.className = 'stat-sub';
  }

  const factSub = document.getElementById('kpi-in-fact-sub');
  if (calc.factBase > 0 || calc.paidTotal > 0) {
    factSub.textContent = `Факт ${rub(calc.factBase)} · Оплачено ${rub(calc.paidTotal)}`;
  } else {
    factSub.textContent = `База ${rub(calc.inBase)}${calc.inAgencyFee ? ` + АК ${rub(calc.inAgencyFee)}` : ''}`;
  }

  document.getElementById('kpi-margin-rub').textContent = rub(calc.marginRub);
  const mc = marginClass(calc.marginPct, calc.targetPct);
  const badge = document.getElementById('kpi-margin-pct');
  badge.textContent = pct(calc.marginPct);
  badge.className = `margin-badge ${mc}`;

  const advice = document.getElementById('kpi-margin-advice');
  if (calc.outNet === 0 && calc.inTotal === 0) {
    advice.textContent = `Цель: от ${calc.targetPct}%`;
  } else if (calc.deltaToTargetIn >= 0) {
    advice.textContent = `Выше цели ${calc.targetPct}% · запас IN ${rub(calc.deltaToTargetIn)}`;
  } else {
    const needCut = -calc.deltaToTargetIn;
    advice.textContent = `Ниже ${calc.targetPct}% · срезать IN на ${rub(needCut)} или OUT до ${rub(calc.minRequiredOut)}`;
  }

  // Meter scale 0..40%
  const bar = document.getElementById('kpi-margin-bar');
  const clamped = Math.max(0, Math.min(40, calc.marginPct));
  bar.style.width = `${(clamped / 40) * 100}%`;
  bar.className = `margin-meter-fill ${mc}`;
  const targetLine = document.getElementById('kpi-margin-target-line');
  targetLine.style.left = `${Math.min(98, (calc.targetPct / 40) * 100)}%`;

  // Distribution bar
  const nonZero = calc.sectionTotals.filter((x) => x.out > 0);
  const totalRows = est.sections.reduce((acc, s) => acc + s.rows.length, 0);
  document.getElementById('dist-meta').textContent = `${nonZero.length} актив. разделов · ${totalRows} позиций`;

  const dBar = document.getElementById('dist-bar');
  const dLeg = document.getElementById('dist-legend');
  if (!nonZero.length || calc.outBase <= 0) {
    dBar.innerHTML = '';
    dLeg.innerHTML = `<span style="color:var(--fg-3)">Добавьте ставки OUT, чтобы увидеть распределение бюджета</span>`;
  } else {
    dBar.innerHTML = nonZero.map((s) => {
      const share = (s.out / calc.outBase) * 100;
      const col = SECTION_COLORS[s.code] || '#64748b';
      return `<div class="dist-seg" style="width:${share.toFixed(2)}%;background:${col}" title="${s.code}. ${esc(s.title)}: ${rub(s.out)} (${pct(share)})"></div>`;
    }).join('');
    dLeg.innerHTML = nonZero.map((s) => {
      const share = (s.out / calc.outBase) * 100;
      const col = SECTION_COLORS[s.code] || '#64748b';
      return `<span class="dist-leg-item"><i class="dist-swatch" style="background:${col}"></i><span>${s.code}. ${esc(s.title)}</span><strong class="mono-val">${pct(share)}</strong></span>`;
    }).join('');
  }
}

// ==================== RENDER: SPREADSHEET TABLE ====================
function renderTable(est, calc) {
  const L = getActiveLayers();
  const s = est.settings;
  const taxMode = s.taxMode || 'grossup';
  const thead = document.getElementById('smeta-thead');
  const tbody = document.getElementById('smeta-tbody');
  const footBar = document.getElementById('table-foot-bar');

  const hasAnyOvertime = est.sections.some((sec) =>
    sec.rows.some((r) =>
      num(r.out.otHours) > 0 || num(r.out.otRate) > 0 ||
      num(r.inPlan.otHours) > 0 || num(r.inPlan.otRate) > 0 ||
      num(r.inFact.otHours) > 0 || num(r.inFact.otRate) > 0
    )
  );
  const showOT = state.showOvertime || hasAnyOvertime;
  const otChk = document.getElementById('chk-overtime');
  if (otChk) otChk.checked = showOT;

  const layerCols = showOT
    ? [
        ['Кол', 'col-w-qty'],
        ['Ед.', 'col-w-unit'],
        ['Шт', 'col-w-mult'],
        ['Ставка', 'col-w-rate'],
        ['Ов.ч', 'col-w-ot'],
        ['Ов.ст', 'col-w-otrate'],
        ['Подытог', 'col-w-sub'],
        ['%', 'col-w-tax'],
        ['Итого', 'col-w-tot'],
      ]
    : [
        ['Кол', 'col-w-qty'],
        ['Ед.', 'col-w-unit'],
        ['Шт', 'col-w-mult'],
        ['Ставка', 'col-w-rate'],
        ['Подытог', 'col-w-sub'],
        ['%', 'col-w-tax'],
        ['Итого', 'col-w-tot'],
      ];
  const colSpan = layerCols.length;
  const isDual = L.out && L.inPlan;

  // Build header: single clean row for single layer, 2-row grouped header for OUT + IN
  if (isDual) {
    let r1 = `<tr><th class="sticky-col" rowspan="2">Позиция / Раздел</th>`;
    let r2 = `<tr>`;
    r1 += `<th colspan="${colSpan}" class="group-head group-out">OUT · Клиент</th>`;
    r2 += layerCols.map(([t, c]) => `<th class="${c} th-out">${t}</th>`).join('');
    r1 += `<th colspan="${colSpan}" class="group-head group-in layer-divider-left">IN план · Себестоимость</th>`;
    r2 += layerCols.map(([t, c], i) => `<th class="${c} th-in${i === 0 ? ' layer-divider-left' : ''}">${t}</th>`).join('');
    r1 += `</tr>`;
    r2 += `</tr>`;
    thead.innerHTML = r1 + r2;
  } else {
    let r1 = `<tr><th class="sticky-col">Позиция / Раздел</th>`;
    if (L.out) r1 += layerCols.map(([t, c]) => `<th class="${c} th-out">${t}</th>`).join('');
    if (L.inPlan) r1 += layerCols.map(([t, c]) => `<th class="${c} th-in">${t}</th>`).join('');
    if (L.inFact) r1 += layerCols.map(([t, c]) => `<th class="${c} th-fact">${t}</th>`).join('');
    if (L.payment) r1 += `<th class="th-pay" style="text-align:left">Статус</th><th class="th-pay col-w-sub">Оплачено</th><th class="th-pay" style="text-align:left">Подрядчик</th>`;
    r1 += `</tr>`;
    thead.innerHTML = r1;
  }

  const zCls = (v) => (num(v) === 0 ? ' is-zero' : '');

  // Helper to render layer cells
  const renderLayerCells = (rowId, secId, layerKey, layerObj, tdClass, withLeftDivider = false) => {
    const c = calcLayer(layerObj, taxMode);
    const unitOpts = UNITS.map((u) => `<option value="${u}" ${layerObj.unit === u ? 'selected' : ''}>${u}</option>`).join('');
    const fHint = state.showFormulas && c.subtotal > 0
      ? `<span class="formula-hint">${taxMode === 'grossup' ? `÷(1−${layerObj.tax}%)` : `+${layerObj.tax}%`}</span>`
      : '';
    const divCls = withLeftDivider ? ' layer-divider-left' : '';
    const otHtml = showOT
      ? `<td class="${tdClass}"><input class="cell-input${zCls(layerObj.otHours)}" type="number" step="any" min="0" data-edit="num" data-sec="${secId}" data-row="${rowId}" data-layer="${layerKey}" data-field="otHours" value="${layerObj.otHours}"></td>
         <td class="${tdClass}"><input class="cell-input${zCls(layerObj.otRate)}" type="text" inputmode="numeric" data-edit="num" data-sec="${secId}" data-row="${rowId}" data-layer="${layerKey}" data-field="otRate" value="${layerObj.otRate ? fmtInt.format(layerObj.otRate) : '0'}"></td>`
      : '';
    return `
      <td class="${tdClass}${divCls}"><input class="cell-input${zCls(layerObj.qty)}" type="number" step="any" min="0" data-edit="num" data-sec="${secId}" data-row="${rowId}" data-layer="${layerKey}" data-field="qty" value="${layerObj.qty}"></td>
      <td class="${tdClass}"><select class="cell-select" data-edit="str" data-sec="${secId}" data-row="${rowId}" data-layer="${layerKey}" data-field="unit">${unitOpts}</select></td>
      <td class="${tdClass}"><input class="cell-input${zCls(layerObj.mult)}" type="number" step="any" min="0" data-edit="num" data-sec="${secId}" data-row="${rowId}" data-layer="${layerKey}" data-field="mult" value="${layerObj.mult}"></td>
      <td class="${tdClass}"><input class="cell-input${zCls(layerObj.rate)}" type="text" inputmode="numeric" data-edit="num" data-sec="${secId}" data-row="${rowId}" data-layer="${layerKey}" data-field="rate" value="${layerObj.rate ? fmtInt.format(layerObj.rate) : '0'}"></td>
      ${otHtml}
      <td class="${tdClass} calc-cell${zCls(c.subtotal)}">${c.subtotal ? fmtInt.format(c.subtotal) : '0'}</td>
      <td class="${tdClass}"><input class="cell-input${zCls(layerObj.tax)}" type="number" step="1" min="0" max="90" data-edit="num" data-sec="${secId}" data-row="${rowId}" data-layer="${layerKey}" data-field="tax" value="${layerObj.tax}"></td>
      <td class="${tdClass} calc-cell total-cell${zCls(c.total)}">${c.total ? fmtInt.format(c.total) : '0'}${fHint}</td>
    `;
  };

  // If the entire estimate has zero rows at all, show all sections so the user can add items immediately
  const hasAnyRows = est.sections.some((sec) => sec.rows.length > 0);
  const hideEmptySections = !state.showEmpty && hasAnyRows;
  let hiddenSecCount = 0;

  let html = '';
  est.sections.forEach((sec, sIdx) => {
    const st = calc.sectionTotals[sIdx];
    const secHasRows = sec.rows.length > 0;
    if (hideEmptySections && !secHasRows) {
      hiddenSecCount += 1;
      return;
    }

    html += `<tr class="sec-row${secHasRows ? '' : ' sec-empty'}" data-sec-id="${sec.id}">`;
    html += `
      <td class="sticky-col">
        <div class="sec-head-inner">
          <button type="button" class="sec-toggle" data-sec-toggle="${sec.id}" title="Свернуть/развернуть">${sec.collapsed ? '▸' : '▾'}</button>
          <span class="sec-code">${esc(sec.code)}</span>
          <span class="sec-title-text">${esc(sec.title)}</span>
          <span class="sec-row-actions">
            <button type="button" class="sec-add-row" data-add-row="${sec.id}">+ Строка</button>
          </span>
        </div>
      </td>
    `;
    if (L.out) html += `<td colspan="${colSpan}" class="sec-subtotal td-out${zCls(st.out)}">${rub(st.out)}</td>`;
    if (L.inPlan) html += `<td colspan="${colSpan}" class="sec-subtotal td-in${isDual ? ' layer-divider-left' : ''}${zCls(st.inPlan)}">${rub(st.inPlan)}</td>`;
    if (L.inFact) html += `<td colspan="${colSpan}" class="sec-subtotal td-fact${zCls(st.inFact)}">${rub(st.inFact)}</td>`;
    if (L.payment) html += `<td colspan="3" class="sec-subtotal td-pay${zCls(st.paid)}">${rub(st.paid)}</td>`;
    html += `</tr>`;

    if (!sec.collapsed) {
      for (const row of sec.rows) {
        html += `<tr class="data-row" data-row-id="${row.id}">`;
        html += `
          <td class="sticky-col">
            <div class="name-cell">
              <input class="cell-name-input" type="text" data-row-name="${row.id}" data-sec="${sec.id}" value="${esc(row.name)}" placeholder="Название позиции">
              <span class="row-mini-btns">
                <button type="button" class="row-mini-btn" data-dup-row="${row.id}" data-sec="${sec.id}" title="Дублировать строку">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
                <button type="button" class="row-mini-btn del" data-del-row="${row.id}" data-sec="${sec.id}" title="Удалить строку">
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
              </span>
            </div>
          </td>
        `;
        if (L.out) html += renderLayerCells(row.id, sec.id, 'out', row.out, 'td-out', false);
        if (L.inPlan) html += renderLayerCells(row.id, sec.id, 'inPlan', row.inPlan, 'td-in', isDual);
        if (L.inFact) html += renderLayerCells(row.id, sec.id, 'inFact', row.inFact, 'td-fact', false);
        if (L.payment) {
          const pay = row.payment || { status: 'planned', paidAmount: 0, contractor: '' };
          const payOpts = PAYMENT_STATUSES.map((ps) => `<option value="${ps.id}" ${pay.status === ps.id ? 'selected' : ''}>${ps.label}</option>`).join('');
          html += `
            <td class="td-pay"><select class="cell-select" data-pay-field="status" data-sec="${sec.id}" data-row="${row.id}">${payOpts}</select></td>
            <td class="td-pay"><input class="cell-input${zCls(pay.paidAmount)}" type="text" inputmode="numeric" data-pay-field="paidAmount" data-sec="${sec.id}" data-row="${row.id}" value="${pay.paidAmount ? fmtInt.format(pay.paidAmount) : '0'}"></td>
            <td class="td-pay"><input class="cell-input cell-text-input" type="text" data-pay-field="contractor" data-sec="${sec.id}" data-row="${row.id}" value="${esc(pay.contractor || '')}" placeholder="Подрядчик"></td>
          `;
        }
        html += `</tr>`;
      }
    }
  });

  tbody.innerHTML = html;

  if (hiddenSecCount > 0) {
    footBar.hidden = false;
    footBar.innerHTML = `
      <span>Скрыто пустых разделов: ${hiddenSecCount}</span>
      <button type="button" class="btn-link" id="btn-foot-show-empty">Показать все разделы (A–K)</button>
    `;
    footBar.querySelector('#btn-foot-show-empty').onclick = () => {
      state.showEmpty = true;
      const chk = document.getElementById('chk-show-empty');
      if (chk) chk.checked = true;
      renderWorkspace();
    };
  } else if (state.showEmpty && hasAnyRows) {
    const emptyCount = est.sections.filter((sec) => sec.rows.length === 0).length;
    if (emptyCount > 0) {
      footBar.hidden = false;
      footBar.innerHTML = `
        <span>Показаны все разделы, включая пустые (${emptyCount})</span>
        <button type="button" class="btn-link" id="btn-foot-hide-empty">Скрыть пустые</button>
      `;
      footBar.querySelector('#btn-foot-hide-empty').onclick = () => {
        state.showEmpty = false;
        const chk = document.getElementById('chk-show-empty');
        if (chk) chk.checked = false;
        renderWorkspace();
      };
    } else {
      footBar.hidden = true;
    }
  } else {
    footBar.hidden = true;
  }

  bindTableEvents(est);
}

function bindTableEvents(est) {
  const tbody = document.getElementById('smeta-tbody');

  tbody.querySelectorAll('[data-sec-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = est.sections.find((x) => x.id === btn.dataset.secToggle);
      if (sec) { sec.collapsed = !sec.collapsed; saveProjects(); renderWorkspace(); }
    });
  });

  tbody.querySelectorAll('[data-add-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = est.sections.find((x) => x.id === btn.dataset.addRow);
      if (!sec) return;
      sec.collapsed = false;
      const r = makeRow('Новая позиция', { qty: 1, unit: 'проект', rate: 0, tax: 9 }, { qty: 1, unit: 'проект', rate: 0, tax: 9 });
      sec.rows.push(r);
      saveProjects();
      renderWorkspace();
      const inp = tbody.querySelector(`[data-row-name="${r.id}"]`);
      if (inp) { inp.focus(); inp.select(); }
    });
  });

  tbody.querySelectorAll('[data-dup-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = est.sections.find((x) => x.id === btn.dataset.sec);
      if (!sec) return;
      const idx = sec.rows.findIndex((r) => r.id === btn.dataset.dupRow);
      if (idx < 0) return;
      const copy = structuredClone(sec.rows[idx]);
      copy.id = uid('row');
      copy.name = `${copy.name} (копия)`;
      sec.rows.splice(idx + 1, 0, copy);
      saveProjects();
      renderWorkspace();
    });
  });

  tbody.querySelectorAll('[data-del-row]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = est.sections.find((x) => x.id === btn.dataset.sec);
      if (!sec) return;
      sec.rows = sec.rows.filter((r) => r.id !== btn.dataset.delRow);
      saveProjects();
      renderWorkspace();
    });
  });

  tbody.querySelectorAll('[data-row-name]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const sec = est.sections.find((x) => x.id === inp.dataset.sec);
      const row = sec?.rows.find((r) => r.id === inp.dataset.rowName);
      if (row) { row.name = inp.value.trim() || 'Позиция'; saveProjects(); }
    });
  });

  tbody.querySelectorAll('[data-edit]').forEach((el) => {
    el.addEventListener('change', () => {
      const sec = est.sections.find((x) => x.id === el.dataset.sec);
      const row = sec?.rows.find((r) => r.id === el.dataset.row);
      if (!row) return;
      const val = el.dataset.edit === 'num' ? Math.max(0, num(el.value)) : el.value;
      row[el.dataset.layer][el.dataset.field] = val;
      est.updatedAt = new Date().toISOString();
      saveProjects();
      renderWorkspace();
    });
  });

  tbody.querySelectorAll('[data-pay-field]').forEach((el) => {
    el.addEventListener('change', () => {
      const sec = est.sections.find((x) => x.id === el.dataset.sec);
      const row = sec?.rows.find((r) => r.id === el.dataset.row);
      if (!row) return;
      if (!row.payment) row.payment = { status: 'planned', paidAmount: 0, contractor: '' };
      const f = el.dataset.payField;
      row.payment[f] = f === 'paidAmount' ? Math.max(0, num(el.value)) : el.value;
      saveProjects();
      renderWorkspace();
    });
  });
}

// ==================== RENDER: BOTTOM SUMMARY ====================
function renderSummary(est, calc) {
  const s = est.settings;
  document.getElementById('sel-tax-mode').value = s.taxMode || 'grossup';
  document.getElementById('set-out-cont').value = s.outContingencyPct;
  document.getElementById('set-out-markup').value = s.outMarkupPct;
  document.getElementById('set-out-cred-m').value = s.outCreditMonths;
  document.getElementById('set-out-cred-r').value = s.outCreditRatePct;
  document.getElementById('set-vat').value = String(s.vatPct);

  document.getElementById('set-target-margin').value = s.targetMarginPct;
  document.getElementById('set-in-res').value = s.inReservePct;
  document.getElementById('set-in-ak').value = s.inAgencyFeePct;
  document.getElementById('set-in-cred-m').value = s.inCreditMonths;
  document.getElementById('set-in-cred-r').value = s.inCreditRatePct;

  document.getElementById('sum-out-base').textContent = rub(calc.outBase);
  document.getElementById('sum-out-cont').textContent = rub(calc.outCont);
  document.getElementById('sum-out-markup').textContent = rub(calc.outMarkup);
  document.getElementById('sum-out-cred').textContent = rub(calc.outCredit);
  document.getElementById('sum-out-net').textContent = rub(calc.outNet);
  document.getElementById('sum-out-vat').textContent = rub(calc.outVat);
  document.getElementById('sum-out-gross').textContent = rub(calc.outGross);

  document.getElementById('sum-in-base').textContent = rub(calc.inBase);
  document.getElementById('sum-in-res').textContent = rub(calc.inReserve);
  document.getElementById('sum-in-ak').textContent = rub(calc.inAgencyFee);
  document.getElementById('sum-in-cred').textContent = rub(calc.inCredit);
  document.getElementById('sum-in-total').textContent = rub(calc.inTotal);
  document.getElementById('sum-in-fact').textContent = `${rub(calc.factBase)} / ${rub(calc.paidTotal)}`;

  const mLine = document.getElementById('sum-margin-line');
  mLine.className = `sum-line sum-grand margin-${marginClass(calc.marginPct, calc.targetPct)}`;
  document.getElementById('sum-margin-total').textContent = `${rub(calc.marginRub)} (${pct(calc.marginPct)})`;
}

// ==================== RENDER: RATE CARD VIEW ====================
function renderRateCard() {
  const tbody = document.getElementById('rc-tbody');
  const q = state.rcSearch.trim().toLowerCase();
  const rows = state.rateCard.filter((r) => !q || r.name.toLowerCase().includes(q) || r.section.toLowerCase().includes(q));
  tbody.innerHTML = rows.map((r) => `
    <tr>
      <td><span class="sec-code">${esc(r.section)}</span></td>
      <td>${esc(r.name)}</td>
      <td>${esc(r.unit)}</td>
      <td class="num-col mono-val">${rub(r.inRate)}</td>
      <td class="num-col mono-val">${rub(r.outRate)}</td>
      <td class="num-col mono-val">${r.tax}%</td>
      <td class="act-col">
        <button type="button" class="btn btn-xs btn-ghost" data-rc-insert="${r.id}">В смету</button>
        <button type="button" class="btn btn-xs btn-danger-ghost" data-rc-del="${r.id}">Удалить</button>
      </td>
    </tr>
  `).join('');

  tbody.querySelectorAll('[data-rc-insert]').forEach((b) => {
    b.addEventListener('click', () => {
      const item = state.rateCard.find((x) => x.id === b.dataset.rcInsert);
      const est = getActiveEstimate();
      if (!item || !est) return;
      let sec = est.sections.find((s) => s.code === item.section) || est.sections[est.sections.length - 1];
      sec.collapsed = false;
      sec.rows.push(makeRow(
        item.name,
        { qty: 1, unit: item.unit, rate: item.outRate, tax: item.tax },
        { qty: 1, unit: item.unit, rate: item.inRate, tax: item.tax }
      ));
      saveProjects();
      state.view = 'projects';
      renderAll();
      toast(`Добавлено в раздел ${sec.code}: ${item.name}`);
    });
  });

  tbody.querySelectorAll('[data-rc-del]').forEach((b) => {
    b.addEventListener('click', () => {
      state.rateCard = state.rateCard.filter((x) => x.id !== b.dataset.rcDel);
      saveRateCard();
      renderRateCard();
    });
  });
}

// ==================== RENDER ORCHESTRATOR ====================
function renderWorkspace() {
  const p = getActiveProject();
  const est = getActiveEstimate();
  document.getElementById('empty-workspace').hidden = !!p;
  document.getElementById('project-workspace').hidden = !p;
  if (!p || !est) return;
  const calc = calcEstimate(est);
  renderProjectHeader(p, est);
  renderEconomics(p, est, calc);
  renderTable(est, calc);
  renderSummary(est, calc);
  renderSidebar();
}

function renderAll() {
  document.getElementById('view-projects').hidden = state.view !== 'projects';
  document.getElementById('view-ratecard').hidden = state.view !== 'ratecard';
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === state.view);
  });
  renderSidebar();
  if (state.view === 'projects') renderWorkspace();
  else renderRateCard();
}

// ==================== MODAL ENGINE ====================
function openModal(title, bodyHtml, onMount) {
  document.getElementById('modal-title').textContent = title;
  const body = document.getElementById('modal-body');
  body.innerHTML = bodyHtml;
  document.getElementById('modal-root').hidden = false;
  if (onMount) onMount(body);
}

function closeModal() {
  document.getElementById('modal-root').hidden = true;
}

function closePopovers() {
  document.querySelectorAll('.popover-menu').forEach((m) => { m.hidden = true; });
  document.querySelectorAll('[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

function openConfirmModal({ title, message, confirmLabel = 'Удалить', danger = true, onConfirm }) {
  openModal(title, `
    <p style="margin:0;color:var(--fg-2);line-height:1.5">${esc(message)}</p>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" id="m-c-cancel">Отмена</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="m-c-ok">${esc(confirmLabel)}</button>
    </div>
  `, (body) => {
    body.querySelector('#m-c-cancel').onclick = closeModal;
    body.querySelector('#m-c-ok').onclick = () => {
      closeModal();
      if (onConfirm) onConfirm();
    };
  });
}

function openInputModal({ title, label, placeholder = '', defaultValue = '', submitLabel = 'Сохранить', onSubmit }) {
  openModal(title, `
    <form id="m-inp-form">
      <div class="field">
        <label>${esc(label)}</label>
        <input name="val" required value="${esc(defaultValue)}" placeholder="${esc(placeholder)}">
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="m-i-cancel">Отмена</button>
        <button type="submit" class="btn btn-primary">${esc(submitLabel)}</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector('#m-i-cancel').onclick = closeModal;
    const inp = body.querySelector('input[name="val"]');
    inp.focus();
    inp.select();
    body.querySelector('#m-inp-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = inp.value.trim();
      if (!v) return;
      closeModal();
      if (onSubmit) onSubmit(v);
    });
  });
}

function confirmDeleteProject(p) {
  if (!p) return;
  openConfirmModal({
    title: 'Удалить проект',
    message: `Проект «${p.name}» и все его сметы (${p.estimates.length}) будут удалены без возможности восстановления.`,
    confirmLabel: 'Удалить проект',
    danger: true,
    onConfirm: () => {
      state.projects = state.projects.filter((x) => x.id !== p.id);
      if (state.activeProjectId === p.id) {
        state.activeProjectId = state.projects[0]?.id || null;
        state.activeEstimateId = state.projects[0]?.estimates[0]?.id || null;
      }
      saveProjects();
      renderAll();
      toast('Проект удалён');
    },
  });
}

// ==================== MODALS: PROJECT / ESTIMATE / BULK / EXPORT ====================
function showProjectModal(editProj = null) {
  const isEdit = !!editProj;
  const p = editProj || { name: '', client: '', type: 'Full AI', status: 'tender', producer: state.user?.name || 'Роман Машарин', deadline: '', clientCap: 0, notes: '' };
  openModal(isEdit ? 'Паспорт проекта' : 'Новый проект', `
    <form id="m-proj-form">
      <div class="field">
        <label>Название проекта</label>
        <input name="name" required value="${esc(p.name)}" placeholder="Например: Самокат · Новогодний ролик">
      </div>
      <div class="modal-grid-2">
        <div class="field">
          <label>Клиент / Бренд</label>
          <input name="client" required value="${esc(p.client)}" placeholder="Самокат">
        </div>
        <div class="field">
          <label>Тип производства</label>
          <select name="type">${PROJECT_TYPES.map((t) => `<option ${p.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>
      </div>
      <div class="modal-grid-2">
        <div class="field">
          <label>Статус</label>
          <select name="status">${PROJECT_STATUSES.map((s) => `<option value="${s.id}" ${p.status === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label>Продюсер</label>
          <input name="producer" value="${esc(p.producer)}">
        </div>
      </div>
      <div class="modal-grid-2">
        <div class="field">
          <label>Дедлайн сдачи</label>
          <input name="deadline" type="date" value="${esc(p.deadline)}">
        </div>
        <div class="field">
          <label>Потолок клиента до НДС, ₽</label>
          <input name="clientCap" type="number" step="50000" min="0" value="${p.clientCap || ''}" placeholder="Например: 3500000">
        </div>
      </div>
      ${!isEdit ? `
      <div class="field">
        <label>Стартовый шаблон сметы</label>
        <select name="template">
          <option value="full_ai">Full AI (борды, генерации, токены, пост, звук, ТТ)</option>
          <option value="hybrid">Гибрид AI + CG (3D, генерации, композ, звук)</option>
          <option value="shoot">Съёмка 1 смена (полные разделы A–K с техцехом)</option>
          <option value="addcost">Допкост / Адаптация</option>
          <option value="empty">Пустая структура разделов A–K</option>
        </select>
      </div>` : ''}
      <div class="field">
        <label>Вводные и права (заметки)</label>
        <textarea name="notes" rows="2" placeholder="Хронометражи, права, особенности расчёта">${esc(p.notes)}</textarea>
      </div>
      <div class="modal-actions">
        ${isEdit ? `<button type="button" class="btn btn-danger-ghost" id="m-del-proj" style="margin-right:auto">Удалить проект</button>` : ''}
        <button type="button" class="btn btn-ghost" id="m-cancel">Отмена</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Сохранить' : 'Создать проект'}</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector('#m-cancel').onclick = closeModal;
    body.querySelector('#m-del-proj')?.addEventListener('click', () => {
      confirmDeleteProject(p);
    });
    body.querySelector('#m-proj-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      if (isEdit) {
        p.name = fd.get('name').trim();
        p.client = fd.get('client').trim();
        p.type = fd.get('type');
        p.status = fd.get('status');
        p.producer = fd.get('producer').trim();
        p.deadline = fd.get('deadline');
        p.clientCap = Math.max(0, num(fd.get('clientCap')));
        p.notes = fd.get('notes').trim();
        saveProjects();
        closeModal();
        renderAll();
        toast('Паспорт обновлён');
      } else {
        const tpl = fd.get('template');
        const newEst = {
          id: uid('est'),
          name: 'Основная смета',
          kind: 'main',
          isPrimary: true,
          updatedAt: new Date().toISOString(),
          settings: makeEstimateSettings(),
          sections: buildTemplateSections(tpl),
          snapshots: [],
        };
        const np = {
          id: uid('proj'),
          name: fd.get('name').trim(),
          client: fd.get('client').trim(),
          type: fd.get('type'),
          status: fd.get('status'),
          producer: fd.get('producer').trim(),
          deadline: fd.get('deadline'),
          clientCap: Math.max(0, num(fd.get('clientCap'))),
          notes: fd.get('notes').trim(),
          createdAt: new Date().toISOString(),
          estimates: [newEst],
        };
        state.projects.unshift(np);
        state.activeProjectId = np.id;
        state.activeEstimateId = newEst.id;
        state.view = 'projects';
        saveProjects();
        closeModal();
        renderAll();
        toast('Проект создан');
      }
    });
  });
}

function showNewEstimateModal(defaultKind = 'main') {
  const p = getActiveProject();
  if (!p) return;
  const defName = defaultKind === 'addcost' ? 'Допкост' : 'Новая версия сметы';
  const defTpl = defaultKind === 'addcost' ? 'addcost' : 'full_ai';
  openModal(defaultKind === 'addcost' ? 'Создать допкост' : 'Создать смету', `
    <form id="m-est-form">
      <div class="field">
        <label>Название сметы</label>
        <input name="name" required value="${defName}">
      </div>
      <div class="modal-grid-2">
        <div class="field">
          <label>Тип версии</label>
          <select name="kind">
            <option value="main" ${defaultKind === 'main' ? 'selected' : ''}>Основная / Альтернатива</option>
            <option value="addcost" ${defaultKind === 'addcost' ? 'selected' : ''}>Допкост</option>
            <option value="option" ${defaultKind === 'option' ? 'selected' : ''}>Опция</option>
          </select>
        </div>
        <div class="field">
          <label>Шаблон строк</label>
          <select name="template">
            <option value="full_ai" ${defTpl === 'full_ai' ? 'selected' : ''}>Full AI</option>
            <option value="hybrid">Гибрид AI + CG</option>
            <option value="shoot">Съёмка 1 смена</option>
            <option value="addcost" ${defTpl === 'addcost' ? 'selected' : ''}>Допкост / ТТ</option>
            <option value="empty">Пустая A–K</option>
          </select>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="m-cancel">Отмена</button>
        <button type="submit" class="btn btn-primary">Создать</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector('#m-cancel').onclick = closeModal;
    body.querySelector('#m-est-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const ne = {
        id: uid('est'),
        name: fd.get('name').trim(),
        kind: fd.get('kind'),
        isPrimary: false,
        updatedAt: new Date().toISOString(),
        settings: makeEstimateSettings(),
        sections: buildTemplateSections(fd.get('template')),
        snapshots: [],
      };
      p.estimates.push(ne);
      state.activeEstimateId = ne.id;
      saveProjects();
      closeModal();
      renderWorkspace();
      toast(`Создана смета «${ne.name}»`);
    });
  });
}

function showRateCardPickerModal() {
  const est = getActiveEstimate();
  if (!est) return;
  openModal('Добавить позицию из рейт-карты 3UP', `
    <input type="search" id="m-rc-q" class="inline-search" style="width:100%" placeholder="Поиск по роли или разделу">
    <div class="rc-pick-list" id="m-rc-list"></div>
  `, (body) => {
    const qEl = body.querySelector('#m-rc-q');
    const listEl = body.querySelector('#m-rc-list');
    const draw = () => {
      const q = qEl.value.trim().toLowerCase();
      const items = state.rateCard.filter((x) => !q || x.name.toLowerCase().includes(q) || x.section.toLowerCase().includes(q));
      listEl.innerHTML = items.map((x) => `
        <div class="rc-pick-item">
          <div>
            <div style="font-weight:500;font-size:13px;"><span class="sec-code" style="margin-right:6px">${esc(x.section)}</span>${esc(x.name)}</div>
            <div style="font-size:12px;color:var(--fg-3);margin-top:2px">IN ${rub(x.inRate)} · OUT ${rub(x.outRate)} / ${esc(x.unit)} · ${x.tax}%</div>
          </div>
          <button type="button" class="btn btn-xs btn-primary" data-pick="${x.id}">Добавить</button>
        </div>
      `).join('');
      listEl.querySelectorAll('[data-pick]').forEach((b) => {
        b.addEventListener('click', () => {
          const item = state.rateCard.find((x) => x.id === b.dataset.pick);
          if (!item) return;
          const sec = est.sections.find((s) => s.code === item.section) || est.sections[est.sections.length - 1];
          sec.collapsed = false;
          sec.rows.push(makeRow(
            item.name,
            { qty: 1, unit: item.unit, rate: item.outRate, tax: item.tax },
            { qty: 1, unit: item.unit, rate: item.inRate, tax: item.tax }
          ));
          saveProjects();
          renderWorkspace();
          toast(`Добавлено в ${sec.code}: ${item.name}`);
        });
      });
    };
    qEl.addEventListener('input', draw);
    draw();
    qEl.focus();
  });
}

function showBulkTaxModal() {
  const est = getActiveEstimate();
  if (!est) return;
  openModal('Налог на все строки', `
    <form id="m-tax-form">
      <div class="modal-grid-2">
        <div class="field">
          <label>Слой</label>
          <select name="layer">
            <option value="both">OUT и IN план</option>
            <option value="out">Только OUT</option>
            <option value="inPlan">Только IN план</option>
          </select>
        </div>
        <div class="field">
          <label>Ставка налога, %</label>
          <input name="tax" type="number" step="1" min="0" max="90" value="9">
        </div>
      </div>
      <p style="font-size:12px;color:var(--fg-2);margin:0 0 12px">Быстрые пресеты: 0% (без налога), 6% (СЗ), 7% (ИП), 9% (стандарт СУП), 12% (худцех).</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="m-cancel">Отмена</button>
        <button type="submit" class="btn btn-primary">Применить ко всем строкам</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector('#m-cancel').onclick = closeModal;
    body.querySelector('#m-tax-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      const layer = fd.get('layer');
      const tax = Math.max(0, Math.min(90, num(fd.get('tax'))));
      for (const sec of est.sections) {
        for (const r of sec.rows) {
          if (layer === 'both' || layer === 'out') r.out.tax = tax;
          if (layer === 'both' || layer === 'inPlan') r.inPlan.tax = tax;
        }
      }
      saveProjects();
      closeModal();
      renderWorkspace();
      toast(`Налог ${tax}% применён`);
    });
  });
}

function showSyncLayersModal() {
  const est = getActiveEstimate();
  if (!est) return;
  openModal('Копирование слоёв IN ↔ OUT', `
    <div class="export-list">
      <button type="button" class="export-opt" id="sync-in-to-out">
        <div>
          <strong>IN план → OUT (+25% и округление до 5 000 ₽)</strong>
          <span>Перенести объёмы и ставки себестоимости в клиентский OUT с запасом под 20% маржи</span>
        </div>
        <span class="mono-val">→ OUT</span>
      </button>
      <button type="button" class="export-opt" id="sync-out-to-in">
        <div>
          <strong>OUT → IN план (1 в 1)</strong>
          <span>Скопировать объёмы и ставки OUT в IN план как стартовую базу</span>
        </div>
        <span class="mono-val">→ IN</span>
      </button>
      <button type="button" class="export-opt" id="sync-plan-to-fact">
        <div>
          <strong>IN план → IN факт (1 в 1)</strong>
          <span>Предзаполнить фактический слой по плановой себестоимости</span>
        </div>
        <span class="mono-val">→ ФАКТ</span>
      </button>
    </div>
  `, (body) => {
    body.querySelector('#sync-in-to-out').onclick = () => {
      for (const sec of est.sections) {
        for (const r of sec.rows) {
          r.out = structuredClone(r.inPlan);
          if (r.out.rate > 0) r.out.rate = Math.ceil((r.out.rate * 1.25) / 5000) * 5000;
        }
      }
      saveProjects(); closeModal(); renderWorkspace();
      toast('OUT пересчитан из IN (+25%)');
    };
    body.querySelector('#sync-out-to-in').onclick = () => {
      for (const sec of est.sections) {
        for (const r of sec.rows) r.inPlan = structuredClone(r.out);
      }
      saveProjects(); closeModal(); renderWorkspace();
      toast('IN план скопирован из OUT');
    };
    body.querySelector('#sync-plan-to-fact').onclick = () => {
      for (const sec of est.sections) {
        for (const r of sec.rows) r.inFact = structuredClone(r.inPlan);
      }
      setTableMode('inFact');
      saveProjects(); closeModal(); renderWorkspace();
      toast('IN факт заполнен из IN плана');
    };
  });
}

function showHistoryModal() {
  const est = getActiveEstimate();
  if (!est) return;
  const snaps = est.snapshots || [];
  openModal('История снимков бюджета', snaps.length ? `
    <div class="snap-list">
      ${snaps.map((sn) => `
        <div class="snap-item">
          <div>
            <div style="font-weight:500">${esc(sn.label)}</div>
            <div style="font-size:12px;color:var(--fg-3)">${new Date(sn.createdAt).toLocaleString('ru-RU')}</div>
          </div>
          <div style="text-align:right;font-family:var(--font-mono);font-size:12px">
            <div>OUT ${rub(sn.outBeforeVat)}</div>
            <div style="color:var(--fg-2)">IN ${rub(sn.inTotal)} · ${pct(sn.marginPct)}</div>
          </div>
        </div>
      `).join('')}
    </div>
  ` : `<p style="color:var(--fg-2);margin:0">Снимков пока нет. Нажмите «Снимок», чтобы зафиксировать текущую экономику версии.</p>`);
}

function showAddRateModal() {
  openModal('Новая позиция в рейт-карте 3UP', `
    <form id="m-rc-form">
      <div class="modal-grid-2">
        <div class="field">
          <label>Код раздела (A–K)</label>
          <input name="section" value="K" maxlength="2" required>
        </div>
        <div class="field">
          <label>Единица</label>
          <select name="unit">${UNITS.map((u) => `<option>${u}</option>`).join('')}</select>
        </div>
      </div>
      <div class="field">
        <label>Название роли / услуги</label>
        <input name="name" required placeholder="Например: Моушен-дизайнер (пэкшот)">
      </div>
      <div class="modal-grid-2">
        <div class="field">
          <label>Ставка IN, ₽</label>
          <input name="inRate" type="number" step="1000" min="0" value="80000" required>
        </div>
        <div class="field">
          <label>Ставка OUT, ₽</label>
          <input name="outRate" type="number" step="1000" min="0" value="110000" required>
        </div>
      </div>
      <div class="field">
        <label>Налог строки, %</label>
        <input name="tax" type="number" min="0" max="90" value="9">
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" id="m-cancel">Отмена</button>
        <button type="submit" class="btn btn-primary">Сохранить ставку</button>
      </div>
    </form>
  `, (body) => {
    body.querySelector('#m-cancel').onclick = closeModal;
    body.querySelector('#m-rc-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target);
      state.rateCard.unshift({
        id: uid('rc'),
        section: fd.get('section').trim().toUpperCase(),
        name: fd.get('name').trim(),
        unit: fd.get('unit'),
        inRate: num(fd.get('inRate')),
        outRate: num(fd.get('outRate')),
        tax: num(fd.get('tax')),
      });
      saveRateCard();
      closeModal();
      renderRateCard();
      toast('Ставка добавлена в рейт-карту');
    });
  });
}

// ==================== EXPORT ENGINE (XLSX / PDF / JSON) ====================
function exportClientXlsx() {
  if (typeof XLSX === 'undefined') { toast('Загружается библиотека Excel, повторите через секунду'); return; }
  const p = getActiveProject();
  const est = getActiveEstimate();
  if (!p || !est) return;
  const calc = calcEstimate(est);
  const taxMode = est.settings.taxMode || 'grossup';

  const aoa = [
    ['3UP · СМЕТА ПРОИЗВОДСТВА (КЛИЕНТСКАЯ ВЕРСИЯ)'],
    ['Проект', p.name, '', 'Клиент', p.client],
    ['Версия сметы', est.name, '', 'Продюсер', p.producer || ''],
    ['Дата выгрузки', new Date().toLocaleDateString('ru-RU'), '', 'НДС', `${est.settings.vatPct}%`],
    [],
    ['Раздел / Позиция', 'Кол-во', 'Ед.', 'Шт', 'Ставка, ₽', 'Ов. ч', 'Ов. ставка, ₽', 'Подытог, ₽', 'Налог %', 'Итого, ₽'],
  ];

  for (const sec of est.sections) {
    const activeRows = sec.rows.filter((r) => calcLayer(r.out, taxMode).total > 0);
    if (!activeRows.length) continue;
    const secSum = activeRows.reduce((a, r) => a + calcLayer(r.out, taxMode).total, 0);
    aoa.push([`${sec.code}. ${sec.title.toUpperCase()}`, '', '', '', '', '', '', '', '', secSum]);
    for (const r of activeRows) {
      const c = calcLayer(r.out, taxMode);
      aoa.push([r.name, r.out.qty, r.out.unit, r.out.mult, r.out.rate, r.out.otHours, r.out.otRate, c.subtotal, r.out.tax, c.total]);
    }
  }

  aoa.push([]);
  aoa.push(['Итого производство и пост', '', '', '', '', '', '', '', '', calc.outBase]);
  if (calc.outCont > 0) aoa.push([`Непредвиденные (${est.settings.outContingencyPct}%)`, '', '', '', '', '', '', '', '', calc.outCont]);
  if (calc.outMarkup > 0) aoa.push([`Комиссия продакшна (${est.settings.outMarkupPct}%)`, '', '', '', '', '', '', '', '', calc.outMarkup]);
  if (calc.outCredit > 0) aoa.push([`Финансирование (${est.settings.outCreditMonths} мес.)`, '', '', '', '', '', '', '', '', calc.outCredit]);
  aoa.push(['ИТОГО ДО НДС', '', '', '', '', '', '', '', '', calc.outNet]);
  aoa.push([`НДС (${est.settings.vatPct}%)`, '', '', '', '', '', '', '', '', calc.outVat]);
  aoa.push(['ИТОГО С НДС', '', '', '', '', '', '', '', '', calc.outGross]);

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 46 }, { wch: 9 }, { wch: 10 }, { wch: 7 }, { wch: 14 }, { wch: 8 }, { wch: 13 }, { wch: 15 }, { wch: 10 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Смета OUT');
  XLSX.writeFile(wb, `3UP_${p.name.replace(/[^\wа-яА-ЯёЁ-]+/g, '_')}_CLIENT_OUT.xlsx`);
  toast('Клиентский Excel (только OUT) скачан');
}

function exportInternalXlsx() {
  if (typeof XLSX === 'undefined') { toast('Загружается библиотека Excel, повторите через секунду'); return; }
  const p = getActiveProject();
  const est = getActiveEstimate();
  if (!p || !est) return;
  const calc = calcEstimate(est);
  const taxMode = est.settings.taxMode || 'grossup';

  const wb = XLSX.utils.book_new();
  const sumAoa = [
    ['3UP · ВНУТРЕННЯЯ ЭКОНОМИКА ПРОЕКТА'],
    ['Проект', p.name],
    ['Клиент', p.client],
    ['Смета', est.name],
    [],
    ['Показатель', 'Сумма, ₽'],
    ['OUT производство и пост', calc.outBase],
    [`Непредвиденные OUT (${est.settings.outContingencyPct}%)`, calc.outCont],
    [`Маркап (${est.settings.outMarkupPct}%)`, calc.outMarkup],
    ['Кредит OUT', calc.outCredit],
    ['Итого OUT до НДС', calc.outNet],
    [`НДС (${est.settings.vatPct}%)`, calc.outVat],
    ['Итого OUT с НДС', calc.outGross],
    [],
    ['IN прямая себестоимость', calc.inBase],
    [`Резерв IN (${est.settings.inReservePct}%)`, calc.inReserve],
    [`АК от IN (${est.settings.inAgencyFeePct}%)`, calc.inAgencyFee],
    ['Финансирование IN', calc.inCredit],
    ['Полная IN план', calc.inTotal],
    ['IN факт', calc.factBase],
    ['Оплачено подрядчикам', calc.paidTotal],
    [],
    ['Плановая маржа, ₽', calc.marginRub],
    ['Плановая маржинальность, %', `${calc.marginPct.toFixed(2)}%`],
  ];
  const wsSum = XLSX.utils.aoa_to_sheet(sumAoa);
  wsSum['!cols'] = [{ wch: 36 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsSum, 'Экономика');

  const detAoa = [['Раздел', 'Позиция', 'OUT Кол', 'OUT Ед', 'OUT Ставка', 'OUT %', 'OUT Итого', 'IN Кол', 'IN Ставка', 'IN %', 'IN Итого', 'IN Факт', 'Оплачено', 'Подрядчик']];
  for (const sec of est.sections) {
    for (const r of sec.rows) {
      const co = calcLayer(r.out, taxMode);
      const ci = calcLayer(r.inPlan, taxMode);
      const cf = calcLayer(r.inFact, taxMode);
      if (co.total === 0 && ci.total === 0 && cf.total === 0) continue;
      detAoa.push([`${sec.code}. ${sec.title}`, r.name, r.out.qty, r.out.unit, r.out.rate, r.out.tax, co.total, r.inPlan.qty, r.inPlan.rate, r.inPlan.tax, ci.total, cf.total, r.payment?.paidAmount || 0, r.payment?.contractor || '']);
    }
  }
  const wsDet = XLSX.utils.aoa_to_sheet(detAoa);
  wsDet['!cols'] = [{ wch: 24 }, { wch: 40 }, { wch: 8 }, { wch: 8 }, { wch: 12 }, { wch: 7 }, { wch: 14 }, { wch: 8 }, { wch: 12 }, { wch: 7 }, { wch: 14 }, { wch: 13 }, { wch: 13 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsDet, 'IN + OUT');

  XLSX.writeFile(wb, `3UP_${p.name.replace(/[^\wа-яА-ЯёЁ-]+/g, '_')}_INTERNAL_FULL.xlsx`);
  toast('Полный Excel (IN + OUT + Экономика) скачан');
}

function showExportModal() {
  openModal('Экспорт сметы', `
    <div class="export-list">
      <button type="button" class="export-opt" id="exp-client-xlsx">
        <div>
          <strong>Клиентский Excel (.xlsx · только OUT)</strong>
          <span>Строго без себестоимости IN, маржи, резервов и внутренних заметок</span>
        </div>
        <span class="mono-val">XLSX</span>
      </button>
      <button type="button" class="export-opt" id="exp-full-xlsx">
        <div>
          <strong>Внутренний Excel (.xlsx · OUT + IN + Экономика)</strong>
          <span>Две вкладки: сводка маржинальности и детальная таблица IN/OUT/Факт</span>
        </div>
        <span class="mono-val">FULL</span>
      </button>
      <button type="button" class="export-opt" id="exp-print-pdf">
        <div>
          <strong>Печать / PDF (Клиентский бланк OUT)</strong>
          <span>Открывает чистую печатную версию только клиентского слоя OUT</span>
        </div>
        <span class="mono-val">PDF</span>
      </button>
    </div>
  `, (body) => {
    body.querySelector('#exp-client-xlsx').onclick = () => { closeModal(); exportClientXlsx(); };
    body.querySelector('#exp-full-xlsx').onclick = () => { closeModal(); exportInternalXlsx(); };
    body.querySelector('#exp-print-pdf').onclick = () => { closeModal(); setTimeout(() => window.print(), 120); };
  });
}

function showBackupModal() {
  openModal('Бэкап и перенос данных (JSON)', `
    <div class="export-list">
      <button type="button" class="export-opt" id="bk-dl">
        <div>
          <strong>Скачать резервную копию всех проектов и рейт-карты</strong>
          <span>JSON-файл для переноса на другой компьютер или передачи коллеге</span>
        </div>
        <span class="mono-val">JSON</span>
      </button>
      <label class="export-opt" style="cursor:pointer">
        <div>
          <strong>Импортировать JSON-бэкап</strong>
          <span>Загрузить проекты и сметы из сохранённого файла</span>
        </div>
        <span class="mono-val">↑</span>
        <input type="file" id="bk-upload" accept=".json,application/json" hidden>
      </label>
    </div>
  `, (body) => {
    body.querySelector('#bk-dl').onclick = () => {
      const payload = { version: 1, exportedAt: new Date().toISOString(), projects: state.projects, rateCard: state.rateCard };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `3up_smeta_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      closeModal();
      toast('Бэкап скачан');
    };
    body.querySelector('#bk-upload').addEventListener('change', async (ev) => {
      const f = ev.target.files?.[0];
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (Array.isArray(data.projects)) state.projects = data.projects;
        if (Array.isArray(data.rateCard)) state.rateCard = data.rateCard;
        state.activeProjectId = state.projects[0]?.id || null;
        state.activeEstimateId = state.projects[0]?.estimates[0]?.id || null;
        saveProjects(); saveRateCard(); closeModal(); renderAll();
        toast('Бэкап восстановлен');
      } catch {
        toast('Не удалось прочитать JSON-файл');
      }
    });
  });
}

// ==================== AUTH UI ====================
function enterApp(user) {
  state.user = user;
  document.getElementById('auth-gate').hidden = true;
  document.getElementById('app').hidden = false;
  document.getElementById('user-avatar').textContent = initials(user.name);
  document.getElementById('user-name').textContent = user.name;
  document.getElementById('user-email').textContent = user.email;
  loadStore();
  renderAll();
}

function initAuth() {
  const tabs = document.querySelectorAll('[data-auth-tab]');
  const loginForm = document.getElementById('login-form');
  const regForm = document.getElementById('register-form');

  tabs.forEach((t) => {
    t.addEventListener('click', () => {
      const mode = t.dataset.authTab;
      tabs.forEach((x) => {
        x.classList.toggle('active', x === t);
        x.setAttribute('aria-selected', String(x === t));
      });
      loginForm.hidden = mode !== 'login';
      regForm.hidden = mode !== 'register';
    });
  });

  loginForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const errEl = document.getElementById('login-error');
    errEl.hidden = true;
    const rawEmail = document.getElementById('login-email').value.trim().toLowerCase();
    const pass = document.getElementById('login-pass').value;
    const hash = await sha256(pass);

    const found = getUsers().find((u) => {
      const emails = [u.email.toLowerCase(), ...(u.aliases || []).map((a) => a.toLowerCase())];
      return emails.includes(rawEmail) && u.passHash === hash;
    });

    if (!found) {
      errEl.textContent = 'Неверная почта или пароль';
      errEl.hidden = false;
      return;
    }
    const sess = { name: found.name, email: found.email, role: found.role || 'Продюсер' };
    localStorage.setItem(KEY_SESSION, JSON.stringify(sess));
    enterApp(sess);
  });

  regForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const errEl = document.getElementById('reg-error');
    errEl.hidden = true;
    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim().toLowerCase();
    const pass = document.getElementById('reg-pass').value;

    if (!email || email.length < 4) {
      errEl.textContent = 'Укажите корректную рабочую почту';
      errEl.hidden = false;
      return;
    }
    const exists = getUsers().some((u) => u.email.toLowerCase() === email);
    if (exists) {
      errEl.textContent = 'Пользователь с такой почтой уже зарегистрирован';
      errEl.hidden = false;
      return;
    }
    const passHash = await sha256(pass);
    const newUser = { name, email, passHash, role: 'Продюсер' };
    saveCustomUser(newUser);
    const sess = { name, email, role: 'Продюсер' };
    localStorage.setItem(KEY_SESSION, JSON.stringify(sess));
    enterApp(sess);
    toast('Аккаунт создан');
  });
}

// ==================== GLOBAL EVENTS & BOOT ====================
function initAppEvents() {
  // Theme
  const savedTheme = localStorage.getItem(KEY_THEME) || 'light';
  document.documentElement.dataset.theme = savedTheme;
  document.getElementById('btn-theme').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem(KEY_THEME, next);
  });

  // Mobile sidebar
  document.getElementById('btn-mobile-menu').onclick = () => document.getElementById('sidebar').classList.add('open');
  document.getElementById('btn-mobile-close').onclick = () => document.getElementById('sidebar').classList.remove('open');

  // Navigation
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.addEventListener('click', () => {
      state.view = b.dataset.view;
      document.getElementById('sidebar').classList.remove('open');
      renderAll();
    });
  });

  // Sidebar filters
  document.getElementById('project-search').addEventListener('input', (e) => {
    state.projectSearch = e.target.value;
    renderSidebar();
  });
  document.querySelectorAll('#project-status-filters .chip').forEach((c) => {
    c.addEventListener('click', () => {
      document.querySelectorAll('#project-status-filters .chip').forEach((x) => x.classList.remove('active'));
      c.classList.add('active');
      state.statusFilter = c.dataset.status;
      renderSidebar();
    });
  });

  // Logout & Backup
  document.getElementById('btn-logout').addEventListener('click', () => {
    localStorage.removeItem(KEY_SESSION);
    state.user = null;
    document.getElementById('app').hidden = true;
    document.getElementById('auth-gate').hidden = false;
    document.getElementById('login-pass').value = '';
  });
  document.getElementById('btn-backup').addEventListener('click', showBackupModal);

  // Popover toggles
  const bindPopover = (btnId, popId) => {
    const btn = document.getElementById(btnId);
    const pop = document.getElementById(popId);
    if (!btn || !pop) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = pop.hidden;
      closePopovers();
      pop.hidden = !willOpen;
      btn.setAttribute('aria-expanded', String(willOpen));
    });
    pop.addEventListener('click', (e) => {
      if (e.target.closest('.pop-item')) closePopovers();
      else e.stopPropagation();
    });
  };
  bindPopover('btn-proj-menu', 'proj-menu-pop');
  bindPopover('btn-est-menu', 'est-menu-pop');
  bindPopover('btn-tools-menu', 'tools-menu-pop');
  document.addEventListener('click', closePopovers);

  // Project & Estimate Actions
  document.getElementById('btn-new-project').addEventListener('click', () => showProjectModal(null));
  document.getElementById('btn-empty-new-project').addEventListener('click', () => showProjectModal(null));
  document.getElementById('btn-restore-demos').addEventListener('click', () => {
    state.projects = createDemoProjects();
    state.activeProjectId = state.projects[0]?.id || null;
    state.activeEstimateId = state.projects[0]?.estimates[0]?.id || null;
    saveProjects();
    renderAll();
    toast('Шаблоны загружены');
  });
  document.getElementById('btn-edit-project').addEventListener('click', () => showProjectModal(getActiveProject()));
  document.getElementById('btn-del-project').addEventListener('click', () => confirmDeleteProject(getActiveProject()));
  document.getElementById('btn-new-estimate').addEventListener('click', () => showNewEstimateModal('main'));
  document.getElementById('btn-quick-new-est').addEventListener('click', () => showNewEstimateModal('main'));
  document.getElementById('btn-new-addcost').addEventListener('click', () => showNewEstimateModal('addcost'));
  document.getElementById('btn-export-menu').addEventListener('click', showExportModal);

  document.getElementById('btn-dup-estimate').addEventListener('click', () => {
    const p = getActiveProject(), est = getActiveEstimate();
    if (!p || !est) return;
    const copy = structuredClone(est);
    copy.id = uid('est');
    copy.name = `${est.name} (копия)`;
    copy.isPrimary = false;
    copy.updatedAt = new Date().toISOString();
    p.estimates.push(copy);
    state.activeEstimateId = copy.id;
    saveProjects();
    renderWorkspace();
    toast('Версия сметы дублирована');
  });

  document.getElementById('btn-snapshot').addEventListener('click', () => {
    const est = getActiveEstimate();
    if (!est) return;
    openInputModal({
      title: 'Сохранить снимок бюджета',
      label: 'Название снимка',
      defaultValue: `Снимок от ${new Date().toLocaleDateString('ru-RU')}`,
      submitLabel: 'Сохранить',
      onSubmit: (label) => {
        const calc = calcEstimate(est);
        if (!est.snapshots) est.snapshots = [];
        est.snapshots.unshift({
          id: uid('snap'),
          label,
          createdAt: new Date().toISOString(),
          outBeforeVat: calc.outNet,
          outWithVat: calc.outGross,
          inTotal: calc.inTotal,
          marginPct: calc.marginPct,
        });
        saveProjects();
        renderWorkspace();
        toast('Снимок бюджета сохранён');
      },
    });
  });

  document.getElementById('btn-history').addEventListener('click', showHistoryModal);

  document.getElementById('btn-rename-estimate').addEventListener('click', () => {
    const est = getActiveEstimate();
    if (!est) return;
    openInputModal({
      title: 'Переименовать версию',
      label: 'Новое название сметы',
      defaultValue: est.name,
      submitLabel: 'Сохранить',
      onSubmit: (next) => {
        est.name = next;
        saveProjects();
        renderWorkspace();
        toast('Название обновлено');
      },
    });
  });

  document.getElementById('btn-make-primary').addEventListener('click', () => {
    const p = getActiveProject(), est = getActiveEstimate();
    if (!p || !est) return;
    p.estimates.forEach((e) => { e.isPrimary = (e.id === est.id); });
    saveProjects();
    renderWorkspace();
    toast(`«${est.name}» назначена главной`);
  });

  document.getElementById('btn-del-estimate').addEventListener('click', () => {
    const p = getActiveProject(), est = getActiveEstimate();
    if (!p || !est || p.estimates.length <= 1) return;
    openConfirmModal({
      title: 'Удалить версию сметы',
      message: `Версия «${est.name}» будет удалена из проекта.`,
      confirmLabel: 'Удалить версию',
      danger: true,
      onConfirm: () => {
        p.estimates = p.estimates.filter((e) => e.id !== est.id);
        if (!p.estimates.some((e) => e.isPrimary)) p.estimates[0].isPrimary = true;
        state.activeEstimateId = p.estimates[0].id;
        saveProjects();
        renderWorkspace();
        toast('Версия удалена');
      },
    });
  });

  // Table view mode switcher
  document.querySelectorAll('.layer-btn[data-mode]').forEach((b) => {
    b.addEventListener('click', () => {
      setTableMode(b.dataset.mode);
      renderWorkspace();
    });
  });

  document.getElementById('chk-show-empty').addEventListener('change', (e) => {
    state.showEmpty = e.target.checked;
    renderWorkspace();
  });
  document.getElementById('chk-overtime').addEventListener('change', (e) => {
    state.showOvertime = e.target.checked;
    renderWorkspace();
  });
  document.getElementById('chk-formulas').addEventListener('change', (e) => {
    state.showFormulas = e.target.checked;
    renderWorkspace();
  });

  document.getElementById('btn-from-ratecard').addEventListener('click', showRateCardPickerModal);
  document.getElementById('btn-bulk-tax').addEventListener('click', showBulkTaxModal);
  document.getElementById('btn-sync-layers').addEventListener('click', showSyncLayersModal);

  document.getElementById('btn-add-section').addEventListener('click', () => {
    const est = getActiveEstimate();
    if (!est) return;
    openInputModal({
      title: 'Новый раздел сметы',
      label: 'Название раздела',
      placeholder: 'Например: Лицензии или Графика',
      submitLabel: 'Добавить',
      onSubmit: (title) => {
        const nextCode = String.fromCharCode(65 + Math.min(25, est.sections.length));
        est.sections.push({ id: uid('sec'), code: nextCode, title, collapsed: false, rows: [makeRow('Новая позиция')] });
        saveProjects();
        renderWorkspace();
        toast(`Раздел ${nextCode} добавлен`);
      },
    });
  });

  // Summary settings inputs
  const bindSetting = (id, key, isStr = false) => {
    document.getElementById(id).addEventListener('change', (e) => {
      const est = getActiveEstimate();
      if (!est) return;
      est.settings[key] = isStr ? e.target.value : Math.max(0, num(e.target.value));
      saveProjects();
      renderWorkspace();
    });
  };
  bindSetting('sel-tax-mode', 'taxMode', true);
  bindSetting('set-out-cont', 'outContingencyPct');
  bindSetting('set-out-markup', 'outMarkupPct');
  bindSetting('set-out-cred-m', 'outCreditMonths');
  bindSetting('set-out-cred-r', 'outCreditRatePct');
  bindSetting('set-vat', 'vatPct');
  bindSetting('set-target-margin', 'targetMarginPct');
  bindSetting('set-in-res', 'inReservePct');
  bindSetting('set-in-ak', 'inAgencyFeePct');
  bindSetting('set-in-cred-m', 'inCreditMonths');
  bindSetting('set-in-cred-r', 'inCreditRatePct');

  // Rate card view controls
  document.getElementById('rc-search').addEventListener('input', (e) => {
    state.rcSearch = e.target.value;
    renderRateCard();
  });
  document.getElementById('btn-rc-add').addEventListener('click', showAddRateModal);

  // Modal close
  document.getElementById('modal-close').onclick = closeModal;
  document.getElementById('modal-root').addEventListener('click', (e) => {
    if (e.target.id === 'modal-root') closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeModal(); closePopovers(); }
  });
}

// Boot
initAuth();
initAppEvents();
const existingSession = getSession();
if (existingSession) {
  enterApp(existingSession);
}
