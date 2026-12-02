/* bluetooth.js — koneksi Web Bluetooth ke micro:bit + Mode Simulasi
 * Catatan: Web Bluetooth hanya jalan di Chrome/Edge (desktop & Android)
 * dan harus lewat HTTPS atau http://localhost. */

// ===== Konfigurasi BLE micro:bit (ubah di sini jika perlu) =====
const BLE_CONFIG = {
  namePrefix: 'BBC micro:bit',                           // nama perangkat yang dicari
  uartService: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',  // layanan UART micro:bit
  rxChar: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',       // web -> micro:bit (tulis)
  txChar: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',       // micro:bit -> web (notifikasi)
  terminator: '\n'                                       // akhiran tiap perintah, mis. "F\n"
};

const wait = ms => new Promise(r => setTimeout(r, ms));

class RobotBluetooth {
  /* onState(state, pesan, level) dipanggil tiap status berubah.
   * state: 'disconnected' | 'connecting' | 'connected' | 'error' */
  constructor(onState) {
    this.onState = onState;
    this.state = 'disconnected';
    this.simulation = false;   // true = Mode Simulasi (tanpa hardware)
    this.device = null;
    this.rx = null;            // characteristic untuk menulis perintah
    this.name = '';
    this._manual = false;      // true jika putus karena kita sendiri
    this._timer = null;
    this._lostHandler = () => this._onLost();
  }

  static get supported() { return 'bluetooth' in navigator; }

  _set(state, msg, level) { this.state = state; this.onState(state, msg, level); }

  /* Tombol "Connect Bluetooth": selalu membuka pemilih perangkat */
  async connect() {
    if (this.state === 'connecting' || this.state === 'connected') return;
    return this.simulation ? this._connectSim() : this._connectReal(false);
  }

  /* Tombol "Reconnect": pakai perangkat terakhir tanpa pemilih (jika ada) */
  async reconnect() {
    if (this.state === 'connecting' || this.state === 'connected') return;
    return this.simulation ? this._connectSim() : this._connectReal(true);
  }

  /* ----- Koneksi asli (Web Bluetooth API) ----- */
  async _connectReal(reuse) {
    if (!RobotBluetooth.supported) {
      this._set('error', 'Browser ini tidak mendukung Web Bluetooth. Pakai Chrome/Edge, atau aktifkan Mode Simulasi.', 'error');
      return;
    }
    this._set('connecting');
    try {
      if (!reuse || !this.device) {
        // Tampilkan pemilih perangkat bawaan browser
        this.device = await navigator.bluetooth.requestDevice({
          filters: [{ namePrefix: BLE_CONFIG.namePrefix }],
          optionalServices: [BLE_CONFIG.uartService]
        });
        this.device.addEventListener('gattserverdisconnected', this._lostHandler);
      }
      const server = await this.device.gatt.connect();
      const service = await server.getPrimaryService(BLE_CONFIG.uartService);
      this.rx = await service.getCharacteristic(BLE_CONFIG.rxChar);
      this.name = this.device.name || 'micro:bit';
      this._set('connected', 'Terhubung ke ' + this.name, 'success');
    } catch (err) {
      const e = this._explain(err);
      this._cleanup();
      // Dibatalkan user = bukan error, kembali ke Disconnected biasa
      this._set(e.cancel ? 'disconnected' : 'error', e.msg, e.cancel ? 'info' : 'error');
    }
  }

  /* ----- Kirim satu kode perintah (F/B/L/R/S/...) ----- */
  async send(code) {
    if (this.state !== 'connected') return { ok: false, message: 'Bluetooth belum terhubung.' };
    if (this.simulation) { await wait(60); return { ok: true, mode: 'simulation' }; }
    try {
      const data = new TextEncoder().encode(code + BLE_CONFIG.terminator);
      if (this.rx.writeValueWithoutResponse) await this.rx.writeValueWithoutResponse(data);
      else await this.rx.writeValue(data);
      return { ok: true, mode: 'bluetooth' };
    } catch (err) {
      if (!this.device || !this.device.gatt.connected) this._onLost(); // ternyata sudah putus
      return { ok: false, message: 'Perintah gagal dikirim. Coba lagi.' };
    }
  }

  /* Tombol "Disconnect" (silent = tanpa notifikasi, dipakai saat logout) */
  disconnect(silent) {
    clearTimeout(this._timer);
    if (!this.simulation) this._cleanup();
    this.rx = null;
    this._set('disconnected', silent ? null : 'Bluetooth diputus.', 'info');
  }

  /* ----- Mode Simulasi: alur konek/kirim/putus tanpa hardware ----- */
  _connectSim() {
    this._set('connecting');
    this._timer = setTimeout(() => {
      this.name = 'micro:bit [simulasi]';
      this._set('connected', 'Terhubung ke ' + this.name, 'success');
    }, 1200);
  }

  /* Memicu putus koneksi di tengah jalan (untuk uji mode simulasi) */
  dropSim() {
    if (this.simulation && this.state === 'connected')
      this._set('error', 'Koneksi terputus di tengah jalan (simulasi).', 'error');
  }

  /* ----- Pembantu internal ----- */
  _onLost() {
    if (this._manual) { this._manual = false; return; } // putus karena kita sendiri
    this.rx = null;
    this._set('error', 'Koneksi terputus di tengah jalan. Silakan sambungkan kembali.', 'error');
  }

  _cleanup() {
    this._manual = true;
    try {
      if (this.device && this.device.gatt.connected) this.device.gatt.disconnect();
      else this._manual = false; // tidak ada event putus yang menyusul
    } catch (e) { this._manual = false; }
    this.rx = null;
  }

  /* Ubah error browser menjadi pesan yang mudah dipahami */
  _explain(err) {
    const n = err && err.name, m = (err && err.message) || '';
    if (n === 'NotFoundError' && /cancel/i.test(m)) return { cancel: true, msg: 'Pemilihan perangkat dibatalkan.' };
    if (n === 'NotFoundError') return { msg: 'micro:bit atau layanan UART tidak ditemukan.' };
    if (n === 'SecurityError' || n === 'NotAllowedError') return { msg: 'Akses Bluetooth ditolak. Gunakan HTTPS/localhost dan izinkan Bluetooth.' };
    if (n === 'NetworkError') return { msg: 'Gagal menyambung. Pastikan micro:bit menyala dan sudah di-pairing.' };
    if (n === 'NotSupportedError') return { msg: 'Perangkat tidak mendukung layanan BLE yang dibutuhkan.' };
    return { msg: 'Terjadi kesalahan: ' + (m || n || 'tidak diketahui') };
  }
}
