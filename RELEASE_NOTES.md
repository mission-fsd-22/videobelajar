# Catatan Rilis VideoBelajar V.A.1.0.0

Rilis ini mencakup pengalaman dasar untuk menjelajahi kelas dan mengakses akun VideoBelajar.

## Sorotan

- **Katalog kelas responsif:** Explore video course di Beranda, filter berdasarkan kategori, dan buka detail video course.
- **Akses akun:** Daftar atau masuk melalui Google dengan verifikasi token dan sesi di server atau dengan penyimpanan di localStorage
- **Pengunjung publik:** Di Beranda, header menampilkan akses Login dan Register; katalog dan detail video course dapat dijelajahi tanpa masuk.
- **Pengguna yang sudah masuk:** Di Beranda, header menampilkan menu akun dengan opsi Logout dan mengenali status masuk saat halaman dimuat kembali.

## Persyaratan menjalankan aplikasi

**Google OAuth Web Client ID wajib disiapkan.** Server tidak akan berjalan tanpa `GOOGLE_WEB_CLIENT_ID` yang valid, termasuk saat hanya ingin mencoba akun demo. Salin `.env.example` menjadi `.env`, isi variabel tersebut dengan Web Client ID, dan daftarkan origin aplikasi yang tepat di Google. Lihat [panduan server](server/README.md) untuk detail menjalankan aplikasi.

## Artefak proyek

Checkpoint, tiket, dan bukti pengujian proyek tersedia di [repositori VideoBelajar Artifacts](https://github.com/mission-fsd-22/videobelajar_artifacts).
