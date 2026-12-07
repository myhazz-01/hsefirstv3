/* ============================================================
   Utilitas UI: modal, drawer, toast, pill, tabel, Excel, Print
   ============================================================ */
const UI = (function () {
  function icon(path, size) {
    return `<svg viewBox="0 0 24 24" width="${size || 16}" height="${size || 16}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  }

  function statusPill(status, map) {
    const source = map || CONFIG.STATUS;
    const s = source[status] || { label: status || '—', cls: 'pill-neutral' };
    return `<span class="pill ${s.cls}">${esc(s.label)}</span>`;
  }

  function avatar(name) {
    const parts = String(name || '?').trim().split(/\s+/);
    const ini = ((parts[0] && parts[0][0]) || '?') + (parts[1] && parts[1][0] ? parts[1][0] : '');
    return `<div class="avatar">${esc(ini.toUpperCase())}</div>`;
  }

  function toast(msg, type) {
    const root = document.getElementById('toastRoot');
    const t = document.createElement('div');
    t.className = 'toast ' + (type || '');
    t.textContent = msg;
    root.appendChild(t);
    setTimeout(() => t.remove(), 3400);
  }

  function modal({ title, body, footer, wide }) {
    const root = document.getElementById('modalRoot');
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `<div class="modal" style="${wide ? 'max-width:880px' : ''}">
      <div class="modal-head"><h3>${title || ''}</h3>
        <button class="btn-ghost-icon" data-close>${icon('M18 6 6 18M6 6l12 12', 18)}</button></div>
      <div class="modal-body">${body || ''}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
    root.appendChild(overlay);
    function close() { overlay.remove(); document.removeEventListener('keydown', onEsc); }
    function onEsc(e) { if (e.key === 'Escape') close(); }
    overlay.querySelector('[data-close]').onclick = close;
    overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onEsc);
    return { close, root: overlay };
  }

  function confirm({ title, message, confirmLabel, danger }) {
    return new Promise(resolve => {
      const m = modal({
        title: title || 'Konfirmasi',
        body: `<p style="color:var(--text-2)">${message || 'Yakin tindakan ini dilanjutkan?'}</p>`,
        footer: `<button class="btn btn-outline" data-x>Batal</button>
                 <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-y>${confirmLabel || 'Ya, Lanjutkan'}</button>`
      });
      m.root.querySelector('[data-x]').onclick = () => { resolve(false); m.close(); };
      m.root.querySelector('[data-y]').onclick = () => { resolve(true); m.close(); };
    });
  }

  function drawer({ title, body, footer }) {
    const root = document.getElementById('drawerRoot');
    const overlay = document.createElement('div');
    overlay.className = 'drawer-overlay';
    const d = document.createElement('div');
    d.className = 'drawer';
    d.innerHTML = `<div class="card-head"><h3>${title || ''}</h3><button class="btn-ghost-icon" data-close>${icon('M18 6 6 18M6 6l12 12', 18)}</button></div>
      <div>${body || ''}</div>${footer ? `<div class="mt-2">${footer}</div>` : ''}`;
    root.appendChild(overlay); root.appendChild(d);
    function close() { overlay.remove(); d.remove(); }
    d.querySelector('[data-close]').onclick = close;
    overlay.onclick = close;
    return { close, root: d };
  }

  function downloadCSV(filename, csv) {
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }

  // Ekspor Excel (.xls) rapi dengan judul, rentang tanggal, dan tabel terformat
  function downloadExcel(filename, title, subtitle, columns, rows) {
    const ths = columns.map(c => `<th style="background:#4F46E5;color:#FFFFFF;font-weight:bold;padding:8px;border:1px solid #CBD5E1;text-align:left">${esc(c.label)}</th>`).join('');
    const trs = rows.map(r => `<tr>${columns.map(c => {
      const val = c.val ? c.val(r) : (r[c.key] != null ? r[c.key] : '');
      return `<td style="padding:6px 8px;border:1px solid #CBD5E1;vertical-align:top">${esc(val)}</td>`;
    }).join('')}</tr>`).join('');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>table{border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt}</style></head><body>
      <table>
        <tr><td colspan="${columns.length}" style="font-size:15pt;font-weight:bold;color:#0F172A;padding:6px 0">${esc(title)}</td></tr>
        <tr><td colspan="${columns.length}" style="font-size:10pt;color:#475569;padding-bottom:10px">${esc(subtitle)}</td></tr>
        <thead><tr>${ths}</tr></thead>
        <tbody>${trs}</tbody>
      </table></body></html>`;
    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.xls') ? filename : filename + '.xls';
    a.click();
    URL.revokeObjectURL(url);
  }

  function dateRangeBounds(preset) {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    const fmt = dt => dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
    if (preset === 'mingguan') {
      const day = (now.getDay() + 6) % 7; // Senin awal minggu
      const start = new Date(y, m, d - day);
      const end = new Date(y, m, d);
      return { start: fmt(start), end: fmt(end), label: 'Minggu Ini' };
    }
    if (preset === 'bulanan') {
      return { start: fmt(new Date(y, m, 1)), end: fmt(new Date(y, m + 1, 0)), label: 'Bulan Ini' };
    }
    if (preset === 'tahunan') {
      return { start: y + '-01-01', end: y + '-12-31', label: 'Tahun ' + y };
    }
    return { start: '', end: '', label: 'Semua Periode' };
  }

  function filterByDate(rows, start, end, dateKeys) {
    if (!start && !end) return rows;
    const keys = dateKeys || ['tanggal', 'tglMulai', 'tglTerima', 'updatedAt', 'createdAt'];
    return (rows || []).filter(r => {
      let raw = '';
      for (const k of keys) {
        if (r[k]) { raw = String(r[k]).slice(0, 10); break; }
      }
      if (!raw || !/^\d{4}-\d{2}-\d{2}/.test(raw)) return true;
      if (start && raw < start) return false;
      if (end && raw > end) return false;
      return true;
    });
  }

  function formData(form) {
    const out = {};
    form.querySelectorAll('[name]').forEach(n => {
      if (n.type === 'checkbox') out[n.name] = n.checked ? (n.value || true) : '';
      else out[n.name] = n.value.trim();
    });
    return out;
  }

  function emptyState(text) {
    return `<div class="empty-state">
      <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="#94A3B8" stroke-width="1.5"><path d="M21 8v13H3V8M1 3h22v5H1zM10 12h4"/></svg>
      <div>${text || 'Belum ada data. Tambahkan entri baru melalui tombol di atas.'}</div></div>`;
  }

  function statCard({ label, value, small, icon, tone, foot }) {
    return `<div class="stat-card">
      <div class="stat-top"><span class="stat-label">${label}</span>
        <span class="stat-icon ic-${tone || 'indigo'}">${icon || ''}</span></div>
      <div class="stat-value">${value}${small ? `<small>${small}</small>` : ''}</div>
      ${foot ? `<div class="stat-foot">${foot}</div>` : ''}
    </div>`;
  }

  return {
    icon, statusPill, avatar, toast, modal, confirm, drawer,
    downloadCSV, downloadExcel, dateRangeBounds, filterByDate,
    formData, emptyState, statCard
  };
})();
