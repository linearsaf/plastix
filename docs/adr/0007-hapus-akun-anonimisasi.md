# ADR 0007 — Hapus akun mandiri dengan anonimisasi, bukan `deleteUser` Better Auth

- Status: diterima (M9, 29 Nov 2026)
- Keputusan Saf: M9-Q5 di `docs/plans/M9-admin-operasional.md`

## Konteks

PRD §8 dan §10 (UU PDP) meminta pelanggan bisa menghapus file model dan datanya sendiri. Pesanan lunas adalah catatan keuangan: invoice harus tetap bisa dibuat dan angka penjualan tidak boleh berubah. `orders.user_id` memakai `onDelete: 'restrict'`.

Better Auth 1.7 menyediakan `user.deleteUser` dengan `sendDeleteAccountVerification` (tautan email) dan `beforeDelete` (Context7, `/better-auth/better-auth`). Fungsi itu menghapus baris `user`. Dengan `restrict`, penghapusan gagal untuk siapa pun yang pernah membayar. Kalau FK diubah menjadi `cascade` atau `set null`, pesanan ikut hilang atau kehilangan pemiliknya.

## Keputusan

Alur sendiri, dua langkah:

1. `POST /api/account/delete-request` (sesi wajib, dibatasi 3×/jam): membuat token acak 32 byte, menyimpan **hanya SHA-256-nya** di `account_deletion_requests` (berlaku 60 menit, permintaan lama diganti), lalu mengirim tautan `/hapus-akun?token=…` lewat `@taktils/mail`.
2. Halaman `/hapus-akun` publik: membukanya tidak mengubah apa pun (pemindai tautan email sering mem-prefetch). Hanya `POST /api/account/delete-confirm` yang menghapus, dalam satu transaksi:
   - token ditandai terpakai;
   - `user`: nama → "Pelanggan terhapus", email → `deleted+<id>@invalid.taktils.com`, telepon/foto dikosongkan, `banned`, `anonymized_at`;
   - `session`, `account` (kata sandi dan Google), `addresses`, `carts` dihapus;
   - snapshot alamat semua pesanan dipangkas menjadi kota dan provinsi, catatan pelanggan dikosongkan;
   - semua file model pelanggan diberi `expires_at = now`, lalu job retensi worker dipicu.
   - audit log `account.deleted` hanya berisi id dan jumlah, tanpa email, nama, atau alamat.

Kedua langkah ditolak selama ada pesanan berjalan (menunggu bayar sampai dikirim), karena produksi dan pengiriman masih membutuhkan file dan alamatnya.

Penghapusan file (juga tombol "hapus semua file model") memakai mesin retensi worker (`purgeExpiredUploads`), bukan kode terpisah di web. Dengan begitu aturan objek bersama (preview dan G-code beralamat konten tidak dihapus selama masih dirujuk baris hidup) cukup ada di satu tempat. Kalau Valkey tidak terjangkau, run harian 03:00 tetap menghapusnya.

## Konsekuensi

- Invoice pesanan lama menampilkan "Pelanggan terhapus" dan kota/provinsi saja.
- Email yang dianonimkan membebaskan alamat aslinya: orang yang sama bisa mendaftar lagi sebagai akun baru.
- `funnel_events` dan `audit_logs` tetap memakai id pengguna (bukan data pribadi), sehingga laporan tidak berubah.
- Predikat retensi kini memakai pesanan **berjalan**, bukan "belum dibatalkan": file pesanan yang sudah selesai bisa dihapus atas permintaan pemiliknya.
