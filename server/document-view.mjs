// Application-selected document statuses only. The map never selects a response status.
export const responseText = new Map([
  [
    400,
    [
      'Permintaan tidak valid',
      'Maaf, permintaan ini tidak dapat diproses. Periksa kembali lalu coba lagi.',
    ],
  ],
  [401, ['Perlu masuk ke akun', 'Silakan masuk untuk mengakses halaman ini.']],
  [402, ['Pembayaran diperlukan', 'Halaman ini memerlukan pembayaran sebelum dapat diakses.']],
  [403, ['Akses tidak diizinkan', 'Maaf, kamu tidak memiliki izin untuk membuka halaman ini.']],
  [404, ['Halaman tidak ditemukan', 'Maaf, halaman yang kamu cari tidak tersedia.']],
  [405, ['Metode tidak diizinkan', 'Cara mengakses halaman ini tidak didukung.']],
  [406, ['Format tidak tersedia', 'Halaman ini tidak tersedia dalam format yang diminta.']],
  [
    407,
    ['Autentikasi proxy diperlukan', 'Jaringan perantara meminta autentikasi sebelum melanjutkan.'],
  ],
  [408, ['Waktu permintaan habis', 'Permintaan terlalu lama. Silakan coba lagi.']],
  [
    409,
    ['Permintaan bertentangan', 'Permintaan ini bertentangan dengan keadaan halaman saat ini.'],
  ],
  [410, ['Halaman sudah tidak tersedia', 'Halaman ini telah dihapus dan tidak tersedia lagi.']],
  [411, ['Panjang konten diperlukan', 'Permintaan ini memerlukan informasi panjang konten.']],
  [
    412,
    ['Syarat permintaan tidak terpenuhi', 'Permintaan ini tidak memenuhi syarat yang diperlukan.'],
  ],
  [413, ['Konten terlalu besar', 'Konten yang dikirim melebihi batas yang diizinkan.']],
  [414, ['Alamat terlalu panjang', 'Alamat halaman yang diminta terlalu panjang.']],
  [415, ['Format konten tidak didukung', 'Format konten yang dikirim tidak dapat diproses.']],
  [416, ['Rentang konten tidak tersedia', 'Bagian konten yang diminta tidak tersedia.']],
  [
    417,
    [
      'Harapan permintaan tidak terpenuhi',
      'Server tidak dapat memenuhi ketentuan dalam permintaan ini.',
    ],
  ],
  [421, ['Permintaan salah tujuan', 'Permintaan ini sampai ke server yang tidak tepat.']],
  [422, ['Konten tidak dapat diproses', 'Isi permintaan dipahami, tetapi tidak dapat diproses.']],
  [423, ['Sumber terkunci', 'Halaman atau sumber ini sedang terkunci.']],
  [
    424,
    [
      'Proses sebelumnya gagal',
      'Permintaan ini tidak dapat dilanjutkan karena proses terkait gagal.',
    ],
  ],
  [425, ['Permintaan terlalu dini', 'Permintaan ini belum dapat diproses. Silakan coba lagi.']],
  [
    426,
    [
      'Pembaruan koneksi diperlukan',
      'Koneksi perlu diperbarui sebelum permintaan dapat dilanjutkan.',
    ],
  ],
  [428, ['Syarat permintaan diperlukan', 'Tambahkan syarat yang diperlukan sebelum mencoba lagi.']],
  [
    429,
    [
      'Terlalu banyak permintaan',
      'Kamu mengirim terlalu banyak permintaan. Silakan tunggu sebentar.',
    ],
  ],
  [
    431,
    ['Informasi permintaan terlalu besar', 'Informasi pada permintaan ini melebihi batas server.'],
  ],
  [
    451,
    [
      'Halaman tidak tersedia karena aturan hukum',
      'Halaman ini tidak dapat diakses karena pembatasan hukum.',
    ],
  ],
  [
    500,
    [
      'Terjadi kesalahan pada server',
      'Maaf, ada kendala saat memuat halaman. Silakan coba lagi nanti.',
    ],
  ],
  [
    501,
    ['Fitur belum didukung', 'Server belum mendukung cara yang diminta untuk membuka halaman ini.'],
  ],
  [
    502,
    [
      'Penghubung server bermasalah',
      'Server menerima respons yang tidak sesuai dari layanan penghubung. Silakan coba lagi nanti.',
    ],
  ],
  [
    503,
    [
      'Layanan sedang tidak tersedia',
      'Layanan sedang sibuk atau dalam pemeliharaan. Silakan coba lagi nanti.',
    ],
  ],
  [
    504,
    [
      'Waktu tunggu server habis',
      'Server terlalu lama menunggu layanan lain. Silakan coba lagi nanti.',
    ],
  ],
  [505, ['Versi HTTP tidak didukung', 'Server tidak mendukung versi HTTP yang digunakan.']],
  [506, ['Pengaturan konten bermasalah', 'Server mengalami kendala saat memilih versi konten.']],
  [
    507,
    [
      'Penyimpanan server tidak cukup',
      'Server tidak memiliki ruang yang cukup untuk menyelesaikan permintaan.',
    ],
  ],
  [
    508,
    [
      'Terjadi perulangan di server',
      'Server menemukan proses yang berulang dan tidak dapat menyelesaikan permintaan.',
    ],
  ],
  [
    511,
    [
      'Autentikasi jaringan diperlukan',
      'Jaringan meminta autentikasi sebelum halaman dapat diakses.',
    ],
  ],
]);

export function textForStatus(status) {
  if (!Number.isInteger(status) || status < 400 || status > 599)
    throw new RangeError('Document error status required');
  return (
    responseText.get(status) ||
    (status < 500
      ? [
          'Permintaan tidak dapat diproses',
          'Maaf, halaman ini tidak dapat dibuka. Periksa kembali lalu coba lagi.',
        ]
      : responseText.get(500))
  );
}

export function documentError(status) {
  const [title, description] = textForStatus(status);
  return `<!doctype html><html lang="id"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${status} ${title} | videobelajar</title><link rel="stylesheet" href="/styles.css" /><link rel="stylesheet" href="/beranda/beranda.css" /><link rel="stylesheet" href="/error.css" /><script src="/header.js" type="module"></script></head><body class="error-page"><!-- shared-header --><main class="error-main page-width"><p class="error-code">${status}</p><h1>${title}</h1><p>${description}</p><a class="error-action" href="/beranda">Kembali ke Beranda</a></main></body></html>`;
}
