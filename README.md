# Safety First — HSE Web App (K3L)

Aplikasi web **Health, Safety & Environment (K3L)** sesuai `PRD - Safety First (HSE Web App).md`:
pencatatan dokumen HIRADC/JSA/PTW, inspeksi lapangan, insiden & RCA/CAPA, manajemen APD,
training & sertifikasi, KPI HSE, laporan, dan alur persetujuan Owner–Staff HSE (RBAC).

Arsitektur mengikuti standar **gas-scale-turbo2** + **gas-pro-api**: frontend statis (GitHub Pages / Vercel) + backend Google Apps Script sebagai **REST API JSON murni** (POST `text/plain` dengan batcher, SWR 30s, cache 2 lapis L1/L2 berversi, DB Unit-of-Work, token HMAC-SHA256, dan antrean notifikasi async).

```
Browser (GitHub Pages / Vercel) ──POST text/plain (batch & _sesudah)──► Google Apps Script (Kode.gs)
   index.html / css / js                                                    doPost / doGet → ContentService JSON
        ▲                                                                        │
        │                                                                      ├─ Google Sheets (15 sheet database)
        │                                                                      ├─ CacheService L1 (tabel) & L2 (respons)
        │                                                                      └─ Antrean Email (MailApp async)
        └── Responsive: desktop sidebar + Mode Terang/Gelap | HP bottom nav + tombol Lapor Insiden
```

## Struktur Folder

```
HSE FIRST V3/
├── README.md                  ← panduan ini
├── gas-backend/
│   ├── appsscript.json        ← manifest Apps Script (Asia/Jakarta, WebApp Anyone)
│   └── Kode.gs                ← backend REST API Turbo 2 + skema 15 Sheets + auto-seed history
└── frontend/                  ← di-deploy ke GitHub Pages / Vercel (JANGAN ikutkan gas-backend/)
    ├── index.html
    ├── css/style.css
    └── js/
        ├── config.js          ← GANTI GAS_URL dengan URL Web App GAS
        ├── api.js             ← klien API Turbo 2 (SWR, batcher, dedupe, _sesudah)
        ├── auth.js            ← sesi token HMAC + boot cache (F5 tanpa menunggu)
        ├── charts.js          ← grafik SVG ringan (terang & gelap)
        ├── ui.js              ← modal, drawer, toast, pill, ekspor Excel .xls & filter tanggal
        └── app.js             ← router instan + modul HSE + pilihan fleksibel + KPI history
```

## Tahap 1 — Deploy Backend (Google Apps Script)

1. Buka https://script.google.com → **New project**.
2. Hapus isi `Code.gs`, tempel seluruh isi `gas-backend/Kode.gs`.
3. Jalankan fungsi **`setupAppEnvironment`** sekali (izinkan saat diminta).
   - Otomatis membuat Spreadsheet database + 12 sheet, folder Drive, dan trigger email harian 07:00 WIB.
   - Lihat log (Execution log) untuk **Spreadsheet ID**; ID juga tersimpan di Script Properties.
4. Deploy → **New deployment** → tipe **Web app**:
   - *Execute as:* **Me (pemilik)**
   - *Who has access:* **Anyone** (frontend statis perlu akses publik ke endpoint JSON)
5. Salin URL `https://script.google.com/macros/s/XXXXXXXX/exec`.
6. Buka `frontend/js/config.js`, ganti `GAS_URL` dengan URL tersebut.
7. (Opsional, untuk pengujian) Jalankan fungsi **`seedDemoData`** dari editor GAS agar tabel terisi contoh data.

### Skema database (Google Sheets)

| Sheet | Isi utama |
| --- | --- |
| `Users_Akun` | Email, nama, peran (owner/staff), status (pending/active/disabled) |
| `Pengaturan` | Nama aplikasi, tema, zona waktu, format tanggal, flag notifikasi |
| `Pekerja_Kontraktor` | Nama, NIK, jenis, instansi, jabatan, sertifikat & masa berlaku |
| `Dokumen_K3` | HIRADC / JSA / PTW + matriks bahaya, APD, uji gas, status approval |
| `Jenis_Inspeksi` | Template inspeksi, parameter & bobot risiko, standar pass minimal |
| `Inspeksi` | Checklist kepatuhan, skor %, temuan + CAPA, status alur |
| `Insiden_Accident` | 8 kategori, kronologi, 5-Why, CAPA, status approval |
| `APD_Master` | Jenis APD, standar, masa baku, cocok untuk pekerjaan |
| `APD_Distribusi` | Pekerja, APD, serial, tanggal terima/expiry, kondisi |
| `Training_Jadwal` | Jadwal induction/toolbox/training, instruktur, peserta, kapasitas |
| `Sertifikat_Pekerja` | Sertifikat/lisensi, lembaga, nomor, masa berlaku, status kritis |
| `KPI_HSE` | Indikator leading/lagging, arah target, target vs realisasi, status |
| `KPI_History` | Riwayat capaian KPI lintas periode (berhasil vs perlu ditingkatkan) |
| `Master_Opsi` | Pilihan dinamis (tambah/hapus) untuk setiap form & dropdown modul |
| `ANTRIAN_NOTIF` | Antrean pengiriman email notifikasi asynchronous di luar jalur simpan |

### Catatan Cache & Pemicu
- Perubahan langsung secara manual di Google Sheets terlihat di aplikasi maksimal setelah 1 jam, atau seketika setelah menekan **Pengaturan → Segarkan Cache Server** (atau menjalankan fungsi `bersihkanCache()` di editor GAS).
- Trigger harian `dailyReminders` dijadwalkan otomatis pukul 07:00 WIB. Jika mengaktifkan trigger `pemicuMenit` (opsional, setiap 1 menit) untuk antrean email & cache warmup, perhatikan kuota trigger akun Google gratis (±90 menit/hari).

### Endpoint API (ringkas)

- **GET** `?action=config|me|dashboard|list&sheet=|detail&sheet=&id=|dropdowns|pendingQueue|exportCsv&sheet=`
- **POST** `{action}`: `login`, `logout`, `save`, `approve`, `reject`, `remove`, `userUpsert`, `userSetStatus`, `settingsUpsert`, `jenisUpsert`, `apdMasterUpsert`, `kpiUpsert`, `sendReminders`, `seedDemoData`
- Aturan CORS: body POST selalu `Content-Type: text/plain;charset=utf-8` (sudah diterapkan di `api.js`).

### Alur RBAC & persetujuan

- Akun **pertama** yang login otomatis menjadi **Owner**. Pendaftar berikutnya berstatus `pending` dan disetujui Owner di modul **Pengaturat → Akun Pengguna**.
- Staff HSE membuat dokumen/temuan/laporan berstatus **Menunggu Persetujuan**; Owner **Setujui** → Final, atau **Kembalikan/Tolak** beserta catatan perbaikan (modul **Pengaturan → Akun Pengguna**).
- Penghapusan data hanya boleh dilakukan **Owner**.
- Email otomatis: berkas menunggu persetujuan (PTW/inspeksi/insiden) serta ringkasan APD & sertifikat ≤30 hari sebelum kedaluwarsa (trigger harian).

> Catatan keamanan v1: login memakai token sesi berbasis email yang disimpan di cache Apps Script,
> bukan Google OAuth penuh. Untuk lingkungan produksi dengan isolasi akun paling ketat, pada
> iterasi lanjut gunakan akses Web App "Anyone with Google account" / OAuth token; struktur
> modul dan tabel di sini tidak perlu diubah.

## Tahap 2 — Deploy Frontend (GitHub Pages)

Panduan lengkap mengikuti skill `github-pages-deploy-guide`. Ringkas:

1. Pastikan hanya isi folder `frontend/` yang di-push (jangan `Kode.gs`).
2. Buat repository **Public** di GitHub (tanpa README awal).
3. Di dalam folder `frontend/`:
   ```bash
   git init
   git add .
   git commit -m "Safety First HSE frontend"
   git branch -M main
   git remote add origin https://github.com/USERNAME/REPO.git
   git push -u origin main
   ```
   Saat diminta password, gunakan **Personal Access Token** (Settings → Developer settings → Tokens, scope `repo`), bukan password akun.
4. Repository **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**, centang *Enforce HTTPS*.
5. Situs live di `https://USERNAME.github.io/REPO/`. Setiap perubahan cukup `git add . && git commit -m "msg" && git push`.

> Uji lokal: buka `frontend/index.html` langsung di browser; ganti `GAS_URL` sebelum pengujian, karena `fetch` butuh endpoint online.

## Modul yang Tersedia

| Modul | Fitur utama |
| --- | --- |
| Dashboard | 8 kartu KPI, tren Near Miss/LTI, donut status PTW, temuan unsafe action/condition, progress KPI, temuan & PTW terbaru, aksi cepat |
| Dokumen K3 | Tab HIRADC/JSA/PTW, filter pencarian & area, form bertahap (informasi → matriks JSA → APD & uji gas), detail dokumen, approval |
| Inspeksi HSE | Statistik kepatuhan, per-jenis inspeksi, checklist parameter, skor %, temuan + CAPA, kelola template (Owner) |
| Insiden & Accident | 8 kategori, form 3 langkah (kejadian → 5-Why → CAPA), detail RCA & tracker CAPA, ekspor CSV, cetak PDF |
| APD Management | Distribusi per pekerja + sisa masa pakai, master APD, matriks kebutuhan per pekerjaan |
| Training & Sertifikasi | Kalender bulan, jadwal sesi, daftar sertifikat dengan hitung hari kedaluwarsa, broadcast pengingat |
| Pekerja & Kontraktor | Profil, NIK, vendor, status lapangan, hitung masa berlaku sertifikat |
| Report & KPI | Tab periode, kartu KPI target vs realisasi, grafik tren, donut inspeksi, tabel indikator, ekspor CSV/PDF |
| Persetujuan | Antrean terpusat, setujui batch, tolak berkas + alasan perbaikan, detail berkas |
| Pengaturan | Nama aplikasi, 5 tema warna, zona waktu/format tanggal, notifikasi Gmail, manajemen akun, matriks RBAC |

## Pengujian (mengacu PRD §8)

1. Buka aplikasi → login Owner pertama; cek semua modul terisi setelah `seedDemoData`.
2. Login akun Staff (pending → disetujui Owner) → buat PTW/temuan/laporan → muncul di antrean Owner.
3. Owner Setujui / Tolak berkas; cek notifikasi email (kotak masuk Owner & pelapor).
4. Uji ekspor CSV tiap modul dan cetak PDF laporan insiden.
5. Tambah jenis inspeksi baru dari modul Inspeksi (Owner).
6. Uji tampilan di HP: bottom nav, tombol **Lapor Insiden**, tabel geser horizontal, formulir bertahap.
7. Jalankan `sendReminders` dari editor GAS untuk memverifikasi email pengingat APD/sertifikat.

## Keterbatasan & Rencana Lanjutan (PRD)

- Ekspor laporan saat ini: **CSV (dibuka Excel)** + **cetak PDF via browser print**; ekspor PDF/XLSX terjadwal dapat ditambah dengan library Sheet API pada iterasi berikutnya.
- WhatsApp notifikasi (Fonnte) dicadangkan untuk tahap lanjutan berbayar, bukan rilis awal.
- Proses berat (laporan bulanan besar) tetap dibaca per sheet; sesuai catatan kapasitas PRD (±100 pekerja, 5–15 inspeksi/hari).
