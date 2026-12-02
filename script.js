/* script.js — logika tampilan: login, kontrol, keyboard, riwayat, robot virtual */
'use strict';

// ===== Konfigurasi aplikasi (mudah diubah) =====
const CONFIG = {
  PIN: '12345',          // PIN contoh untuk uji coba (juga tertera di layar login)
  HISTORY_LIMIT: 8,      // jumlah riwayat perintah yang disimpan
  SPEED: 22,             // kecepatan robot virtual (% arena per detik)
  LABELS: { F: 'Forward', B: 'Backward', L: 'Left', R: 'Right', S: 'Stop', G: 'Grip', U: 'Release' },
  // Pintasan keyboard: W/A/S/D untuk arah, Spasi atau X untuk Stop
  KEYS: { w: 'F', a: 'L', s: 'B', d: 'R', ' ': 'S', x: 'S' }
};
const STATE_TEXT = { disconnected: 'Disconnected', connecting: 'Connecting...', connected: 'Connected', error: 'Error / Disconnected' };

const $ = id => document.getElementById(id);
const app = $('app');
let cmdLog = [];

// ===== Notifikasi singkat =====
let toastTimer;
function toast(msg, level = 'info') {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast show ' + level;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ===== Robot virtual: bergerak terus sampai ada perintah S atau menabrak tepi =====
const robot = {
  el: $('robot'), x: 50, y: 50, vx: 0, vy: 0, raf: 0, last: 0,
  apply(code) {
    const dir = { F: [0, -1], B: [0, 1], L: [-1, 0], R: [1, 0], S: [0, 0] }[code];
    if (!dir) return;                       // G/U tidak menggerakkan robot
    [this.vx, this.vy] = dir;
    this.el.classList.toggle('moving', !!(this.vx || this.vy));
    if ((this.vx || this.vy) && !this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.tick(t)); }
  },
  tick(t) {
    const dt = (t - this.last) / 1000; this.last = t;
    const clamp = v => Math.min(92, Math.max(8, v));
    const nx = clamp(this.x + this.vx * CONFIG.SPEED * dt), ny = clamp(this.y + this.vy * CONFIG.SPEED * dt);
    if (nx !== this.x + this.vx * CONFIG.SPEED * dt) this.vx = 0;   // menabrak tepi
    if (ny !== this.y + this.vy * CONFIG.SPEED * dt) this.vy = 0;
    this.x = nx; this.y = ny;
    this.el.style.left = nx + '%'; this.el.style.top = ny + '%';
    if (this.vx || this.vy) this.raf = requestAnimationFrame(t2 => this.tick(t2));
    else { this.raf = 0; this.el.classList.remove('moving'); }
  },
  stop() { this.apply('S'); },
  reset() { this.stop(); this.x = this.y = 50; this.el.style.left = this.el.style.top = '50%'; }
};

// ===== Bluetooth: perbarui UI setiap status berubah =====
const bt = new RobotBluetooth(function (state, message, level) {
  const on = state === 'connected', busy = state === 'connecting';
  app.dataset.bt = state;                                   // mengatur warna lampu & indikator via CSS
  $('statusChip').querySelector('span').textContent = STATE_TEXT[state] + (bt.simulation ? ' (Simulasi)' : '');
  $('statusText').textContent = on ? 'ON' : 'OFF';
  $('btnConnect').disabled = $('btnReconnect').disabled = busy || on;
  $('btnDisconnect').disabled = !on;
  $('simToggle').disabled = busy || on;                     // mode tidak boleh diganti saat sedang terhubung
  $('simDrop').hidden = !(on && bt.simulation);
  $('btNote').textContent = on ? 'Bluetooth connected' : 'Bluetooth not connected';
  $('btNote').classList.toggle('ok', on);
  if (!on) robot.stop();                                    // robot berhenti jika koneksi hilang
  if (message) toast(message, level || (state === 'error' ? 'error' : 'info'));
});

// ===== Kirim perintah =====
async function sendCommand(code) {
  if (app.dataset.screen !== 'control') return;
  if (bt.state !== 'connected') {                            // cegah kirim jika belum terhubung
    toast('Sambungkan Bluetooth dulu sebelum mengirim perintah.', 'warn');
    const n = $('btNote'); n.classList.remove('blink'); void n.offsetWidth; n.classList.add('blink');
    return;
  }
  const res = await bt.send(code);
  if (!res.ok) { if (bt.state === 'connected') toast(res.message, 'error'); return; }
  cmdLog.unshift({ code, mode: res.mode, time: new Date().toLocaleTimeString('en-GB') });
  cmdLog = cmdLog.slice(0, CONFIG.HISTORY_LIMIT);
  renderLog();
  robot.apply(code);
}

// ===== Informasi perintah terakhir + riwayat =====
function renderLog() {
  const ul = $('history'); ul.innerHTML = '';
  if (!cmdLog.length) {
    ul.innerHTML = '<li class="empty">Belum ada riwayat perintah</li>';
    $('lastCmd').textContent = 'S - Stop'; $('lastMeta').textContent = 'Belum ada perintah dikirim';
    return;
  }
  const last = cmdLog[0];
  $('lastCmd').textContent = `${last.code} - ${CONFIG.LABELS[last.code]}`;
  $('lastMeta').textContent = `${last.mode === 'simulation' ? 'Simulasi' : 'Terkirim via Bluetooth'} • ${last.time}`;
  cmdLog.forEach(it => {   // semua nilai berasal dari daftar tetap, aman dimasukkan ke HTML
    const li = document.createElement('li');
    li.innerHTML = `<span><b>${it.code}</b> (${CONFIG.LABELS[it.code]})</span>` +
      `<em class="tag ${it.mode}">${it.mode === 'simulation' ? 'Simulasi' : 'Terkirim'}</em><time>${it.time}</time>`;
    ul.appendChild(li);
  });
}

// ===== Tombol di layar (D-pad, Grip, Release, Stop) =====
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cmd]');
  if (!b) return;
  sendCommand(b.dataset.cmd);
  b.blur();   // supaya tombol Spasi tidak memicu klik ganda
});

// ===== Keyboard: W/A/S/D + Spasi/X. Hanya saat ditekan (tanpa auto-repeat, tanpa kirim S saat dilepas) =====
document.addEventListener('keydown', e => {
  if (app.dataset.screen !== 'control' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.matches('input')) return;
  const code = CONFIG.KEYS[e.key.toLowerCase()];
  if (!code) return;
  e.preventDefault();
  const btn = document.querySelector(`[data-cmd="${code}"]`);   // efek tombol tertekan
  btn.classList.add('pressed'); setTimeout(() => btn.classList.remove('pressed'), 150);
  sendCommand(code);
});
document.addEventListener('keyup', e => { if (e.key === ' ' && app.dataset.screen === 'control') e.preventDefault(); });

// ===== Login =====
const pinInput = $('pin');
function pinError(msg) { $('pinError').textContent = msg; }
pinInput.addEventListener('input', () => { pinInput.value = pinInput.value.replace(/\D/g, ''); pinError(''); });

$('loginForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = pinInput.value.trim();
  if (!v) return pinError('PIN belum diisi.');
  if (v !== CONFIG.PIN) {                                   // PIN salah: beri feedback + getar
    pinError('PIN salah. Coba lagi.');
    pinInput.classList.remove('shake'); void pinInput.offsetWidth; pinInput.classList.add('shake');
    pinInput.select();
    return;
  }
  showScreen('control');                                    // PIN benar -> layar kontrol (Bluetooth: Disconnected)
  toast('Login berhasil. Silakan sambungkan Bluetooth.', 'success');
  if (!RobotBluetooth.supported) toast('Browser tidak mendukung Web Bluetooth. Mode Simulasi diaktifkan.', 'warn');
});

$('signupLink').addEventListener('click', e => {
  e.preventDefault();
  toast('Pendaftaran belum tersedia pada versi demo. Pakai PIN demo: ' + CONFIG.PIN);
});

function showScreen(name) {
  app.dataset.screen = name;
  $('screen-login').hidden = name !== 'login';
  $('screen-control').hidden = name !== 'control';
  $('statusChip').hidden = name !== 'control';
  if (name === 'login') pinInput.focus();
}

// ===== Log out: putuskan Bluetooth, reset tampilan =====
$('logoutBtn').addEventListener('click', () => {
  bt.disconnect(true);
  robot.reset();
  cmdLog = []; renderLog();
  pinInput.value = ''; pinError('');
  showScreen('login');
});

// ===== Tombol koneksi & mode simulasi =====
$('btnConnect').addEventListener('click', () => bt.connect());
$('btnReconnect').addEventListener('click', () => bt.reconnect());
$('btnDisconnect').addEventListener('click', () => bt.disconnect());
$('simDrop').addEventListener('click', () => bt.dropSim());
$('simToggle').addEventListener('change', e => {
  bt.simulation = e.target.checked;
  bt.onState(bt.state);                                     // segarkan teks status ("(Simulasi)")
  toast(bt.simulation ? 'Mode Simulasi aktif (tanpa micro:bit).' : 'Mode Bluetooth asli aktif.');
});

// ===== Mulai =====
bt.simulation = !RobotBluetooth.supported;                   // otomatis simulasi jika browser tidak mendukung
$('simToggle').checked = bt.simulation;
bt.onState('disconnected');
renderLog();
showScreen('login');
