/* ============================================================
   SAFETY FIRST — HSE SPA (GAS Scale Turbo 2)
   Router instan + SWR + Batcher + Prefetch + Mode Gelap/Terang
   + Pilihan Fleksibel + KPI History + Ekspor Pertanggal & Print
   ============================================================ */

const App = {
  cache: {},
  current: 'dashboard',
  settings: {},
  opsi: [],
  jenisInspeksi: [],
  apdMaster: [],
  pekerjaRingkas: [],
  query: '',
  pendingCount: 0,
  dash: null,
  dateFilter: { preset: 'semua', start: '', end: '', label: 'Semua Periode' },
  HST: {}
};

const Halaman = {};

/* ---------------- Helper Umum & Format ---------------- */
function parseJ(s) {
  if (Array.isArray(s)) return s;
  if (s && typeof s === 'object') return s;
  try { return JSON.parse(s || '[]'); } catch (e) { return []; }
}
function parseObj(s) {
  if (s && typeof s === 'object' && !Array.isArray(s)) return s;
  try { const o = JSON.parse(s || '{}'); return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
}
function num(v) { const n = parseFloat(String(v).replace(/[^\d.-]/g, '')); return isNaN(n) ? 0 : n; }
function money(n) { return Number(n || 0).toLocaleString('id-ID'); }
function sheetRows(res) { return (res && (res.rows || res.data)) || (Array.isArray(res) ? res : []); }

/* ---------------- Helper Tema (Terang / Gelap Sederhana) ---------------- */
function applyTheme(mode) {
  const m = mode === 'dark' ? 'dark' : 'light';
  if (m === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem('sf_theme_mode', m); } catch (e) {}
  const btn = document.getElementById('btnThemeToggle');
  if (btn) {
    btn.title = m === 'dark' ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap';
    btn.innerHTML = m === 'dark'
      ? UI.icon('M12 3v2m0 14v2m9-9h-2M5 12H3m15.4 6.4-1.4-1.4M7 7 5.6 5.6m12.8 0L17 7M7 17l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 19)
      : UI.icon('M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z', 19);
  }
}

/* ---------------- Helper Pilihan Dinamis (Tambah / Hapus) ---------------- */
function opsiList(grup, fallback) {
  const fromDb = (App.opsi || []).filter(o => o.grup === grup);
  if (fromDb.length) return fromDb.map(o => ({ v: o.kode || o.label, t: o.label, id: o.id, warna: o.warna || '' }));
  return (fallback || []).map(x => typeof x === 'string' ? ({ v: x, t: x, id: null, warna: '' }) : ({ v: x.v, t: x.t, id: null, warna: x.warna || '' }));
}

function field(name, label, type, value, opts, required) {
  const req = required ? ' <span class="req">*</span>' : '';
  let control;
  if (type === 'select') {
    const list = opts || [];
    const hasVal = list.some(o => o.v === value);
    const extraOpt = (value && !hasVal) ? `<option value="${esc(value)}" selected>${esc(value)}</option>` : '';
    control = `<select name="${name}">${list.map(o => `<option value="${esc(o.v)}" ${o.v === value ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}${extraOpt}</select>`;
  } else if (type === 'textarea') {
    control = `<textarea name="${name}" placeholder="${esc(opts || '')}">${esc(value || '')}</textarea>`;
  } else {
    control = `<input type="${type || 'text'}" name="${name}" value="${esc(value || '')}" placeholder="${esc(opts || '')}">`;
  }
  return `<label class="field"><span>${label}${req}</span>${control}</label>`;
}

function fieldOpsi(name, label, grup, value, fallback, required) {
  const req = required ? ' <span class="req">*</span>' : '';
  const list = opsiList(grup, fallback);
  const hasVal = list.some(o => o.v === value);
  const extraOpt = (value && !hasVal) ? `<option value="${esc(value)}" selected>${esc(value)}</option>` : '';
  return `<div class="field"><span>${label}${req}</span>
    <div class="opsi-wrap">
      <select name="${name}" data-opsi-grup="${esc(grup)}">${list.map(o => `<option value="${esc(o.v)}" ${o.v === value ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}${extraOpt}</select>
      <button type="button" class="btn-opsi" data-manage-opsi="${esc(grup)}" data-opsi-label="${esc(label)}" title="Tambah / Hapus Pilihan">+</button>
    </div>
  </div>`;
}

function bindOpsiManagers(root, onUpdated) {
  root.querySelectorAll('[data-manage-opsi]').forEach(btn => {
    btn.onclick = () => {
      const grup = btn.dataset.manageOpsi;
      const label = btn.dataset.opsiLabel || 'Pilihan';
      OpsiMgr.open(grup, label, () => {
        const sel = root.querySelector(`select[data-opsi-grup="${grup}"]`);
        if (sel) {
          const cur = sel.value;
          const list = opsiList(grup, []);
          sel.innerHTML = list.map(o => `<option value="${esc(o.v)}" ${o.v === cur ? 'selected' : ''}>${esc(o.t)}</option>`).join('');
          if (!list.some(o => o.v === cur) && list.length) sel.value = list[0].v;
        }
        if (onUpdated) onUpdated(grup);
      });
    };
  });
}

function renderOpsiChips(container, grup, inputName, selectedValues, fallback) {
  function draw() {
    const items = opsiList(grup, fallback);
    const checkedSet = new Set(selectedValues || []);
    container.innerHTML = `<div class="check-grid">${items.map(o => `
      <label class="field-check opsi-chip">
        <input type="checkbox" name="${inputName}" value="${esc(o.v)}" ${checkedSet.has(o.v) ? 'checked' : ''}>
        <span><b>${esc(o.t)}</b></span>
        ${o.id ? `<button type="button" class="opsi-del" data-del-chip="${o.id}" title="Hapus pilihan">×</button>` : ''}
      </label>`).join('')}</div>
      <div class="opsi-add-inline">
        <input type="text" class="opsi-new-inp" placeholder="+ Tambah pilihan baru untuk ${esc(inputName.toUpperCase())}…">
        <button type="button" class="btn btn-outline btn-sm opsi-new-btn">+ Tambah</button>
      </div>`;
    container.querySelectorAll(`input[name="${inputName}"]`).forEach(cb => {
      cb.onchange = () => {
        if (cb.checked) checkedSet.add(cb.value); else checkedSet.delete(cb.value);
        selectedValues.length = 0; checkedSet.forEach(x => selectedValues.push(x));
      };
    });
    container.querySelectorAll('[data-del-chip]').forEach(b => {
      b.onclick = async e => {
        e.preventDefault(); e.stopPropagation();
        await OpsiMgr.remove(b.dataset.delChip);
        draw();
      };
    });
    const addBtn = container.querySelector('.opsi-new-btn');
    const addInp = container.querySelector('.opsi-new-inp');
    addBtn.onclick = async () => {
      const val = addInp.value.trim();
      if (!val) return;
      addBtn.disabled = true;
      const saved = await OpsiMgr.add(grup, val, val);
      addBtn.disabled = false;
      if (saved) {
        checkedSet.add(saved.kode || val);
        selectedValues.length = 0; checkedSet.forEach(x => selectedValues.push(x));
        draw();
      }
    };
  }
  draw();
}

const OpsiMgr = {
  async add(grup, label, kode) {
    try {
      const res = await T('opsi.upsert', { data: { grup, label, kode: kode || label } }, { sesudah: [['opsi.list', {}]] });
      if (res) {
        const list = await Q('opsi.list', {});
        if (Array.isArray(list)) App.opsi = list;
        UI.toast(`Pilihan "${label}" ditambahkan.`, 'ok');
      }
      return res;
    } catch (err) {
      UI.toast(err.message || 'Gagal menambah pilihan.', 'err');
      return null;
    }
  },
  async remove(id) {
    try {
      await T('opsi.remove', { id }, { sesudah: [['opsi.list', {}]] });
      const list = await Q('opsi.list', {});
      if (Array.isArray(list)) App.opsi = list;
      UI.toast('Pilihan dihapus.', 'ok');
      return true;
    } catch (err) {
      UI.toast(err.message || 'Gagal menghapus pilihan.', 'err');
      return false;
    }
  },
  open(grup, title, onChange) {
    const m = UI.modal({
      title: 'Kelola Pilihan: ' + title,
      body: `<div class="guide-note"><span>Tambahkan atau hapus pilihan sesuai kebutuhan lapangan Anda. Perubahan langsung tersimpan ke database.</span></div>
        <div class="row mb-1">
          <input class="input" id="opsiNewInput" placeholder="Ketik nama pilihan baru…" style="flex:1">
          <button class="btn btn-primary btn-sm" id="opsiAddBtn">+ Tambah</button>
        </div>
        <div id="opsiItemList" style="display:flex;flex-direction:column;gap:.45rem;max-height:300px;overflow-y:auto"></div>`,
      footer: `<button class="btn btn-outline" data-x>Selesai</button>`
    });
    function drawList() {
      const items = opsiList(grup, []);
      m.root.querySelector('#opsiItemList').innerHTML = items.map(o => `
        <div class="row spread" style="padding:.5rem .75rem;border:1px solid var(--border);border-radius:var(--r-sm)">
          <span><b>${esc(o.t)}</b> <small class="muted">(${esc(o.v)})</small></span>
          ${o.id ? `<button class="btn btn-outline btn-sm danger-text" data-odel="${o.id}">Hapus</button>` : '<span class="small muted">Bawaan</span>'}
        </div>`).join('') || '<p class="muted small">Belum ada pilihan.</p>';
      m.root.querySelectorAll('[data-odel]').forEach(b => {
        b.onclick = async () => {
          b.disabled = true;
          await OpsiMgr.remove(b.dataset.odel);
          drawList();
          if (onChange) onChange();
        };
      });
    }
    drawList();
    m.root.querySelector('#opsiAddBtn').onclick = async () => {
      const inp = m.root.querySelector('#opsiNewInput');
      const val = inp.value.trim();
      if (!val) return UI.toast('Nama pilihan wajib diisi.', 'err');
      const btn = m.root.querySelector('#opsiAddBtn');
      btn.disabled = true;
      await OpsiMgr.add(grup, val);
      btn.disabled = false;
      inp.value = '';
      drawList();
      if (onChange) onChange();
    };
    m.root.querySelector('[data-x]').onclick = () => m.close();
  }
};

/* ---------------- Komponen Tabel, Header, & Aksi Data Cepat ---------------- */
function pageHead({ title, sub, actions }) {
  return `<div class="page-head">
    <div><div class="breadcrumb">${esc(App.settings.APP_NAME || CONFIG.APP_DEFAULT_NAME)} › <b>${title}</b></div><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>
    <div class="page-actions">${actions || ''}</div></div>`;
}
function table(columns, rows, actionCol) {
  const head = columns.map(c => `<th>${c.label}</th>`).join('') + (actionCol ? '<th style="text-align:right">Aksi</th>' : '');
  const body = rows.length ? rows.map((r, i) =>
    `<tr>${columns.map(c => `<td>${c.render ? c.render(r, i) : esc(r[c.key])}</td>`).join('')}${actionCol ? `<td class="row-actions" style="white-space:nowrap">${actionCol(r)}</td>` : ''}</tr>`
  ).join('') : '';
  return `<div class="card" style="padding:0;overflow:hidden"><div class="table-wrap">
    <table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
    ${rows.length ? `<div class="table-foot"><span>Menampilkan ${rows.length} entri</span></div>` : ''}</div>
    ${rows.length ? '' : UI.emptyState()}`;
}
function searchFilterBar(extraHTML) {
  return `<div class="filter-bar">
    <div class="search-input">${UI.icon('m21 21-4.3-4.3M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 15)}
      <input type="search" id="fSearch" placeholder="Cari kata kunci…" value="${esc(App.query || '')}"></div>${extraHTML || ''}</div>`;
}

async function loadSheet(sheet, force) {
  const res = await Q('list', { sheet }, { paksa: !!force });
  const rows = sheetRows(res);
  App.cache[sheet] = rows;
  return rows;
}

async function saveRecord(sheet, data, msg, btnEl) {
  if (btnEl) { btnEl.disabled = true; btnEl.dataset.orig = btnEl.textContent; btnEl.textContent = 'Menyimpan…'; }
  try {
    const sesudah = [['list', { sheet }], ['dashboard', {}], ['pendingQueue', {}]];
    const res = await T('save', { sheet, data }, { sesudah });
    if (res && res.record) {
      // Pastikan cache sheet langsung sinkron dari sesudah
      const listRes = await Q('list', { sheet });
      App.cache[sheet] = sheetRows(listRes);
    }
    UI.toast((res && res.message) || msg || 'Data tersimpan cepat.', 'ok');
    return { success: true, data: res && res.record };
  } catch (err) {
    UI.toast(err.message || 'Gagal menyimpan data.', 'err');
    return { success: false, message: err.message };
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = btnEl.dataset.orig || 'Simpan'; }
  }
}

async function approve(sheet, id) {
  try {
    const sesudah = [['list', { sheet }], ['dashboard', {}], ['pendingQueue', {}]];
    const r = await T('approve', { sheet, id }, { sesudah });
    UI.toast((r && r.message) || 'Berkas disetujui Owner.', 'ok');
    Router.muatUlang();
  } catch (err) {
    UI.toast(err.message || 'Gagal menyetujui.', 'err');
  }
}

async function rejectRow(sheet, id) {
  const alasanOpts = opsiList('REJECT_ALASAN', [
    'Uji Gas Belum Memenuhi (Masa Uji > 2 Jam)',
    'APD tidak lengkap / tidak standar',
    'Kualifikasi petugas belum memenuhi syarat',
    'Dokumen/JSA belum lengkap',
    'Temuan inspeksi belum ditindaklanjuti'
  ]);
  const m = UI.modal({
    title: 'Kembalikan / Tolak Dokumen ke Staff HSE',
    body: `
      ${fieldOpsi('alasan', 'Kategori Alasan Penolakan', 'REJECT_ALASAN', alasanOpts[0] ? alasanOpts[0].v : '', alasanOpts, true)}
      <div class="field"><span>Catatan Wajib Perbaikan untuk Tim HSE Lapangan <span class="req">*</span></span>
        <textarea name="catatan" id="rejCatatan" placeholder="Jelaskan secara spesifik poin K3 yang harus dipenuhi sebelum izin dilanjutkan…"></textarea></div>
      <p class="small muted">Status berkas otomatis terkunci dan tidak dapat dieksekusi di lapangan.</p>`,
    footer: `<button class="btn btn-outline" data-x>Batal</button>
      <button class="btn btn-danger" data-y>Kembalikan ke Staff HSE</button>`
  });
  bindOpsiManagers(m.root);
  m.root.querySelector('[data-x]').onclick = () => m.close();
  m.root.querySelector('[data-y]').onclick = async () => {
    const alasan = m.root.querySelector('[name=alasan]').value;
    const catatan = m.root.querySelector('#rejCatatan').value.trim();
    if (!catatan) { UI.toast('Catatan perbaikan wajib diisi.', 'err'); return; }
    const btn = m.root.querySelector('[data-y]');
    btn.disabled = true; btn.textContent = 'Mengirim…';
    try {
      await T('reject', { sheet, id, alasan, catatan }, { sesudah: [['list', { sheet }], ['dashboard', {}], ['pendingQueue', {}]] });
      UI.toast('Berkas dikembalikan ke Staff HSE.', 'ok');
      m.close();
      Router.muatUlang();
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Kembalikan ke Staff HSE';
      UI.toast(err.message || 'Gagal menolak berkas.', 'err');
    }
  };
}

async function removeRow(sheet, id, label) {
  const ok = await UI.confirm({ title: 'Hapus Data', message: `Hapus ${label || 'data'} ini secara permanen? Tindakan hanya dapat dilakukan Owner.`, danger: true, confirmLabel: 'Hapus Permanen' });
  if (!ok) return;
  try {
    await T('remove', { sheet, id }, { sesudah: [['list', { sheet }], ['dashboard', {}], ['pendingQueue', {}]] });
    UI.toast('Data dihapus Owner.', 'ok');
    Router.muatUlang();
  } catch (err) {
    UI.toast(err.message || 'Gagal menghapus data.', 'err');
  }
}

function auditHistoryHTML(r) {
  return `<div class="card mt-1" style="box-shadow:none">
    <div class="card-head" style="margin-bottom:.5rem"><h3>Catatan History & Jejak Audit</h3></div>
    <ul class="timeline">
      <li><div class="t-time">${fmtDateTime(r.createdAt)}</div><div class="t-body">Dibuat oleh <b>${esc(r.dibuatOleh || 'Sistem')}</b></div></li>
      ${r.diperbaruiPada ? `<li><div class="t-time">${fmtDateTime(r.diperbaruiPada)}</div><div class="t-body">Diperbarui oleh <b>${esc(r.diperbaruiOleh || '-')}</b></div></li>` : ''}
      ${r.disetujuiOleh ? `<li><div class="t-time">${esc(r.status === 'rejected' ? 'Ditolak' : 'Disetujui')}</div><div class="t-body">Oleh Owner <b>${esc(r.disetujuiOleh)}</b>${r.catatan ? ' — ' + esc(r.catatan) : ''}</div></li>` : ''}
    </ul>
  </div>`;
}

/* ---------------- Kerangka & Boot Cepat (Turbo 2) ---------------- */
function SesiTerapkanBoot(b) {
  if (!b) return;
  App.settings = b.settings || App.settings || {};
  App.opsi = b.opsi || App.opsi || [];
  App.jenisInspeksi = b.jenisInspeksi || App.jenisInspeksi || [];
  App.apdMaster = b.apdMaster || App.apdMaster || [];
  App.pekerjaRingkas = b.pekerja || App.pekerjaRingkas || [];
  App.pendingCount = b.pendingCount != null ? b.pendingCount : App.pendingCount;

  // Tema: prioritaskan pilihan lokal terakhir atau THEME_MODE server
  let localTheme = null;
  try { localTheme = localStorage.getItem('sf_theme_mode'); } catch (e) {}
  applyTheme(localTheme || App.settings.THEME_MODE || 'light');

  const name = App.settings.APP_NAME || CONFIG.APP_DEFAULT_NAME;
  document.title = name + ' — HSE System';
  const sideName = document.getElementById('sideAppName'); if (sideName) sideName.textContent = name;
  const loginName = document.getElementById('loginAppName'); if (loginName) loginName.textContent = name;
  const bell = document.getElementById('bellBadge');
  if (bell) { bell.textContent = App.pendingCount; bell.style.display = App.pendingCount ? 'flex' : 'none'; }

  if (App.settings.APP_LOGO) {
    ['sideLogo', 'loginLogo'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = `<img src="${esc(App.settings.APP_LOGO)}" alt="Logo" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">`;
    });
  }
}

function showLogin() {
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
  API.hangatkan('hse');
}

function fillUser() {
  const u = Auth.user(); if (!u) return;
  ['sideUserName', 'topUserName'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = u.nama; });
  document.getElementById('topUserRole').textContent = u.peran === 'owner' ? 'HSE Owner' : 'Staff HSE';
  document.getElementById('sideUserRole').textContent = u.peran === 'owner' ? 'OWNER' : 'STAFF';
  document.getElementById('sideUserRole').className = 'pill ' + (u.peran === 'owner' ? 'pill-owner' : 'pill-staff');
  const ini = (u.nama[0] || 'A').toUpperCase();
  document.getElementById('sideAvatar').textContent = ini;
  document.getElementById('topAvatar').textContent = ini;
}

function renderNav() {
  const items = CONFIG.NAV.filter(n => Auth.can(n.roles));
  document.getElementById('sideNav').innerHTML = items.map(n =>
    `<button class="nav-item ${App.current === n.key ? 'active' : ''}" data-nav="${n.key}">
      ${UI.icon(n.icon, 18)}<span>${n.label}</span>
      ${n.key === 'persetujuan' && App.pendingCount ? `<i class="nav-badge">${App.pendingCount}</i>` : ''}
    </button>`).join('');
  document.querySelectorAll('[data-nav]').forEach(b => {
    b.onclick = () => {
      document.getElementById('sidebar').classList.remove('open');
      location.hash = '#/' + b.dataset.nav;
    };
  });
}

function renderBottomNav() {
  const items = CONFIG.BOTTOM_NAV.map(k => CONFIG.NAV.find(n => n.key === k)).filter(n => n && Auth.can(n.roles));
  document.getElementById('bottomNav').innerHTML = items.map(n =>
    `<button class="bn-item ${App.current === n.key ? 'active' : ''}" data-bn="${n.key}">${UI.icon(n.icon, 20)}<span>${n.label.split(' ')[0]}</span></button>`).join('');
  document.querySelectorAll('[data-bn]').forEach(b => b.onclick = () => location.hash = '#/' + b.dataset.bn);
}

/* ---------------- Router Instan (seq + 90ms skeleton + prefetch niat) ---------------- */
const Router = {
  seq: 0,
  _lastKey: '',
  async tampilkan(opts) {
    opts = opts || {};
    if (!Auth.session()) {
      try {
        const cfg = await Q('config', {});
        if (cfg && cfg.settings) App.settings = cfg.settings;
      } catch (e) {}
      SesiTerapkanBoot({ settings: App.settings });
      showLogin();
      return;
    }

    document.getElementById('loginScreen').classList.add('hidden');
    document.getElementById('appShell').classList.remove('hidden');

    let hash = (location.hash || '').replace('#/', '').split('?')[0];
    if (!hash || !Halaman[hash]) hash = 'dashboard';
    const def = CONFIG.NAV.find(n => n.key === hash);
    if (def && !Auth.can(def.roles)) {
      UI.toast('Anda tidak memiliki hak akses ke modul tersebut.', 'err');
      hash = 'dashboard';
    }
    App.current = hash;
    renderNav(); renderBottomNav(); fillUser();

    const view = document.getElementById('view');
    const mySeq = ++this.seq;
    const isSamePage = this._lastKey === hash && opts.keepScroll;
    const scrollY = isSamePage ? window.scrollY : 0;

    let skelTimer = null;
    if (opts.dim) {
      view.classList.add('memuat-ulang');
    } else if (!isSamePage) {
      skelTimer = setTimeout(() => {
        if (this.seq === mySeq) view.innerHTML = `<div class="empty-state">Memuat modul ${esc(hash)}…</div>`;
      }, 90);
    }

    const tempEl = document.createElement('div');
    const afterDom = [];
    const ctx = {
      el: tempEl,
      basi: () => this.seq !== mySeq,
      nanti: fn => afterDom.push(fn)
    };

    try {
      await Halaman[hash].render(ctx);
      clearTimeout(skelTimer);
      if (ctx.basi()) return;
      view.classList.remove('memuat-ulang');
      view.innerHTML = '';
      while (tempEl.firstChild) view.appendChild(tempEl.firstChild);
      this._lastKey = hash;
      afterDom.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
      if (isSamePage) window.scrollTo(0, scrollY);
      else if (!opts.keepScroll) window.scrollTo(0, 0);
    } catch (err) {
      clearTimeout(skelTimer);
      view.classList.remove('memuat-ulang');
      if (!ctx.basi()) {
        console.error(err);
        view.innerHTML = `<div class="card"><b>Gagal memuat modul.</b><p class="muted mt-1">${esc(err.message)}</p></div>`;
      }
    }
  },

  muatUlang() { return this.tampilkan({ dim: true, keepScroll: true }); },
  segarkanDiam: debounce(function () {
    if (Auth.session()) Router.tampilkan({ dim: false, keepScroll: true });
  }, 120)
};

function route() { return Router.tampilkan(); }

// Prefetch per peran (idle) & per niat (mouseover / touchstart / focusin)
let _idlePrefetched = false;
function jalankanPrefetchIdle() {
  if (_idlePrefetched || !Auth.session()) return;
  _idlePrefetched = true;
  const items = CONFIG.NAV.filter(n => Auth.can(n.roles)).slice(0, 5);
  const reqs = items.reduce((a, m) => {
    const h = Halaman[m.key];
    return (h && h.muat) ? a.concat(h.muat()) : a;
  }, []);
  Data.prefetch(reqs, false);
}

const _niatTerakhir = {};
['mouseover', 'touchstart', 'focusin'].forEach(ev => {
  document.addEventListener(ev, e => {
    const btn = e.target.closest && e.target.closest('[data-nav], [data-bn]');
    if (!btn) return;
    const id = btn.dataset.nav || btn.dataset.bn;
    const h = Halaman[id];
    if (!h || !h.muat || Date.now() - (_niatTerakhir[id] || 0) < 30000) return;
    _niatTerakhir[id] = Date.now();
    Data.prefetch(h.muat(), true);
  }, { passive: true });
});

/* ---------------- Dialog Rentang Tanggal & Ekspor (Req #5) ---------------- */
const DateFilterModal = {
  open(onApply) {
    const df = App.dateFilter;
    const m = UI.modal({
      title: 'Filter Rentang Tanggal Data HSE',
      body: `<div class="guide-note"><span>Pilih periode cepat (Mingguan / Bulanan / Tahunan) atau tentukan rentang tanggal khusus.</span></div>
        <div class="tabs mb-1" id="dfPresets">
          ${[['semua', 'Semua Periode'], ['mingguan', 'Minggu Ini'], ['bulanan', 'Bulan Ini'], ['tahunan', 'Tahun Ini']].map(p =>
            `<button type="button" class="tab ${df.preset === p[0] ? 'active' : ''}" data-preset="${p[0]}">${p[1]}</button>`).join('')}
        </div>
        <div class="form-grid">
          ${field('start', 'Dari Tanggal', 'date', df.start)}
          ${field('end', 'Sampai Tanggal', 'date', df.end)}
        </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button><button class="btn btn-primary" data-y>Terapkan Filter</button>`
    });
    let chosenPreset = df.preset;
    m.root.querySelectorAll('[data-preset]').forEach(b => {
      b.onclick = () => {
        chosenPreset = b.dataset.preset;
        m.root.querySelectorAll('[data-preset]').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        const bounds = UI.dateRangeBounds(chosenPreset);
        m.root.querySelector('[name=start]').value = bounds.start;
        m.root.querySelector('[name=end]').value = bounds.end;
      };
    });
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = () => {
      const start = m.root.querySelector('[name=start]').value;
      const end = m.root.querySelector('[name=end]').value;
      const presetMap = { semua: 'Semua Periode', mingguan: 'Minggu Ini', bulanan: 'Bulan Ini', tahunan: 'Tahun Ini' };
      const label = (start || end)
        ? (presetMap[chosenPreset] && chosenPreset !== 'semua' && UI.dateRangeBounds(chosenPreset).start === start && UI.dateRangeBounds(chosenPreset).end === end
            ? presetMap[chosenPreset] : `${start || '...'} s/d ${end || '...'}`)
        : 'Semua Periode';
      App.dateFilter = { preset: chosenPreset, start, end, label };
      const topTxt = document.getElementById('topDateText');
      if (topTxt) topTxt.textContent = label;
      m.close();
      if (onApply) onApply(); else Router.muatUlang();
    };
  }
};

const ExportModal = {
  async open(defaultMod) {
    const df = App.dateFilter;
    const m = UI.modal({
      title: 'Ekspor Laporan HSE (Excel / PDF Pertanggal)',
      body: `<div class="guide-note"><span>Pilih jenis laporan & rentang waktu (Mingguan, Bulanan, Tahunan, atau Custom Pertanggal) lalu unduh Excel (.xls) atau cetak ke PDF.</span></div>
        <div class="form-grid">
          <label class="field full"><span>Sumber Data / Laporan</span>
            <select name="mod" id="expMod">
              <option value="KONSOLIDASI" ${defaultMod === 'KONSOLIDASI' ? 'selected' : ''}>Laporan Utama Manajemen HSE (Ringkasan Keseluruhan)</option>
              <option value="Insiden_Accident" ${defaultMod === 'Insiden_Accident' ? 'selected' : ''}>Insiden, Near Miss & CAPA</option>
              <option value="Inspeksi" ${defaultMod === 'Inspeksi' ? 'selected' : ''}>Inspeksi & Temuan Lapangan</option>
              <option value="Dokumen_K3" ${defaultMod === 'Dokumen_K3' ? 'selected' : ''}>Dokumen K3 (HIRADC / JSA / PTW)</option>
              <option value="APD_Distribusi" ${defaultMod === 'APD_Distribusi' ? 'selected' : ''}>Distribusi APD Pekerja</option>
              <option value="Training_Jadwal" ${defaultMod === 'Training_Jadwal' ? 'selected' : ''}>Jadwal Training K3</option>
              <option value="Sertifikat_Pekerja" ${defaultMod === 'Sertifikat_Pekerja' ? 'selected' : ''}>Sertifikat Kompetensi</option>
              <option value="Pekerja_Kontraktor" ${defaultMod === 'Pekerja_Kontraktor' ? 'selected' : ''}>Pekerja & Kontraktor</option>
              <option value="KPI_HSE" ${defaultMod === 'KPI_HSE' ? 'selected' : ''}>KPI HSE</option>
              <option value="KPI_History" ${defaultMod === 'KPI_History' ? 'selected' : ''}>History Capaian KPI</option>
            </select>
          </label>
        </div>
        <div class="tabs mb-1">
          ${[['semua', 'Semua'], ['mingguan', 'Mingguan'], ['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']].map(p =>
            `<button type="button" class="tab ${df.preset === p[0] ? 'active' : ''}" data-ep="${p[0]}">${p[1]}</button>`).join('')}
        </div>
        <div class="form-grid">
          ${field('start', 'Dari Tanggal', 'date', df.start)}
          ${field('end', 'Sampai Tanggal', 'date', df.end)}
        </div>`,
      footer: `<button class="btn btn-outline" data-x>Tutup</button>
        <button class="btn btn-outline" id="btnExpPdf">Cetak / Simpan PDF</button>
        <button class="btn btn-primary" id="btnExpXls">Unduh Excel (.xls)</button>`
    });

    m.root.querySelectorAll('[data-ep]').forEach(b => {
      b.onclick = () => {
        m.root.querySelectorAll('[data-ep]').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        const bounds = UI.dateRangeBounds(b.dataset.ep);
        m.root.querySelector('[name=start]').value = bounds.start;
        m.root.querySelector('[name=end]').value = bounds.end;
      };
    });
    m.root.querySelector('[data-x]').onclick = () => m.close();

    async function buildDataset() {
      const mod = m.root.querySelector('#expMod').value;
      const start = m.root.querySelector('[name=start]').value;
      const end = m.root.querySelector('[name=end]').value;
      const rangeLabel = (start || end) ? `Periode: ${start || 'Awal'} s/d ${end || 'Sekarang'}` : 'Periode: Semua Data';

      if (mod === 'KONSOLIDASI') {
        const [dok, insp, inc, apd, pk, kpi] = await Promise.all([
          loadSheet('Dokumen_K3'), loadSheet('Inspeksi'), loadSheet('Insiden_Accident'),
          loadSheet('APD_Distribusi'), loadSheet('Pekerja_Kontraktor'), loadSheet('KPI_HSE')
        ]);
        const fDok = UI.filterByDate(dok, start, end);
        const fInsp = UI.filterByDate(insp, start, end);
        const fInc = UI.filterByDate(inc, start, end);
        const rows = [
          { modul: 'Pekerja & Kontraktor', metrik: 'Total Terdaftar / Aktif', nilai: `${pk.length} orang (${pk.filter(x => x.status === 'aktif').length} aktif)`, ket: 'SDM internal & vendor' },
          { modul: 'Dokumen K3', metrik: 'Total HIRADC / JSA / PTW', nilai: `${fDok.length} dokumen`, ket: `${fDok.filter(x => x.status === 'approved').length} disetujui, ${fDok.filter(x => x.status === 'pending').length} menunggu` },
          { modul: 'Inspeksi HSE', metrik: 'Jumlah Inspeksi & Skor Rata-rata', nilai: `${fInsp.length} inspeksi`, ket: `Rata-rata kepatuhan ${fInsp.length ? Math.round(fInsp.reduce((n, r) => n + num(r.skor), 0) / fInsp.length) : 0}%` },
          { modul: 'Insiden & Accident', metrik: 'Total Kejadian Dilaporkan', nilai: `${fInc.length} laporan`, ket: `LTI: ${fInc.filter(x => x.kategori === 'lti').length}, Near Miss: ${fInc.filter(x => x.kategori === 'near_miss').length}` },
          { modul: 'APD Management', metrik: 'APD Terdistribusi', nilai: `${apd.length} unit`, ket: `${apd.filter(x => x.kondisi === 'retak_rusak').length} rusak/perlu ganti` },
          ...kpi.map(k => ({ modul: 'KPI HSE', metrik: k.nama, nilai: `${k.realisasi} / Target ${k.target} ${k.satuan || ''}`, ket: (CONFIG.STATUS[k.status] || {}).label || k.status }))
        ];
        const cols = [
          { label: 'Modul Manajemen HSE', key: 'modul' },
          { label: 'Indikator / Ringkasan', key: 'metrik' },
          { label: 'Hasil / Capaian', key: 'nilai' },
          { label: 'Keterangan', key: 'ket' }
        ];
        return { title: 'Laporan Utama Manajemen HSE — ' + (App.settings.APP_NAME || 'Safety First'), rangeLabel, cols, rows, mod };
      }

      const allRows = await loadSheet(mod);
      const rows = UI.filterByDate(allRows, start, end);
      const colsMap = {
        Insiden_Accident: [
          { label: 'No. Laporan', key: 'nomor' }, { label: 'Tanggal', key: 'tanggal' }, { label: 'Kategori', key: 'kategori' },
          { label: 'Severity', key: 'severity' }, { label: 'Lokasi', key: 'lokasi' }, { label: 'Pelapor', key: 'pelapor' },
          { label: 'Kronologi', key: 'kronologi' }, { label: 'Root Cause', key: 'rootCause' }, { label: 'Status', key: 'status' }
        ],
        Inspeksi: [
          { label: 'Kode', key: 'kode' }, { label: 'Tanggal', key: 'tanggal' }, { label: 'Jenis Inspeksi', key: 'jenisNama' },
          { label: 'Area', key: 'area' }, { label: 'Auditor', key: 'auditor' }, { label: 'Skor (%)', key: 'skor' }, { label: 'Status', key: 'status' }
        ],
        Dokumen_K3: [
          { label: 'Nomor', key: 'nomor' }, { label: 'Tipe', key: 'tipe' }, { label: 'Judul', key: 'judul' },
          { label: 'Area', key: 'area' }, { label: 'Pemohon', key: 'pemohon' }, { label: 'Mulai', key: 'tglMulai' },
          { label: 'Selesai', key: 'tglSelesai' }, { label: 'Status', key: 'status' }
        ],
        APD_Distribusi: [
          { label: 'Pekerja', key: 'pekerjaNama' }, { label: 'Jenis APD', key: 'apdNama' }, { label: 'Serial', key: 'serial' },
          { label: 'Tgl Terima', key: 'tglTerima' }, { label: 'Tgl Expiry', key: 'tglExpiry' }, { label: 'Kondisi', key: 'kondisi' }, { label: 'PIC', key: 'pic' }
        ],
        Training_Jadwal: [
          { label: 'Kode', key: 'kode' }, { label: 'Judul', key: 'judul' }, { label: 'Kategori', key: 'kategori' },
          { label: 'Tanggal', key: 'tanggal' }, { label: 'Lokasi', key: 'lokasi' }, { label: 'Instruktur', key: 'instruktur' }, { label: 'Status', key: 'status' }
        ],
        Sertifikat_Pekerja: [
          { label: 'Pekerja', key: 'pekerjaNama' }, { label: 'Sertifikat', key: 'namaSertifikat' }, { label: 'Lembaga', key: 'lembaga' },
          { label: 'Nomor', key: 'nomor' }, { label: 'Expiry', key: 'expiry' }, { label: 'Status', key: 'status' }
        ],
        Pekerja_Kontraktor: [
          { label: 'Nama', key: 'nama' }, { label: 'NIK', key: 'nik' }, { label: 'Jenis', key: 'jenis' },
          { label: 'Instansi', key: 'instansi' }, { label: 'Jabatan', key: 'jabatan' }, { label: 'Departemen', key: 'departemen' },
          { label: 'Sertifikat', key: 'sertifikatNama' }, { label: 'Expiry', key: 'sertifikatExpiry' }, { label: 'Status', key: 'status' }
        ],
        KPI_HSE: [
          { label: 'Kode', key: 'kode' }, { label: 'Indikator', key: 'nama' }, { label: 'Kategori', key: 'kategori' },
          { label: 'Target', key: 'target' }, { label: 'Realisasi', key: 'realisasi' }, { label: 'Satuan', key: 'satuan' },
          { label: 'Periode', key: 'periode' }, { label: 'Status', key: 'status' }, { label: 'Catatan', key: 'catatan' }
        ],
        KPI_History: [
          { label: 'Kode', key: 'kode' }, { label: 'Indikator', key: 'nama' }, { label: 'Periode', key: 'periode' },
          { label: 'Target', key: 'target' }, { label: 'Realisasi', key: 'realisasi' }, { label: 'Capaian %', key: 'capaianPct' },
          { label: 'Status', key: 'status' }, { label: 'Catatan Evaluasi', key: 'catatan' }, { label: 'Dicatat Oleh', key: 'dicatatOleh' }
        ]
      };
      return { title: 'Laporan ' + mod.replace(/_/g, ' '), rangeLabel, cols: colsMap[mod] || [], rows, mod };
    }

    m.root.querySelector('#btnExpXls').onclick = async () => {
      const ds = await buildDataset();
      UI.downloadExcel(`HSE_${ds.mod}_${new Date().toISOString().slice(0, 10)}.xls`, ds.title, ds.rangeLabel, ds.cols, ds.rows);
      UI.toast(`File Excel (${ds.rows.length} baris) diunduh.`, 'ok');
    };

    m.root.querySelector('#btnExpPdf').onclick = async () => {
      const ds = await buildDataset();
      m.close();
      // Jika konsolidasi dari Dashboard, langsung cetak Dashboard atau tampilkan modal cetak bersih
      const appName = App.settings.APP_NAME || CONFIG.APP_DEFAULT_NAME;
      const view = document.getElementById('view');
      const prev = view.innerHTML;
      view.innerHTML = `<div class="print-only-header" style="display:block">
        <h2>${esc(ds.title)}</h2>
        <p>${esc(appName)} · ${esc(ds.rangeLabel)} · Dicetak: ${fmtDateTime(new Date().toISOString())} · Oleh: ${esc((Auth.user() || {}).nama || '-')}</p>
      </div>
      ${table(ds.cols.map(c => ({ label: c.label, render: r => esc(r[c.key] || '—') })), ds.rows)}`;
      setTimeout(() => {
        window.print();
        view.innerHTML = prev;
        Router.muatUlang();
      }, 150);
    };
  }
};

/* ---------------- Dashboard (Bisa Di-Print & Filter Tanggal) ---------------- */
Halaman.dashboard = {
  muat: () => {
    const df = App.dateFilter;
    const p = (df.start || df.end) ? { startDate: df.start, endDate: df.end } : {};
    return [['dashboard', p]];
  },
  async render(ctx) {
    const df = App.dateFilter;
    const p = (df.start || df.end) ? { startDate: df.start, endDate: df.end } : {};
    const r = await Q('dashboard', p);
    if (ctx.basi()) return;
    if (!r || !r.stats) { ctx.el.innerHTML = `<div class="card">Gagal memuat dashboard.</div>`; return; }

    App.dash = r;
    const s = r.stats;
    const appName = App.settings.APP_NAME || CONFIG.APP_DEFAULT_NAME;

    ctx.el.innerHTML = `
    <div class="print-only-header">
      <h2>LAPORAN UTAMA MANAJEMEN HSE — ${esc(appName.toUpperCase())}</h2>
      <p>Periode Data: <b>${esc(df.label)}</b> · Dicetak pada: ${fmtDateTime(new Date().toISOString())} · Penanggung Jawab: ${esc((Auth.user() || {}).nama || '-')}</p>
    </div>
    ${pageHead({
      title: 'HSE Executive Dashboard',
      sub: `Ringkasan performa keselamatan, kepatuhan izin kerja (PTW), temuan inspeksi, dan capaian KPI (${df.label}).`,
      actions: `
        <button class="btn btn-outline btn-sm" id="dashFilterDate">${UI.icon('M8 2v4m8-4v4M3 9h18M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 15)} ${esc(df.label)}</button>
        <button class="btn btn-outline btn-sm" id="dashPrint">${UI.icon('M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v8H6z', 15)} Print / PDF Utama</button>
        <button class="btn btn-outline btn-sm" id="dashExport">${UI.icon('M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2', 15)} Ekspor Excel</button>
        <button class="btn btn-primary btn-sm" id="dashPtw">+ Buat PTW</button>
        <button class="btn btn-urgent btn-sm" id="dashIncident">+ Lapor Insiden</button>`
    })}
    <div class="grid grid-cols-4 mb-1">
      ${UI.statCard({ label: 'Total Pekerja', value: money(s.totalPekerja), small: 'orang', tone: 'indigo', icon: UI.icon('M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8', 18), foot: `${money(s.aktifLapangan)} Aktif di Lapangan` })}
      ${UI.statCard({ label: 'Kontraktor', value: money(s.totalKontraktor), small: 'vendor', tone: 'blue', icon: UI.icon('M17 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8', 18), foot: 'Mitra vendor terdaftar' })}
      ${UI.statCard({ label: 'Insiden LTI', value: money(s.insidenLTI), small: s.insidenLTI === 0 ? 'Aman' : 'Perhatian', tone: s.insidenLTI === 0 ? 'green' : 'red', icon: UI.icon('M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 18), foot: 'Zero Accident Target' })}
      ${UI.statCard({ label: 'Near Miss', value: money(s.nearMiss), small: 'Laporan', tone: 'orange', icon: UI.icon('M12 9v4m0 4h.01', 18), foot: `Unsafe Act: ${s.unsafeAction} · Cond: ${s.unsafeCondition}` })}
      ${UI.statCard({ label: 'PTW Aktif', value: money(s.ptwTotal), small: `(${s.ptwMenunggu} menunggu)`, tone: 'indigo', icon: UI.icon('M9 12l2 2 4-4M21 12c0 5-4 8-9 9-5-1-9-4-9-9V5l9-3 9 3v7z', 18), foot: `${s.ptwDisetujui} Disetujui` })}
      ${UI.statCard({ label: 'Temuan Terbuka', value: money(s.inspeksiTerbuka), small: 'Open', tone: 'orange', icon: UI.icon('M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 18), foot: `${s.inspeksiSelesai} Selesai / Final` })}
      ${UI.statCard({ label: 'APD Perlu Cek', value: money(s.apdMendekatiExpired), small: 'unit', tone: 'red', icon: UI.icon('M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3z', 18), foot: 'Mendekati masa berlaku (<30 hari)' })}
      ${UI.statCard({ label: 'Sertifikat Kritis', value: money(s.sertifikatKritis), small: 'orang', tone: 'red', icon: UI.icon('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z', 18), foot: 'Perlu perpanjangan segera' })}
    </div>

    <div class="grid grid-cols-2 mb-1">
      <div class="card">
        <div class="card-head"><div><h3>Tren Insiden & Near Miss Bulanan</h3><div class="hint">Periode 6 bulan terakhir</div></div>
          <div class="legend"><span><i style="background:#4F46E5"></i>Near Miss / Unsafe</span><span><i style="background:#EF4444"></i>Kecelakaan (LTI/First Aid)</span></div></div>
        <div id="dashLine" style="height:230px"></div>
      </div>
      <div class="card">
        <div class="card-head"><div><h3>Status Permit to Work (PTW)</h3><div class="hint">Total ${s.ptwTotal} pengajuan</div></div></div>
        <div style="display:flex;align-items:center;gap:1.5rem;flex-wrap:wrap">
          <div id="dashDonut" style="width:180px;height:180px"></div>
          <div style="flex:1;min-width:180px;display:flex;flex-direction:column;gap:.5rem" id="dashPtwLegend"></div>
        </div>
      </div>
    </div>

    <div class="grid grid-cols-2 mb-1">
      <div class="card">
        <div class="card-head"><h3>Unsafe Action vs Unsafe Condition</h3><span class="hint">Distribusi observasi per lokasi</span></div>
        <div id="dashStack"></div>
      </div>
      <div class="card">
        <div class="card-head"><h3>Capaian KPI HSE (Target vs Realisasi)</h3><button class="btn btn-ghost btn-sm" data-nav-goto="laporan">Detail & History KPI</button></div>
        <div id="dashKpi" style="display:flex;flex-direction:column;gap:.85rem"></div>
      </div>
    </div>

    <div class="grid grid-cols-2">
      <div class="card">
        <div class="card-head"><h3>Temuan Inspeksi Terbaru</h3><button class="btn btn-ghost btn-sm" data-nav-goto="inspeksi">Lihat Semua</button></div>
        ${table([
          { label: 'Inspeksi / Area', render: x => `<b class="mono">${esc(x.kode || '-')}</b><div class="small muted">${esc(x.area || x.jenisNama || '-')}</div>` },
          { label: 'Jenis', render: x => esc(x.jenisNama || '-') },
          { label: 'Temuan', render: x => { const t = parseJ(x.temuan); return t.length ? esc(t[0].deskripsi || '-') : '<span class="muted">Nihil / 0 Temuan</span>'; } },
          { label: 'Status', render: x => UI.statusPill(x.status) }
        ], r.temuanTerbaru.slice(0, 5), x => `
          ${x.status === 'pending' && Auth.isOwner() ? `<button class="btn btn-primary btn-sm" data-approve-insp="${x.id}">Setujui</button>` : ''}
          <button class="icon-btn" data-detail-inspeksi="${x.id}" title="Detail">${UI.icon('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z', 15)}</button>`)}
      </div>
      <div class="card">
        <div class="card-head"><h3>PTW Menunggu Persetujuan ${r.ptwMenungguList.length ? `<span class="pill pill-warning">${r.ptwMenungguList.length}</span>` : ''}</h3><button class="btn btn-ghost btn-sm" data-nav-goto="persetujuan">Semua Antrean</button></div>
        ${table([
          { label: 'No. PTW', render: x => `<b class="mono">${esc(x.nomor)}</b><div class="small muted">${esc(x.kategori || '-')}</div>` },
          { label: 'Pemohon', render: x => esc(x.pemohon || x.dibuatOleh || '-') },
          { label: 'Tanggal', render: x => fmtDate(x.tglMulai || x.createdAt) }
        ], r.ptwMenungguList, x => `
          ${Auth.isOwner() ? `<button class="btn btn-success btn-sm" data-approve-doc="${x.id}">Setujui</button> ` : ''}
          <button class="btn btn-outline btn-sm" data-detail-doc="${x.id}">Tinjau</button>`)}
        <p class="small muted mt-1">Setiap izin kerja panas & ruang terbatas wajib dilengkapi JSA dan uji gas terkalibrasi.</p>
      </div>
    </div>`;

    ctx.nanti(() => {
      Charts.line(document.getElementById('dashLine'), r.trenBulanan.map(m => m.label), [
        { name: 'Near Miss', color: '#4F46E5', values: r.trenBulanan.map(m => m.nearMiss) },
        { name: 'LTI', color: '#EF4444', values: r.trenBulanan.map(m => m.lti) }
      ]);
      const seg = [
        { label: 'Disetujui', value: r.ptwStatus.disetujui, color: '#16A34A' },
        { label: 'Menunggu', value: r.ptwStatus.menunggu, color: '#F59E0B' },
        { label: 'Ditolak', value: r.ptwStatus.ditolak, color: '#DC2626' }
      ];
      Charts.donut(document.getElementById('dashDonut'), seg, s.ptwTotal);
      document.getElementById('dashPtwLegend').innerHTML = seg.map(x =>
        `<div class="row spread small"><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${x.color};margin-right:6px"></i>${x.label}</span><b>${x.value}</b></div>`).join('');
      const stackRows = (r.unsafeByLoc && r.unsafeByLoc.length) ? r.unsafeByLoc : [{ label: 'Belum ada observasi', a: 0, b: 0 }];
      Charts.hStack(document.getElementById('dashStack'), stackRows);

      document.getElementById('dashKpi').innerHTML = (r.kpi || []).slice(0, 6).map(k => {
        const pct = kpiCapaianPct(k);
        return `<div><div class="row spread small"><b>${esc(k.nama)}</b><span>${UI.statusPill(k.status)} <span class="muted">${esc(k.realisasi)} / ${esc(k.target)} ${esc(k.satuan || '')}</span></span></div>
          <div class="progress mt-1 ${k.status === 'tercapai' ? 'g' : k.status === 'atensi' ? 'r' : ''}"><i style="width:${Math.min(100, pct)}%"></i></div></div>`;
      }).join('') || '<p class="muted small">Belum ada indikator KPI.</p>';
    });

    const el = ctx.el;
    el.querySelector('#dashFilterDate').onclick = () => DateFilterModal.open();
    el.querySelector('#dashPrint').onclick = () => window.print();
    el.querySelector('#dashExport').onclick = () => ExportModal.open('KONSOLIDASI');
    el.querySelector('#dashPtw').onclick = () => DocForm.open('PTW');
    el.querySelector('#dashIncident').onclick = () => IncidentForm.open();
    el.querySelectorAll('[data-nav-goto]').forEach(b => b.onclick = () => location.hash = '#/' + b.dataset.navGoto);
    el.querySelectorAll('[data-approve-doc]').forEach(b => b.onclick = () => approve('Dokumen_K3', b.dataset.approveDoc));
    el.querySelectorAll('[data-approve-insp]').forEach(b => b.onclick = () => approve('Inspeksi', b.dataset.approveInsp));
    el.querySelectorAll('[data-detail-doc]').forEach(b => b.onclick = () => DocView.detail(b.dataset.detailDoc));
    el.querySelectorAll('[data-detail-inspeksi]').forEach(b => b.onclick = () => InspeksiView.detail(b.dataset.detailInspeksi));
  }
};

/* ================= MODUL: DOKUMEN K3 (HIRADC / JSA / PTW) ================= */
Halaman.dokumen = {
  muat: () => [['list', { sheet: 'Dokumen_K3' }]],
  async render(ctx) {
    const rows = await loadSheet('Dokumen_K3');
    if (ctx.basi()) return;
    const st = App.HST.dokumen = App.HST.dokumen || { tab: 'Semua', q: App.query || '', status: '', area: '' };
    const tipeOpts = opsiList('DOC_TIPE', ['PTW', 'JSA', 'HIRADC']);
    const counts = t => rows.filter(r => t === 'Semua' || r.tipe === t).length;

    function draw() {
      const list = rows.filter(r => (st.tab === 'Semua' || r.tipe === st.tab)
        && (!st.status || r.status === st.status)
        && (!st.area || r.area === st.area)
        && (!st.q || (r.judul + ' ' + r.nomor + ' ' + (r.dibuatOleh || '') + ' ' + (r.area || '')).toLowerCase().includes(st.q)));

      const stats = [
        UI.statCard({ label: 'Total Terarsip', value: rows.length, tone: 'indigo', icon: UI.icon('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z', 18), foot: `${rows.length} dokumen tercatat` }),
        UI.statCard({ label: 'Menunggu Review', value: rows.filter(r => r.status === 'pending').length, tone: 'orange', icon: UI.icon('M12 8v4l3 2', 18), foot: 'Butuh aksi Owner' }),
        UI.statCard({ label: 'PTW Aktif Lapangan', value: rows.filter(r => r.tipe === 'PTW' && r.status === 'approved').length, tone: 'blue', icon: UI.icon('M9 12l2 2 4-4', 18), foot: 'Operasional aktif' }),
        UI.statCard({ label: 'Disetujui Final', value: rows.filter(r => r.status === 'approved').length, tone: 'green', icon: UI.icon('M20 6 9 17l-5-5', 18), foot: 'Siap eksekusi' })
      ].join('');

      const areas = [...new Set(rows.map(r => r.area).filter(Boolean))];
      ctx.el.innerHTML = pageHead({
        title: 'Dokumen Keselamatan Kerja',
        sub: 'Repositori sentral HIRADC, JSA, dan Permit to Work (PTW). Pilihan jenis dokumen, bahaya, dan APD bisa ditambah/dihapus sesuai kebutuhan.',
        actions: `<button class="btn btn-outline" id="docExport">Ekspor Excel/PDF</button>
          <button class="btn btn-primary" id="docNew">+ Buat Dokumen Baru</button>`
      }) + `<div class="grid grid-cols-4 mb-1">${stats}</div>
        <div class="tabs">${['Semua'].concat(tipeOpts.map(x => x.v)).map(t => `<button class="tab ${st.tab === t ? 'active' : ''}" data-tab="${esc(t)}">${esc(t)} <span class="count">${counts(t)}</span></button>`).join('')}</div>
        ${searchFilterBar(`
          <select id="fStatus"><option value="">Semua Status</option><option value="approved" ${st.status === 'approved' ? 'selected' : ''}>Disetujui</option><option value="pending" ${st.status === 'pending' ? 'selected' : ''}>Menunggu</option><option value="rejected" ${st.status === 'rejected' ? 'selected' : ''}>Ditolak</option><option value="draft" ${st.status === 'draft' ? 'selected' : ''}>Draft</option></select>
          <select id="fArea"><option value="">Semua Area Kerja</option>${areas.map(a => `<option ${st.area === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>`)}
        ${table([
          { label: 'Nomor Dokumen', render: r => `<b class="mono">${esc(r.nomor || r.id.slice(0, 8))}</b>` },
          { label: 'Tipe', render: r => `<span class="pill ${(CONFIG.DOKUMEN_TIPE[r.tipe] || {}).cls || 'pill-info'}">${esc(r.tipe)}</span>` },
          { label: 'Judul Pekerjaan & Catatan', render: r => `<b>${esc(r.judul || '-')}</b><div class="small muted">${esc(r.deskripsi || '')}</div>${r.alasanTolak ? `<div class="small" style="color:var(--red-fg)">Alasan ditolak: ${esc(r.alasanTolak)}</div>` : ''}` },
          { label: 'Area Kerja', render: r => esc(r.area || '-') },
          { label: 'Dibuat Oleh', render: r => esc(r.dibuatOleh || '-') },
          { label: 'Masa Berlaku', render: r => r.tglSelesai ? `${fmtDate(r.tglMulai)} s/d ${fmtDate(r.tglSelesai)}` : '—' },
          { label: 'Status', render: r => UI.statusPill(r.status) }
        ], list, r => `
          <button class="icon-btn" data-docview="${r.id}" title="Detail & History">${UI.icon('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z', 15)}</button>
          <button class="icon-btn" data-docedit="${r.id}" title="Ubah">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
          ${r.status === 'pending' && Auth.isOwner() ? `<button class="icon-btn" data-docok="${r.id}" title="Setujui">${UI.icon('M20 6 9 17l-5-5', 15)}</button>
          <button class="icon-btn danger" data-docno="${r.id}" title="Tolak">${UI.icon('M18 6 6 18M6 6l12 12', 15)}</button>` : ''}
          ${Auth.isOwner() ? `<button class="icon-btn danger" data-docdel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)}`;

      ctx.el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; draw(); });
      ctx.el.querySelector('#fStatus').onchange = e => { st.status = e.target.value; draw(); };
      ctx.el.querySelector('#fArea').onchange = e => { st.area = e.target.value; draw(); };
      const fs = ctx.el.querySelector('#fSearch'); fs.value = st.q;
      fs.oninput = e => { st.q = e.target.value.toLowerCase(); draw(); };
      ctx.el.querySelector('#docNew').onclick = () => DocForm.open('PTW');
      ctx.el.querySelector('#docExport').onclick = () => ExportModal.open('Dokumen_K3');
      ctx.el.querySelectorAll('[data-docview]').forEach(b => b.onclick = () => DocView.detail(b.dataset.docview));
      ctx.el.querySelectorAll('[data-docedit]').forEach(b => b.onclick = () => DocForm.open(null, rows.find(x => x.id === b.dataset.docedit)));
      ctx.el.querySelectorAll('[data-docok]').forEach(b => b.onclick = () => approve('Dokumen_K3', b.dataset.docok));
      ctx.el.querySelectorAll('[data-docno]').forEach(b => b.onclick = () => rejectRow('Dokumen_K3', b.dataset.docno));
      ctx.el.querySelectorAll('[data-docdel]').forEach(b => b.onclick = () => removeRow('Dokumen_K3', b.dataset.docdel, 'dokumen'));
    }
    draw();
  }
};

const DocForm = {
  open(tipe, record) {
    const rows = App.cache['Dokumen_K3'] || [];
    const activeTipe = (record && record.tipe) || tipe || 'PTW';
    const nomorBaru = (record && record.nomor) || (({ PTW: 'PTW', JSA: 'JSA', HIRADC: 'HIRA' }[activeTipe] || 'DOC') + '-2026-' + String(90 + rows.length).padStart(3, '0'));
    let matrix = record ? parseJ(record.matriks) : [{ a: '', b: '', c: '', r: 'Rendah' }];
    if (!matrix.length) matrix = [{ a: '', b: '', c: '', r: 'Rendah' }];
    const selectedKat = record ? String(record.kategori || '').split(',').map(x => x.trim()).filter(Boolean) : ['Hot Work'];
    const selectedApd = record ? parseJ(record.apd) : ['Safety Helmet', 'Safety Shoes'];
    const gas = record ? parseObj(record.gas) : {};

    const m = UI.modal({
      wide: true,
      title: (record ? 'Ubah' : 'Buat') + ' Dokumen PTW / JSA / HIRADC',
      body: `
      <div class="guide-note"><span><b>Panduan Pengisian:</b> Isi informasi pekerjaan, pilih kategori bahaya & APD (klik <b>+</b> atau ketik opsi baru bila belum ada), lalu isi minimal 1 langkah di Matriks JSA. <i>Contoh: "Pengelasan pipa steam" → Bahaya: "Percikan api" → Mitigasi: "Siapkan APAR & Fire Blanket".</i></span></div>
      <div class="card mb-1"><h3 class="mb-1">1. Informasi Umum</h3>
        <div class="form-grid">
          ${fieldOpsi('tipe', 'Jenis Dokumen', 'DOC_TIPE', activeTipe, ['PTW', 'JSA', 'HIRADC'], true)}
          ${field('nomor', 'Nomor Dokumen', 'text', nomorBaru)}
          ${field('judul', 'Judul Pekerjaan', 'text', record ? record.judul : '', 'cth: Pengelasan Pipa Steam Workshop B', true)}
          ${fieldOpsi('area', 'Lokasi / Area Kerja', 'AREA_KERJA', record ? record.area : '', ['Workshop Mesin B', 'Gudang Bahan B3', 'Tangki Reaktor C'], false)}
          ${field('pemohon', 'Pemohon Izin', 'text', record ? record.pemohon : Auth.user().nama, '', true)}
          ${field('supervisor', 'Supervisor / PIC Lapangan', 'text', record ? record.supervisor : '', 'cth: Budi Santoso')}
          ${field('tglMulai', 'Waktu Mulai Kerja', 'datetime-local', record ? record.tglMulai : new Date().toISOString().slice(0, 16))}
          ${field('tglSelesai', 'Waktu Selesai (maks. 12 jam)', 'datetime-local', record ? record.tglSelesai : '')}
          <div class="full">${field('deskripsi', 'Catatan / Deskripsi Tambahan', 'textarea', record ? record.deskripsi : '', 'cth: Pekerjaan memerlukan isolasi energi LOTO & fire watch.')}</div>
          <div class="full"><span class="field" style="margin-bottom:.4rem"><span>Kategori Bahaya Pekerjaan (boleh tambah / hapus pilihan)</span></span>
            <div id="katChips"></div></div>
        </div>
      </div>
      <div class="card mb-1"><div class="card-head"><h3>2. Matriks Identifikasi Bahaya & Mitigasi</h3>
        <button type="button" class="btn btn-outline btn-sm" id="mAddRow">+ Tambah Baris Bahaya</button></div>
        <div id="mRows"></div>
      </div>
      <div class="card mb-1"><h3 class="mb-1">3. APD Wajib & Uji Gas Atmosfer</h3>
        <div id="apdChips" class="mb-1"></div>
        <div class="form-grid">
          ${field('o2', 'Oksigen (O₂) % (Normal: 19.5 - 23.5)', 'text', gas.o2 || '20.9')}
          ${field('lel', 'Gas Mudah Terbakar (LEL) % (Aman: 0)', 'text', gas.lel || '0')}
          ${field('h2s', 'H₂S (ppm) (Aman: < 10)', 'text', gas.h2s || '0')}
          ${field('co', 'Karbon Monoksida (ppm) (Aman: < 25)', 'text', gas.co || '0')}
        </div>
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button>
        <button class="btn btn-primary" data-y>${record ? 'Simpan Perubahan' : 'Simpan & Ajukan'}</button>`
    });

    bindOpsiManagers(m.root);
    renderOpsiChips(m.root.querySelector('#katChips'), 'DOC_BAHAYA', 'kat', selectedKat, ['Hot Work', 'Confined Space', 'Height (>1.8m)', 'Excavation', 'High Voltage', 'Heavy Lifting']);
    renderOpsiChips(m.root.querySelector('#apdChips'), 'DOC_APD', 'apd', selectedApd, ['Safety Helmet', 'Safety Shoes', 'Kacamata / Shield', 'Full Body Harness', 'Sarung Tangan Las', 'Respirator Gas', 'Earplug / Earmuff']);

    function renderMatrix() {
      const box = m.root.querySelector('#mRows');
      box.innerHTML = `<div class="table-wrap"><table class="data" style="min-width:560px"><thead><tr><th style="width:30%">Langkah Pekerjaan</th><th>Potensi Bahaya</th><th>Pengendalian / Mitigasi</th><th style="width:120px">Risiko</th><th></th></tr></thead>
        <tbody>${matrix.map((r, i) => `<tr>
          <td><input class="input" data-m="a" data-i="${i}" value="${esc(r.a)}" placeholder="cth: Pengelasan flange"></td>
          <td><input class="input" data-m="b" data-i="${i}" value="${esc(r.b)}" placeholder="cth: Percikan api"></td>
          <td><input class="input" data-m="c" data-i="${i}" value="${esc(r.c)}" placeholder="cth: Fire watch, APAR siap"></td>
          <td><select class="input" data-m="r" data-i="${i}">${['Rendah', 'Sedang', 'Tinggi'].map(x => `<option ${r.r === x ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
          <td><button type="button" class="icon-btn danger" data-mdel="${i}">${UI.icon('M3 6h18', 14)}</button></td>
        </tr>`).join('')}</tbody></table></div>`;
      box.querySelectorAll('[data-m]').forEach(inp => inp.oninput = inp.onchange = () => { matrix[inp.dataset.i][inp.dataset.m] = inp.value; });
      box.querySelectorAll('[data-mdel]').forEach(b => b.onclick = () => { matrix.splice(Number(b.dataset.mdel), 1); renderMatrix(); });
    }
    renderMatrix();
    m.root.querySelector('#mAddRow').onclick = () => { matrix.push({ a: '', b: '', c: '', r: 'Rendah' }); renderMatrix(); };
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = async () => {
      const f = m.root, btn = f.querySelector('[data-y]');
      const judul = f.querySelector('[name=judul]').value.trim();
      if (!judul) return UI.toast('Judul pekerjaan wajib diisi.', 'err');
      const data = {
        id: record ? record.id : undefined,
        nomor: f.querySelector('[name=nomor]').value.trim(),
        tipe: f.querySelector('[name=tipe]').value,
        judul,
        deskripsi: f.querySelector('[name=deskripsi]').value.trim(),
        area: f.querySelector('[name=area]').value,
        pemohon: f.querySelector('[name=pemohon]').value.trim(),
        supervisor: f.querySelector('[name=supervisor]').value.trim(),
        tglMulai: f.querySelector('[name=tglMulai]').value,
        tglSelesai: f.querySelector('[name=tglSelesai]').value,
        kategori: selectedKat.join(', '),
        matriks: JSON.stringify(matrix.filter(r => r.a || r.b)),
        apd: JSON.stringify(selectedApd),
        gas: JSON.stringify({ o2: f.querySelector('[name=o2]').value, lel: f.querySelector('[name=lel]').value, h2s: f.querySelector('[name=h2s]').value, co: f.querySelector('[name=co]').value })
      };
      const res = await saveRecord('Dokumen_K3', data, null, btn);
      if (res.success) { m.close(); Router.muatUlang(); }
    };
  }
};

const DocView = {
  async detail(id) {
    const rows = await loadSheet('Dokumen_K3');
    const r = rows.find(x => x.id === id); if (!r) return UI.toast('Dokumen tidak ditemukan.', 'err');
    const matriks = parseJ(r.matriks), apd = parseJ(r.apd), gas = parseObj(r.gas);
    const m = UI.modal({
      wide: true, title: `${r.nomor || 'Dokumen'} — ${r.tipe}`,
      body: `
      <div class="kv mb-1">
        <div><div class="k">Judul Pekerjaan</div><div class="v"><b>${esc(r.judul || '-')}</b></div></div>
        <div><div class="k">Status</div><div class="v">${UI.statusPill(r.status)}</div></div>
        <div><div class="k">Area</div><div class="v">${esc(r.area || '-')}</div></div>
        <div><div class="k">Pemohon / Supervisor</div><div class="v">${esc(r.pemohon || '-')} / ${esc(r.supervisor || '-')}</div></div>
        <div><div class="k">Masa Berlaku</div><div class="v">${fmtDate(r.tglMulai)} s/d ${fmtDate(r.tglSelesai)}</div></div>
        <div><div class="k">Kategori</div><div class="v">${esc(r.kategori || '-')}</div></div>
      </div>
      ${r.deskripsi ? `<div class="card mb-1" style="box-shadow:none"><b>Catatan Pekerjaan:</b> <span class="muted">${esc(r.deskripsi)}</span></div>` : ''}
      ${matriks.length ? `<div class="card mb-1"><h3 class="mb-1">Matriks JSA</h3>
        <div class="table-wrap"><table class="data"><thead><tr><th>Langkah Kerja</th><th>Bahaya</th><th>Mitigasi</th><th>Risiko</th></tr></thead>
        <tbody>${matriks.map(x => `<tr><td>${esc(x.a)}</td><td>${esc(x.b)}</td><td>${esc(x.c)}</td>
        <td><span class="risk-tag ${x.r === 'Tinggi' ? 'risk-high' : x.r === 'Sedang' ? 'risk-mid' : 'risk-low'}">${esc(x.r)}</span></td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div class="grid grid-cols-2 mb-1">
        <div class="card"><h3 class="mb-1">APD Terpasang</h3><div class="row">${apd.map(a => `<span class="pill pill-success">${esc(a)}</span>`).join('') || '<span class="muted small">Belum ada APD tercatat</span>'}</div></div>
        <div class="card"><h3 class="mb-1">Uji Gas Atmosfer</h3>
          <div class="row">${[['O₂', gas.o2], ['LEL', gas.lel], ['H₂S', gas.h2s], ['CO', gas.co]].map(g => `<div class="sign-card" style="flex:1"><div class="k">${g[0]}</div><div class="v" style="font-size:20px;font-weight:800">${esc(g[1] || '—')}</div></div>`).join('')}</div></div>
      </div>
      ${r.alasanTolak ? `<div class="card mb-1" style="border-color:var(--red-bg)"><b style="color:var(--red-fg)">Alasan Penolakan:</b> ${esc(r.alasanTolak)}</div>` : ''}
      ${auditHistoryHTML(r)}`,
      footer: Auth.isOwner() && r.status === 'pending'
        ? `<button class="btn btn-outline" data-x>Tutup</button><button class="btn btn-outline" data-no>Kembalikan ke Staff</button><button class="btn btn-success" data-y>Setujui & Terbitkan Izin</button>`
        : `<button class="btn btn-outline" data-x>Tutup</button>`
    });
    m.root.querySelector('[data-x]').onclick = () => m.close();
    const y = m.root.querySelector('[data-y]'); if (y) y.onclick = async () => { await approve('Dokumen_K3', r.id); m.close(); };
    const no = m.root.querySelector('[data-no]'); if (no) no.onclick = () => { m.close(); rejectRow('Dokumen_K3', r.id); };
  }
};

/* ================= MODUL: INSPEKSI HSE ================= */
Halaman.inspeksi = {
  muat: () => [['list', { sheet: 'Inspeksi' }], ['list', { sheet: 'Jenis_Inspeksi' }]],
  async render(ctx) {
    const [rows, jenis] = await Promise.all([loadSheet('Inspeksi'), loadSheet('Jenis_Inspeksi')]);
    if (ctx.basi()) return;
    App.jenisInspeksi = jenis;
    const st = App.HST.inspeksi = App.HST.inspeksi || { tab: 'Semua', q: '', status: '' };

    function draw() {
      const list = rows.filter(r => (st.tab === 'Semua' || r.jenisNama === st.tab)
        && (!st.status || r.status === st.status)
        && (!st.q || (r.kode + ' ' + (r.area || '') + ' ' + (r.auditor || '') + ' ' + (r.jenisNama || '')).toLowerCase().includes(st.q)));
      const open = rows.filter(r => r.status === 'pending').length;
      const closed = rows.filter(r => r.status === 'closed' || r.status === 'approved').length;
      const skorAvg = rows.length ? Math.round(rows.reduce((n, r) => n + num(r.skor), 0) / rows.length) : 0;

      ctx.el.innerHTML = pageHead({
        title: 'Inspeksi & Patroli Lapangan',
        sub: 'Pencatatan kepatuhan K3, temuan observasi bahaya, dan pemantauan perbaikan CAPA.',
        actions: `<button class="btn btn-outline" id="inspExport">Ekspor Excel/PDF</button>
          ${Auth.isOwner() ? `<button class="btn btn-outline" id="jenisBtn">Kelola Jenis Inspeksi</button>` : ''}
          <button class="btn btn-primary" id="inspNew">+ Inspeksi Baru</button>`
      }) + `<div class="grid grid-cols-4 mb-1">
        ${UI.statCard({ label: 'Inspeksi Terkini', value: rows.length, small: 'berkas', tone: 'indigo', icon: UI.icon('M9 11l3 3L22 4', 18) })}
        ${UI.statCard({ label: 'Menunggu Review', value: open, tone: 'orange', icon: UI.icon('M12 9v4m0 4h.01', 18), foot: 'Butuh aksi Owner' })}
        ${UI.statCard({ label: 'Selesai / Final', value: closed, tone: 'green', icon: UI.icon('M20 6 9 17l-5-5', 18), foot: 'Terselesaikan' })}
        ${UI.statCard({ label: 'Rata-rata Kepatuhan', value: skorAvg + '%', tone: 'blue', icon: UI.icon('M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3z', 18), foot: 'Target minimal 90%' })}
      </div>
      <div class="tabs">${['Semua', ...new Set(rows.map(r => r.jenisNama).filter(Boolean))].map(t =>
        `<button class="tab ${st.tab === t ? 'active' : ''}" data-tab="${esc(t)}">${esc(t)} <span class="count">${rows.filter(r => t === 'Semua' || r.jenisNama === t).length}</span></button>`).join('')}</div>
      ${searchFilterBar(`<select id="fStatus"><option value="">Semua Status</option><option value="pending" ${st.status === 'pending' ? 'selected' : ''}>Menunggu Review Owner</option><option value="approved" ${st.status === 'approved' ? 'selected' : ''}>Disetujui</option><option value="closed" ${st.status === 'closed' ? 'selected' : ''}>Selesai</option><option value="draft" ${st.status === 'draft' ? 'selected' : ''}>Draft</option></select>`)}
      ${table([
        { label: 'Kode', render: r => `<b class="mono">${esc(r.kode || r.id.slice(0, 8))}</b>` },
        { label: 'Waktu', render: r => fmtDateTime(r.tanggal || r.createdAt) },
        { label: 'Jenis', render: r => `<span class="pill pill-info pill-plain">${esc(r.jenisNama || '-')}</span>` },
        { label: 'Area', render: r => esc(r.area || '-') },
        { label: 'Auditor', render: r => esc(r.auditor || '-') },
        { label: 'Kepatuhan', render: r => `<div class="row"><span>${esc(r.skor || '—')}%</span><div class="progress" style="width:80px"><i style="width:${num(r.skor)}%"></i></div></div>` },
        { label: 'Temuan', render: r => { const t = parseJ(r.temuan); return t.length ? `<b style="color:var(--red-fg)">${t.length} Temuan</b>` : '<span class="pill pill-success">Nihil / 0 Temuan</span>'; } },
        { label: 'Status', render: r => UI.statusPill(r.status) }
      ], list, r => `
        <button class="icon-btn" data-inspview="${r.id}" title="Detail & History">${UI.icon('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z', 15)}</button>
        <button class="icon-btn" data-inspedit="${r.id}" title="Ubah">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
        ${r.status === 'pending' && Auth.isOwner() ? `<button class="icon-btn" data-inspok="${r.id}" title="Setujui">${UI.icon('M20 6 9 17l-5-5', 15)}</button>
        <button class="icon-btn danger" data-inspno="${r.id}" title="Tolak">${UI.icon('M18 6 6 18M6 6l12 12', 15)}</button>` : ''}
        ${Auth.isOwner() ? `<button class="icon-btn danger" data-inspdel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)}`;

      ctx.el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; draw(); });
      ctx.el.querySelector('#fStatus').onchange = e => { st.status = e.target.value; draw(); };
      const fs = ctx.el.querySelector('#fSearch'); fs.value = st.q;
      fs.oninput = e => { st.q = e.target.value.toLowerCase(); draw(); };
      ctx.el.querySelector('#inspNew').onclick = () => InspeksiForm.open();
      ctx.el.querySelector('#inspExport').onclick = () => ExportModal.open('Inspeksi');
      const jb = ctx.el.querySelector('#jenisBtn'); if (jb) jb.onclick = () => JenisMgr.open();
      ctx.el.querySelectorAll('[data-inspview]').forEach(b => b.onclick = () => InspeksiView.detail(b.dataset.inspview));
      ctx.el.querySelectorAll('[data-inspedit]').forEach(b => b.onclick = () => InspeksiForm.open(rows.find(x => x.id === b.dataset.inspedit)));
      ctx.el.querySelectorAll('[data-inspok]').forEach(b => b.onclick = () => approve('Inspeksi', b.dataset.inspok));
      ctx.el.querySelectorAll('[data-inspno]').forEach(b => b.onclick = () => rejectRow('Inspeksi', b.dataset.inspno));
      ctx.el.querySelectorAll('[data-inspdel]').forEach(b => b.onclick = () => removeRow('Inspeksi', b.dataset.inspdel, 'inspeksi'));
    }
    draw();
  }
};

const InspeksiForm = {
  async open(record) {
    const jenis = await loadSheet('Jenis_Inspeksi');
    let checklist = record ? parseJ(record.hasil) : [];
    let temuan = record ? parseJ(record.temuan) : [{ deskripsi: '', risiko: 'Sedang', tindakan: '', pic: '', due: '', status: 'menunggu' }];

    const m = UI.modal({
      wide: true, title: (record ? 'Ubah' : 'Formulir') + ' Inspeksi & Patroli K3L',
      body: `
      <div class="guide-note"><span><b>Panduan Pengisian:</b> Pilih Jenis Inspeksi untuk memuat checklist otomatis. Anda juga dapat menambah parameter checklist tambahan, opsi Area, maupun Shift secara langsung lewat tombol <b>+</b>.</span></div>
      <div class="card mb-1"><h3 class="mb-1">1. Informasi Umum</h3>
        <div class="form-grid">
          <div class="field"><span>Jenis Inspeksi <span class="req">*</span></span>
            <div class="opsi-wrap">
              <select name="jenisId">${[{ v: '', t: 'Pilih jenis inspeksi' }].concat(jenis.map(j => ({ v: j.id, t: j.nama }))).map(o => `<option value="${esc(o.v)}" ${(record && record.jenisId === o.v) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>
              ${Auth.isOwner() ? `<button type="button" class="btn-opsi" id="inspJenisMgr" title="Kelola Jenis Inspeksi">+</button>` : ''}
            </div>
          </div>
          ${field('tanggal', 'Tanggal & Waktu Audit', 'datetime-local', record ? record.tanggal : new Date().toISOString().slice(0, 16), '', true)}
          ${field('auditor', 'Auditor / Inspektur HSE', 'text', record ? record.auditor : Auth.user().nama, '', true)}
          ${field('supervisor', 'Supervisor Area', 'text', record ? record.supervisor : '', 'cth: Budi Santoso')}
          ${fieldOpsi('area', 'Area Operasional', 'AREA_KERJA', record ? record.area : '', ['Workshop Mesin B', 'Gudang Bahan B3', 'Tangki Reaktor C'], false)}
          ${fieldOpsi('kondisi', 'Kondisi / Shift', 'INSP_SHIFT', record ? record.kondisi : 'Shift 1 (Pagi)', ['Shift 1 (Pagi)', 'Shift 2 (Siang)', 'Shift 3 (Malam)'], false)}
        </div>
      </div>
      <div class="card mb-1"><div class="card-head"><div><h3>2. Evaluasi Checklist K3L</h3><span class="hint" id="skorHint">Pilih Sesuai/Tidak Sesuai untuk menghitung skor</span></div>
        <button type="button" class="btn btn-outline btn-sm" id="ckAdd">+ Tambah Parameter</button></div>
        <div id="ckRows"></div>
      </div>
      <div class="card mb-1"><div class="card-head"><h3>3. Temuan Kritis & Tindakan Korektif (CAPA)</h3>
        <button type="button" class="btn btn-outline btn-sm" id="tAdd">+ Tambah Temuan</button></div>
        <div id="tRows"></div>
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button>
        <button class="btn btn-outline" data-draft>Simpan Draft</button>
        <button class="btn btn-primary" data-y>Simpan & Kirim</button>`
    });

    bindOpsiManagers(m.root);
    const jmBtn = m.root.querySelector('#inspJenisMgr');
    if (jmBtn) jmBtn.onclick = () => JenisMgr.open();

    function paramsOf(jenisId) {
      const j = jenis.find(x => x.id === jenisId);
      return j ? parseJ(j.parameter) : [{ p: 'Area kerja bersih & rapi', risiko: 'medium' }, { p: 'APAR bertekanan & tidak terhalang', risiko: 'high' }, { p: 'APD lengkap dikenakan pekerja', risiko: 'high' }];
    }
    function renderChecklist() {
      const sel = m.root.querySelector('[name=jenisId]');
      if (!checklist.length) checklist = paramsOf(sel.value).map(p => ({ param: p.p, hasil: '', catatan: '' }));
      const box = m.root.querySelector('#ckRows');
      box.innerHTML = `<div class="table-wrap"><table class="data" style="min-width:540px"><thead><tr><th style="width:42%">Parameter Pemeriksaan</th><th style="width:20%">Evaluasi</th><th>Catatan Lapangan</th><th></th></tr></thead>
        <tbody>${checklist.map((c, i) => `<tr>
          <td><input class="input" data-c="param" data-i="${i}" value="${esc(c.param)}"></td>
          <td><select class="input" data-c="hasil" data-i="${i}"><option value="">Pilih</option><option ${c.hasil === 'Sesuai' ? 'selected' : ''}>Sesuai</option><option ${c.hasil === 'Tidak Sesuai' ? 'selected' : ''}>Tidak Sesuai</option><option ${c.hasil === 'N/A' ? 'selected' : ''}>N/A</option></select></td>
          <td><input class="input" data-c="catatan" data-i="${i}" value="${esc(c.catatan || '')}" placeholder="Catatan hasil…"></td>
          <td><button type="button" class="icon-btn danger" data-cdel="${i}">${UI.icon('M3 6h18', 14)}</button></td>
        </tr>`).join('')}</tbody></table></div>`;
      box.querySelectorAll('[data-c]').forEach(inp => inp.onchange = inp.oninput = () => { checklist[inp.dataset.i][inp.dataset.c] = inp.value; hitungSkor(); });
      box.querySelectorAll('[data-cdel]').forEach(b => b.onclick = () => { checklist.splice(Number(b.dataset.cdel), 1); renderChecklist(); });
      hitungSkor();
    }
    function hitungSkor() {
      const done = checklist.filter(c => c.hasil && c.hasil !== 'N/A');
      const sesuai = checklist.filter(c => c.hasil === 'Sesuai').length;
      const skor = done.length ? Math.round(sesuai / done.length * 100) : 0;
      m.root.querySelector('#skorHint').textContent = `Indeks Kepatuhan: ${skor}%`;
    }
    function renderTemuan() {
      const box = m.root.querySelector('#tRows');
      box.innerHTML = temuan.map((t, i) => `<div class="card mb-1" style="box-shadow:none">
        <div class="form-grid">
          <label class="field"><span>Deskripsi Temuan</span><textarea data-t="deskripsi" data-i="${i}" placeholder="cth: 2 APAR terhalang tumpukan kardus">${esc(t.deskripsi)}</textarea></label>
          <div class="field"><span>Tingkat Risiko</span>
            <select data-t="risiko" data-i="${i}">${['Rendah', 'Sedang', 'Tinggi'].map(x => `<option ${t.risiko === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
          <label class="field"><span>Tindakan Perbaikan (CAPA)</span><input type="text" data-t="tindakan" data-i="${i}" value="${esc(t.tindakan)}" placeholder="cth: Relokasi kardus"></label>
          <label class="field"><span>PIC Penanggung Jawab</span><input type="text" data-t="pic" data-i="${i}" value="${esc(t.pic)}"></label>
          <label class="field"><span>Batas Waktu</span><input type="date" data-t="due" data-i="${i}" value="${esc(t.due)}"></label>
          <div class="field"><span>Status CAPA</span>
            <select data-t="status" data-i="${i}"><option ${t.status === 'menunggu' ? 'selected' : ''}>menunggu</option><option ${t.status === 'proses' ? 'selected' : ''}>proses</option><option ${t.status === 'selesai' ? 'selected' : ''}>selesai</option></select></div>
        </div>
        <div class="row"><button type="button" class="btn btn-outline btn-sm danger-text" data-tdel="${i}">Hapus Temuan</button></div>
      </div>`).join('');
      box.querySelectorAll('[data-t]').forEach(inp => inp.oninput = inp.onchange = () => { temuan[inp.dataset.i][inp.dataset.t] = inp.value; });
      box.querySelectorAll('[data-tdel]').forEach(b => b.onclick = () => { temuan.splice(Number(b.dataset.tdel), 1); renderTemuan(); });
    }
    renderChecklist(); renderTemuan();
    m.root.querySelector('[name=jenisId]').onchange = e => { checklist = paramsOf(e.target.value).map(p => ({ param: p.p, hasil: '', catatan: '' })); renderChecklist(); };
    m.root.querySelector('#ckAdd').onclick = () => { checklist.push({ param: '', hasil: 'Sesuai', catatan: '' }); renderChecklist(); };
    m.root.querySelector('#tAdd').onclick = () => { temuan.push({ deskripsi: '', risiko: 'Sedang', tindakan: '', pic: '', due: '', status: 'menunggu' }); renderTemuan(); };
    m.root.querySelector('[data-x]').onclick = () => m.close();

    async function submit(asDraft, btnEl) {
      const f = m.root;
      const jenisRow = jenis.find(j => j.id === f.querySelector('[name=jenisId]').value);
      const done = checklist.filter(c => c.hasil && c.hasil !== 'N/A');
      const skor = done.length ? Math.round(checklist.filter(c => c.hasil === 'Sesuai').length / done.length * 100) : 100;
      const data = {
        id: record ? record.id : undefined,
        kode: record ? record.kode : 'INSP-2026-' + String(105 + (App.cache['Inspeksi'] || []).length).padStart(3, '0'),
        jenisId: f.querySelector('[name=jenisId]').value,
        jenisNama: jenisRow ? jenisRow.nama : (record ? record.jenisNama : 'Inspeksi Umum'),
        tanggal: f.querySelector('[name=tanggal]').value,
        auditor: f.querySelector('[name=auditor]').value.trim(),
        supervisor: f.querySelector('[name=supervisor]').value.trim(),
        area: f.querySelector('[name=area]').value,
        kondisi: f.querySelector('[name=kondisi]').value,
        hasil: JSON.stringify(checklist.filter(c => c.param)),
        skor: String(skor),
        temuan: JSON.stringify(temuan.filter(t => t.deskripsi)),
        status: asDraft ? 'draft' : undefined
      };
      const res = await saveRecord('Inspeksi', data, null, btnEl);
      if (res.success) { m.close(); Router.muatUlang(); }
    }
    m.root.querySelector('[data-y]').onclick = e => submit(false, e.target);
    m.root.querySelector('[data-draft]').onclick = e => submit(true, e.target);
  }
};

const InspeksiView = {
  async detail(id) {
    const rows = await loadSheet('Inspeksi');
    const r = rows.find(x => x.id === id); if (!r) return UI.toast('Data tidak ditemukan.', 'err');
    const hasil = parseJ(r.hasil), temuan = parseJ(r.temuan);
    const m = UI.modal({
      wide: true, title: `${r.kode || 'Inspeksi'} — ${r.jenisNama || 'Detail Inspeksi'}`,
      body: `
      <div class="kv mb-1">
        <div><div class="k">Waktu Pelaksanaan</div><div class="v">${fmtDateTime(r.tanggal)}</div></div>
        <div><div class="k">Status Alur</div><div class="v">${UI.statusPill(r.status)}</div></div>
        <div><div class="k">Auditor</div><div class="v">${esc(r.auditor || '-')}</div></div>
        <div><div class="k">Supervisor</div><div class="v">${esc(r.supervisor || '-')}</div></div>
        <div><div class="k">Area</div><div class="v">${esc(r.area || '-')}</div></div>
        <div><div class="k">Skor Kepatuhan</div><div class="v"><b>${esc(r.skor || '—')}%</b></div></div>
      </div>
      ${hasil.length ? `<div class="card mb-1"><h3 class="mb-1">Hasil Checklist</h3>
        <div class="table-wrap"><table class="data"><thead><tr><th>Parameter</th><th>Hasil</th><th>Catatan</th></tr></thead>
        <tbody>${hasil.map(c => `<tr><td>${esc(c.param)}</td><td>${UI.statusPill(c.hasil === 'Sesuai' ? 'approved' : c.hasil === 'Tidak Sesuai' ? 'rejected' : 'draft')}</td><td>${esc(c.catatan || '—')}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div class="card mb-1"><h3 class="mb-1">Temuan & CAPA (${temuan.length})</h3>
        ${temuan.map(t => `<div class="card mb-1" style="box-shadow:none;border-left:3px solid ${t.risiko === 'Tinggi' ? '#DC2626' : t.risiko === 'Sedang' ? '#F59E0B' : '#16A34A'}">
          <div class="row spread"><b>${esc(t.deskripsi)}</b><span class="risk-tag ${t.risiko === 'Tinggi' ? 'risk-high' : t.risiko === 'Sedang' ? 'risk-mid' : 'risk-low'}">${esc(t.risiko)}</span></div>
          <p class="small mt-1">Tindakan: ${esc(t.tindakan || '-')} · PIC: ${esc(t.pic || '-')} · Due: ${fmtDate(t.due)}</p>
          <span class="pill ${t.status === 'selesai' ? 'pill-success' : t.status === 'proses' ? 'pill-info' : 'pill-warning'}">${esc(t.status)}</span>
        </div>`).join('') || '<p class="muted small">Tidak ada temuan. Kondisi area sesuai standar.</p>'}
      </div>
      ${auditHistoryHTML(r)}`,
      footer: Auth.isOwner() && r.status === 'pending'
        ? `<button class="btn btn-outline" data-x>Tutup</button><button class="btn btn-outline" data-no>Kembalikan ke Staff</button><button class="btn btn-success" data-y>Setujui Temuan</button>`
        : `<button class="btn btn-outline" data-x>Tutup</button>`
    });
    m.root.querySelector('[data-x]').onclick = () => m.close();
    const y = m.root.querySelector('[data-y]'); if (y) y.onclick = async () => { await approve('Inspeksi', r.id); m.close(); };
    const no = m.root.querySelector('[data-no]'); if (no) no.onclick = () => { m.close(); rejectRow('Inspeksi', r.id); };
  }
};

const JenisMgr = {
  async open() {
    const rows = await loadSheet('Jenis_Inspeksi', true);
    const d = UI.drawer({
      title: 'Kelola Template & Jenis Inspeksi K3',
      body: `<div class="row mb-1"><button class="btn btn-primary btn-sm" id="jNew">+ Jenis Inspeksi Baru</button></div>
        <div id="jList">${rows.map(j => `<div class="card mb-1" style="padding:1rem">
          <div class="row spread"><b>${esc(j.nama)}</b><span class="mono small muted">${esc(j.kode)}</span></div>
          <div class="small muted mt-1">${esc(j.regulasi || '-')} · Pass minimal ${esc(j.minPass || 85)}% · ${parseJ(j.parameter).length} parameter</div>
          <div class="row mt-1"><button class="btn btn-outline btn-sm" data-jedit="${j.id}">Ubah</button>
          <button class="btn btn-outline btn-sm danger-text" data-jdel="${j.id}">Hapus</button></div>
        </div>`).join('') || UI.emptyState('Belum ada jenis inspeksi.')}</div>`,
      footer: `<button class="btn btn-outline" data-x>Tutup</button>`
    });
    d.root.querySelector('[data-x]').onclick = () => d.close();
    d.root.querySelector('#jNew').onclick = () => JenisMgr.form(d, null);
    d.root.querySelectorAll('[data-jedit]').forEach(b => b.onclick = () => JenisMgr.form(d, rows.find(x => x.id === b.dataset.jedit)));
    d.root.querySelectorAll('[data-jdel]').forEach(b => b.onclick = async () => {
      await removeRow('Jenis_Inspeksi', b.dataset.jdel, 'jenis inspeksi'); d.close(); JenisMgr.open();
    });
  },
  form(d, record) {
    let params = record ? parseJ(record.parameter) : [{ p: '', risiko: 'high' }];
    const overlay = document.createElement('div');
    overlay.className = 'card mb-1';
    overlay.innerHTML = `<h3 class="mb-1">${record ? 'Ubah' : 'Tambah'} Jenis Inspeksi</h3>
      <div class="form-grid">
        ${field('nama', 'Nama Jenis Inspeksi', 'text', record ? record.nama : '', '', true)}
        ${field('kode', 'Kode Modul (ID)', 'text', record ? record.kode : '', 'cth: CHK-APAR-01')}
        ${field('frekuensi', 'Frekuensi', 'select', record ? record.frekuensi : 'Harian (Shift 1 & 2)', [{ v: 'Harian (Shift 1 & 2)', t: 'Harian (Shift 1 & 2)' }, { v: 'Mingguan', t: 'Mingguan' }, { v: 'Bulanan', t: 'Bulanan' }])}
        ${field('regulasi', 'Dasar Regulasi / Standar', 'text', record ? record.regulasi : '')}
        ${field('minPass', 'Standar Minimum Pass (%)', 'number', record ? record.minPass : '85')}
      </div>
      <div class="card-head mt-1"><h3>Parameter Pemeriksaan</h3><button type="button" class="btn btn-outline btn-sm" id="jpAdd">+ Parameter</button></div>
      <div id="jpRows"></div>
      <div class="row mt-1"><button type="button" class="btn btn-primary btn-sm" id="jpSave">Simpan Template</button>
      <button type="button" class="btn btn-outline btn-sm" id="jpCancel">Batal</button></div>`;
    d.root.appendChild(overlay);
    function renderParams() {
      overlay.querySelector('#jpRows').innerHTML = params.map((p, i) => `<div class="row mb-1" style="gap:.6rem">
        <input class="input" data-p="p" data-i="${i}" value="${esc(p.p)}" placeholder="Poin pemeriksaan…" style="flex:1">
        <select class="input" data-p="risiko" data-i="${i}" style="width:150px">
          <option value="high" ${p.risiko === 'high' ? 'selected' : ''}>High Risk</option>
          <option value="medium" ${p.risiko === 'medium' ? 'selected' : ''}>Medium Risk</option>
          <option value="low" ${p.risiko === 'low' ? 'selected' : ''}>Low Risk</option>
        </select>
        <button type="button" class="icon-btn danger" data-pdel="${i}">${UI.icon('M3 6h18', 14)}</button></div>`).join('');
      overlay.querySelectorAll('[data-p]').forEach(inp => inp.oninput = inp.onchange = () => params[inp.dataset.i][inp.dataset.p] = inp.value);
      overlay.querySelectorAll('[data-pdel]').forEach(b => b.onclick = () => { params.splice(Number(b.dataset.pdel), 1); renderParams(); });
    }
    renderParams();
    overlay.querySelector('#jpAdd').onclick = () => { params.push({ p: '', risiko: 'high' }); renderParams(); };
    overlay.querySelector('#jpCancel').onclick = () => overlay.remove();
    overlay.querySelector('#jpSave').onclick = async () => {
      const f = overlay, btn = f.querySelector('#jpSave');
      const data = {
        id: record ? record.id : undefined,
        nama: f.querySelector('[name=nama]').value.trim(),
        kode: f.querySelector('[name=kode]').value.trim(),
        frekuensi: f.querySelector('[name=frekuensi]').value,
        regulasi: f.querySelector('[name=regulasi]').value.trim(),
        minPass: f.querySelector('[name=minPass]').value,
        roleBoleh: 'staff,safety_officer,supervisor',
        parameter: JSON.stringify(params.filter(p => p.p))
      };
      if (!data.nama) return UI.toast('Nama jenis inspeksi wajib diisi.', 'err');
      btn.disabled = true; btn.textContent = 'Menyimpan…';
      try {
        await T('jenisUpsert', { data }, { sesudah: [['list', { sheet: 'Jenis_Inspeksi' }], ['auth.boot', {}]] });
        UI.toast('Template inspeksi tersimpan.', 'ok');
        d.close(); JenisMgr.open();
      } catch (err) {
        btn.disabled = false; btn.textContent = 'Simpan Template';
        UI.toast(err.message, 'err');
      }
    };
  }
};

/* ================= MODUL: INSIDEN & ACCIDENT ================= */
Halaman.insiden = {
  muat: () => [['list', { sheet: 'Insiden_Accident' }]],
  async render(ctx) {
    const rows = await loadSheet('Insiden_Accident');
    if (ctx.basi()) return;
    const st = App.HST.insiden = App.HST.insiden || { tab: 'Semua', q: '', severity: '', status: '' };
    const katOpts = opsiList('INC_KATEGORI', Object.keys(CONFIG.INSIDEN_KATEGORI).map(k => ({ v: k, t: CONFIG.INSIDEN_KATEGORI[k].label })));
    const catCount = k => rows.filter(r => k === 'Semua' || r.kategori === k).length;

    function draw() {
      const list = rows.filter(r => (st.tab === 'Semua' || r.kategori === st.tab)
        && (!st.severity || r.severity === st.severity)
        && (!st.status || r.status === st.status)
        && (!st.q || (r.nomor + ' ' + (r.lokasi || '') + ' ' + (r.pelapor || '') + ' ' + (r.kronologi || '')).toLowerCase().includes(st.q)));

      const catCards = katOpts.slice(0, 8).map(k => UI.statCard({
        label: k.t, value: catCount(k.v),
        tone: /lti|accident|unsafe_condition/.test(k.v) ? 'red' : /near/.test(k.v) ? 'orange' : 'blue',
        icon: UI.icon('M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 16)
      })).join('');

      ctx.el.innerHTML = pageHead({
        title: 'Manajemen Insiden, Kecelakaan & Bahaya K3',
        sub: 'Pencatatan insiden kerja, analisis 5-Why, tindakan CAPA, dan ekspor berita acara pertanggal.',
        actions: `<button class="btn btn-outline" id="incExport">Ekspor Excel / PDF</button>
          <button class="btn btn-urgent" id="incNew">${UI.icon('M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 16)} Lapor Insiden Baru</button>`
      }) + `<div class="grid grid-cols-4 mb-1">${catCards}</div>
        <div class="tabs">${['Semua'].concat(katOpts.map(k => k.v)).map(k => {
          const lb = k === 'Semua' ? 'Semua Laporan' : ((katOpts.find(x => x.v === k) || {}).t || k);
          return `<button class="tab ${st.tab === k ? 'active' : ''}" data-tab="${esc(k)}">${esc(lb)} <span class="count">${catCount(k)}</span></button>`;
        }).join('')}</div>
        ${searchFilterBar(`
          <select id="fSeverity"><option value="">Semua Tingkat Bahaya</option>${opsiList('INC_SEVERITY', [{ v: 'Rendah', t: 'Rendah' }, { v: 'Sedang', t: 'Sedang' }, { v: 'Tinggi', t: 'Tinggi' }]).map(o => `<option value="${esc(o.v)}" ${st.severity === o.v ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>
          <select id="fStatus"><option value="">Status Persetujuan</option><option value="approved" ${st.status === 'approved' ? 'selected' : ''}>Disetujui</option><option value="pending" ${st.status === 'pending' ? 'selected' : ''}>Menunggu Owner</option><option value="rejected" ${st.status === 'rejected' ? 'selected' : ''}>Ditolak</option></select>`)}
        ${table([
          { label: 'No. Laporan', render: r => `<b class="mono">${esc(r.nomor || r.id.slice(0, 8))}</b><div class="small muted">${fmtDateTime(r.tanggal)}</div>` },
          { label: 'Kategori', render: r => `<span class="pill ${(CONFIG.INSIDEN_KATEGORI[r.kategori] || {}).cls || 'pill-info'}">${esc((CONFIG.INSIDEN_KATEGORI[r.kategori] || {}).label || r.kategori)}</span>` },
          { label: 'Lokasi / Unit', render: r => esc(r.lokasi || '-') },
          { label: 'Pelapor / PIC', render: r => esc(r.pelapor || '-') },
          { label: 'Kronologi Singkat', render: r => `<div style="max-width:340px">${esc((r.kronologi || '').slice(0, 90))}${(r.kronologi || '').length > 90 ? '…' : ''}</div>` },
          { label: 'Status', render: r => UI.statusPill(r.status) }
        ], list, r => `
          <button class="icon-btn" data-incview="${r.id}" title="Detail RCA & History">${UI.icon('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z', 15)}</button>
          <button class="icon-btn" data-incedit="${r.id}" title="Ubah">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
          ${r.status === 'pending' && Auth.isOwner() ? `<button class="icon-btn" data-incok="${r.id}" title="Setujui">${UI.icon('M20 6 9 17l-5-5', 15)}</button>
          <button class="icon-btn danger" data-incno="${r.id}" title="Tolak">${UI.icon('M18 6 6 18M6 6l12 12', 15)}</button>` : ''}
          ${Auth.isOwner() ? `<button class="icon-btn danger" data-incdel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)}`;

      ctx.el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; draw(); });
      ctx.el.querySelector('#fSeverity').onchange = e => { st.severity = e.target.value; draw(); };
      ctx.el.querySelector('#fStatus').onchange = e => { st.status = e.target.value; draw(); };
      const fs = ctx.el.querySelector('#fSearch'); fs.value = st.q;
      fs.oninput = e => { st.q = e.target.value.toLowerCase(); draw(); };
      ctx.el.querySelector('#incNew').onclick = () => IncidentForm.open();
      ctx.el.querySelector('#incExport').onclick = () => ExportModal.open('Insiden_Accident');
      ctx.el.querySelectorAll('[data-incview]').forEach(b => b.onclick = () => InsidenDetail.detail(b.dataset.incview));
      ctx.el.querySelectorAll('[data-incedit]').forEach(b => b.onclick = () => IncidentForm.open(rows.find(x => x.id === b.dataset.incedit)));
      ctx.el.querySelectorAll('[data-incok]').forEach(b => b.onclick = () => approve('Insiden_Accident', b.dataset.incok));
      ctx.el.querySelectorAll('[data-incno]').forEach(b => b.onclick = () => rejectRow('Insiden_Accident', b.dataset.incno));
      ctx.el.querySelectorAll('[data-incdel]').forEach(b => b.onclick = () => removeRow('Insiden_Accident', b.dataset.incdel, 'laporan insiden'));
    }
    draw();
  }
};

const IncidentForm = {
  open(record) {
    const list = App.cache['Insiden_Accident'] || [];
    let why = record ? parseJ(record.rootWhy) : ['', '', '', '', ''];
    while (why.length < 5) why.push('');
    let capa = record ? parseJ(record.capa) : [{ jenis: 'korrektif', tindakan: '', pic: '', target: '', status: 'proses' }];

    const m = UI.modal({
      wide: true, title: (record ? 'Ubah' : 'Pelaporan') + ' Insiden & Investigasi K3',
      body: `
      <div class="guide-note"><span><b>Panduan Pengisian:</b> Catat kronologi secara singkat & jelas, lalu uraikan penyebabnya di 5-Why serta tindakan perbaikan (CAPA). <i>Contoh: "Percikan api las mengenai majun" → Root Cause: "Fire blanket tidak dipasang" → CAPA: "Pasang fire blanket & bin B3".</i></span></div>
      <div class="card mb-1"><h3 class="mb-1">1. Informasi & Klasifikasi Insiden</h3>
        <div class="form-grid">
          ${field('nomor', 'No. Laporan Otomatis', 'text', record ? record.nomor : 'INC-2026-' + String(22 + list.length).padStart(3, '0'))}
          ${fieldOpsi('kategori', 'Kategori Kejadian', 'INC_KATEGORI', record ? record.kategori : 'near_miss', Object.keys(CONFIG.INSIDEN_KATEGORI).map(k => ({ v: k, t: CONFIG.INSIDEN_KATEGORI[k].label })), true)}
          ${fieldOpsi('severity', 'Tingkat Dampak / Bahaya', 'INC_SEVERITY', record ? record.severity : 'Sedang', [{ v: 'Rendah', t: 'Rendah (Low)' }, { v: 'Sedang', t: 'Sedang (Medium)' }, { v: 'Tinggi', t: 'Tinggi / High Risk' }], true)}
          ${field('tanggal', 'Tanggal & Waktu Kejadian', 'datetime-local', record ? record.tanggal : new Date().toISOString().slice(0, 16), '', true)}
          ${fieldOpsi('lokasi', 'Lokasi Fisik Kejadian', 'AREA_KERJA', record ? record.lokasi : '', ['Workshop Mesin B', 'Gudang Bahan B3', 'Tangki Reaktor C'], true)}
          ${field('pelapor', 'Pelapor / PIC', 'text', record ? record.pelapor : Auth.user().nama, '', true)}
          ${field('terlibat', 'Pihak Terlibat (pisahkan koma)', 'text', record ? parseJ(record.terlibat).join(', ') : '', 'cth: Hendra Pratama, Budi Santoso')}
          <div class="full"><label class="field"><span>Kronologi & Rincian Kejadian <span class="req">*</span></span>
            <textarea name="kronologi" placeholder="Jelaskan urutan kejadian, lokasi, korban, dan tindakan awal yang dilakukan…">${esc(record ? record.kronologi : '')}</textarea></label></div>
        </div>
      </div>
      <div class="card mb-1"><h3 class="mb-1">2. Analisis Akar Masalah (Metode 5-Why)</h3>
        <div id="whyRows">${why.map((w, i) => `<label class="field"><span>Why Tingkat ${i + 1}</span>
          <input class="input" data-w="${i}" value="${esc(w)}" placeholder="Pertanyaan/jawaban tingkat ${i + 1}…"></label>`).join('')}
          <label class="field"><span><b>ROOT CAUSE UTAMA (Akar Masalah)</b></span>
          <textarea name="rootCause" placeholder="Rumuskan akar masalah sistemik di sini…">${esc(record ? (record.rootCause || '') : '')}</textarea></label>
        </div>
      </div>
      <div class="card mb-1"><div class="card-head"><h3>3. Rencana Tindakan Korektif & Preventif (CAPA)</h3>
        <button type="button" class="btn btn-outline btn-sm" id="capaAdd">+ Tambah Baris Tindakan</button></div>
        <div id="capaRows"></div>
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button>
        <button class="btn btn-primary" data-y>Simpan & Kirim Laporan</button>`
    });

    bindOpsiManagers(m.root);

    function renderCapa() {
      m.root.querySelector('#capaRows').innerHTML = capa.map((c, i) => `<div class="card mb-1" style="box-shadow:none">
        <div class="form-grid">
          <div class="field"><span>Jenis Tindakan</span>
            <select data-c="jenis" data-i="${i}"><option value="korrektif" ${c.jenis === 'korrektif' ? 'selected' : ''}>Korektif (Langsung)</option><option value="preventif" ${c.jenis === 'preventif' ? 'selected' : ''}>Preventif (Pencegahan)</option></select></div>
          <div class="field"><span>PIC Penanggung Jawab</span><input class="input" data-c="pic" data-i="${i}" value="${esc(c.pic)}"></div>
          <div class="full field"><span>Tindakan / Rekomendasi</span><textarea data-c="tindakan" data-i="${i}">${esc(c.tindakan)}</textarea></div>
          <div class="field"><span>Target Selesai</span><input type="date" class="input" data-c="target" data-i="${i}" value="${esc(c.target)}"></div>
          <div class="field"><span>Status</span>
            <select data-c="status" data-i="${i}"><option value="proses" ${c.status === 'proses' ? 'selected' : ''}>Dalam Proses</option><option value="selesai" ${c.status === 'selesai' ? 'selected' : ''}>Selesai</option><option value="belum" ${c.status === 'belum' ? 'selected' : ''}>Belum Dimulai</option></select></div>
        </div>
        <div class="row"><button type="button" class="btn btn-outline btn-sm danger-text" data-cdel="${i}">Hapus Baris</button></div></div>`).join('');
      m.root.querySelectorAll('[data-c]').forEach(inp => inp.oninput = inp.onchange = () => { capa[inp.dataset.i][inp.dataset.c] = inp.value; });
      m.root.querySelectorAll('[data-cdel]').forEach(b => b.onclick = () => { capa.splice(Number(b.dataset.cdel), 1); renderCapa(); });
    }
    renderCapa();
    m.root.querySelector('#capaAdd').onclick = () => { capa.push({ jenis: 'preventif', tindakan: '', pic: '', target: '', status: 'belum' }); renderCapa(); };
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = async () => {
      const f = m.root, btn = f.querySelector('[data-y]');
      why = [...f.querySelectorAll('[data-w]')].map(i => i.value.trim());
      const data = {
        id: record ? record.id : undefined,
        nomor: f.querySelector('[name=nomor]').value.trim(),
        kategori: f.querySelector('[name=kategori]').value,
        severity: f.querySelector('[name=severity]').value,
        tanggal: f.querySelector('[name=tanggal]').value,
        lokasi: f.querySelector('[name=lokasi]').value,
        pelapor: f.querySelector('[name=pelapor]').value.trim(),
        terlibat: JSON.stringify(f.querySelector('[name=terlibat]').value.split(',').map(s => s.trim()).filter(Boolean)),
        kronologi: f.querySelector('[name=kronologi]').value.trim(),
        rootWhy: JSON.stringify(why),
        rootCause: f.querySelector('[name=rootCause]').value.trim(),
        capa: JSON.stringify(capa.filter(c => c.tindakan))
      };
      if (!data.kronologi) return UI.toast('Kronologi kejadian wajib diisi.', 'err');
      const res = await saveRecord('Insiden_Accident', data, null, btn);
      if (res.success) { m.close(); Router.muatUlang(); }
    };
  }
};

const InsidenDetail = {
  async detail(id) {
    const rows = await loadSheet('Insiden_Accident');
    const r = rows.find(x => x.id === id); if (!r) return UI.toast('Data tidak ditemukan.', 'err');
    const why = parseJ(r.rootWhy), capa = parseJ(r.capa), terlibat = parseJ(r.terlibat);
    const m = UI.modal({
      wide: true, title: `${r.nomor} — Investigasi Insiden & Rencana CAPA`,
      body: `
      <div class="kv mb-1">
        <div><div class="k">Waktu Kejadian</div><div class="v">${fmtDateTime(r.tanggal)}</div></div>
        <div><div class="k">Kategori</div><div class="v">${UI.statusPill(r.kategori, CONFIG.INSIDEN_KATEGORI)}</div></div>
        <div><div class="k">Lokasi</div><div class="v">${esc(r.lokasi || '-')}</div></div>
        <div><div class="k">Pelapor</div><div class="v">${esc(r.pelapor || '-')}</div></div>
      </div>
      ${terlibat.length ? `<div class="card mb-1"><h3 class="mb-1">Pihak Terlibat</h3><div class="row">${terlibat.map(t => `<span class="pill pill-info">${esc(t)}</span>`).join('')}</div></div>` : ''}
      <div class="card mb-1"><h3 class="mb-1">Kronologi Kejadian</h3><p style="color:var(--text-2)">${esc(r.kronologi || '-')}</p></div>
      ${why.some(Boolean) || r.rootCause ? `<div class="card mb-1"><h3 class="mb-1">Analisis 5-Why</h3>
        <ul class="timeline">${why.map((w, i) => w ? `<li><div class="t-time">Why ${i + 1}</div><div class="t-body">${esc(w)}</div></li>` : '').join('')}</ul>
        ${r.rootCause ? `<div class="card mt-1" style="background:var(--yellow-bg)"><b style="color:var(--yellow-fg)">Akar Masalah:</b> ${esc(r.rootCause)}</div>` : ''}
      </div>` : ''}
      <div class="card mb-1"><h3 class="mb-1">CAPA Tracker (${capa.length} tindakan)</h3>
        ${capa.map(c => `<div class="card mb-1" style="box-shadow:none">
          <div class="row spread"><span class="pill ${c.jenis === 'korrektif' ? 'pill-info' : 'pill-success'}">${c.jenis === 'korrektif' ? 'Korektif' : 'Preventif'}</span>
          <span class="pill ${c.status === 'selesai' ? 'pill-success' : c.status === 'proses' ? 'pill-info' : 'pill-warning'}">${esc(c.status)}</span></div>
          <p class="mt-1">${esc(c.tindakan)}</p>
          <div class="small muted">PIC: ${esc(c.pic || '-')} · Target: ${fmtDate(c.target)}</div>
        </div>`).join('') || '<p class="muted small">Belum ada tindakan CAPA.</p>'}
      </div>
      ${auditHistoryHTML(r)}`,
      footer: `<button class="btn btn-outline" data-pdf>Cetak Berita Acara PDF</button>
        <button class="btn btn-outline" data-x>Tutup</button>
        ${Auth.isOwner() && r.status === 'pending' ? `<button class="btn btn-success" data-y>Setujui Investigasi</button>
        <button class="btn btn-outline" data-no>Tolak & Kembalikan</button>` : ''}`
    });
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-pdf]').onclick = () => window.print();
    const y = m.root.querySelector('[data-y]'); if (y) y.onclick = async () => { await approve('Insiden_Accident', r.id); m.close(); };
    const no = m.root.querySelector('[data-no]'); if (no) no.onclick = () => { m.close(); rejectRow('Insiden_Accident', r.id); };
  }
};

/* ================= MODUL: APD MANAGEMENT ================= */
Halaman.apd = {
  muat: () => [['list', { sheet: 'APD_Distribusi' }], ['list', { sheet: 'APD_Master' }], ['list', { sheet: 'Pekerja_Kontraktor' }]],
  async render(ctx) {
    const [dist, master] = await Promise.all([loadSheet('APD_Distribusi'), loadSheet('APD_Master'), loadSheet('Pekerja_Kontraktor')]);
    if (ctx.basi()) return;
    App.apdMaster = master;
    const st = App.HST.apd = App.HST.apd || { tab: 'dist', q: '', kondisi: '' };

    function draw() {
      const list = dist.filter(r => (!st.kondisi || r.kondisi === st.kondisi)
        && (!st.q || (r.pekerjaNama + ' ' + r.apdNama + ' ' + (r.serial || '')).toLowerCase().includes(st.q)));
      const expiredSoon = dist.filter(r => { const h = hariSisa(r.tglExpiry); return h != null && h <= 30; }).length;
      const rusak = dist.filter(r => r.kondisi === 'retak_rusak').length;
      const baik = dist.filter(r => r.kondisi === 'baik' || r.kondisi === 'mendekati_expired').length;
      const patuh = dist.length ? Math.round(baik / dist.length * 100) : 0;

      const matrixJobs = [
        { job: 'Pengelasan (Hot Work / Welder)', items: [1, 1, 1, 1, 1, 1, 1] },
        { job: 'Bekerja di Ketinggian (>1.8m)', items: [1, 1, 0, 1, 1, 0, 1] },
        { job: 'Ruang Terbatas (Confined Space)', items: [1, 1, 1, 1, 1, 1, 1] },
        { job: 'Petugas Penanganan B3 / Kimia', items: [1, 1, 0, 1, 1, 1, 0] },
        { job: 'Teknik Listrik Gardu & Panel', items: [1, 1, 1, 0, 1, 0, 1] }
      ];
      const matrixCols = ['Helm', 'Sepatu', 'Kacamata', 'Harness', 'Sarung', 'Respirator', 'Earplug'];

      ctx.el.innerHTML = pageHead({
        title: 'Manajemen Alat Pelindung Diri (APD)',
        sub: 'Pengawasan stok master APD, riwayat distribusi per pekerja, masa berlaku, dan kesiapan fisik lapangan.',
        actions: `<button class="btn btn-outline" id="apdExport">Ekspor Excel/PDF</button>
          <button class="btn btn-outline" id="apdMasterNew">+ Tambah Master APD</button>
          <button class="btn btn-primary" id="apdDistNew">Distribusikan APD Baru</button>`
      }) + `<div class="grid grid-cols-4 mb-1">
        ${UI.statCard({ label: 'Total APD Terdistribusi', value: dist.length, small: 'Unit', tone: 'indigo', icon: UI.icon('M12 2 4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3z', 18) })}
        ${UI.statCard({ label: 'Masa Pakai Habis / Rusak', value: rusak, small: 'Unit', tone: 'red', icon: UI.icon('M12 9v4m0 4h.01', 18), foot: 'Perlu ganti segera' })}
        ${UI.statCard({ label: 'Master Jenis APD', value: master.length, small: 'Jenis', tone: 'green', icon: UI.icon('M20 7h-9M14 17H5', 18), foot: 'Bisa ditambah/hapus' })}
        ${UI.statCard({ label: 'Kepatuhan APD Lapangan', value: patuh + '%', tone: 'blue', icon: UI.icon('M9 12l2 2 4-4', 18), foot: 'Target ≥ 95%' })}
      </div>
      ${expiredSoon ? `<div class="card mb-1" style="border-color:#FED7AA;background:var(--yellow-bg)"><b style="color:var(--yellow-fg)">Peringatan Kritis:</b> ${expiredSoon} unit APD mendekati masa kedaluwarsa (&lt;30 hari) atau melewati masa pakai.</div>` : ''}
      <div class="tabs">
        <button class="tab ${st.tab === 'dist' ? 'active' : ''}" data-tab="dist">Distribusi Pekerja <span class="count">${dist.length}</span></button>
        <button class="tab ${st.tab === 'master' ? 'active' : ''}" data-tab="master">Master Jenis APD <span class="count">${master.length}</span></button>
      </div>
      ${st.tab === 'dist' ? searchFilterBar(`<select id="fKondisi"><option value="">Semua Kondisi</option>${opsiList('APD_KONDISI', [{ v: 'baik', t: 'Baik / Layak' }, { v: 'mendekati_expired', t: 'Mendekati Expired' }, { v: 'retak_rusak', t: 'Rusak / Retak' }]).map(o => `<option value="${esc(o.v)}" ${st.kondisi === o.v ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`) +
        table([
          { label: 'Pekerja', render: r => `<b>${esc(r.pekerjaNama || '-')}</b>` },
          { label: 'Jenis APD & Serial', render: r => `<b>${esc(r.apdNama || '-')}</b><div class="small muted">${esc(r.serial || '-')}</div>` },
          { label: 'Tgl Distribusi', render: r => fmtDate(r.tglTerima) },
          { label: 'Sisa Masa Pakai', render: r => { const h = hariSisa(r.tglExpiry); const pct = h == null ? 0 : Math.max(0, Math.min(100, Math.round(h / 365 * 100))); return `<div class="row"><span class="small">${h == null ? '—' : expLabel(h, 'Hari')}</span><div class="progress ${h != null && h <= 30 ? 'r' : 'g'}" style="width:90px"><i style="width:${pct}%"></i></div></div><div class="small muted">Exp: ${fmtDate(r.tglExpiry)}</div>`; } },
          { label: 'Kondisi', render: r => UI.statusPill(r.kondisi) }
        ], list, r => `
          <button class="icon-btn" data-apdedit="${r.id}" title="Ubah Kondisi">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
          ${Auth.isOwner() ? `<button class="icon-btn danger" data-apddel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)
      : table([
          { label: 'Nama APD', render: r => `<b>${esc(r.nama)}</b>` },
          { label: 'Kategori', render: r => esc(r.kategori || '-') },
          { label: 'Standar', render: r => esc(r.standar || '-') },
          { label: 'Masa Baku', render: r => `${esc(r.masaBakuHari || '-')} hari` },
          { label: 'Cocok Untuk', render: r => parseJ(r.cocokUntuk).map(c => `<span class="pill pill-info pill-plain">${esc(c)}</span>`).join(' ') }
        ], master, r => `
          <button class="icon-btn" data-apmedit="${r.id}" title="Ubah">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
          ${Auth.isOwner() ? `<button class="icon-btn danger" data-apmdel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)}
      <div class="card mt-2"><div class="card-head"><h3>Matriks Kebutuhan APD Wajib (HIRADC & SOP K3)</h3></div>
        <div class="table-wrap"><table class="data"><thead><tr><th>Pekerjaan / Risiko</th>${matrixCols.map(c => `<th>${c}</th>`).join('')}</tr></thead>
        <tbody>${matrixJobs.map(j => `<tr><td><b>${j.job}</b></td>${j.items.map(v => `<td style="text-align:center">${v ? '<span style="color:var(--green-fg)">✓</span>' : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;

      ctx.el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; draw(); });
      const fs = ctx.el.querySelector('#fSearch'); if (fs) { fs.value = st.q; fs.oninput = e => { st.q = e.target.value.toLowerCase(); draw(); }; }
      const fk = ctx.el.querySelector('#fKondisi'); if (fk) fk.onchange = e => { st.kondisi = e.target.value; draw(); };
      ctx.el.querySelector('#apdExport').onclick = () => ExportModal.open('APD_Distribusi');
      ctx.el.querySelector('#apdDistNew').onclick = () => ApdForm.distribusi(master);
      ctx.el.querySelector('#apdMasterNew').onclick = () => ApdForm.master();
      ctx.el.querySelectorAll('[data-apdedit]').forEach(b => b.onclick = () => ApdForm.distribusi(master, dist.find(x => x.id === b.dataset.apdedit)));
      ctx.el.querySelectorAll('[data-apmedit]').forEach(b => b.onclick = () => ApdForm.master(master.find(x => x.id === b.dataset.apmedit)));
      ctx.el.querySelectorAll('[data-apmdel]').forEach(b => b.onclick = () => removeRow('APD_Master', b.dataset.apmdel, 'master APD'));
      ctx.el.querySelectorAll('[data-apddel]').forEach(b => b.onclick = () => removeRow('APD_Distribusi', b.dataset.apddel, 'data distribusi APD'));
    }
    draw();
  }
};

const ApdForm = {
  async distribusi(master, record) {
    const pekerja = await loadSheet('Pekerja_Kontraktor');
    const apdList = master && master.length ? master : await loadSheet('APD_Master');
    const todayIso = new Date().toISOString().slice(0, 10);

    const m = UI.modal({
      title: record ? 'Ubah Distribusi APD' : 'Distribusikan APD ke Pekerja',
      body: `<div class="guide-note"><span><b>Panduan Pengisian:</b> Pilih nama pekerja dan jenis APD. Tanggal kedaluwarsa otomatis dihitung berdasarkan masa baku APD (tetap bisa disesuaikan manual).</span></div>
      <div class="form-grid">
        <label class="field"><span>Pekerja <span class="req">*</span></span>
          <select name="pekerjaId">${pekerja.map(p => `<option value="${esc(p.id)}" data-name="${esc(p.nama)}" ${record && record.pekerjaId === p.id ? 'selected' : ''}>${esc(p.nama)} — ${esc(p.jabatan || p.jenis)}</option>`).join('')}</select></label>
        <label class="field"><span>Jenis APD <span class="req">*</span></span>
          <select name="apdId">${apdList.map(a => `<option value="${esc(a.id)}" data-name="${esc(a.nama)}" data-hari="${a.masaBakuHari || 365}" ${record && record.apdId === a.id ? 'selected' : ''}>${esc(a.nama)} (${esc(a.standar || '')})</option>`).join('')}</select></label>
        ${field('serial', 'Nomor Serial / Tag', 'text', record ? record.serial : '', 'cth: 3M-HAR-092')}
        ${field('tglTerima', 'Tanggal Terima', 'date', record ? record.tglTerima : todayIso, '', true)}
        ${field('tglExpiry', 'Jadwal Ganti / Expiry', 'date', record ? record.tglExpiry : '', '')}
        ${fieldOpsi('kondisi', 'Kondisi APD', 'APD_KONDISI', record ? record.kondisi : 'baik', [{ v: 'baik', t: 'Baik / Layak' }, { v: 'mendekati_expired', t: 'Mendekati Expired' }, { v: 'retak_rusak', t: 'Retak / Rusak' }])}
        ${field('pic', 'PIC Pemberi', 'text', record ? record.pic : Auth.user().nama)}
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button><button class="btn btn-primary" data-y>Simpan Distribusi</button>`
    });

    bindOpsiManagers(m.root);
    function syncExpiry() {
      if (record && record.tglExpiry) return;
      const optA = m.root.querySelector('[name=apdId] option:checked');
      const terima = m.root.querySelector('[name=tglTerima]').value;
      const hari = Number(optA && optA.dataset.hari) || 365;
      if (terima) {
        const dt = new Date(terima);
        dt.setDate(dt.getDate() + hari);
        m.root.querySelector('[name=tglExpiry]').value = dt.toISOString().slice(0, 10);
      }
    }
    syncExpiry();
    m.root.querySelector('[name=apdId]').onchange = syncExpiry;
    m.root.querySelector('[name=tglTerima]').onchange = syncExpiry;
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = async () => {
      const f = m.root, btn = f.querySelector('[data-y]');
      const optP = f.querySelector('[name=pekerjaId] option:checked');
      const optA = f.querySelector('[name=apdId] option:checked');
      if (!optP || !optA) return UI.toast('Pastikan data Pekerja dan Master APD tersedia.', 'err');
      const data = {
        id: record ? record.id : undefined,
        pekerjaId: f.querySelector('[name=pekerjaId]').value,
        pekerjaNama: optP.dataset.name,
        apdId: f.querySelector('[name=apdId]').value,
        apdNama: optA.dataset.name,
        serial: f.querySelector('[name=serial]').value.trim(),
        tglTerima: f.querySelector('[name=tglTerima]').value,
        tglExpiry: f.querySelector('[name=tglExpiry]').value,
        kondisi: f.querySelector('[name=kondisi]').value,
        pic: f.querySelector('[name=pic]').value.trim()
      };
      const res = await saveRecord('APD_Distribusi', data, null, btn);
      if (res.success) { m.close(); Router.muatUlang(); }
    };
  },
  master(record) {
    const m = UI.modal({
      title: record ? 'Ubah Master APD' : 'Tambah Master Jenis APD',
      body: `<div class="guide-note"><span><b>Panduan Pengisian:</b> Tambahkan jenis APD beserta masa baku pemakaian (hari) agar sistem dapat menghitung jadwal penggantian otomatis.</span></div>
      <div class="form-grid">
        ${field('nama', 'Nama Jenis APD', 'text', record ? record.nama : '', 'cth: Helm Safety MSA V-Gard', true)}
        ${fieldOpsi('kategori', 'Kategori', 'APD_KATEGORI', record ? record.kategori : 'Pelindung Kepala', ['Pelindung Kepala', 'Pelindung Kaki', 'Pelindung Diri Ketinggian', 'Pelindung Pernapasan', 'Pelindung Tangan', 'Pelindung Pendengaran'])}
        ${field('standar', 'Standar / SNI / ANSI', 'text', record ? record.standar : '', 'cth: SNI 2881:2019')}
        ${field('masaBakuHari', 'Masa Baku (hari)', 'number', record ? record.masaBakuHari : '365')}
        <div class="full"><label class="field"><span>Cocok Untuk Pekerjaan (pisahkan koma)</span>
          <input class="input" name="cocokUntuk" value="${esc(record ? parseJ(record.cocokUntuk).join(', ') : '')}" placeholder="Pengelasan, Ketinggian, Ruang Terbatas"></label></div>
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button><button class="btn btn-primary" data-y>Simpan Master</button>`
    });
    bindOpsiManagers(m.root);
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = async () => {
      const f = m.root, btn = f.querySelector('[data-y]');
      const data = {
        id: record ? record.id : undefined,
        nama: f.querySelector('[name=nama]').value.trim(),
        kategori: f.querySelector('[name=kategori]').value,
        standar: f.querySelector('[name=standar]').value.trim(),
        masaBakuHari: f.querySelector('[name=masaBakuHari]').value,
        cocokUntuk: JSON.stringify(f.querySelector('[name=cocokUntuk]').value.split(',').map(s => s.trim()).filter(Boolean))
      };
      if (!data.nama) return UI.toast('Nama APD wajib diisi.', 'err');
      btn.disabled = true; btn.textContent = 'Menyimpan…';
      try {
        await T('apdMasterUpsert', { data }, { sesudah: [['list', { sheet: 'APD_Master' }], ['auth.boot', {}]] });
        UI.toast('Master APD tersimpan.', 'ok');
        m.close(); Router.muatUlang();
      } catch (err) {
        btn.disabled = false; btn.textContent = 'Simpan Master';
        UI.toast(err.message, 'err');
      }
    };
  }
};

/* ================= MODUL: TRAINING & SERTIFIKASI ================= */
Halaman.training = {
  muat: () => [['list', { sheet: 'Training_Jadwal' }], ['list', { sheet: 'Sertifikat_Pekerja' }]],
  async render(ctx) {
    const [sesi, sert] = await Promise.all([loadSheet('Training_Jadwal'), loadSheet('Sertifikat_Pekerja')]);
    if (ctx.basi()) return;
    const kritis = sert.filter(s => { const h = hariSisa(s.expiry); return h != null && h <= 30; }).length;
    const monthKey = new Date().toISOString().slice(0, 7);
    const bulanIni = sesi.filter(s => (s.tanggal || '').slice(0, 7) === monthKey).length;

    const now = new Date(), y = now.getFullYear(), mo = now.getMonth();
    const startDay = (new Date(y, mo, 1).getDay() + 6) % 7;
    const days = new Date(y, mo + 1, 0).getDate();
    let cells = '';
    for (let i = 0; i < startDay; i++) cells += '<div></div>';
    for (let d = 1; d <= days; d++) {
      const iso = `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const marks = sesi.filter(s => (s.tanggal || '').slice(0, 10) === iso).length;
      cells += `<div style="padding:6px;border:1px solid var(--border);border-radius:8px;min-height:44px;font-size:12px"><b>${d}</b>${marks ? '<div style="color:var(--primary);font-weight:700">● ' + marks + '</div>' : ''}</div>`;
    }

    ctx.el.innerHTML = pageHead({
      title: 'Pelatihan K3 & Sertifikasi Kompetensi',
      sub: 'Manajemen agenda safety induction, toolbox meeting, pelatihan teknis, serta masa berlaku sertifikat BNSP & Kemenaker.',
      actions: `<button class="btn btn-outline" id="trnExport">Ekspor Excel/PDF</button>
        <button class="btn btn-outline" id="sertNew">+ Sertifikat Pekerja</button>
        <button class="btn btn-primary" id="trainNew">Jadwalkan Training Baru</button>`
    }) + `<div class="grid grid-cols-4 mb-1">
      ${UI.statCard({ label: 'Total Sesi Pelatihan', value: sesi.length, small: 'Sesi', tone: 'indigo', icon: UI.icon('M22 10 12 5 2 10l10 5 10-5v6', 18), foot: 'Induction & Teknis' })}
      ${UI.statCard({ label: 'Sertifikat Aktif', value: sert.filter(s => s.status === 'aktif').length, small: 'Orang', tone: 'green', icon: UI.icon('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z', 18), foot: 'Kompetensi terpenuhi' })}
      ${UI.statCard({ label: 'Sertifikat Kritis (<30 Hari)', value: kritis, small: 'Perlu Perpanjang', tone: 'red', icon: UI.icon('M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 18) })}
      ${UI.statCard({ label: 'Agenda Bulan Ini', value: bulanIni, small: 'Sesi', tone: 'blue', icon: UI.icon('M8 2v4m8-4v4M3 9h18M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 18), foot: `${sesi.filter(s => s.status === 'selesai').length} Selesai` })}
    </div>
    <div class="grid grid-cols-2 mb-1">
      <div class="card"><div class="card-head"><h3>Kalender Pelatihan — ${now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</h3></div>
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">
          ${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map(h => `<div style="font-size:11px;font-weight:700;color:var(--text-3);text-align:center">${h}</div>`).join('')}
          ${cells}</div></div>
      <div class="card"><div class="card-head"><h3>Database Sertifikat & Lisensi</h3>${Auth.isOwner() ? `<button class="btn btn-outline btn-sm" id="sertBroadcast">Broadcast Pengingat</button>` : ''}</div>
        ${table([
          { label: 'Pekerja', render: r => `<b>${esc(r.pekerjaNama)}</b>` },
          { label: 'Sertifikat', render: r => `${esc(r.namaSertifikat)}<div class="small muted">${esc(r.lembaga || '')} · ${esc(r.nomor || '')}</div>` },
          { label: 'Masa Berlaku', render: r => { const h = hariSisa(r.expiry); return `${fmtDate(r.expiry)}<div class="small ${h != null && h <= 30 ? 'trend-down' : ''}">${h == null ? '' : expLabel(h, 'Hari Lagi')}</div>`; } },
          { label: 'Status', render: r => UI.statusPill(r.status) }
        ], sert, r => `
          <button class="icon-btn" data-sertedit="${r.id}" title="Ubah">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
          ${Auth.isOwner() ? `<button class="icon-btn danger" data-selldel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)}
      </div>
    </div>
    <div class="card"><div class="card-head"><h3>Daftar Sesi Pelatihan Terjadwal & Riwayat</h3><span class="hint">${sesi.length} program</span></div>
    ${table([
      { label: 'Kode Sesi', render: r => `<b class="mono">${esc(r.kode || '-')}</b>` },
      { label: 'Judul Program', render: r => `<b>${esc(r.judul)}</b><div class="small muted">${esc(r.kategori || '')}</div>` },
      { label: 'Tanggal', render: r => fmtDateTime(r.tanggal) },
      { label: 'Instruktur', render: r => esc(r.instruktur || '-') },
      { label: 'Peserta', render: r => { const n = parseJ(r.peserta).length; return `<div class="row"><div class="progress" style="width:70px"><i style="width:${r.kapasitas ? Math.min(100, n / r.kapasitas * 100) : 50}%"></i></div><span class="small">${n}/${r.kapasitas || '—'}</span></div>`; } },
      { label: 'Status', render: r => UI.statusPill(r.status) }
    ], sesi, r => `
      <button class="icon-btn" data-trnedit="${r.id}" title="Ubah">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
      ${Auth.isOwner() ? `<button class="icon-btn danger" data-trndel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)}</div>`;

    ctx.el.querySelector('#trainNew').onclick = () => TrainingForm.open();
    ctx.el.querySelector('#sertNew').onclick = () => SertForm.open();
    ctx.el.querySelector('#trnExport').onclick = () => ExportModal.open('Training_Jadwal');
    const sb = ctx.el.querySelector('#sertBroadcast');
    if (sb) sb.onclick = async () => {
      try {
        const r = await T('sendReminders', {});
        UI.toast(`Pengingat dimasukkan ke antrean (${r.apd} APD, ${r.sertifikat} sertifikat).`, 'ok');
      } catch (e) { UI.toast(e.message, 'err'); }
    };
    ctx.el.querySelectorAll('[data-sertedit]').forEach(b => b.onclick = () => SertForm.open(sert.find(x => x.id === b.dataset.sertedit)));
    ctx.el.querySelectorAll('[data-selldel]').forEach(b => b.onclick = () => removeRow('Sertifikat_Pekerja', b.dataset.selldel, 'sertifikat'));
    ctx.el.querySelectorAll('[data-trnedit]').forEach(b => b.onclick = () => TrainingForm.open(sesi.find(x => x.id === b.dataset.trnedit)));
    ctx.el.querySelectorAll('[data-trndel]').forEach(b => b.onclick = () => removeRow('Training_Jadwal', b.dataset.trndel, 'sesi training'));
  }
};

const TrainingForm = {
  open(record) {
    const m = UI.modal({
      title: record ? 'Ubah Sesi Training' : 'Jadwalkan Training Baru',
      body: `<div class="guide-note"><span><b>Panduan Pengisian:</b> Catat jadwal induction/toolbox/training K3. Anda dapat menambahkan kategori training baru lewat tombol <b>+</b>.</span></div>
      <div class="form-grid">
        ${field('judul', 'Judul Program Pelatihan', 'text', record ? record.judul : '', 'cth: Safety Induction Pekerja Baru', true)}
        ${fieldOpsi('kategori', 'Kategori', 'TRN_KATEGORI', record ? record.kategori : 'Induction Dasar', ['Induction Dasar', 'Toolbox Meeting', 'Ketinggian (TPK)', 'Tanggap Darurat', 'Keahlian Teknis'])}
        ${field('tanggal', 'Tanggal Mulai', 'datetime-local', record ? record.tanggal : new Date().toISOString().slice(0, 16), '', true)}
        ${field('selesai', 'Tanggal Selesai', 'datetime-local', record ? record.selesai : '')}
        ${field('lokasi', 'Lokasi / Ruang', 'text', record ? record.lokasi : 'Ruang Rapat HSE Center')}
        ${field('instruktur', 'Instruktur / Pengajar', 'text', record ? record.instruktur : Auth.user().nama)}
        ${field('kapasitas', 'Kapasitas Peserta', 'number', record ? record.kapasitas : '20')}
        ${field('status', 'Status', 'select', record ? record.status : 'terjadwal', [{ v: 'terjadwal', t: 'Terjadwal' }, { v: 'selesai', t: 'Selesai' }])}
        ${field('kode', 'Kode Sesi (opsional)', 'text', record ? record.kode : '')}
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button><button class="btn btn-primary" data-y>Simpan Jadwal</button>`
    });
    bindOpsiManagers(m.root);
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = async () => {
      const f = m.root, btn = f.querySelector('[data-y]');
      const data = {
        id: record ? record.id : undefined,
        kode: f.querySelector('[name=kode]').value.trim() || 'TRN-2026-' + String(33 + (App.cache['Training_Jadwal'] || []).length).padStart(3, '0'),
        judul: f.querySelector('[name=judul]').value.trim(),
        kategori: f.querySelector('[name=kategori]').value,
        tanggal: f.querySelector('[name=tanggal]').value,
        selesai: f.querySelector('[name=selesai]').value,
        lokasi: f.querySelector('[name=lokasi]').value.trim(),
        instruktur: f.querySelector('[name=instruktur]').value.trim(),
        kapasitas: f.querySelector('[name=kapasitas]').value,
        peserta: record ? record.peserta : '[]',
        status: f.querySelector('[name=status]').value
      };
      if (!data.judul) return UI.toast('Judul pelatihan wajib diisi.', 'err');
      const res = await saveRecord('Training_Jadwal', data, null, btn);
      if (res.success) { m.close(); Router.muatUlang(); }
    };
  }
};

const SertForm = {
  open(record) {
    const m = UI.modal({
      title: record ? 'Ubah Sertifikat' : 'Tambah Sertifikat Pekerja',
      body: `<div class="guide-note"><span><b>Panduan Pengisian:</b> Catat sertifikat kompetensi (SIO, AK3U, BNSP) beserta masa berlakunya agar sistem memberi pengingat H-30 sebelum habis.</span></div>
      <div class="form-grid">
        ${field('pekerjaNama', 'Nama Pekerja', 'text', record ? record.pekerjaNama : '', 'cth: Hendra Pratama', true)}
        ${field('namaSertifikat', 'Nama Sertifikat / Lisensi', 'text', record ? record.namaSertifikat : '', 'cth: SIO Scaffolder Kelas II', true)}
        ${fieldOpsi('lembaga', 'Lembaga Penerbit', 'SERT_LEMBAGA', record ? record.lembaga : 'Kemenaker', ['Kemenaker', 'BNSP RI', 'Disnaker Prov', 'Vendor Eksternal'])}
        ${field('nomor', 'No. Registrasi Lisensi', 'text', record ? record.nomor : '', 'cth: 56/SIO-2025')}
        ${field('expiry', 'Masa Berlaku Sampai', 'date', record ? record.expiry : '', '', true)}
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button><button class="btn btn-primary" data-y>Simpan Sertifikat</button>`
    });
    bindOpsiManagers(m.root);
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = async () => {
      const f = m.root, btn = f.querySelector('[data-y]');
      const nama = f.querySelector('[name=pekerjaNama]').value.trim();
      const sertNama = f.querySelector('[name=namaSertifikat]').value.trim();
      if (!nama || !sertNama) return UI.toast('Nama pekerja dan sertifikat wajib diisi.', 'err');
      const h = hariSisa(f.querySelector('[name=expiry]').value);
      const data = {
        id: record ? record.id : undefined,
        pekerjaNama: nama,
        namaSertifikat: sertNama,
        lembaga: f.querySelector('[name=lembaga]').value,
        nomor: f.querySelector('[name=nomor]').value.trim(),
        expiry: f.querySelector('[name=expiry]').value,
        status: h != null && h <= 30 ? 'kritis' : h != null && h <= 90 ? 'menexpired' : 'aktif'
      };
      const res = await saveRecord('Sertifikat_Pekerja', data, null, btn);
      if (res.success) { m.close(); Router.muatUlang(); }
    };
  }
};

/* ================= MODUL: PEKERJA & KONTRAKTOR ================= */
Halaman.pekerja = {
  muat: () => [['list', { sheet: 'Pekerja_Kontraktor' }]],
  async render(ctx) {
    const rows = await loadSheet('Pekerja_Kontraktor');
    if (ctx.basi()) return;
    const st = App.HST.pekerja = App.HST.pekerja || { q: '', jenis: '', status: '' };

    function draw() {
      const list = rows.filter(r => (!st.jenis || r.jenis === st.jenis)
        && (!st.status || r.status === st.status)
        && (!st.q || (r.nama + ' ' + (r.nik || '') + ' ' + (r.jabatan || '') + ' ' + (r.instansi || '')).toLowerCase().includes(st.q)));
      ctx.el.innerHTML = pageHead({
        title: 'Pekerja & Kontraktor',
        sub: 'Manajemen tenaga kerja internal, mitra vendor, dan masa berlaku sertifikasi kompetensi K3.',
        actions: `<button class="btn btn-outline" id="pkExport">Ekspor Excel/PDF</button>
          <button class="btn btn-primary" id="pkNew">+ Tambah Pekerja / Kontraktor</button>`
      }) + `<div class="grid grid-cols-4 mb-1">
        ${UI.statCard({ label: 'Total Pekerja', value: rows.filter(r => r.jenis === 'pekerja').length, small: 'orang', tone: 'indigo', icon: UI.icon('M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8', 18) })}
        ${UI.statCard({ label: 'Kontraktor & Vendor', value: rows.filter(r => r.jenis === 'kontraktor').length, small: 'orang', tone: 'blue', icon: UI.icon('M17 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8', 18) })}
        ${UI.statCard({ label: 'Status Aktif Lapangan', value: rows.filter(r => r.status === 'aktif').length, small: 'orang', tone: 'green', icon: UI.icon('M9 12l2 2 4-4', 18), foot: 'On-Duty' })}
        ${UI.statCard({ label: 'Sertifikat Kritis <30 Hari', value: rows.filter(r => { const h = hariSisa(r.sertifikatExpiry); return h != null && h <= 30; }).length, small: 'orang', tone: 'red', icon: UI.icon('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z', 18) })}
      </div>
      ${searchFilterBar(`
        <select id="fJenis"><option value="">Jenis: Semua</option>${opsiList('PK_JENIS', [{ v: 'pekerja', t: 'Pekerja Tetap' }, { v: 'kontraktor', t: 'Kontraktor' }]).map(o => `<option value="${esc(o.v)}" ${st.jenis === o.v ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>
        <select id="fStatus"><option value="">Status: Semua</option><option value="aktif" ${st.status === 'aktif' ? 'selected' : ''}>Aktif Lapangan</option><option value="nonaktif" ${st.status === 'nonaktif' ? 'selected' : ''}>Non-Aktif</option></select>`)}
      ${table([
        { label: 'ID', render: r => `<b class="mono">${esc(r.id.slice(0, 8).toUpperCase())}</b>` },
        { label: 'Profil & NIK', render: r => `<div class="row">${UI.avatar(r.nama)}<div><b>${esc(r.nama)}</b><div class="small muted">NIK: ${esc(r.nik || '-')}</div></div></div>` },
        { label: 'Jenis / Instansi', render: r => `<span class="pill ${r.jenis === 'kontraktor' ? 'pill-info' : 'pill-owner'}">${esc(r.jenis)}</span><div class="small muted">${esc(r.instansi || '-')}</div>` },
        { label: 'Jabatan / Departemen', render: r => `<b>${esc(r.jabatan || '-')}</b><div class="small muted">${esc(r.departemen || '')}</div>` },
        { label: 'Sertifikat K3', render: r => { const h = hariSisa(r.sertifikatExpiry); return `${esc(r.sertifikatNama || 'Belum ada')}<div class="small ${h != null && h <= 30 ? 'trend-down' : 'muted'}">${r.sertifikatExpiry ? fmtDate(r.sertifikatExpiry) + (h != null && h >= 0 ? ` (${expLabel(h, 'hari lagi')})` : h != null ? ' (Kedaluwarsa)' : '') : ''}</div>`; } },
        { label: 'Status', render: r => UI.statusPill(r.status) }
      ], list, r => `
        <button class="icon-btn" data-pkedit="${r.id}" title="Ubah">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
        ${Auth.isOwner() ? `<button class="icon-btn danger" data-pkdel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)}`;

      ctx.el.querySelector('#fJenis').onchange = e => { st.jenis = e.target.value; draw(); };
      ctx.el.querySelector('#fStatus').onchange = e => { st.status = e.target.value; draw(); };
      const fs = ctx.el.querySelector('#fSearch'); fs.value = st.q;
      fs.oninput = e => { st.q = e.target.value.toLowerCase(); draw(); };
      ctx.el.querySelector('#pkNew').onclick = () => PekerjaForm.open(null);
      ctx.el.querySelector('#pkExport').onclick = () => ExportModal.open('Pekerja_Kontraktor');
      ctx.el.querySelectorAll('[data-pkedit]').forEach(b => b.onclick = () => PekerjaForm.open(rows.find(x => x.id === b.dataset.pkedit)));
      ctx.el.querySelectorAll('[data-pkdel]').forEach(b => b.onclick = () => removeRow('Pekerja_Kontraktor', b.dataset.pkdel, 'data pekerja'));
    }
    draw();
  }
};

const PekerjaForm = {
  open(record) {
    const m = UI.modal({
      title: record ? 'Ubah Pekerja / Kontraktor' : 'Tambah Pekerja / Kontraktor',
      body: `<div class="guide-note"><span><b>Panduan Pengisian:</b> Data pekerja di sini otomatis muncul sebagai pilihan pada distribusi APD dan laporan insiden.</span></div>
      <div class="form-grid">
        ${field('nama', 'Nama Lengkap', 'text', record ? record.nama : '', 'cth: Budi Santoso, S.T.', true)}
        ${field('nik', 'NIK / Nomor Identitas', 'text', record ? record.nik : '', 'cth: 3201082901940003')}
        ${fieldOpsi('jenis', 'Jenis Tenaga Kerja', 'PK_JENIS', record ? record.jenis : 'pekerja', [{ v: 'pekerja', t: 'Pekerja Tetap' }, { v: 'kontraktor', t: 'Kontraktor / Vendor' }], true)}
        ${field('instansi', 'Instansi / Vendor', 'text', record ? record.instansi : '', 'cth: Internal PT Cipta Karya')}
        ${field('jabatan', 'Jabatan', 'text', record ? record.jabatan : '', 'cth: HSE Specialist')}
        ${fieldOpsi('departemen', 'Departemen / Divisi', 'PK_DEPT', record ? record.departemen : 'SHE & Mutu', ['SHE & Mutu', 'Erection & Sipil', 'Welding & Piping', 'Gudang & Logistik'])}
        ${field('sertifikatNama', 'Sertifikat / Lisensi K3', 'text', record ? record.sertifikatNama : '', 'cth: Ahli K3 Umum Kemenaker')}
        ${field('sertifikatExpiry', 'Masa Berlaku Sertifikat', 'date', record ? record.sertifikatExpiry : '')}
        <label class="field"><span>Status Lapangan</span><select name="status">
          <option value="aktif" ${record && record.status === 'aktif' ? 'selected' : ''}>Aktif Lapangan</option>
          <option value="nonaktif" ${record && record.status === 'nonaktif' ? 'selected' : ''}>Non-Aktif / Izin Cuti</option></select></label>
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button><button class="btn btn-primary" data-y>Simpan</button>`
    });
    bindOpsiManagers(m.root);
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = async () => {
      const f = m.root, btn = f.querySelector('[data-y]');
      const data = {
        id: record ? record.id : undefined,
        nama: f.querySelector('[name=nama]').value.trim(),
        nik: f.querySelector('[name=nik]').value.trim(),
        jenis: f.querySelector('[name=jenis]').value,
        instansi: f.querySelector('[name=instansi]').value.trim(),
        jabatan: f.querySelector('[name=jabatan]').value.trim(),
        departemen: f.querySelector('[name=departemen]').value,
        sertifikatNama: f.querySelector('[name=sertifikatNama]').value.trim(),
        sertifikatExpiry: f.querySelector('[name=sertifikatExpiry]').value,
        status: f.querySelector('[name=status]').value
      };
      if (!data.nama) return UI.toast('Nama wajib diisi.', 'err');
      const res = await saveRecord('Pekerja_Kontraktor', data, null, btn);
      if (res.success) { m.close(); Router.muatUlang(); }
    };
  }
};

/* ================= MODUL: REPORT & KPI (DENGAN HISTORY KPI & FILTER TANGGAL) ================= */
function kpiCapaianPct(k) {
  const t = num(k.target), v = num(k.realisasi);
  if ((k.arahTarget || 'naik') === 'turun') {
    if (t <= 0) return v <= 0 ? 100 : 0;
    return v <= t ? 100 : Math.max(0, Math.round((t / Math.max(0.01, v)) * 100));
  }
  return t ? Math.min(150, Math.round((v / t) * 100)) : 0;
}

Halaman.laporan = {
  muat: () => [['list', { sheet: 'KPI_HSE' }], ['kpi.history', {}], ['list', { sheet: 'Insiden_Accident' }], ['list', { sheet: 'Inspeksi' }]],
  async render(ctx) {
    const [kpis, kpiHist, insidenAll, inspeksiAll] = await Promise.all([
      loadSheet('KPI_HSE'),
      Q('kpi.history', {}),
      loadSheet('Insiden_Accident'),
      loadSheet('Inspeksi')
    ]);
    if (ctx.basi()) return;
    const historyRows = Array.isArray(kpiHist) ? kpiHist : [];
    const st = App.HST.laporan = App.HST.laporan || { preset: App.dateFilter.preset || 'semua', start: App.dateFilter.start || '', end: App.dateFilter.end || '' };

    function draw() {
      const insiden = UI.filterByDate(insidenAll, st.start, st.end);
      const inspeksi = UI.filterByDate(inspeksiAll, st.start, st.end);

      const months = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(); d.setMonth(d.getMonth() - i);
        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        months.push({ key, label: d.toLocaleDateString('id-ID', { month: 'short' }), near: 0, bahaya: 0 });
      }
      insiden.forEach(r => {
        const b = months.find(m => m.key === String(r.tanggal || '').slice(0, 7));
        if (!b) return;
        if (r.kategori === 'near_miss') b.near++; else b.bahaya++;
      });

      const kpiCards = kpis.slice(0, 6).map(k => {
        const pct = kpiCapaianPct(k);
        const histForK = historyRows.filter(h => h.kpiId === k.id || h.kode === k.kode);
        let trendBadge = '';
        if (histForK.length >= 2) {
          const diff = num(histForK[0].realisasi) - num(histForK[1].realisasi);
          const good = (k.arahTarget === 'turun') ? diff <= 0 : diff >= 0;
          trendBadge = ` · <span class="${good ? 'trend-up' : 'trend-down'}">${diff >= 0 ? '▲' : '▼'} ${diff >= 0 ? '+' : ''}${diff.toFixed(1)} vs ${esc(histForK[1].periode)}</span>`;
        }
        return UI.statCard({
          label: k.nama,
          value: esc(k.realisasi),
          small: k.satuan,
          tone: k.status === 'tercapai' ? 'green' : k.status === 'atensi' ? 'red' : 'indigo',
          icon: UI.icon('M9 11l3 3L22 4', 16),
          foot: `Target ${esc(k.target)} · <b>${pct}%</b>${trendBadge}`
        });
      }).join('');

      const berhasilList = kpis.filter(k => k.status === 'tercapai');
      const perluTingkatList = kpis.filter(k => k.status === 'atensi');

      ctx.el.innerHTML = `
      <div class="print-only-header">
        <h2>LAPORAN KINERJA & KPI HSE — ${esc(App.settings.APP_NAME || CONFIG.APP_DEFAULT_NAME)}</h2>
        <p>Rentang: ${st.start || 'Awal'} s/d ${st.end || 'Sekarang'} · Dicetak: ${fmtDateTime(new Date().toISOString())}</p>
      </div>` +
      pageHead({
        title: 'Laporan & Kinerja K3L (HSE KPI)',
        sub: 'Evaluasi indikator KPI beserta catatan history capaian periode lalu, analisis keberhasilan, dan ekspor pertanggal.',
        actions: `<button class="btn btn-outline" id="repCsvKpi">Ekspor Excel / CSV</button>
          <button class="btn btn-primary" id="repPdf">Cetak / Simpan PDF</button>`
      }) + `
      <div class="filter-bar">
        <div class="tabs" style="margin-bottom:0">
          ${[['semua', 'Semua'], ['mingguan', 'Mingguan'], ['bulanan', 'Bulanan'], ['tahunan', 'Tahunan']].map(p =>
            `<button class="tab ${st.preset === p[0] ? 'active' : ''}" data-p="${p[0]}">${p[1]}</button>`).join('')}
        </div>
        <div class="row" style="margin-left:auto">
          <input type="date" class="input" id="repStart" value="${esc(st.start)}" style="width:155px;height:36px">
          <span class="muted small">s/d</span>
          <input type="date" class="input" id="repEnd" value="${esc(st.end)}" style="width:155px;height:36px">
        </div>
      </div>

      <div class="grid grid-cols-3 mb-1">${kpiCards || UI.emptyState('Belum ada indikator KPI.')}</div>

      <div class="grid grid-cols-2 mb-1">
        <div class="card"><div class="card-head"><h3>Tren Insiden & Observasi</h3><div class="legend"><span><i style="background:#F97316"></i>Insiden / Unsafe</span><span><i style="background:#4F46E5"></i>Near Miss</span></div></div>
          <div id="repBars" style="height:220px"></div></div>
        <div class="card"><div class="card-head"><h3>Tindak Lanjut Inspeksi (${inspeksi.length} berkas)</h3><span class="hint">Resolusi temuan audit</span></div>
          <div style="display:flex;gap:1.5rem;align-items:center;flex-wrap:wrap">
            <div id="repDonut" style="width:170px;height:170px"></div>
            <div style="flex:1;min-width:180px;display:flex;flex-direction:column;gap:.5rem">
              ${[['Selesai / Disetujui', inspeksi.filter(r => r.status === 'closed' || r.status === 'approved').length, '#16A34A'],
                 ['Menunggu Review', inspeksi.filter(r => r.status === 'pending').length, '#F59E0B'],
                 ['Total Inspeksi Periode', inspeksi.length, '#4F46E5']].map(x => `<div class="row spread small"><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${x[2]};margin-right:6px"></i>${x[0]}</span><b>${x[1]}</b></div>`).join('')}
            </div></div></div>
      </div>

      <div class="card mb-1"><div class="card-head"><h3>Registri Indikator KPI K3L & Perbandingan Periode</h3>
        ${Auth.isOwner() ? `<button class="btn btn-primary btn-sm" id="kpiAdd">+ Tambah Indikator KPI</button>` : ''}</div>
        ${table([
          { label: 'Kode', render: r => `<b class="mono">${esc(r.kode)}</b>` },
          { label: 'Indikator', render: r => `<b>${esc(r.nama)}</b><div class="small muted">${esc(r.kategori)} · ${esc(r.satuan || '')} · Periode ${esc(r.periode || '-')}</div>` },
          { label: 'Target', render: r => `${r.arahTarget === 'turun' ? '≤ ' : ''}${esc(r.target)}` },
          { label: 'Realisasi', render: r => `<b>${esc(r.realisasi)}</b>` },
          { label: 'Capaian', render: r => { const pct = kpiCapaianPct(r); return `<div class="row"><b>${pct}%</b><div class="progress ${r.status === 'tercapai' ? 'g' : r.status === 'atensi' ? 'r' : ''}" style="width:65px"><i style="width:${Math.min(100, pct)}%"></i></div></div>`; } },
          { label: 'Status & Catatan Evaluasi', render: r => `${UI.statusPill(r.status)}<div class="small muted mt-1">${esc(r.catatan || '')}</div>` }
        ], kpis, r => `
          <button class="btn btn-outline btn-sm" data-kpihist="${r.id}">History</button>
          ${Auth.isOwner() ? `<button class="icon-btn" data-kpiedit="${r.id}" title="Ubah">${UI.icon('M17 3a2.8 2.8 0 0 1 4 4L7 21l-5 1 1-5z', 15)}</button>
          <button class="icon-btn danger" data-kpidel="${r.id}" title="Hapus">${UI.icon('M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m-9 0v14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V6', 15)}</button>` : ''}`)}
      </div>

      <div class="grid grid-cols-2 mb-1">
        <div class="card" style="border-color:var(--green-bg)">
          <div class="card-head"><h3>KPI Berhasil / Tercapai (${berhasilList.length})</h3><span class="pill pill-success">Pertahankan</span></div>
          ${berhasilList.map(k => `<div class="small mb-1"><b>${esc(k.nama)}</b> (${esc(k.realisasi)} / ${esc(k.target)} ${esc(k.satuan || '')}) — <span class="muted">${esc(k.catatan || 'Target tercapai.')}</span></div>`).join('') || '<p class="muted small">Belum ada KPI berstatus Tercapai.</p>'}
        </div>
        <div class="card" style="border-color:var(--red-bg)">
          <div class="card-head"><h3>KPI Belum Tercapai / Perlu Ditingkatkan (${perluTingkatList.length})</h3><span class="pill pill-danger">Aksi Perbaikan</span></div>
          ${perluTingkatList.map(k => `<div class="small mb-1"><b>${esc(k.nama)}</b> (${esc(k.realisasi)} / ${esc(k.target)} ${esc(k.satuan || '')}) — <span style="color:var(--red-fg)">${esc(k.catatan || 'Perlu evaluasi & tindak lanjut segera.')}</span></div>`).join('') || '<p class="muted small">Semua KPI sudah mencapai target / on-track.</p>'}
        </div>
      </div>

      <div class="card"><div class="card-head"><h3>Catatan History Capaian KPI Lintas Periode</h3><span class="hint">${historyRows.length} catatan historis</span></div>
        ${table([
          { label: 'Periode', render: r => `<b class="mono">${esc(r.periode)}</b>` },
          { label: 'Indikator', render: r => `<b>${esc(r.nama)}</b> <span class="small muted">(${esc(r.kode)})</span>` },
          { label: 'Target → Realisasi', render: r => `${esc(r.target)} → <b>${esc(r.realisasi)}</b> (${esc(r.capaianPct || '0')}%)` },
          { label: 'Status', render: r => UI.statusPill(r.status) },
          { label: 'Catatan & Rekomendasi', render: r => esc(r.catatan || '—') }
        ], historyRows.slice(0, 15))}
      </div>`;

      ctx.nanti(() => {
        Charts.bars(document.getElementById('repBars'), months.map(m => m.label), [
          { name: 'Near Miss', color: '#4F46E5', values: months.map(m => m.near) },
          { name: 'Insiden/Unsafe', color: '#F97316', values: months.map(m => m.bahaya) }
        ]);
        const done = inspeksi.filter(r => r.status === 'closed' || r.status === 'approved').length;
        Charts.donut(document.getElementById('repDonut'), [
          { label: 'Selesai', value: done, color: '#16A34A' },
          { label: 'Proses', value: Math.max(0, inspeksi.length - done), color: '#F59E0B' }
        ], inspeksi.length);
      });

      ctx.el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
        st.preset = b.dataset.p;
        const bounds = UI.dateRangeBounds(st.preset);
        st.start = bounds.start; st.end = bounds.end;
        draw();
      });
      ctx.el.querySelector('#repStart').onchange = e => { st.preset = 'custom'; st.start = e.target.value; draw(); };
      ctx.el.querySelector('#repEnd').onchange = e => { st.preset = 'custom'; st.end = e.target.value; draw(); };
      ctx.el.querySelector('#repPdf').onclick = () => window.print();
      ctx.el.querySelector('#repCsvKpi').onclick = () => ExportModal.open('KPI_HSE');
      const addBtn = ctx.el.querySelector('#kpiAdd'); if (addBtn) addBtn.onclick = () => KpiForm.open(null);
      ctx.el.querySelectorAll('[data-kpiedit]').forEach(b => b.onclick = () => KpiForm.open(kpis.find(x => x.id === b.dataset.kpiedit)));
      ctx.el.querySelectorAll('[data-kpidel]').forEach(b => b.onclick = () => removeRow('KPI_HSE', b.dataset.kpidel, 'indikator KPI'));
      ctx.el.querySelectorAll('[data-kpihist]').forEach(b => b.onclick = () => KpiHistoryModal.open(kpis.find(x => x.id === b.dataset.kpihist), historyRows));
    }
    draw();
  }
};

const KpiForm = {
  open(record) {
    const m = UI.modal({
      title: record ? 'Ubah Indikator KPI' : 'Tambah Indikator KPI',
      body: `<div class="guide-note"><span><b>Panduan Pengisian:</b> Setiap kali KPI disimpan/diperbarui, sistem otomatis mencatat snapshot ke <b>KPI History</b> sehingga progres keberhasilan atau penurunan antar periode langsung terlihat.</span></div>
      <div class="form-grid">
        ${field('kode', 'Kode Indikator', 'text', record ? record.kode : 'KPI-HSE-07')}
        ${field('nama', 'Nama Indikator', 'text', record ? record.nama : '', 'cth: Kepatuhan APD Lapangan', true)}
        ${fieldOpsi('kategori', 'Kategori', 'KPI_KATEGORI', record ? record.kategori : 'Leading', [{ v: 'Leading', t: 'Leading (Budaya Pencegahan)' }, { v: 'Lagging', t: 'Lagging (Hasil / Outcome)' }])}
        ${field('satuan', 'Satuan', 'text', record ? record.satuan : '%', 'cth: % atau Jam')}
        ${field('arahTarget', 'Arah Target Keberhasilan', 'select', record ? (record.arahTarget || 'naik') : 'naik', [{ v: 'naik', t: 'Semakin Tinggi Semakin Baik (≥ Target)' }, { v: 'turun', t: 'Semakin Rendah Semakin Baik (≤ Target, mis. LTIFR)' }])}
        ${fieldOpsi('periode', 'Periode', 'KPI_PERIODE', record ? record.periode : '2026-Q4', ['2026-Q4', '2026-Q3', 'Bulanan', 'Tahunan'])}
        ${field('target', 'Nilai Target', 'text', record ? record.target : '100', 'cth: 100 atau 0.50')}
        ${field('realisasi', 'Nilai Realisasi Saat Ini', 'text', record ? record.realisasi : '0', 'cth: 96.8')}
        ${field('status', 'Status Evaluasi', 'select', record ? record.status : 'ontrack', [{ v: 'tercapai', t: 'Berhasil / Tercapai' }, { v: 'ontrack', t: 'On-Track' }, { v: 'atensi', t: 'Belum Tercapai / Perlu Ditingkatkan' }])}
        <div class="full">${field('catatan', 'Catatan Capaian / Rencana Peningkatan', 'textarea', record ? record.catatan : '', 'cth: Perlu penjadwalan ulang training bagi 2 kontraktor.')}</div>
      </div>`,
      footer: `<button class="btn btn-outline" data-x>Batal</button><button class="btn btn-primary" data-y>Simpan KPI & Catat History</button>`
    });
    bindOpsiManagers(m.root);
    m.root.querySelector('[data-x]').onclick = () => m.close();
    m.root.querySelector('[data-y]').onclick = async () => {
      const f = m.root, btn = f.querySelector('[data-y]');
      const data = {
        id: record ? record.id : undefined,
        kode: f.querySelector('[name=kode]').value.trim(),
        nama: f.querySelector('[name=nama]').value.trim(),
        kategori: f.querySelector('[name=kategori]').value,
        satuan: f.querySelector('[name=satuan]').value.trim(),
        arahTarget: f.querySelector('[name=arahTarget]').value,
        target: f.querySelector('[name=target]').value.trim(),
        realisasi: f.querySelector('[name=realisasi]').value.trim(),
        periode: f.querySelector('[name=periode]').value,
        status: f.querySelector('[name=status]').value,
        catatan: f.querySelector('[name=catatan]').value.trim()
      };
      if (!data.nama) return UI.toast('Nama indikator KPI wajib diisi.', 'err');
      btn.disabled = true; btn.textContent = 'Menyimpan…';
      try {
        await T('kpiUpsert', { data }, { sesudah: [['list', { sheet: 'KPI_HSE' }], ['kpi.history', {}], ['dashboard', {}]] });
        UI.toast('KPI & history periode tersimpan.', 'ok');
        m.close(); Router.muatUlang();
      } catch (err) {
        btn.disabled = false; btn.textContent = 'Simpan KPI & Catat History';
        UI.toast(err.message, 'err');
      }
    };
  }
};

const KpiHistoryModal = {
  open(kpi, allHist) {
    if (!kpi) return;
    const rows = (allHist || []).filter(h => h.kpiId === kpi.id || h.kode === kpi.kode);
    const ordered = rows.slice().reverse();
    const m = UI.modal({
      wide: true,
      title: `History KPI: ${kpi.kode} — ${kpi.nama}`,
      body: `
      <div class="kv mb-1">
        <div><div class="k">Target</div><div class="v">${kpi.arahTarget === 'turun' ? '≤ ' : ''}${esc(kpi.target)} ${esc(kpi.satuan || '')}</div></div>
        <div><div class="k">Realisasi Terkini</div><div class="v"><b>${esc(kpi.realisasi)}</b> ${UI.statusPill(kpi.status)}</div></div>
      </div>
      ${ordered.length ? `<div class="card mb-1"><h3 class="mb-1">Grafik Perkembangan Capaian</h3><div id="kpiHistChart" style="height:200px"></div></div>` : ''}
      <div class="card mb-1"><h3 class="mb-1">Riwayat Capaian Per Periode (${rows.length})</h3>
        ${table([
          { label: 'Periode', render: r => `<b class="mono">${esc(r.periode)}</b>` },
          { label: 'Target', render: r => esc(r.target) },
          { label: 'Realisasi', render: r => `<b>${esc(r.realisasi)}</b>` },
          { label: 'Capaian', render: r => esc(r.capaianPct || '0') + '%' },
          { label: 'Status', render: r => UI.statusPill(r.status) },
          { label: 'Catatan Evaluasi', render: r => esc(r.catatan || '—') }
        ], rows)}
      </div>
      ${Auth.isOwner() ? `<div class="card" style="box-shadow:none"><h3 class="mb-1">+ Tambah Catatan History Manual</h3>
        <div class="form-grid">
          ${field('periode', 'Periode (cth: 2026-Nov)', 'text', new Date().toISOString().slice(0, 7))}
          ${field('realisasi', 'Realisasi', 'text', kpi.realisasi)}
          ${field('status', 'Status', 'select', kpi.status, [{ v: 'tercapai', t: 'Berhasil / Tercapai' }, { v: 'ontrack', t: 'On-Track' }, { v: 'atensi', t: 'Perlu Ditingkatkan' }])}
          ${field('catatan', 'Catatan Evaluasi', 'text', '', 'cth: Kepatuhan meningkat setelah briefing pagi')}
        </div>
        <button class="btn btn-primary btn-sm" id="khSave">Simpan Catatan History</button>
      </div>` : ''}`,
      footer: `<button class="btn btn-outline" data-x>Tutup</button>`
    });
    if (ordered.length) {
      setTimeout(() => {
        Charts.line(m.root.querySelector('#kpiHistChart'), ordered.map(x => x.periode), [
          { name: 'Realisasi', color: '#4F46E5', values: ordered.map(x => num(x.realisasi)) },
          { name: 'Target', color: '#16A34A', values: ordered.map(x => num(x.target)) }
        ]);
      }, 30);
    }
    m.root.querySelector('[data-x]').onclick = () => m.close();
    const saveBtn = m.root.querySelector('#khSave');
    if (saveBtn) saveBtn.onclick = async () => {
      const f = m.root;
      const real = f.querySelector('[name=realisasi]').value.trim();
      const pct = kpiCapaianPct({ target: kpi.target, realisasi: real, arahTarget: kpi.arahTarget });
      saveBtn.disabled = true; saveBtn.textContent = 'Menyimpan…';
      try {
        await T('kpiHistoryAdd', {
          data: {
            kpiId: kpi.id, kode: kpi.kode, nama: kpi.nama,
            periode: f.querySelector('[name=periode]').value.trim(),
            target: kpi.target, realisasi: real, capaianPct: String(pct),
            status: f.querySelector('[name=status]').value,
            catatan: f.querySelector('[name=catatan]').value.trim()
          }
        }, { sesudah: [['kpi.history', {}]] });
        UI.toast('Catatan history ditambahkan.', 'ok');
        m.close(); Router.muatUlang();
      } catch (err) {
        saveBtn.disabled = false; saveBtn.textContent = 'Simpan Catatan History';
        UI.toast(err.message, 'err');
      }
    };
  }
};

/* ================= MODUL: PERSETUJUAN ================= */
Halaman.persetujuan = {
  muat: () => [['pendingQueue', {}]],
  async render(ctx) {
    const r = await Q('pendingQueue', {});
    if (ctx.basi()) return;
    const queue = (r && r.rows) || [];
    App.pendingCount = queue.length;
    const st = App.HST.persetujuan = App.HST.persetujuan || { tab: 'Semua', q: '' };
    function sheetLabel(s) { return { Dokumen_K3: 'Dokumen / PTW', Inspeksi: 'Temuan Inspeksi', Insiden_Accident: 'Laporan Insiden' }[s] || s; }

    function draw() {
      const list = queue.filter(x => (st.tab === 'Semua' || x.sheet === st.tab)
        && (!st.q || (x.judul + ' ' + x.nomor + ' ' + x.pembuat).toLowerCase().includes(st.q)));
      ctx.el.innerHTML = pageHead({
        title: 'Pusat Antrean Persetujuan Owner',
        sub: 'Otorisasi berkas K3: PTW, laporan insiden, dan temuan inspeksi sebelum eksekusi lapangan.',
        actions: Auth.isOwner() && queue.length ? `<button class="btn btn-primary" id="batchOk">✓ Setujui Semua (${queue.length})</button>` : ''
      }) + `<div class="grid grid-cols-4 mb-1">
        ${UI.statCard({ label: 'Total Butuh Otorisasi', value: queue.length, tone: 'indigo', icon: UI.icon('M9 12l2 2 4-4M21 12c0 5-4 8-9 9-5-1-9-4-9-9V5l9-3 9 3v7z', 18) })}
        ${UI.statCard({ label: 'Dokumen / PTW', value: queue.filter(x => x.sheet === 'Dokumen_K3').length, tone: 'orange', icon: UI.icon('M9 12l2 2 4-4', 18) })}
        ${UI.statCard({ label: 'Insiden & CAPA', value: queue.filter(x => x.sheet === 'Insiden_Accident').length, tone: 'blue', icon: UI.icon('M12 9v4m0 4h.01', 18) })}
        ${UI.statCard({ label: 'Temuan Inspeksi', value: queue.filter(x => x.sheet === 'Inspeksi').length, tone: 'green', icon: UI.icon('M9 11l3 3L22 4', 18) })}
      </div>
      <div class="tabs">${['Semua', 'Dokumen_K3', 'Insiden_Accident', 'Inspeksi'].map(t =>
        `<button class="tab ${st.tab === t ? 'active' : ''}" data-tab="${t}">${t === 'Semua' ? 'Semua' : sheetLabel(t)} <span class="count">${t === 'Semua' ? queue.length : queue.filter(x => x.sheet === t).length}</span></button>`).join('')}</div>
      ${searchFilterBar('')}
      ${table([
        { label: 'No. Berkas', render: x => `<b class="mono">${esc(x.nomor)}</b><div class="small muted">${fmtDateTime(x.tanggal)}</div>` },
        { label: 'Judul & Modul', render: x => `<b>${esc(x.judul)}</b><div><span class="pill pill-neutral pill-plain">${sheetLabel(x.sheet)}</span></div>` },
        { label: 'Staff HSE', render: x => esc(x.pembuat || '-') },
        { label: 'Kategori / Risiko', render: x => esc(x.kategori || x.risiko || '-') }
      ], list, x => `
        <button class="icon-btn" data-qview="${x.sheet}|${x.id}" title="Detail">${UI.icon('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z', 15)}</button>
        ${Auth.isOwner() ? `<button class="icon-btn" data-qok="${x.sheet}|${x.id}" title="Setujui">${UI.icon('M20 6 9 17l-5-5', 15)}</button>
        <button class="icon-btn danger" data-qno="${x.sheet}|${x.id}" title="Tolak">${UI.icon('M18 6 6 18M6 6l12 12', 15)}</button>` : '<span class="muted small">Menunggu Owner</span>'}`)}`;

      ctx.el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; draw(); });
      const fs = ctx.el.querySelector('#fSearch'); fs.value = st.q;
      fs.oninput = e => { st.q = e.target.value.toLowerCase(); draw(); };
      const batchBtn = ctx.el.querySelector('#batchOk');
      if (batchBtn) batchBtn.onclick = async () => {
        batchBtn.disabled = true; batchBtn.textContent = 'Memproses…';
        let n = 0;
        for (const x of queue) {
          try { await T('approve', { sheet: x.sheet, id: x.id }); n++; } catch (e) {}
        }
        UI.toast(n + ' berkas disetujui.', 'ok');
        Router.muatUlang();
      };
      ctx.el.querySelectorAll('[data-qok]').forEach(b => b.onclick = () => { const [sheet, id] = b.dataset.qok.split('|'); approve(sheet, id); });
      ctx.el.querySelectorAll('[data-qno]').forEach(b => b.onclick = () => { const [sheet, id] = b.dataset.qno.split('|'); rejectRow(sheet, id); });
      ctx.el.querySelectorAll('[data-qview]').forEach(b => b.onclick = () => {
        const [sheet, id] = b.dataset.qview.split('|');
        if (sheet === 'Dokumen_K3') DocView.detail(id);
        else if (sheet === 'Inspeksi') InspeksiView.detail(id);
        else InsidenDetail.detail(id);
      });
    }
    draw();
  }
};

/* ================= MODUL: PENGATURAN (SEDERHANA & FIXED SESUAI PRD) ================= */
Halaman.pengaturan = {
  muat: () => [['list', { sheet: 'Users_Akun' }]],
  async render(ctx) {
    if (!Auth.isOwner()) {
      ctx.el.innerHTML = pageHead({ title: 'Pengaturan', sub: '' }) + `<div class="card">Modul ini khusus Owner. Kembali ke <a href="#/dashboard">Dashboard</a>.</div>`;
      return;
    }
    const users = await loadSheet('Users_Akun');
    if (ctx.basi()) return;
    const s = App.settings;
    const curMode = (document.documentElement.getAttribute('data-theme') === 'dark') ? 'dark' : (s.THEME_MODE || 'light');

    ctx.el.innerHTML = pageHead({
      title: 'Pengaturan Sistem & Manajemen Pengguna (RBAC)',
      sub: 'Pengaturan ringkas identitas aplikasi, mode terang/gelap, notifikasi email, dan persetujuan akun Staff HSE sesuai PRD.',
      actions: `<button class="btn btn-outline btn-sm" id="btnRefreshCache">Segarkan Cache Server</button>`
    }) + `
    <div class="grid grid-cols-2">
      <div class="card">
        <div class="card-head"><h3>Identitas Aplikasi & Mode Tampilan</h3><span class="hint">Sederhana & Cepat</span></div>
        <div class="form-grid">
          ${field('APP_NAME', 'Nama Aplikasi Web', 'text', s.APP_NAME || 'Safety First', '', true)}
          ${field('APP_LOGO', 'URL Logo Aplikasi (opsional)', 'url', s.APP_LOGO || '', 'https://.../logo.png')}
          ${field('TIMEZONE', 'Zona Waktu Operasional', 'select', s.TIMEZONE || 'Asia/Jakarta', [{ v: 'Asia/Jakarta', t: 'WIB (UTC+07:00)' }, { v: 'Asia/Makassar', t: 'WITA (UTC+08:00)' }, { v: 'Asia/Jayapura', t: 'WIT (UTC+09:00)' }])}
          ${field('DATE_FORMAT', 'Format Tanggal', 'select', s.DATE_FORMAT || 'DD/MM/YYYY', [{ v: 'DD/MM/YYYY', t: 'DD/MM/YYYY' }, { v: 'MM/DD/YYYY', t: 'MM/DD/YYYY' }])}
        </div>
        <div class="field"><span>Tampilan Layar</span>
          <div class="grid grid-cols-2" style="gap:.7rem">
            <label class="field-check"><input type="radio" name="THEME_MODE" value="light" ${curMode !== 'dark' ? 'checked' : ''}><span><b>Mode Terang</b><span>Bersih & kontras tinggi</span></span></label>
            <label class="field-check"><input type="radio" name="THEME_MODE" value="dark" ${curMode === 'dark' ? 'checked' : ''}><span><b>Mode Gelap</b><span>Nyaman di kondisi redup</span></span></label>
          </div>
        </div>
        <button class="btn btn-primary" id="setSave">Simpan Pengaturan</button>
      </div>

      <div class="card">
        <div class="card-head"><h3>Notifikasi Gmail & Utilitas Data</h3><span class="hint">Antrean Otomatis</span></div>
        <label class="field-check mb-1"><input type="checkbox" name="NOTIF_INSIDEN" ${s.NOTIF_INSIDEN !== 'false' ? 'checked' : ''}><span><b>Peringatan Kecelakaan & Near Miss</b><span>Email prioritas ke Owner setiap laporan insiden baru.</span></span></label>
        <label class="field-check mb-1"><input type="checkbox" name="NOTIF_PTW" ${s.NOTIF_PTW !== 'false' ? 'checked' : ''}><span><b>Pengingat Izin Kerja (PTW)</b><span>Email saat Staff mengajukan PTW menunggu persetujuan.</span></span></label>
        <label class="field-check mb-1"><input type="checkbox" name="NOTIF_EXPIRY" ${s.NOTIF_EXPIRY !== 'false' ? 'checked' : ''}><span><b>Kedaluwarsa APD & Sertifikat</b><span>Ringkasan harian pukul 07:00 WIB via trigger otomatis.</span></span></label>
        <div class="guide-note mt-1"><span>Butuh contoh data history tambahan? Klik tombol di bawah untuk mengisi contoh catatan history ke seluruh modul tanpa menimpa data yang sudah ada.</span></div>
        <button class="btn btn-outline btn-sm" id="btnSeedHistory">+ Tambah Contoh History Data</button>
      </div>
    </div>

    <div class="card mt-2"><div class="card-head"><h3>Akun Pengguna & Google Workspace</h3>
      <button class="btn btn-primary btn-sm" id="userAdd">+ Tambah Akun Staff</button></div>
      ${table([
        { label: 'Pengguna', render: u => `<div class="row">${UI.avatar(u.nama)}<div><b>${esc(u.nama)}</b><div class="small muted">${esc(u.email)}</div></div></div>` },
        { label: 'Peran', render: u => `<span class="pill ${u.peran === 'owner' ? 'pill-owner' : 'pill-staff'}">${u.peran === 'owner' ? 'Owner' : 'Staff HSE'}</span>` },
        { label: 'Bergabung', render: u => fmtDate(u.createdAt) },
        { label: 'Status', render: u => UI.statusPill(u.status) }
      ], users, u => Auth.user().email === u.email ? '<span class="muted small">Akun Anda</span>' : `
        ${u.status !== 'active' ? `<button class="btn btn-success btn-sm" data-uok="${u.id}">Setujui Akun</button>` : `<button class="btn btn-outline btn-sm" data-udis="${u.id}">Nonaktifkan</button>`}`)}
    </div>

    <div class="card mt-2"><div class="card-head"><h3>Matriks Hak Akses (RBAC Matrix)</h3><span class="hint">Sesuai PRD</span></div>
      <div class="table-wrap"><table class="data"><thead><tr><th>Fitur & Ruang Lingkup Modul</th><th>Owner (Anda)</th><th>Staff HSE (Maks. 2 Orang)</th></tr></thead><tbody>
        <tr><td>Lihat Seluruh Data & Laporan HSE</td><td>✓ Ya (Penuh)</td><td>✓ Ya (Penuh)</td></tr>
        <tr><td>Input / Ubah Dokumen & Temuan Lapangan</td><td>✓ Ya (Final)</td><td>✓ Menunggu Review Owner</td></tr>
        <tr><td>Otorisasi Final (PTW, Insiden & Audit Lapangan)</td><td>✓ Disetujui Final</td><td>✗ Tidak (Menunggu Owner)</td></tr>
        <tr><td>Hapus Data</td><td>✓ Ya</td><td>✗ Tidak Diberikan</td></tr>
        <tr><td>Kelola Pengaturan & Akun Pengguna</td><td>✓ Hak Eksklusif</td><td>✗ Akses Ditolak</td></tr>
      </tbody></table></div>
    </div>`;

    const el = ctx.el;
    el.querySelectorAll('input[name=THEME_MODE]').forEach(r => {
      r.onchange = () => applyTheme(r.value);
    });
    el.querySelector('#setSave').onclick = async () => {
      const btn = el.querySelector('#setSave');
      const themeMode = el.querySelector('input[name=THEME_MODE]:checked').value;
      const items = [
        { key: 'APP_NAME', value: el.querySelector('[name=APP_NAME]').value.trim() || 'Safety First' },
        { key: 'APP_LOGO', value: el.querySelector('[name=APP_LOGO]').value.trim() },
        { key: 'TIMEZONE', value: el.querySelector('[name=TIMEZONE]').value },
        { key: 'DATE_FORMAT', value: el.querySelector('[name=DATE_FORMAT]').value },
        { key: 'THEME_MODE', value: themeMode },
        { key: 'NOTIF_INSIDEN', value: el.querySelector('[name=NOTIF_INSIDEN]').checked ? 'true' : 'false' },
        { key: 'NOTIF_PTW', value: el.querySelector('[name=NOTIF_PTW]').checked ? 'true' : 'false' },
        { key: 'NOTIF_EXPIRY', value: el.querySelector('[name=NOTIF_EXPIRY]').checked ? 'true' : 'false' }
      ];
      btn.disabled = true; btn.textContent = 'Menyimpan…';
      try {
        await T('settingsUpsert', { items }, { sesudah: [['auth.boot', {}]] });
        items.forEach(i => { App.settings[i.key] = i.value; });
        SesiTerapkanBoot({ settings: App.settings });
        const boot = await Q('auth.boot', {});
        if (boot) Auth.simpanBoot(boot);
        UI.toast('Pengaturan berhasil disimpan.', 'ok');
        Router.muatUlang();
      } catch (err) {
        UI.toast(err.message || 'Gagal menyimpan pengaturan.', 'err');
      } finally {
        btn.disabled = false; btn.textContent = 'Simpan Pengaturan';
      }
    };
    el.querySelector('#btnRefreshCache').onclick = async () => {
      try {
        await Q('refreshCache', {}, { paksa: true });
        Data.hapusSemua();
        UI.toast('Cache server & browser disegarkan.', 'ok');
        Router.muatUlang();
      } catch (e) { UI.toast(e.message, 'err'); }
    };
    el.querySelector('#btnSeedHistory').onclick = async () => {
      const ok = await UI.confirm({ title: 'Tambah Contoh History Data', message: 'Tambahkan set contoh catatan history ke spreadsheet? Data Anda yang sudah ada tetap aman.' });
      if (!ok) return;
      const btn = el.querySelector('#btnSeedHistory');
      btn.disabled = true; btn.textContent = 'Memuat data…';
      try {
        const res = await T('seedDemo', {});
        Data.hapusSemua();
        UI.toast((res && res.message) || 'Contoh history data berhasil dimuat.', 'ok');
        Router.muatUlang();
      } catch (e) { UI.toast(e.message, 'err'); }
      finally { btn.disabled = false; btn.textContent = '+ Tambah Contoh History Data'; }
    };
    el.querySelector('#userAdd').onclick = () => {
      const m = UI.modal({
        title: 'Tambah Akun Staff HSE',
        body: `<div class="form-grid">
          ${field('email', 'Email Google', 'email', '', 'nama@perusahaan.com', true)}
          ${field('nama', 'Nama Lengkap', 'text', '', '', true)}
          ${field('peran', 'Peran', 'select', 'staff', [{ v: 'staff', t: 'Staff HSE / Pengawas' }, { v: 'owner', t: 'Owner (hati-hati)' }])}
        </div>`,
        footer: `<button class="btn btn-outline" data-x>Batal</button><button class="btn btn-primary" data-y>Buat Akun</button>`
      });
      m.root.querySelector('[data-x]').onclick = () => m.close();
      m.root.querySelector('[data-y]').onclick = async () => {
        const f = m.root, btn = f.querySelector('[data-y]');
        const email = f.querySelector('[name=email]').value.trim().toLowerCase();
        const nama = f.querySelector('[name=nama]').value.trim();
        if (!email || !nama) return UI.toast('Email dan nama wajib diisi.', 'err');
        btn.disabled = true; btn.textContent = 'Menyimpan…';
        try {
          await T('userUpsert', { data: { email, nama, peran: f.querySelector('[name=peran]').value, status: 'active' } }, { sesudah: [['list', { sheet: 'Users_Akun' }]] });
          UI.toast('Akun dibuat aktif.', 'ok'); m.close(); Router.muatUlang();
        } catch (err) {
          btn.disabled = false; btn.textContent = 'Buat Akun';
          UI.toast(err.message, 'err');
        }
      };
    };
    el.querySelectorAll('[data-uok]').forEach(b => b.onclick = async () => {
      await T('userSetStatus', { id: b.dataset.uok, status: 'active' }, { sesudah: [['list', { sheet: 'Users_Akun' }]] });
      UI.toast('Akun disetujui aktif.', 'ok'); Router.muatUlang();
    });
    el.querySelectorAll('[data-udis]').forEach(b => b.onclick = async () => {
      await T('userSetStatus', { id: b.dataset.udis, status: 'disabled' }, { sesudah: [['list', { sheet: 'Users_Akun' }]] });
      UI.toast('Akun dinonaktifkan.', 'ok'); Router.muatUlang();
    });
  }
};

/* ---------------- Bootstrap & Polling Adaptif (Turbo 2 §4.3 & §4.6) ---------------- */
let _lastActiveAt = Date.now();
['click', 'keydown', 'scroll', 'touchstart'].forEach(ev => {
  document.addEventListener(ev, () => { _lastActiveAt = Date.now(); }, { passive: true });
});

function startPollingAdaptif() {
  function scheduleNext() {
    const idleMs = Date.now() - _lastActiveAt;
    const delay = idleMs > 120000 ? 180000 : 60000;
    setTimeout(async () => {
      if (!document.hidden && Auth.session()) {
        try {
          const q = await Q('pendingQueue', {}, { ttl: 30000 });
          if (q && q.total != null) {
            App.pendingCount = q.total;
            const bell = document.getElementById('bellBadge');
            if (bell) { bell.textContent = App.pendingCount; bell.style.display = App.pendingCount ? 'flex' : 'none'; }
          }
        } catch (e) {}
      }
      scheduleNext();
    }, delay);
  }
  scheduleNext();
}

function bindStaticEvents() {
  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const btn = document.getElementById('loginBtn');
    const origHtml = btn.innerHTML;
    btn.disabled = true; btn.textContent = 'Memeriksa akses…';
    const res = await Auth.login(
      document.getElementById('loginEmail').value.trim(),
      document.getElementById('loginNama').value.trim(),
      [['dashboard', {}]]
    );
    btn.disabled = false; btn.innerHTML = origHtml;
    if (res.success) {
      if (res.boot) SesiTerapkanBoot(res.boot);
      UI.toast('Selamat datang, ' + res.user.nama, 'ok');
      location.hash = '#/dashboard';
      await Router.tampilkan();
      jalankanPrefetchIdle();
    } else {
      UI.toast(res.message || 'Gagal masuk.', 'err');
    }
  });

  document.getElementById('btnLogout').onclick = async () => { await Auth.logout(); location.hash = ''; Router.tampilkan(); };
  document.getElementById('btnMenu').onclick = () => document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sideBackdrop').onclick = () => document.getElementById('sidebar').classList.remove('open');
  document.getElementById('fabReport').onclick = () => IncidentForm.open();
  document.getElementById('topDateRange').onclick = () => DateFilterModal.open();
  document.getElementById('btnThemeToggle').onclick = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    applyTheme(isDark ? 'light' : 'dark');
    if (App.current === 'dashboard' || App.current === 'laporan') Router.muatUlang();
  };

  document.getElementById('btnBell').onclick = async () => {
    try {
      const r = await Q('pendingQueue', {});
      const rows = (r && r.rows) || [];
      const m = UI.modal({
        title: `Antrean Persetujuan (${rows.length})`,
        body: rows.length ? table([
          { label: 'Berkas', render: x => `<b class="mono">${esc(x.nomor)}</b><div class="small muted">${esc(x.judul)}</div>` },
          { label: 'Modul', render: x => `<span class="pill pill-neutral pill-plain">${esc(x.kategori || x.sheet)}</span>` },
          { label: 'Staff', render: x => esc(x.pembuat) },
          { label: 'Tanggal', render: x => fmtDate(x.tanggal) }
        ], rows, x => `<button class="btn btn-primary btn-sm" data-open-q>Buka</button>`) : UI.emptyState('Tidak ada berkas menunggu persetujuan.'),
        footer: `<button class="btn btn-outline" data-x>Tutup</button>`
      });
      m.root.querySelectorAll('[data-open-q]').forEach(b => b.onclick = () => { m.close(); location.hash = '#/persetujuan'; });
      m.root.querySelector('[data-x]').onclick = () => m.close();
    } catch (err) { UI.toast(err.message, 'err'); }
  };

  document.getElementById('globalSearch').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      App.query = e.target.value.toLowerCase();
      Object.values(App.HST).forEach(st => { if (st && typeof st === 'object' && 'q' in st) st.q = App.query; });
      Router.muatUlang();
    }
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  bindStaticEvents();
  applyTheme(localStorage.getItem('sf_theme_mode') || 'light');
  window.addEventListener('hashchange', () => Router.tampilkan());

  const punyaSesi = !!Auth.session();
  const bootLama = Auth.bootTersimpan();

  if (punyaSesi && bootLama) {
    // F5 tanpa menunggu: gambar instan dari boot tersimpan + SWR sessionStorage
    SesiTerapkanBoot(bootLama);
    Data.pulihkanSesi();
    await Router.tampilkan();
    jalankanPrefetchIdle();
    startPollingAdaptif();

    API.panggil('auth.boot', {}, { diam: true }).then(b => {
      if (b && hashData(b) !== hashData(bootLama)) {
        Auth.simpanBoot(b);
        SesiTerapkanBoot(b);
        renderNav();
      }
    }).catch(er => {
      if (er.code === 'AUTH_REQUIRED') Auth.berakhir(er.message);
    });
  } else if (punyaSesi) {
    try {
      const b = await Q('auth.boot', {});
      Auth.simpanBoot(b);
      SesiTerapkanBoot(b);
      await Router.tampilkan();
      jalankanPrefetchIdle();
      startPollingAdaptif();
    } catch (er) {
      if (er.code === 'AUTH_REQUIRED') Auth.berakhir(er.message);
      else await Router.tampilkan();
    }
  } else {
    await Router.tampilkan();
  }
});
