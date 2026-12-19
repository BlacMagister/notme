# notme
## Pembayaran di bot Telegram

Gunakan /profil → Pangkat atau /pangkat. Silver 50 ⭐ (5%), Gold 100 ⭐ (10%), Platinum 200 ⭐ (20%). Pangkat permanen dihitung dari total pembayaran upgrade yang belum dikembalikan. Upgrade hanya menagih selisih. Harga file setelah diskon dibulatkan ke Star terdekat, minimal 1 ⭐. Setelah upgrade, buka kembali detail file untuk memperbarui tagihan.

## APIQRIS untuk admin

Simpan API key toko dari https://app.apiqris.com/dokumentasi sebagai secret Worker dengan `npx wrangler secret put APIQRIS_API_KEY`. Pertahankan BOT_TOKEN, ADMIN_ID, SUPPORT dan SETUP_KEY yang sudah ada. Deploy kode dengan `npx wrangler deploy`.

Di chat pribadi admin, gunakan `/qris INV-1001 25000` untuk membuat tagihan eksternal. Gunakan ID baru untuk setiap pesanan (1–48 huruf ASCII, angka, tanda minus atau garis bawah). APIQRIS menerima ID dengan awalan notme-. Nominal Rp1.000–Rp10.000.000. Bagikan tautan pembayaran dan ikuti total termasuk kode unik.

Gunakan `/cekqris INV-1001` untuk melihat status terbaru. Jika permintaan gagal, cek status dan dasbor sebelum mencoba lagi. Tidak ada callback otomatis. Tagihan QRIS terpisah dari transaksi Stars, tidak membuka file atau pangkat dan tidak dihitung dalam omzet Stars.

Jalankan `node --test` dengan Node.js 24 untuk pengujian lokal menggunakan SQLite dan simulasi API.

### Katalog QRIS admin

Buka /katalogqris di chat pribadi admin. Paket tes berisi 10 unit × Rp100 untuk memenuhi minimum Rp1.000. Ketuk paket untuk membuat tagihan **nyata** beserta gambar QR dan tautan bayar. Jika gambar gagal terkirim, gunakan tautan. Bayar sesuai total dari APIQRIS termasuk kode unik.

Tambahkan barang eksternal dengan `/tambahqris 2500 2 Buku` (harga satuan, jumlah per paket, nama). Satu paket pada satu pesan katalog memakai ID yang sama saat diketuk ulang. Kirim /katalogqris lagi untuk pesanan baru. Katalog file digital tetap memakai Stars.
