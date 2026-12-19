# 404 Studio · studio9

Kirim /start untuk memuat keyboard Telegram terbaru. Pembeli membuka **List Produk**, memilih paket lalu membayar lewat QRIS atau saldo toko. Penyerahan barang tetap ditangani oleh toko. File yang sudah dibeli tetap tersedia melalui Pesanan Saya → Riwayat Stars. Katalog file dan pembelian file baru dinonaktifkan.

## Produk dan pangkat

Admin membuka **Tambah produk** → nama → harga satuan → jumlah per paket → pratinjau → simpan. Harga satuan minimal Rp10.000, total paket maksimal Rp10.000.000. Produk lama dengan harga satuan lebih rendah disembunyikan tanpa mengubah pesanan lama. Jumlah per paket bukan stok.

Pangkat permanen Silver 50 ⭐ (5%), Gold 100 ⭐ (10%) dan Platinum 200 ⭐ (20%) dibeli dengan Stars. Upgrade menagih selisih. Diskon berlaku pada total paket kedua metode pembayaran, dengan batas bawah Rp10.000. Isi saldo tidak mendapat diskon.

## Saldo

Gunakan Profil → Isi saldo QRIS atau tombol Isi Saldo. Pilih nominal atau ketik Rp10.000 sampai Rp10.000.000, lalu konfirmasi untuk membuat QRIS nyata. Untuk transaksi baru buka menu baru dari keyboard. Bot memeriksa pembayaran secara berkala. Jika pembayaran tertunda jangan bayar dua kali. Cek Pesanan Saya dan hubungi admin dengan nomor tagihan.

Saldo dihitung dari isi saldo yang sudah terverifikasi, dikurangi pesanan yang dibayar dengan saldo dan ditambah penyesuaian admin. Hanya admin dapat menetapkan saldo sendiri melalui Profil → Edit saldo sendiri. Nominal yang dimasukkan adalah saldo akhir, termasuk nol. Perubahan dicatat dan tidak memindahkan uang di rekening. Pembelian dengan saldo admin tetap membuat pesanan nyata dan masuk ringkasan penjualan.

## Operasional

Gunakan Node 24, npm ci dan npm test. Deploy Worker telegram404 melalui main. Pertahankan binding SHOP, BOT_TOKEN, ADMIN_ID, SUPPORT dan SETUP_KEY. Periksa /health setelah deploy untuk menjadwalkan pemantauan pesanan lama.

BayarPro memakai dua secret live BAYARPRO_API_KEY dan BAYARPRO_SECRET_KEY. Jangan menyimpan nilainya di repo. Pertahankan APIQRIS_API_KEY untuk tagihan lama. Tanpa kedua variabel BayarPro, tagihan baru menggunakan APIQRIS. Setiap pesanan dipantau lewat penyedia asal. Kombinasi pembeli, produk dan pesan katalog mengidentifikasi pesanan saat tombol diketuk ulang.

Pemeriksaan berkala dilakukan dengan alarm Durable Object, biasanya setiap 15 detik, tanpa callback. BayarPro memakai POST /api/v1/payment/create dan /api/v1/payment/status. Bila koneksi terputus sebelum reference_id tersimpan, periksa merchant_ref_id di dasbor sebelum membuat tagihan baru. Perintah admin /qris INV-1001 25000 dan /cekqris INV-1001 untuk tagihan manual terpisah dari saldo dan pesanan katalog.
