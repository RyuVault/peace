# Peace

Peace adalah clone X/Twitter buatan sendiri — fitur dan alur yang sama (timeline, posting teks/media/thread, follow, like/reply/repost, profil, search/explore, notifikasi, DM, settings), tapi produk terpisah: tanpa nama, logo, aset, font, ikon, atau kode X.

**Status:** tahap recon selesai, lanjut architect. Belum ada kode aplikasi di repo ini.

## Gaya

Google Pixel / Material You (Material 3 Expressive).

- **Warna:** dynamic color, seed jade `#3C6E63`, skema tonal light/dark, 5 pilihan seed (jade, clay `#8C5A46`, amber `#8A6A2F`, plum `#7A4A66`, slate `#4A5A6E`)
- **Tipografi:** Google Sans Flex (judul/label) + Roboto Flex (isi)
- **Shape & spacing:** scale 4–28–pill, grid 8dp, target sentuh ≥ 48dp
- **Komponen:** navigation rail/bottom bar, FAB composer, segmented button, bottom sheet, motion spring M3E

Detail lengkap ada di bagian *Design direction* pada `docs/recon-twitter.md`.

## Struktur repo

```
README.md
LICENSE
.gitignore
docs/
  recon-twitter.md      # peta X: layar, alur, komponen, model data, arah desain Peace
  features-twitter.csv  # 91 fitur + prioritas must/should/could/skip
```

## Angka recon

- **38** layar
- **17** alur
- **91** fitur: **38** must · **24** should · **18** could · **11** skip

## Cara ikut kerja

Proyek ini jalan lewat skill `replica-*`, berurutan:

`recon` → `architect` → `design` → `build` → `backend` → `test` → `diff` → `entrepreneur` → `brand` → `launch` → `deploy`

| Tahap | Skill | Hasil |
| --- | --- | --- |
| Recon | `replica-recon` | peta layar, alur, fitur, arah desain (✅ ada di `docs/`) |
| Architect | `replica-architect` | stack, skema SQL, route per flow |
| Design | `replica-design` | token warna/tipografi/spacing + spek komponen |
| Build | `replica-build` | app shell + layar per layar dari matriks fitur |
| Backend | `replica-backend` | auth, migrasi DB, payment, email, jobs |
| Test | `replica-test` | test plan, E2E, laporan bug |
| Diff | `replica-diff` | skor paritas fitur vs X |
| Entrepreneur | `replica-entrepreneur` | riset user & prioritas fitur |
| Brand | `replica-brand` | nama, palet, logo, voice |
| Launch | `replica-launch` | landing page, pricing, listing store |
| Deploy | `replica-deploy` | rilis live di domain sendiri |

## Lisensi

MIT — lihat `LICENSE`.
