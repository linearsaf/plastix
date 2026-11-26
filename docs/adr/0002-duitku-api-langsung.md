# ADR 0002 — Duitku lewat API langsung (HMAC-SHA256)

## Status

Diterima (Q6, 26 Nov 2026). Dirujuk oleh milestone M8.

## Konteks

Duitku menyediakan halaman pembayaran siap pakai (redirect) dan API langsung (inquiry v2). Adapter lama memakai signature MD5, yang sudah usang. Pengalaman bayar adalah bagian dari UI/UX yang dikeluhkan di repo sebelumnya, jadi Plastix ingin mengendalikan tampilannya.

## Keputusan

- Pakai **API langsung**: inquiry v2 dengan signature **HMAC-SHA256** (`merchantCode + merchantOrderId + paymentAmount`).
- QRIS (QR), virtual account (nomor + salin), dan hitung mundur 24 jam ditampilkan di halaman bayar Plastix; e-wallet memakai `paymentUrl`.
- Metode aktif dibaca dari `getPaymentMethod`.
- Webhook (`merchantCode + amount + merchantOrderId`, `x-www-form-urlencoded`) wajib: HMAC valid, IP di allowlist Duitku (juga di Nginx), idempoten, nominal cocok dengan pesanan, dan `checkStatus` sebelum status berubah.
- Adapter MD5 dan route webhook lama tidak di-port. Hanya `signature`, `callback`, `ip-allowlist`, dan `client` yang dipakai ulang, dengan test dulu.

## Alternatif yang ditolak

- **Halaman pembayaran Duitku (redirect):** pengalaman bayar di luar kendali dan di luar identitas visual.
- **Signature MD5:** usang.
- **Percaya callback tanpa `checkStatus`:** satu lapis verifikasi kurang untuk status uang.

## Konsekuensi

- Plastix menanggung UI bayar (QR, VA, countdown, kedaluwarsa), tetapi mendapat UX yang konsisten.
- Biaya payment gateway ditutup lewat `paymentFeeReservePct` di harga, bukan biaya terpisah.
- Perlu kredensial sandbox dan produksi Duitku dari Saf; akun harus terdaftar sebagai Usaha Mikro.
