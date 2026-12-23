# Spesifikasi Figma — VideoBelajar 1.0 (Copy)

Sumber: [Figma VideoBelajar 1.0 (Copy)](https://www.figma.com/design/IufFgHHmVZ2380zb1yjjlX/VideoBelajar-1.0--Copy-?node-id=3-7). Pemeriksaan dilakukan pada halaman **✨ Design** dan mode **Present**. Dokumen ini mencatat hal yang tampak pada desain; perilaku yang belum terbukti dibedakan dari interaksi yang teruji.

## Ketentuan aset template

Menurut arahan class manager, implementasi **wajib memakai aset yang sudah dibuat di template Figma**, termasuk logo, gambar hero, gambar kartu course, avatar/foto instruktur, dan ikon yang terlihat pada frame terkait. Tautan yang diberikan untuk aset dan komponen template: [Style Guide VideoBelajar](https://www.figma.com/design/IufFgHHmVZ2380zb1yjjlX/VideoBelajar-1.0--Copy-?node-id=118-5750).

Aset visual yang sudah tersedia di folder `assets/` dicantumkan di bawah. Jika ada aset tambahan yang diperlukan, ekspor dari layer sumber Figma dan simpan sebagai file lokal proyek. Jangan mengganti foto atau ilustrasi template dengan bentuk CSS, simbol teks, emoji, atau gambar lain. Teks, layout, dan perilaku tetap perlu diimplementasikan sebagai HTML/CSS/JavaScript responsif, bukan sebagai satu gambar hasil ekspor frame.

**Status saat ini:** file HTML prototipe v1 sudah tidak ada di workspace. Aset visual untuk Login, Register, dan Beranda sudah tersedia secara lokal sebagaimana dirinci berikut. Rujuk [inventaris aset](../../assets/asset-inventory.md) untuk sumber layer dan pemakaian setiap file.

### Aset lokal yang tersedia

Semua tautan berikut menunjuk ke file di folder `assets/` dan dapat dipakai pada layout desktop maupun mobile sesuai frame.

| Area | Aset |
| --- | --- |
| Header Login, Register, Beranda; footer Beranda | [Logo videobelajar](../../assets/videobelajar-logo.svg) |
| Tombol Google pada Login dan Register | [Ikon Google](../../assets/google-icon.svg) |
| Input kata sandi pada Login dan Register | [Ikon mata tertutup](../../assets/eye-off-icon.svg) |
| Nomor HP dan Jenis Kelamin pada Register mobile | [Bendera Indonesia](../../assets/indonesia-flag.svg), [panah dropdown](../../assets/dropdown-arrow.svg) |
| Header Beranda | [Avatar profil desktop](../../assets/profile-avatar.png), [ikon menu mobile](../../assets/menu-icon.svg) |
| Hero dan newsletter Beranda | [Foto hero](../../assets/hero.jpg), [foto banner newsletter](../../assets/newsletter-banner.jpg) |
| Rating kartu course | [Bintang penuh](../../assets/rating-star-full.svg), [setengah](../../assets/rating-star-half.svg), [kosong](../../assets/rating-star-empty.svg) |
| Footer Beranda | [LinkedIn](../../assets/social-linkedin.svg), [Facebook](../../assets/social-facebook.svg), [Instagram](../../assets/social-instagram.svg), [Twitter](../../assets/social-twitter.svg), [panah footer mobile](../../assets/footer-arrow-right.svg) |

Cover dan avatar berikut dipasangkan menurut posisi sembilan kartu pada Beranda desktop. Pada mobile, kartu ditampilkan dalam satu kolom dengan urutan yang sama.

| Kartu | Cover | Avatar instruktur |
| --- | --- | --- |
| Baris 1, kolom 1 | [Cover 03](../../assets/course-cover-03.jpg) | [Avatar 01](../../assets/instructor-avatar-01.png) |
| Baris 1, kolom 2 | [Cover 01](../../assets/course-cover-01.jpg) | [Avatar 02](../../assets/instructor-avatar-02.png) |
| Baris 1, kolom 3 | [Cover 02](../../assets/course-cover-02.jpg) | [Avatar 03](../../assets/instructor-avatar-03.png) |
| Baris 2, kolom 1 | [Cover 04](../../assets/course-cover-04.jpg) | [Avatar 04](../../assets/instructor-avatar-04.png) |
| Baris 2, kolom 2 | [Cover 05](../../assets/course-cover-05.jpg) | [Avatar 05](../../assets/instructor-avatar-05.png) |
| Baris 2, kolom 3 | [Cover 06](../../assets/course-cover-06.jpg) | [Avatar 06](../../assets/instructor-avatar-06.png) |
| Baris 3, kolom 1 | [Cover 07](../../assets/course-cover-07.jpg) | [Avatar 07](../../assets/instructor-avatar-07.png) |
| Baris 3, kolom 2 | [Cover 08](../../assets/course-cover-08.jpg) | [Avatar 08](../../assets/instructor-avatar-08.png) |
| Baris 3, kolom 3 | [Cover 10](../../assets/course-cover-10.jpg) | [Avatar 03](../../assets/instructor-avatar-03.png) dipakai ulang |

**Aset yang belum tersedia:** ikon mata terbuka tidak ditemukan pada frame yang diperiksa dan belum ada sebagai file lokal. Jika kontrol visibilitas kata sandi dibuat interaktif, tentukan ikon untuk keadaan terbuka sebelum implementasi.

## Cakupan frame

Mode Present menampilkan 10 frame dalam urutan berikut.

| Urutan | Frame yang terlihat | Keadaan |
| --- | --- | --- |
| 1 | Login desktop | Form kosong |
| 2 | Login mobile | Form kosong |
| 3 | Register desktop | Form kosong |
| 4 | Register mobile | Form kosong |
| 5 | Login desktop | Contoh form terisi |
| 6 | Login mobile | Contoh form terisi |
| 7 | Register desktop | Contoh form terisi |
| 8 | Register mobile | Contoh form terisi |
| 9 | Beranda desktop | Halaman panjang |
| 10 | Beranda mobile | Halaman panjang |

Frame login mobile yang dipilih di editor berukuran **360 × 800 px**. Halaman beranda mobile memakai satu kolom, sedangkan beranda desktop memakai tiga kolom kartu pada area konten yang terlihat.

## Requirement tampilan

### Login

- Header putih dengan logo teks oranye **videobelajar**; latar halaman krem pucat dan kartu form putih.
- Judul **Masuk ke Akun** dan teks pendamping **Yuk, lanjutin belajarmu di videobelajar.**
- Input wajib **E-Mail** dan **Kata Sandi**, dengan ikon mata pada input kata sandi.
- Tautan **Lupa Password?**
- Tombol utama hijau **Masuk**, tombol sekunder hijau muda **Daftar**, pemisah **atau**, lalu **Masuk dengan Google**.
- Desain desktop dan mobile memuat isi yang sama. Frame 5 dan 6 menunjukkan contoh keadaan ketika email dan kata sandi sudah terisi; ini adalah frame terpisah dalam prototipe, belum terbukti sebagai hasil input pengguna.

### Register

- Header, latar, dan kartu form mengikuti gaya halaman login.
- Judul **Pendaftaran Akun** dan teks pendamping **Yuk, daftarkan akunmu sekarang juga!**
- Input wajib **Nama Lengkap**, **E-Mail**, **No. Hp** dengan bendera Indonesia dan kode negara **+62**, **Kata Sandi**, serta **Konfirmasi Kata Sandi**. Kedua input kata sandi memiliki ikon mata.
- Tautan **Lupa Password?**
- Tombol utama hijau **Daftar**, tombol sekunder hijau muda **Masuk**, pemisah **atau**, lalu **Daftar dengan Google**.
- **Perbedaan yang terlihat:** register mobile memiliki dropdown wajib **Jenis Kelamin** dengan pilihan yang sedang ditampilkan **Wanita**. Field ini tidak terlihat pada frame register desktop. Perlu keputusan produk saat implementasi agar kedua ukuran layar konsisten.
- Frame 7 dan 8 menunjukkan contoh form terisi. Sama seperti login, keadaan ini ditampilkan sebagai frame tersendiri.

### Beranda

- Header memuat logo **videobelajar** dan area profil/avatar. Pada mobile, navigasi dipadatkan di bagian kanan header.
- Hero memakai gambar latar gelap, judul **Revolusi Pembelajaran: Temukan Ilmu Baru melalui Platform Video Interaktif!**, teks pendamping, dan tombol hijau **Temukan Video Course untuk Dipelajari!**
- Bagian **Koleksi Video Pembelajaran Unggulan** mempunyai navigasi kategori **Semua Kelas**, **Pemasaran**, **Desain**, **Pengembangan Diri**, dan **Bisnis**. **Semua Kelas** tampak sebagai tab aktif.
- Kartu course menampilkan gambar, judul, ringkasan, identitas instruktur, rating, dan harga. Konten contoh yang berulang terlihat bertajuk **Big 4 Auditor Financial Analyst**, instruktur **Jenna Ortega**, rating **3.5 (86)**, dan harga **Rp 300K**.
- Desktop menata kartu dalam tiga kolom. Mobile menumpuk kartu dalam satu kolom.
- Bagian newsletter mempunyai judul **Mau Belajar Lebih Banyak?**, input email berplaceholder **Masukkan Emailmu**, dan tombol **Subscribe**.
- Footer memuat logo, deskripsi singkat, alamat/kontak, kelompok tautan **Kategori**, **Perusahaan**, **Komunitas**, teks hak cipta, serta ikon media sosial.

## Interaksi antar frame dan batas pengamatan

| Kontrol yang diuji di mode Present | Hasil yang teramati |
| --- | --- |
| **Daftar** pada login desktop kosong | Tetap pada frame login; tidak berpindah ke register. |
| **Masuk** dan **Daftar** pada login desktop terisi | Tetap pada frame login; tidak berpindah frame. |
| **Daftar** pada register desktop terisi | Tetap pada frame register. |
| **Subscribe** pada beranda desktop | Tidak ada perubahan frame atau pesan hasil yang terlihat. |

Navigasi yang **berhasil** dalam pemeriksaan ini adalah tombol **Previous frame** dan **Next frame** bawaan penampil Figma. Tombol itu menelusuri 10 frame secara berurutan; urutan frame bukan bukti bahwa tombol di dalam desain sudah terhubung. Tidak ada transisi login → register, register → login, atau login/register → beranda yang berhasil diamati lewat klik tombol desain. Interaksi untuk tautan lupa password, Google, kategori, kartu course, profil, dan ikon mata belum terverifikasi.

## Implikasi untuk implementasi

- Bangun tiga halaman **Login**, **Register**, dan **Beranda** dengan layout desktop serta mobile sesuai frame.
- Implementasikan navigasi login ↔ register dan alur autentikasi menuju beranda berdasarkan kebutuhan produk dari [slide 2–4](slide-2-4-mission-card-3.md), karena koneksi ini tidak berjalan pada prototipe yang diperiksa.
- Tentukan apakah **Jenis Kelamin** memang wajib di semua ukuran layar; desain mobile dan desktop berbeda.
- Perlakukan data course, instruktur, rating, dan harga yang berulang sebagai konten contoh pada desain.
- Tombol newsletter, kategori, kartu course, lupa password, dan Google memerlukan definisi perilaku terpisah bila akan dibuat fungsional; mode Present tidak membuktikan hasilnya.
