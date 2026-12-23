# Checklist aset Figma untuk Login, Register, dan Beranda

Sumber: [halaman Design](https://www.figma.com/design/IufFgHHmVZ2380zb1yjjlX/VideoBelajar-1.0--Copy-?node-id=3-7) dan [Style Guide](https://www.figma.com/design/IufFgHHmVZ2380zb1yjjlX/VideoBelajar-1.0--Copy-?node-id=118-5750).

**Cara pakai:** `[x]` berarti file aset sudah ada di folder `assets/`; `[ ]` berarti belum diambil atau belum diverifikasi sebagai file lokal. Centang item setelah file tersedia, lalu tambahkan tautan file dan sumber layer jika sudah diketahui. Satu aset yang dipakai di beberapa tempat cukup dicentang sekali.

## Aset bersama

- [x] Logo `videobelajar` tanpa bingkai komponen — [videobelajar-logo.svg](videobelajar-logo.svg); layer `516:22287`. Dipakai pada header Login, Register, dan Beranda serta footer Beranda.
- [x] Ikon Google berwarna — [google-icon.svg](google-icon.svg); dari instance `logos:google-icon` pada Login. Dipakai pada tombol Google di Login dan Register.
- [x] Ikon mata tertutup — [eye-off-icon.svg](eye-off-icon.svg); dari instance `mdi:eye-off`. Dipakai pada field kata sandi Login dan Register.
- [ ] Ikon mata terbuka — tidak ditemukan pada frame desain maupun pencarian seluruh halaman Figma. Ambil jika kontrol visibilitas kata sandi dibuat interaktif dan sumbernya tersedia.
- [x] Bendera Indonesia — [indonesia-flag.svg](indonesia-flag.svg); layer `506:28657` (`Indonesia (ID)`). Untuk pilihan kode negara pada nomor HP Register mobile.
- [x] Panah pilihan kode negara — [dropdown-arrow.svg](dropdown-arrow.svg); instance `keyboard_arrow_down` pada Register mobile. Dipakai ulang oleh dropdown Jenis Kelamin.
- [x] Panah dropdown Jenis Kelamin — memakai [dropdown-arrow.svg](dropdown-arrow.svg), instance `keyboard_arrow_down` pada Register mobile.

## Beranda: gambar utama dan header

- [x] Foto latar hero — [hero.jpg](hero.jpg); gambar asli dari layer `411:15673`. Desktop dan mobile memakai komposisi yang sama.
- [x] Avatar profil header desktop — [profile-avatar.png](profile-avatar.png); dari layer `410:21485` → `Avatar`. Header mobile memakai ikon menu.
- [x] Foto latar banner newsletter/CTA — [CTA_Banner.jpg](CTA_Banner.jpg); gambar surat di tali yang tampak pada banner desktop dan mobile. Komponen `410:21560` memuat beberapa lapisan gambar; [newsletter-banner.jpg](newsletter-banner.jpg) adalah gambar laci arsip yang tidak tampak pada acuan banner.
- [x] Ikon menu tiga garis — [menu-icon.svg](menu-icon.svg); instance `Dehaze` pada `Nav Mobile` Beranda, layer `473:11038` → `370:15613` → `6594:47652`.

## Beranda: cover course

Kesembilan cover memiliki image fill masing-masing. Urutan berikut mengikuti kartu desktop; mobile menampilkan kartu dalam satu kolom.

- [x] Baris 1 kolom 1, `Cover/03` — [course-cover-03.jpg](course-cover-03.jpg); layer kartu `476:11774`.
- [x] Baris 1 kolom 2, `Cover/01` — [course-cover-01.jpg](course-cover-01.jpg); layer kartu `476:11811`.
- [x] Baris 1 kolom 3, `Cover/02` — [course-cover-02.jpg](course-cover-02.jpg); layer kartu `476:11848`.
- [x] Baris 2 kolom 1, `Cover/04` — [course-cover-04.jpg](course-cover-04.jpg); layer kartu `476:11886`.
- [x] Baris 2 kolom 2, `Cover/05` — [course-cover-05.jpg](course-cover-05.jpg); layer kartu `476:11887`.
- [x] Baris 2 kolom 3, `Cover/06` — [course-cover-06.jpg](course-cover-06.jpg); layer kartu `476:11888`.
- [x] Baris 3 kolom 1, `Cover/07` — [course-cover-07.jpg](course-cover-07.jpg); layer kartu `476:11998`.
- [x] Baris 3 kolom 2, `Cover/08` — [course-cover-08.jpg](course-cover-08.jpg); layer kartu `476:11999`.
- [x] Baris 3 kolom 3, `Cover/10` — [course-cover-10.jpg](course-cover-10.jpg); layer kartu `476:12000`.

Gambar peta/kamera pada contoh `Card` di Style Guide hanya `Cover/07`, bukan gambar untuk semua course. Cocokkan isi gambar sebelum memakai nama course/instruktur dari komponen contoh untuk nama file.

## Beranda: avatar instruktur

Ada sembilan slot kartu dan delapan gambar unik. Kartu baris 3 kolom 3 memakai ulang avatar kartu baris 1 kolom 3.

- [x] Baris 1 kolom 1 — [instructor-avatar-01.png](instructor-avatar-01.png); layer kartu `476:11774`.
- [x] Baris 1 kolom 2 — [instructor-avatar-02.png](instructor-avatar-02.png); layer kartu `476:11811`.
- [x] Baris 1 kolom 3 dan baris 3 kolom 3 — [instructor-avatar-03.png](instructor-avatar-03.png); layer kartu `476:11848` dan `476:12000`.
- [x] Baris 2 kolom 1 — [instructor-avatar-04.png](instructor-avatar-04.png); layer kartu `476:11886`.
- [x] Baris 2 kolom 2 — [instructor-avatar-05.png](instructor-avatar-05.png); layer kartu `476:11887`.
- [x] Baris 2 kolom 3 — [instructor-avatar-06.png](instructor-avatar-06.png); layer kartu `476:11888`.
- [x] Baris 3 kolom 1 — [instructor-avatar-07.png](instructor-avatar-07.png); layer kartu `476:11998`.
- [x] Baris 3 kolom 2 — [instructor-avatar-08.png](instructor-avatar-08.png); layer kartu `476:11999`.

## Beranda: ikon kartu dan footer

- [x] Ikon rating bintang — [penuh](rating-star-full.svg), [setengah](rating-star-half.svg), dan [kosong](rating-star-empty.svg); dari instance `Star`/frame `Masked Star` pada kartu Beranda. Varian `Active: Full` dan `Active: False` berukuran 18 × 18 px.
- [x] Ikon LinkedIn — [social-linkedin.svg](social-linkedin.svg); varian `Name: linkedin` dari `Icon/Lucide Icon` pada footer Beranda.
- [x] Ikon Facebook — [social-facebook.svg](social-facebook.svg); varian `Name: facebook` dari `Icon/Lucide Icon` pada footer Beranda.
- [x] Ikon Instagram — [social-instagram.svg](social-instagram.svg); varian `Name: instagram` dari `Icon/Lucide Icon` pada footer Beranda.
- [x] Ikon Twitter — [social-twitter.svg](social-twitter.svg); layer `twitter` pada footer Beranda. Gambar sumber berbentuk burung Twitter.
- [x] Panah accordion footer mobile — [footer-arrow-right.svg](footer-arrow-right.svg); instance `KeyboardArrowRight` berukuran 24 × 24 px, dipakai ulang pada tiga slot footer.

## Catatan batas aset

- Login dan Register tidak memakai foto latar pada frame yang diperiksa.
- Latar krem, kartu putih, teks, field, tombol, garis pemisah, dan warna adalah gaya/komponen antarmuka; tidak perlu diekspor sebagai gambar halaman.
- Hero, cover course, dan banner CTA dipakai pada desktop serta mobile dengan tata letak berbeda. Tidak perlu mengekspor frame utuh sebagai aset.
