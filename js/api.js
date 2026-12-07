/* ============================================================
   SAFETY FIRST — Klien API & Lapisan Data (GAS Scale Turbo 2)
   - POST text/plain;charset=utf-8 (tanpa preflight CORS)
   - SWR 30 detik + dedupe in-flight + epoch tulis
   - Batcher per tik (maks. 10 aksi baca -> 1 POST)
   - _sesudah (tulis + baca ulang dalam 1 eksekusi)
   - sessionStorage per pengguna (F5 tanpa menunggu)
   ============================================================ */

function debounce(fn, ms) {
  var t;
  return function () {
    var a = arguments, s = this;
    clearTimeout(t);
    t = setTimeout(function () { fn.apply(s, a); }, ms);
  };
}
function hashData(d) {
  var s = JSON.stringify(d) || '', h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return h;
}
function jeda(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

function ApiError(code, message, fields) {
  this.code = code || 'SERVER';
  this.message = message || 'Terjadi kesalahan.';
  this.fields = fields || null;
}
ApiError.prototype = Object.create(Error.prototype);

var BACA = {};
function aksiBaca(daftar) {
  daftar.split(/\s+/).forEach(function (a) { if (a) BACA[a] = 1; });
}
aksiBaca('config auth.boot me dashboard list detail dropdowns pendingQueue exportCsv opsi.list kpi.history refreshCache');

var Muat = {
  n: 0,
  mulai: function () {
    this.n++;
    var el = document.getElementById('topLoader');
    if (el) el.classList.remove('hidden');
  },
  selesai: function () {
    this.n = Math.max(0, this.n - 1);
    if (this.n === 0) {
      var el = document.getElementById('topLoader');
      if (el) el.classList.add('hidden');
    }
  }
};

var API = {
  token: '',
  putus: false,
  lastMs: 0,
  versiServer: '',

  panggil: function (action, payload, o) {
    o = o || {};
    var self = this;
    var reqPayload = Object.assign({}, payload || {});
    if (o.sesudah) reqPayload._sesudah = o.sesudah;
    var req = { action: action, token: this.token || (window.Auth && Auth.token ? Auth.token() : ''), payload: reqPayload };
    if (!o.diam) Muat.mulai();

    return this._kirim(req, o, 0).then(function (res) {
      if (!o.diam) Muat.selesai();
      if (res.tokenBaru) {
        self.token = res.tokenBaru;
        if (window.Auth && Auth.simpanToken) Auth.simpanToken(res.tokenBaru);
      }
      if (res.ms != null) self.lastMs = res.ms;
      if (res.v) self.versiServer = res.v;
      if (res.nq > 0) kurasNotif();
      if (!res.ok) {
        var er = res.error || { message: res.message };
        if (er.code === 'AUTH_REQUIRED' && action !== 'auth.login' && action !== 'login') {
          if (window.Auth && Auth.berakhir) Auth.berakhir(er.message);
        }
        throw new ApiError(er.code, er.message, er.fields);
      }
      if (!BACA[action] && action !== 'batch') {
        Data.setelahTulis(o.sesudah, res.sesudah);
      }
      return o.lengkap ? res : res.data;
    }, function (err) {
      if (!o.diam) Muat.selesai();
      throw err instanceof ApiError ? err : new ApiError('JARINGAN', (err && err.message) || 'Koneksi gagal.');
    });
  },

  _kirim: function (req, o, coba) {
    var self = this;
    var ctrl = window.AbortController ? new AbortController() : null;
    var batas = setTimeout(function () { if (ctrl) ctrl.abort(); }, o.batasMs || 45000);
    var bolehUlang = BACA[req.action] || req.action === 'batch';

    return fetch(CONFIG.GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(req),
      redirect: 'follow',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      clearTimeout(batas);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (t) {
      try { return JSON.parse(t); }
      catch (e) { throw new Error('Respons bukan JSON. Periksa URL /exec di js/config.js dan akses "Anyone".'); }
    }).then(function (res) {
      self.putus = false;
      if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) {
        return jeda(700 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
      }
      return res;
    }, function (err) {
      clearTimeout(batas);
      if (bolehUlang && coba < 2) {
        return jeda(600 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
      }
      self.putus = true;
      throw new ApiError('JARINGAN', err && err.name === 'AbortError' ? 'Server tidak merespons (batas waktu). Coba lagi.' : 'Tidak dapat terhubung ke server.');
    });
  },

  hangatkan: function (lingkup) {
    try {
      if (!CONFIG.GAS_URL || CONFIG.GAS_URL.indexOf('XXXXXXXX') >= 0) return;
      var k = 'warm_' + lingkup, t = +sessionStorage.getItem(k) || 0;
      if (Date.now() - t < 240000) return;
      sessionStorage.setItem(k, String(Date.now()));
      fetch(CONFIG.GAS_URL + '?w=' + encodeURIComponent(lingkup), { mode: 'no-cors' }).catch(function () {});
    } catch (e) {}
  }
};

var kurasNotif = debounce(function () {
  API.panggil('notif.kuras', {}, { diam: true }).catch(function () {});
}, 600);

var Data = {
  c: {},
  inflight: {},
  epoch: 0,
  dipakai: {},
  antre: null,
  SEGAR: 30000,

  kunci: function (a, p) { return a + '|' + JSON.stringify(p || {}); },

  ambil: function (a, p, o) {
    o = o || {};
    var k = this.kunci(a, p), e = this.c[k], segar = o.ttl == null ? this.SEGAR : o.ttl;
    this.dipakai[k] = 1;
    if (e && !o.paksa && !e.tulis) {
      if (e.basi || (Date.now() - e.t > segar)) this._jaringan(a, p, k, true);
      return Promise.resolve(e.d);
    }
    return this._jaringan(a, p, k, false, o.paksa);
  },

  _jaringan: function (a, p, k, latar, paksa) {
    var self = this, ep = this.epoch;
    if (this.inflight[k]) return this.inflight[k];
    var payload = paksa ? Object.assign({ _fresh: true }, p || {}) : (p || {});
    var pr = this._antre(a, payload, latar).then(function (d) {
      delete self.inflight[k];
      if (ep !== self.epoch && latar) return d;
      var lama = self.c[k], h = hashData(d);
      self.c[k] = { d: d, t: Date.now(), h: h };
      self.simpanSesi();
      if (latar && lama && lama.h !== h && self.dipakai[k] && window.Router && Router.segarkanDiam) {
        Router.segarkanDiam();
      }
      return d;
    }, function (er) {
      delete self.inflight[k];
      if (latar) return null;
      throw er;
    });
    this.inflight[k] = pr;
    return pr;
  },

  _antre: function (a, p, diam) {
    var self = this;
    return new Promise(function (ok, gagal) {
      if (!self.antre) {
        self.antre = [];
        setTimeout(function () { self._kirimAntre(); }, 0);
      }
      self.antre.push({ a: a, p: p, ok: ok, gagal: gagal, diam: diam });
    });
  },

  _kirimAntre: function () {
    var q = this.antre;
    this.antre = null;
    while (q && q.length) {
      var paket = q.splice(0, 10);
      if (paket.length === 1) {
        var j = paket[0];
        API.panggil(j.a, j.p, { diam: j.diam }).then(j.ok, j.gagal);
        continue;
      }
      (function (paket) {
        API.panggil('batch', {
          calls: paket.map(function (j) { return { action: j.a, payload: j.p }; })
        }, { diam: paket.every(function (j) { return j.diam; }) }).then(function (hasil) {
          paket.forEach(function (j, i) {
            var r = (hasil && hasil[i]) || {};
            if (r.tokenBaru) {
              API.token = r.tokenBaru;
              if (window.Auth && Auth.simpanToken) Auth.simpanToken(r.tokenBaru);
            }
            if (r.ok) j.ok(r.data);
            else {
              var er = r.error || {};
              if (er.code === 'AUTH_REQUIRED' && window.Auth && Auth.berakhir) Auth.berakhir(er.message);
              j.gagal(new ApiError(er.code, er.message));
            }
          });
        }, function (er) {
          paket.forEach(function (j) { j.gagal(er); });
        });
      })(paket);
    }
  },

  setelahTulis: function (minta, hasil) {
    this.epoch++;
    var c = this.c, self = this;
    Object.keys(c).forEach(function (k) { c[k].basi = true; c[k].tulis = true; });
    (hasil || []).forEach(function (r, i) {
      var q = minta && minta[i];
      if (r && r.ok && q) {
        var key = self.kunci(q[0], q[1] || {});
        self.c[key] = { d: r.data, t: Date.now(), h: hashData(r.data) };
      }
    });
    this.simpanSesi();
  },

  hapusSemua: function () {
    this.c = {};
    this.inflight = {};
    this.dipakai = {};
    this.epoch++;
    try {
      var uid = (window.Auth && Auth.uid) ? Auth.uid() : '';
      if (uid) sessionStorage.removeItem('swr_' + uid);
    } catch (e) {}
  },

  prefetch: function (daftar, segera) {
    var self = this;
    var f = function () {
      (daftar || []).forEach(function (x) {
        var k = self.kunci(x[0], x[1] || {});
        if (!self.c[k] && !self.inflight[k]) self._jaringan(x[0], x[1] || {}, k, true);
      });
    };
    if (segera) f();
    else if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 2500 });
    else setTimeout(f, 900);
  },

  simpanSesi: debounce(function () {
    try {
      var uid = (window.Auth && Auth.uid) ? Auth.uid() : '';
      if (!uid) return;
      var o = {};
      Object.keys(Data.c).sort(function (a, b) { return Data.c[b].t - Data.c[a].t; }).slice(0, 30).forEach(function (k) {
        o[k] = Data.c[k];
      });
      sessionStorage.setItem('swr_' + uid, JSON.stringify(o));
    } catch (e) {}
  }, 800),

  pulihkanSesi: function () {
    try {
      var uid = (window.Auth && Auth.uid) ? Auth.uid() : '';
      if (!uid) return;
      var o = JSON.parse(sessionStorage.getItem('swr_' + uid) || '{}');
      Object.keys(o).forEach(function (k) {
        o[k].basi = true;
        Data.c[k] = o[k];
      });
    } catch (e) {}
  }
};

function Q(a, p, o) { return Data.ambil(a, p, o); }
function T(a, p, o) { return API.panggil(a, p, o); }

// Pembungkus kompatibilitas untuk panggilan lama
var Api = {
  get: function (action, params) {
    return Q(action, params || {}).then(function (d) { return Object.assign({ success: true, data: d }, d && typeof d === 'object' && !Array.isArray(d) ? d : {}); })
      .catch(function (e) { return { success: false, message: e.message }; });
  },
  post: function (action, data, opts) {
    return T(action, data || {}, opts || {}).then(function (d) { return Object.assign({ success: true, data: d }, d && typeof d === 'object' && !Array.isArray(d) ? d : {}); })
      .catch(function (e) { return { success: false, message: e.message }; });
  },
  list: function (sheet, status) {
    return Q('list', status ? { sheet: sheet, status: status } : { sheet: sheet }).then(function (d) {
      return { success: true, data: (d && (d.rows || d.data)) || [] };
    }).catch(function (e) { return { success: false, message: e.message }; });
  },
  detail: function (sheet, id) {
    return Q('detail', { sheet: sheet, id: id }).then(function (d) {
      return { success: true, data: d };
    }).catch(function (e) { return { success: false, message: e.message }; });
  }
};
