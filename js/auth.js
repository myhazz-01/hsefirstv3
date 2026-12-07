/* ============================================================
   SAFETY FIRST — Sesi & Boot Cepat (GAS Scale Turbo 2)
   - Login 1 panggilan dengan _sesudah (auth.boot + dashboard)
   - F5 tanpa menunggu dari boot_<uid> di sessionStorage
   - Sliding session tokenBaru otomatis
   ============================================================ */
const Auth = (function () {
  const KEY = 'sf_session_v1';

  function session() {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; }
  }
  function set(s) {
    localStorage.setItem(KEY, JSON.stringify(s));
    if (s && s.token) API.token = s.token;
  }
  function token() {
    const s = session();
    return (s && s.token) || '';
  }
  function uid() {
    const u = user();
    return u ? (u.id || u.email || '') : '';
  }
  function simpanToken(newTok) {
    const s = session();
    if (s && newTok) {
      s.token = newTok;
      localStorage.setItem(KEY, JSON.stringify(s));
    }
    API.token = newTok || '';
  }
  function bootTersimpan() {
    try {
      const id = uid();
      if (!id) return null;
      return JSON.parse(sessionStorage.getItem('boot_' + id) || 'null');
    } catch (e) { return null; }
  }
  function simpanBoot(b) {
    try {
      const id = uid();
      if (id && b) sessionStorage.setItem('boot_' + id, JSON.stringify(b));
    } catch (e) {}
  }
  function clear() {
    const id = uid();
    if (typeof Data !== 'undefined' && Data.hapusSemua) Data.hapusSemua();
    try { if (id) sessionStorage.removeItem('boot_' + id); } catch (e) {}
    localStorage.removeItem(KEY);
    API.token = '';
  }
  function berakhir(msg) {
    clear();
    if (window.UI && UI.toast) UI.toast(msg || 'Sesi berakhir. Silakan masuk ulang.', 'err');
    if (typeof showLogin === 'function') showLogin();
  }

  async function login(email, nama, extraSesudah) {
    clear();
    const sesudah = [['auth.boot', {}]].concat(extraSesudah || []);
    try {
      const res = await T('auth.login', { email, nama }, { lengkap: true, sesudah });
      set({ token: res.data.token, user: res.data.user });
      const bootRes = res.sesudah && res.sesudah[0];
      if (bootRes && bootRes.ok) {
        simpanBoot(bootRes.data);
      }
      if (res.sesudah && res.sesudah.length > 1) {
        // Isi cache SWR dari _sesudah[1..] agar dashboard tampil 0 panggilan tambahan
        Data.setelahTulis(sesudah, res.sesudah);
      }
      return { success: true, user: res.data.user, boot: bootRes && bootRes.ok ? bootRes.data : null };
    } catch (err) {
      return { success: false, message: err.message || 'Gagal masuk.' };
    }
  }

  async function logout() {
    try { await T('logout', {}, { diam: true }); } catch (e) {}
    clear();
  }

  function user() { const s = session(); return s ? s.user : null; }
  function isOwner() { const u = user(); return !!(u && u.peran === 'owner'); }
  function can(roles) { const u = user(); return !!(u && roles.indexOf(u.peran) >= 0); }

  // Pulihkan token ke API saat script dimuat
  const s0 = session();
  if (s0 && s0.token) API.token = s0.token;

  return {
    session, set, clear, token, uid, simpanToken,
    bootTersimpan, simpanBoot, berakhir,
    login, logout, user, isOwner, can
  };
})();
