# VideoBelajar

VideoBelajar adalah aplikasi web pembelajaran dengan Beranda untuk menjelajahi katalog video course, halaman akun, dan server Node.js untuk autentikasi Google. Antarmukanya responsif untuk desktop dan perangkat seluler.

Versi saat ini: **V.A.1.0.0** — lihat [catatan rilis](RELEASE_NOTES.md). Dokumen perencanaan, tiket, dan bukti pengujian tersedia di [repositori artefak](https://github.com/mission-fsd-22/videobelajar_artifacts).

## Fitur yang sudah dibuat

- **Beranda dan katalog:** Katalog dari [data JSON lokal](data/course-catalog.json), filter kategori melalui tab, header, atau footer, serta dialog detail course yang menampilkan deskripsi, instruktur, rating, dan harga.
- **Pengunjung publik:** Dapat membuka Beranda dan detail course tanpa masuk. Header menyediakan tautan Login dan Register.
- **Akun demo:** Form Register dan Login dengan validasi. Data akun dan status masuk demo disimpan di `localStorage` browser untuk kebutuhan demonstrasi, bukan akun yang disimpan di server.
- **Masuk dengan Google:** Google Identity Services di halaman Login dan Register, verifikasi ID token di server, sesi berbasis cookie, dan Logout. Beranda menampilkan menu akun saat pengguna sudah masuk melalui Google atau akun demo.
- **Newsletter lokal:** Formulir memvalidasi alamat email dan menyimpan pendaftaran di `localStorage` browser. Belum ada layanan pengiriman email.
- **Navigasi dan respons server:** Header bersama, route Beranda kanonis (`/beranda`), halaman kesalahan 4xx/5xx, dan Content Security Policy pada dokumen yang dilayani server.

## Menjalankan secara lokal

Gunakan Node.js 24 dan jalankan perintah berikut dari root repositori:

```sh
npm ci
cp .env.example .env
```

Isi `GOOGLE_WEB_CLIENT_ID` di `.env` dengan **Google OAuth Web Client ID** yang valid. Daftarkan origin lokal `http://127.0.0.1:3000` sebagai authorized JavaScript origin di konfigurasi Google untuk memakai tombol masuk Google. **Client ID wajib diisi agar server dapat berjalan**, termasuk saat hanya mencoba alur akun demo. File `.env` diabaikan oleh Git.

```sh
npm start
```

Buka `http://127.0.0.1:3000/beranda`. Halaman akun tersedia di `/login/` dan `/register/`. Untuk port atau HTTPS lain, lihat [panduan server](server/README.md).

## Struktur utama

| Lokasi | Isi |
| --- | --- |
| `beranda/`, `login/`, `register/` | Halaman dan interaksi pengguna |
| `data/course-catalog.json`, `assets/` | Data contoh course dan aset tampilan |
| `server/` | Server HTTP, autentikasi Google, sesi, CSP, dan halaman kesalahan |
| `tests/` | Pengujian browser dan server |

## Pemeriksaan pengembangan

- `npm run check` memeriksa format dengan Prettier dan JavaScript dengan ESLint.
- `npm run test:m3` menjalankan pengujian browser untuk alur dasar situs.
- `npm run test:m4-wp11` menguji API autentikasi dan sesi dengan verifier terkontrol.
- `npm run test:m4-wp12` dan `npm run test:m4-wp13` menguji alur browser akun dan integrasi.

Gunakan `npm run format` untuk memformat JavaScript, CSS, dan HTML setelah mengubah source. Beberapa file lama yang belum diubah dikecualikan dalam `.prettierignore`; jika file tersebut diedit, format file itu sebelum menjalankan pemeriksaan. `.gitattributes` menjaga line ending source tetap konsisten di Windows.
