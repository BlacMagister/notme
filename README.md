# notme
## Pembayaran di bot Telegram

Gunakan /profil → Pangkat atau /pangkat. Silver 50 ⭐ (5%), Gold 100 ⭐ (10%), Platinum 200 ⭐ (20%). Pangkat permanen dihitung dari total pembayaran upgrade yang belum dikembalikan. Upgrade hanya menagih selisih. Harga file setelah diskon dibulatkan ke Star terdekat, minimal 1 ⭐. Setelah upgrade, buka kembali detail file untuk memperbarui tagihan.

## APIQRIS untuk admin

Simpan API key toko dari https://app.apiqris.com/dokumentasi sebagai secret Worker dengan `npx wrangler secret put APIQRIS_API_KEY`. Pertahankan BOT_TOKEN, ADMIN_ID, SUPPORT dan SETUP_KEY yang sudah ada. Deploy kode dengan `npx wrangler deploy`.

Di chat pribadi admin, gunakan `/qris INV-1001 25000` untuk membuat tagihan eksternal. Gunakan ID baru untuk setiap pesanan (1–48 huruf ASCII, angka, tanda minus atau garis bawah). APIQRIS menerima ID dengan awalan notme-. Nominal Rp1.000–Rp10.000.000. Bagikan tautan pembayaran dan ikuti total termasuk kode unik.

Gunakan `/cekqris INV-1001` untuk melihat status terbaru. Jika permintaan gagal, cek status dan dasbor sebelum mencoba lagi. Tagihan manual admin diperiksa dengan perintah tersebut. Tagihan QRIS terpisah dari transaksi Stars, tidak membuka file atau pangkat dan tidak dihitung dalam omzet Stars.

Jalankan `npm ci` lalu `node --test` dengan Node.js 24 untuk pengujian lokal menggunakan SQLite dan simulasi API.

### Katalog QRIS pembeli

Di chat pribadi buka **Katalog QRIS** atau /katalogqris, pilih paket lalu ketuk **Bayar pakai QRIS**. Item tes 10 × Rp100 menghasilkan tagihan nyata minimal Rp1.000 ditambah kode unik. Semua paket QRIS terlihat oleh pembeli. Admin menambahkan barang lewat `/tambahqris 2500 2 Buku` (harga satuan, jumlah per paket, nama).

Bot menyimpan UUID per pembeli, produk dan pesan katalog sebelum menghubungi APIQRIS. Ketuk ulang pada pesan yang sama untuk melihat tagihan yang sama. Untuk pesanan baru kirim /katalogqris lagi. Bayar sesuai total pada tagihan. Bot memeriksa pembayaran katalog otomatis dengan alarm Durable Object. Tombol **Cek pembayaran** tetap tersedia. Admin dapat memeriksa nomor BUY-… dengan /cekqris. Pemenuhan pesanan dilakukan manual setelah verifikasi. File digital dan pangkat tetap menggunakan Stars.

### Tambah produk lewat tombol · studio3

Kirim /start setelah memperbarui Worker untuk memuat ulang keyboard. Akun ADMIN_ID dapat membuka **Tambah produk** langsung dari keyboard atau ruang admin.

- **Barang QRIS** — ketik harga satuan, lalu nama. Atur jumlah per paket dengan −10, −, +, +10. Untuk Rp100, jumlah awal 10 unit agar memenuhi minimum. Jumlah ini bukan stok.
- **File digital** — ketik harga Stars, nama, lalu unggah dokumen. Modal awal 0 Stars. Gunakan /jual bila perlu mencatat modal.
- Ketuk **Simpan & terbitkan** lalu **Lihat produk**. Draf berlaku 30 menit sejak langkah terakhir. Membuka menu lain membatalkan draf.

### Konfirmasi QRIS otomatis · studio6

Worker memeriksa pesanan katalog tertunda sekitar setiap 15 detik dalam kondisi normal. Pemeriksaan memakai GET berdasarkan referensi pesanan, memvalidasi nominal dan total, kemudian mengirim konfirmasi kepada pembeli dan admin. Riwayat tersedia di Pesanan saya. Jika pembeli adalah admin, hanya satu pesan dikirim.

Setelah memperbarui dari versi lama, akses /health untuk menjadwalkan pemeriksaan pesanan terdahulu. Tidak perlu callback atau private key. Tagihan admin manual dan penyerahan barang di luar Telegram tetap terpisah.

### BayarPro · studio7

Simpan pasangan **live** di Cloudflare Workers → telegram404 → Settings → Variables and Secrets. Gunakan tipe Secret untuk kedua nilai berikut dan terapkan bersamaan.

- `BAYARPRO_API_KEY` (awalan `bp_live_`)
- `BAYARPRO_SECRET_KEY`

Tanpa kedua variabel, tagihan baru tetap menggunakan APIQRIS. Konfigurasi BayarPro yang tidak lengkap atau sandbox menonaktifkan pembuatan tagihan baru. Pertahankan APIQRIS_API_KEY untuk tagihan lama. Menu Admin dan /health menunjukkan penyedia terpilih, bukan hasil autentikasi.

Bot membuat QRIS melalui POST /api/v1/payment/create. Simpan reference_id untuk POST /api/v1/payment/status. Status SUCCESS memerlukan kecocokan ID dan nominal bruto. Biaya merchant tidak dikurangkan dari nominal pembeli. Tidak diperlukan callback. Jika koneksi terputus sebelum reference_id diterima, cek merchant_ref_id di dasbor sebelum membuat tagihan baru. Gunakan ID unik untuk tagihan manual di kedua layanan.

### Uji nominal BayarPro · studio8

BayarPro menolak paket contoh Rp1.000 dengan respons HTTP 400 pada akun ini. Paket bawaan itu disembunyikan saat menggunakan BayarPro. Admin dapat memilih Tes Rp5.000 atau Tes Rp10.000 di Katalog QRIS, lalu mengonfirmasi pembuatan invoice live. Angka tersebut adalah pilihan uji, bukan batas minimum yang sudah terverifikasi. Harga paket pelanggan tidak berubah.
