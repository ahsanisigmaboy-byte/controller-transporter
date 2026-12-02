# Controller Transporter

Website kontrol robot micro:bit (HTML + CSS + JavaScript murni) via Web Bluetooth.

- **PIN demo:** `12345` (ubah di `script.js` → `CONFIG.PIN`)
- **Perintah:** `F` maju, `B` mundur, `L` kiri, `R` kanan, `S` stop (+ `G` grip, `U` release)
- **Keyboard:** `W` `A` `S` `D`, Spasi / `X` = Stop
- **Mode Simulasi:** centang "Mode Simulasi" untuk uji tanpa micro:bit
- **UUID & nama perangkat:** `BLE_CONFIG` di `bluetooth.js`

Web Bluetooth hanya jalan di Chrome/Edge dan wajib HTTPS atau `localhost`
(mis. GitHub Pages atau `python -m http.server`).
