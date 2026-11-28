'use strict';

const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
require('../www/umkm-core.js');
const UMKMCore = globalThis.UMKMCore;

const now = () => Date.now();
const uid = prefix => `${prefix}-${now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
const sha256 = value => crypto.createHash('sha256').update(String(value)).digest('base64url');
const randomToken = () => crypto.randomBytes(32).toString('base64url');
const defaultDb = () => ({
  version: 1,
  storeId: `STORE-${crypto.randomBytes(5).toString('hex').toUpperCase()}`,
  terminal: null,
  employees: [], devices: [], masterData: {}, masterUpdatedAt: 0,
  transactions: [], stockOps: [], sessions: [], shifts: [],
});

class PosMiniLocalServer {
  constructor({ userDataPath, emit = () => {} }) {
    this.file = path.join(userDataPath, 'umkm-pos-server-db.json');
    this.emit = emit;
    this.httpServer = null; // LAN Server, only started by an explicit user action.
    this.localHttpServer = null; // loopback-only API for this device's own cashier.
    this.websocketClients = new Set();
    this.port = 8787;
    this.localPort = 0;
    this.networkStartPromise = null;
    this.localStartPromise = null;
    this.db = this.loadDb();
    this.queue = Promise.resolve();
    this.pairingCodes = new Map();
    this.failedLogins = new Map();
  }

  loadDb() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return { ...defaultDb(), ...parsed };
    } catch { return defaultDb(); }
  }

  async persist() {
    await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.${process.pid}.tmp`;
    await fs.promises.writeFile(temp, JSON.stringify(this.db), 'utf8');
    await fs.promises.rename(temp, this.file);
  }

  serialized(work) {
    const run = this.queue.then(work, work);
    this.queue = run.catch(() => {});
    return run;
  }

  localIPv4() {
    const all = os.networkInterfaces();
    const rows = [];
    for (const [name, list] of Object.entries(all)) {
      if (/virtual|vmware|virtualbox|vethernet|docker|wsl|loopback|bluetooth|tailscale|zerotier/i.test(name)) continue;
      for (const item of list || []) {
        if (item.family === 'IPv4' && !item.internal) rows.push({ name, address: item.address });
      }
    }
    const rank = x => /^192\.168\./.test(x.address) ? 0 : /^10\./.test(x.address) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(x.address) ? 2 : 3;
    rows.sort((a, b) => rank(a) - rank(b));
    return rows[0]?.address || '127.0.0.1';
  }

  status() { return { running: !!this.httpServer?.listening, networkRunning: !!this.httpServer?.listening, port: this.port, localRunning: !!this.localHttpServer?.listening, localPort: this.localPort, ipAddress: this.localIPv4(), ipAddresses: Object.values(os.networkInterfaces()).flat().filter(x => x && x.family === 'IPv4' && !x.internal).map(x => x.address), platform: 'windows' }; }

  createHttpServer() {
    const server = http.createServer((req, res) => this.handleHttp(req, res));
    server.on('upgrade', (req, socket) => {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') { socket.destroy(); return; }
      const token = url.searchParams.get('token') || '';
      const key = req.headers['sec-websocket-key'];
      this.isPairedDevice(token).then(valid => {
        if (!valid || !key) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
        const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
        socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
        this.websocketClients.add(socket);
        socket.on('data', data => this.handleWebSocketData(socket, data));
        socket.on('close', () => this.websocketClients.delete(socket));
        socket.on('error', () => this.websocketClients.delete(socket));
      }).catch(() => socket.destroy());
    });
    return server;
  }

  listen(server, port, host) {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => { server.removeListener('error', reject); resolve(); });
    });
  }

  async startLocal() {
    if (this.localHttpServer?.listening) return { ...this.status(), port: this.localPort, localPort: this.localPort };
    if (this.localStartPromise) return this.localStartPromise;
    this.localStartPromise = (async () => {
      const server = this.createHttpServer();
      await this.listen(server, 0, '127.0.0.1');
      this.localHttpServer = server;
      this.localPort = server.address().port;
      return { ...this.status(), port: this.localPort, localPort: this.localPort, localOnly: true };
    })();
    try { return await this.localStartPromise; }
    finally { this.localStartPromise = null; }
  }

  async stopLocal() {
    if (this.localStartPromise) { try { await this.localStartPromise; } catch {} }
    const server = this.localHttpServer;
    this.localHttpServer = null;
    if (server?.listening) await new Promise(resolve => server.close(() => resolve()));
    this.localPort = 0;
    return { localRunning: false, localPort: 0 };
  }

  async stopAll() {
    await Promise.all([this.stop(), this.stopLocal()]);
    return this.status();
  }

  async start(port = 8787) {
    if (this.httpServer?.listening) return this.status();
    if (this.networkStartPromise) return this.networkStartPromise;
    const requested = Number(port);
    if (!Number.isInteger(requested) || requested < 1 || requested > 65535) throw new Error('Port Server tidak valid.');
    this.networkStartPromise = (async () => {
      const server = this.createHttpServer();
      await this.listen(server, requested, '0.0.0.0');
      this.httpServer = server;
      this.port = server.address().port;
      return this.status();
    })();
    try { return await this.networkStartPromise; }
    finally { this.networkStartPromise = null; }
  }

  async stop() {
    if (this.networkStartPromise) { try { await this.networkStartPromise; } catch {} }
    const server = this.httpServer;
    this.httpServer = null;
    for (const c of this.websocketClients) { try { c.end(); } catch {} } this.websocketClients.clear();
    if (server?.listening) await new Promise(resolve => server.close(() => resolve()));
    return { running: false, port: this.port, ipAddress: this.localIPv4() };
  }

  async resetData() {
    await this.stopAll();
    await this.serialized(async () => {
      this.db = defaultDb();
      this.pairingCodes.clear();
      this.failedLogins.clear();
      await fs.promises.rm(this.file, { force: true });
    });
    return { ok: true };
  }

  encodeWebSocketFrame(payload, opcode = 0x1) {
    const length = payload.length;
    let header;
    if (length < 126) header = Buffer.from([0x80 | opcode, length]);
    else if (length <= 65535) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(length, 2); }
    else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(length), 2); }
    return Buffer.concat([header, payload]);
  }

  handleWebSocketData(socket, buffer) {
    // Handle close and ping control frames; retain incomplete TCP fragments.
    const input = Buffer.concat([socket._posminiWsBuffer || Buffer.alloc(0), buffer]);
    let offset = 0;
    while (offset + 2 <= input.length) {
      const frameStart = offset;
      const b1 = input[offset], b2 = input[offset + 1];
      const opcode = b1 & 0x0f, masked = !!(b2 & 0x80);
      let length = b2 & 0x7f;
      offset += 2;
      if (length === 126) {
        if (offset + 2 > input.length) { offset = frameStart; break; }
        length = input.readUInt16BE(offset); offset += 2;
      } else if (length === 127) {
        if (offset + 8 > input.length) { offset = frameStart; break; }
        const bigLength = input.readBigUInt64BE(offset);
        if (bigLength > 65536n) { socket.destroy(); return; }
        length = Number(bigLength); offset += 8;
      }
      let mask = null;
      if (masked) {
        if (offset + 4 > input.length) { offset = frameStart; break; }
        mask = input.subarray(offset, offset + 4); offset += 4;
      }
      if (offset + length > input.length) { offset = frameStart; break; }
      const payload = Buffer.from(input.subarray(offset, offset + length)); offset += length;
      if (masked) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      if (opcode === 0x8) { try { socket.end(this.encodeWebSocketFrame(payload, 0x8)); } catch {} this.websocketClients.delete(socket); return; }
      if (opcode === 0x9) { try { socket.write(this.encodeWebSocketFrame(payload, 0xA)); } catch {} }
    }
    socket._posminiWsBuffer = input.subarray(offset);
  }

  broadcast(event) {
    const text = JSON.stringify(event);
    const payload = Buffer.from(text, 'utf8');
    const frame = this.encodeWebSocketFrame(payload);
    for (const client of this.websocketClients) { try { client.write(frame); } catch { this.websocketClients.delete(client); } }
    this.emit(event.type, event);
  }

  async terminalCredentials() {
    return this.serialized(async () => {
      if (!this.db.terminal?.deviceId || !this.db.terminal?.deviceToken) {
        this.db.terminal = { deviceId: `SERVER-LOCAL-${crypto.randomBytes(8).toString('hex').toUpperCase()}`, deviceToken: randomToken() };
      }
      const t = this.db.terminal;
      const item = this.db.devices.find(d => d.deviceId === t.deviceId);
      const row = { deviceId: t.deviceId, deviceName: '__POSMINI_SERVER_LOCAL_TERMINAL__', tokenHash: sha256(t.deviceToken), active: true, lastSeen: now() };
      if (item) Object.assign(item, row); else this.db.devices.push(row);
      await this.persist();
      return { ...t, port: this.localHttpServer?.listening ? this.localPort : this.port };
    });
  }

  async createPairingCode() {
    if (!this.httpServer?.listening) throw new Error('Jalankan Server terlebih dahulu.');
    const code = crypto.randomBytes(5).toString('base64url').replace(/[-_]/g, 'X').slice(0, 8).toUpperCase();
    const expiresAt = now() + 300000;
    for (const [key, exp] of this.pairingCodes) if (exp <= now()) this.pairingCodes.delete(key);
    this.pairingCodes.set(code, expiresAt);
    return { pairingCode: code, expiresAt, port: this.port };
  }

  async setEmployees(employees) {
    if (!Array.isArray(employees)) throw new Error('Data karyawan tidak tersedia.');
    return this.serialized(async () => {
      const previous = new Map((this.db.employees || []).map(e => [String(e.nik), `${String(e.name || e.nik)}\u0000${String(e.pin || '')}\u0000${e.active === false ? '0' : '1'}`]));
      const next = employees.filter(e => String(e.nik || '').trim() && String(e.pin || '')).map(e => ({
        nik: String(e.nik).trim(), name: String(e.name || e.nik), pin: String(e.pin), active: e.active !== false,
      }));
      const nextKeys = new Set(next.map(e => e.nik));
      const changed = new Set();
      for (const e of next) {
        const fingerprint = `${e.name}\u0000${e.pin}\u0000${e.active ? '1' : '0'}`;
        if (previous.get(e.nik) !== fingerprint) changed.add(e.nik);
      }
      for (const nik of previous.keys()) if (!nextKeys.has(nik)) changed.add(nik);
      this.db.employees = next;
      // Preserve rate limits on routine sync; only credentials that actually changed
      // have their stale temporary lockout cleared.
      for (const nik of changed) { this.failedLogins.delete(nik); this.failedLogins.delete(`${nik}:count`); }
      await this.persist();
      return { ok: true, count: this.db.employees.length };
    });
  }

  async setMasterData(data, stockDeltas = []) {
    if (!data || typeof data !== 'object') throw new Error('Master data tidak valid.');
    return this.serialized(async () => {
      const incoming = JSON.parse(JSON.stringify(data));
      const oldProducts = Array.isArray(this.db.masterData.products) ? this.db.masterData.products : [];
      const newProducts = Array.isArray(incoming.products) ? incoming.products : [];
      const oldMap = new Map(oldProducts.map(p => [String(p.id), p]));
      const oldIds = new Set(oldProducts.map(p => String(p.id)));
      for (const p of newProducts) {
        const old = oldMap.get(String(p.id));
        if (old) { if (old.stock !== undefined) p.stock = Number(old.stock) || 0; if (Array.isArray(old.locations)) p.locations = old.locations; }
      }
      for (const delta of Array.isArray(stockDeltas) ? stockDeltas : []) {
        const opId = String(delta.opId || ''); if (!opId || this.db.stockOps.some(x => x.opId === opId)) continue;
        const product = newProducts.find(p => String(p.id) === String(delta.productId));
        if (!product) throw new Error(`Produk untuk mutasi stok tidak ditemukan: ${delta.productId}`);
        if (oldIds.has(String(delta.productId))) {
          if (!Array.isArray(product.locations)) product.locations = [];
          let loc = product.locations.find(x => String(x.rackId || '') === String(delta.rackId || ''));
          if (!loc) { loc = { rackId: String(delta.rackId || ''), qty: 0 }; product.locations.push(loc); }
          const next = (Number(loc.qty) || 0) + (Number(delta.delta) || 0);
          if (next < -0.000001) throw new Error(`Stok Server tidak mencukupi untuk mutasi ${product.name || product.id}`);
          loc.qty = Math.max(0, next);
          product.stock = product.locations.reduce((a, x) => a + (Number(x.qty) || 0), 0);
        }
        this.db.stockOps.push({ opId, productId: String(delta.productId), rackId: String(delta.rackId || ''), delta: Number(delta.delta) || 0, createdAt: now() });
      }
      incoming.products = newProducts;
      this.db.masterData = incoming;
      this.db.masterUpdatedAt = now();
      await this.persist();
      this.broadcast({ type: 'master_data_updated', updatedAt: this.db.masterUpdatedAt });
      return { ok: true };
    });
  }

  getSnapshot() {
    const shifts = this.db.shifts.map(s => ({ opened: s.opened, ...(s.closed ? { closed: s.closed } : {}), status: s.status }));
    const activeLocks = this.db.sessions.map(s => {
      const e = this.db.employees.find(x => x.nik === s.nik);
      return { nik: s.nik, deviceId: s.deviceId, createdAt: s.createdAt, name: e?.name || 'Kasir' };
    });
    // serverData is the persistent operational ledger needed for a complete restore.
    // Live auth sessions, pairing tokens, and device credentials are intentionally excluded.
    const serverData = {
      storeId: this.db.storeId,
      masterData: this.db.masterData || {},
      masterUpdatedAt: Number(this.db.masterUpdatedAt || 0),
      transactions: (this.db.transactions || []).map(x => ({
        clientId: String(x.clientId || x.payload?.clientTransactionId || x.payload?.id || ''),
        cashierNik: String(x.cashierNik || x.payload?.nik || ''),
        deviceId: String(x.deviceId || ''),
        createdAt: String(x.createdAt || x.payload?.createdAt || ''),
        payload: x.payload || {},
      })),
      stockOps: (this.db.stockOps || []).map(x => ({
        opId: String(x.opId || ''), productId: String(x.productId || ''), rackId: String(x.rackId || ''),
        delta: Number(x.delta || 0), createdAt: Number(x.createdAt || 0),
      })),
      shifts: (this.db.shifts || []).map(x => ({
        shiftId: String(x.shiftId || x.opened?.id || ''), nik: String(x.nik || x.opened?.nik || ''),
        deviceId: String(x.deviceId || x.opened?.deviceId || ''), openedAt: Number(x.openedAt || 0),
        status: String(x.status || 'closed'), opened: x.opened || {}, closed: x.closed || null,
      })),
    };
    return { masterData: this.db.masterData || {}, sales: this.db.transactions.map(x => x.payload), shifts, activeLocks, serverData };
  }

  async restoreBackupSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.masterData || typeof snapshot.masterData !== 'object') {
      throw new Error('Snapshot Server di dalam backup tidak valid.');
    }
    const transactions = Array.isArray(snapshot.transactions) ? snapshot.transactions : [];
    const stockOps = Array.isArray(snapshot.stockOps) ? snapshot.stockOps : [];
    const shifts = Array.isArray(snapshot.shifts) ? snapshot.shifts : [];
    if (transactions.length > 1000000 || stockOps.length > 2000000 || shifts.length > 100000) {
      throw new Error('Jumlah data Server pada backup melebihi batas yang diizinkan.');
    }
    return this.serialized(async () => {
      const restoredTransactions = transactions.map(row => {
        const payload = row && row.payload && typeof row.payload === 'object' ? row.payload : null;
        if (!payload) throw new Error('Ada transaksi Server backup dengan payload tidak valid.');
        const clientId = String(row.clientId || payload.clientTransactionId || payload.id || '');
        if (!clientId) throw new Error('Ada transaksi Server backup tanpa ID transaksi.');
        return { clientId, cashierNik: String(row.cashierNik || payload.nik || ''), deviceId: String(row.deviceId || ''), createdAt: String(row.createdAt || payload.createdAt || ''), payload };
      });
      const restoredStockOps = stockOps.map(row => {
        const opId = String(row.opId || '');
        if (!opId) throw new Error('Ada mutasi stok Server backup tanpa ID operasi.');
        return { opId, productId: String(row.productId || ''), rackId: String(row.rackId || ''), delta: Number(row.delta || 0), createdAt: Number(row.createdAt || 0) };
      });
      const restoredShifts = shifts.map(row => {
        const opened = row && row.opened && typeof row.opened === 'object' ? row.opened : {};
        const shiftId = String(row.shiftId || opened.id || '');
        if (!shiftId) throw new Error('Ada shift Server backup tanpa ID shift.');
        return { shiftId, nik: String(row.nik || opened.nik || ''), deviceId: String(row.deviceId || opened.deviceId || ''), openedAt: Number(row.openedAt || 0), status: String(row.status || (row.closed ? 'closed' : 'open')), opened, closed: row.closed && typeof row.closed === 'object' ? row.closed : null };
      });
      this.db = {
        ...defaultDb(),
        storeId: String(snapshot.storeId || this.db.storeId || defaultDb().storeId),
        masterData: JSON.parse(JSON.stringify(snapshot.masterData)),
        masterUpdatedAt: Number(snapshot.masterUpdatedAt || now()),
        transactions: restoredTransactions,
        stockOps: restoredStockOps,
        shifts: restoredShifts,
        // Security boundary: paired devices and live login sessions must pair/login again.
        devices: [], employees: [], sessions: [], terminal: null,
      };
      await this.persist();
      this.broadcast({ type: 'master_data_updated', updatedAt: this.db.masterUpdatedAt, restored: true });
      return { ok: true, storeId: this.db.storeId, transactions: restoredTransactions.length, stockOps: restoredStockOps.length, shifts: restoredShifts.length };
    });
  }

  async forceUnlockCashier(nik) {
    nik = String(nik || '').trim(); if (!nik) throw new Error('NIK wajib diisi.');
    return this.serialized(async () => {
      const shift = this.db.shifts.find(s => s.nik === nik && s.status === 'open');
      this.db.sessions = this.db.sessions.filter(s => s.nik !== nik);
      if (shift) { shift.status = 'released'; shift.closed = { ...shift.opened, closed: true, forceReleased: true, closeDate: new Date().toISOString().slice(0, 10), note: 'Sesi dilepaskan Admin melalui Server. Setoran perlu direkonsiliasi.' }; }
      await this.persist();
      if (shift) this.broadcast({ type: 'shift_released', shift: shift.closed });
      return { ok: true, nik, released: true };
    });
  }

  async isPairedDevice(token) {
    if (!token) return false;
    return this.serialized(async () => {
      const d = this.db.devices.find(x => x.active && x.tokenHash === sha256(token));
      if (!d) return false;
      d.lastSeen = now(); await this.persist(); return true;
    });
  }

  getPairedDevice(token) { return token ? this.db.devices.find(x => x.active && x.tokenHash === sha256(token)) || null : null; }
  async pairedDeviceId(token) { const d = this.getPairedDevice(token); if (d) { d.lastSeen = now(); await this.persist(); } return d?.deviceId || null; }

  async claimPairing(req) {
    return this.serialized(async () => {
      const code = String(req.pairingCode || '').trim().toUpperCase();
      const expiry = this.pairingCodes.get(code); this.pairingCodes.delete(code);
      if (!expiry) return { status: 403, body: { ok: false, error: 'PAIRING_CODE_INVALID', message: 'Kode pairing salah atau sudah dipakai' } };
      if (expiry < now()) return { status: 403, body: { ok: false, error: 'PAIRING_CODE_EXPIRED', message: 'Kode pairing sudah kedaluwarsa' } };
      const deviceToken = randomToken(); const deviceId = crypto.randomUUID();
      this.db.devices.push({ deviceId, deviceName: req.deviceName || 'UMKM POS Kasir', tokenHash: sha256(deviceToken), active: true, lastSeen: now() });
      await this.persist();
      return { status: 200, body: { ok: true, paired: true, storeId: this.db.storeId, deviceId, deviceToken } };
    });
  }

  isServerTerminalToken(deviceToken) {
    const device = this.getPairedDevice(deviceToken);
    return !!device && String(device.deviceId || '').startsWith('SERVER-LOCAL-');
  }

  async renamePairedDevice(req, deviceToken) {
    if (!this.isServerTerminalToken(deviceToken)) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Akses pengelolaan perangkat hanya tersedia dari Server.' } };
    const deviceId = String(req.deviceId || '').trim();
    const deviceName = String(req.deviceName || '').trim();
    if (!deviceId || !deviceName || deviceName.length > 40) return { status: 400, body: { ok: false, httpStatus: 400, error: 'ID dan nama perangkat wajib diisi (maksimal 40 karakter).' } };
    if (deviceId.startsWith('SERVER-LOCAL-')) return { status: 400, body: { ok: false, httpStatus: 400, error: 'Nama terminal Server internal tidak dapat diubah dari daftar ini.' } };
    return this.serialized(async () => {
      const device = this.db.devices.find(d => d.deviceId === deviceId && d.active);
      if (!device) return { status: 404, body: { ok: false, httpStatus: 404, error: 'Perangkat aktif tidak ditemukan.' } };
      device.deviceName = deviceName;
      await this.persist();
      this.broadcast({ type: 'device_renamed', deviceId, deviceName });
      return { status: 200, body: { ok: true, deviceId, deviceName } };
    });
  }

  async removePairedDevice(req, deviceToken) {
    if (!this.isServerTerminalToken(deviceToken)) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Akses pengelolaan perangkat hanya tersedia dari Server.' } };
    const deviceId = String(req.deviceId || '').trim();
    if (!deviceId || deviceId.startsWith('SERVER-LOCAL-')) return { status: 400, body: { ok: false, httpStatus: 400, error: 'Perangkat yang dipilih tidak dapat dihapus.' } };
    return this.serialized(async () => {
      const device = this.db.devices.find(d => d.deviceId === deviceId && d.active);
      if (!device) return { status: 404, body: { ok: false, httpStatus: 404, error: 'Perangkat aktif tidak ditemukan.' } };
      const openShift = this.db.shifts.find(s => s.deviceId === deviceId && s.status === 'open');
      if (openShift) return { status: 409, body: { ok: false, httpStatus: 409, error: 'Perangkat masih memiliki shift aktif. Tutup shift terlebih dahulu sebelum menghapus perangkat.' } };
      this.db.sessions = this.db.sessions.filter(s => s.deviceId !== deviceId);
      device.active = false;
      device.revokedAt = now();
      await this.persist();
      this.broadcast({ type: 'device_removed', deviceId });
      return { status: 200, body: { ok: true, deviceId, removed: true } };
    });
  }

  async authLogin(req, deviceToken) {
    const device = this.getPairedDevice(deviceToken);
    if (!device) return { status: 403, body: { ok: false, httpStatus: 403, error: 'Perangkat Kasir belum dipasangkan dengan Server' } };
    const nik = String(req.nik || '').trim(), pin = String(req.pin || '');
    if (!nik || !pin) return { status: 200, body: { ok: false, error: 'NIK dan PIN wajib diisi' } };
    const blocked = this.failedLogins.get(nik);
    if (blocked && blocked > now()) return { status: 200, body: { ok: false, error: 'Terlalu banyak percobaan. Coba beberapa saat lagi.' } };
    return this.serialized(async () => {
      const employee = this.db.employees.find(e => e.nik === nik && e.active);
      if (!employee || employee.pin !== pin) {
        const count = (this.failedLogins.get(`${nik}:count`) || 0) + 1;
        if (count >= 5) { this.failedLogins.set(nik, now() + 30000); this.failedLogins.delete(`${nik}:count`); }
        else this.failedLogins.set(`${nik}:count`, count);
        return { status: 200, body: { ok: false, error: 'NIK atau PIN tidak valid' } };
      }
      const existing = this.db.sessions.find(s => s.nik === nik);
      if (existing && existing.deviceId !== device.deviceId && existing.expiresAt > now()) {
        return { status: 409, body: { ok: false, httpStatus: 409, error: 'NIK ini sedang digunakan pada perangkat Kasir lain. Logout dari perangkat tersebut terlebih dahulu.' } };
      }
      const token = randomToken();
      this.db.sessions = this.db.sessions.filter(s => s.nik !== nik);
      this.db.sessions.push({ nik, deviceId: device.deviceId, tokenHash: sha256(token), createdAt: now(), expiresAt: Number.MAX_SAFE_INTEGER });
      await this.persist(); this.failedLogins.delete(nik); this.failedLogins.delete(`${nik}:count`);
      return { status: 200, body: { ok: true, sessionToken: token, expiresAt: Number.MAX_SAFE_INTEGER, employee: { nik, name: employee.name, role: 'cashier' } } };
    });
  }

  authorizedSession(authorization, deviceToken) {
    if (!String(authorization || '').startsWith('Bearer ')) return null;
    const device = this.getPairedDevice(deviceToken); if (!device) return null;
    const token = authorization.slice(7).trim();
    const session = this.db.sessions.find(s => s.deviceId === device.deviceId && s.tokenHash === sha256(token) && s.expiresAt > now());
    return session ? { ...session, token, device } : null;
  }

  async logout(authorization, deviceToken) {
    const paired = this.getPairedDevice(deviceToken);
    if (!paired || String(paired.deviceId || '').startsWith('SERVER-LOCAL-'))
      return { status: 401, body: { ok: false, httpStatus: 401, error: 'Token perangkat Kasir tidak valid.' } };
    return this.serialized(async () => {
      const currentDevice = this.getPairedDevice(deviceToken);
      if (!currentDevice || currentDevice.deviceId !== paired.deviceId)
        return { status: 401, body: { ok: false, httpStatus: 401, error: 'Perangkat Kasir sudah tidak terdaftar.' } };
      const hasOpenShift = this.db.shifts.some(s => String(s.deviceId || '') === String(currentDevice.deviceId) && s.status === 'open');
      if (hasOpenShift)
        return { status: 409, body: { ok: false, httpStatus: 409, error: 'Tutup shift Kasir terlebih dahulu sebelum logout.' } };
      // A paired-device token may only revoke the device that owns it. Clear every
      // stale cashier session for this device, then deactivate its pairing record.
      this.db.sessions = this.db.sessions.filter(s => String(s.deviceId || '') !== String(currentDevice.deviceId));
      currentDevice.active = false;
      currentDevice.loggedOutAt = now();
      for (const [token, socket] of this.websocketClients.entries()) {
        if (token === deviceToken) { try { socket.end(); } catch {} this.websocketClients.delete(token); }
      }
      await this.persist();
      this.broadcast({ type: 'device_removed', deviceId: currentDevice.deviceId, reason: 'cashier_logout' });
      return { status: 200, body: { ok: true, deviceId: currentDevice.deviceId, paired: false } };
    });
  }

  async shiftStatus(req, deviceToken) {
    const device = this.getPairedDevice(deviceToken);
    if (!device) return { status: 403, body: { ok: false, httpStatus: 403, error: 'Perangkat tidak terdaftar' } };
    const shiftId = String(req.shiftId || ''), nik = String(req.nik || '');
    if (!shiftId || !nik) return { status: 400, body: { ok: false, httpStatus: 400, error: 'ID shift dan NIK wajib diisi' } };
    const record = this.db.shifts.find(s => s.shiftId === shiftId && s.nik === nik && s.deviceId === device.deviceId);
    if (!record) return { status: 200, body: { ok: true, found: false, status: 'missing', shiftId, nik } };
    const payload = record.status === 'open' ? record.opened : record.closed;
    return { status: 200, body: { ok: true, found: true, status: record.status, shift: payload || null, shiftId, nik } };
  }

  async openShift(req, authorization, deviceToken) {
    const auth = this.authorizedSession(authorization, deviceToken);
    if (!auth) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Sesi Kasir tidak valid' } };
    const shift = req.shift || req; delete shift.serverSessionToken; shift.deviceId = auth.device.deviceId;
    if (!shift.id || String(shift.nik) !== auth.nik) return { status: 200, body: { ok: false, error: 'Data shift tidak valid' } };
    return this.serialized(async () => {
      const currentAuth = this.authorizedSession(authorization, deviceToken);
      if (!currentAuth || currentAuth.nik !== auth.nik) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Sesi Kasir tidak valid' } };
      const existing = this.db.shifts.find(s => s.nik === currentAuth.nik && s.deviceId === currentAuth.device.deviceId && s.status === 'open');
      if (existing && existing.shiftId !== shift.id) return { status: 200, body: { ok: true, resumed: true, shift: existing.opened, shiftId: existing.shiftId } };
      const priorId = this.db.shifts.find(s => s.shiftId === shift.id && s.nik === currentAuth.nik && s.deviceId === currentAuth.device.deviceId);
      if (priorId && priorId.status !== 'open') return { status: 409, body: { ok: false, httpStatus: 409, error: 'Shift ini sudah ditutup. Silakan buat shift baru setelah login.' } };
      const record = { shiftId: shift.id, nik: currentAuth.nik, deviceId: currentAuth.device.deviceId, openedAt: now(), status: 'open', opened: shift, closed: null };
      const index = this.db.shifts.findIndex(s => s.shiftId === shift.id);
      if (index >= 0) this.db.shifts[index] = record; else this.db.shifts.push(record);
      await this.persist(); this.broadcast({ type: 'shift_opened', shift });
      return { status: 200, body: { ok: true, shiftId: shift.id } };
    });
  }

  async closeShift(req, authorization, deviceToken) {
    const shift = req.shift || req; delete shift.serverSessionToken;
    const shiftId = String(shift.id || ''), requestedNik = String(shift.nik || '');
    const device = this.getPairedDevice(deviceToken);
    if (!device || !shiftId || !requestedNik) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Identitas perangkat atau shift tidak valid' } };
    shift.deviceId = device.deviceId;
    const auth = this.authorizedSession(authorization, deviceToken);
    if (!auth) {
      const prior = this.db.shifts.find(s => s.shiftId === shiftId && s.nik === requestedNik && s.deviceId === device.deviceId && ['closed', 'released'].includes(s.status));
      if (prior) return { status: 200, body: { ok: true, duplicate: true, shiftId, lockReleased: true } };
      return { status: 401, body: { ok: false, httpStatus: 401, error: 'Sesi Kasir tidak valid' } };
    }
    if (auth.nik !== requestedNik) return { status: 200, body: { ok: false, error: 'NIK tutup shift tidak sesuai sesi' } };
    return this.serialized(async () => {
      const current = this.authorizedSession(authorization, deviceToken);
      if (!current || current.nik !== requestedNik) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Sesi Kasir tidak valid' } };
      const record = this.db.shifts.find(s => s.shiftId === shiftId && s.nik === current.nik && s.deviceId === device.deviceId && s.status === 'open');
      if (!record) {
        const prior = this.db.shifts.find(s => s.shiftId === shiftId && s.nik === current.nik && s.deviceId === device.deviceId && ['closed', 'released'].includes(s.status));
        if (prior) return { status: 200, body: { ok: true, duplicate: true, shiftId, lockReleased: true } };
        return { status: 409, body: { ok: false, httpStatus: 409, error: 'Shift Server tidak ditemukan atau sudah ditutup' } };
      }
      const sessionIndex = this.db.sessions.findIndex(s => s.nik === current.nik && s.deviceId === device.deviceId && s.tokenHash === sha256(current.token));
      if (sessionIndex < 0) return { status: 409, body: { ok: false, httpStatus: 409, error: 'Token sesi berubah. Shift belum dapat ditutup.' } };
      this.db.sessions.splice(sessionIndex, 1);
      record.status = 'closed'; record.closed = shift;
      await this.persist(); this.broadcast({ type: 'shift_closed', shift });
      return { status: 200, body: { ok: true, shiftId, lockReleased: true } };
    });
  }

  async checkout(req, authorization, deviceToken) {
    const auth = this.authorizedSession(authorization, deviceToken);
    if (!auth) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Sesi Kasir tidak valid atau telah berakhir' } };
    const sale = req.sale || req;
    const clientId = String(sale.clientTransactionId || sale.id || '');
    if (!clientId || String(sale.nik) !== auth.nik) return { status: 200, body: { ok: false, error: 'Identitas transaksi tidak valid' } };
    if (!Array.isArray(sale.items) || !sale.items.length) return { status: 200, body: { ok: false, error: 'Item transaksi kosong' } };
    return this.serialized(async () => {
      const current = this.authorizedSession(authorization, deviceToken);
      if (!current || current.nik !== auth.nik) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Sesi Kasir tidak valid atau telah berakhir' } };
      const prior = this.db.transactions.find(t => t.clientId === clientId);
      if (prior) {
        const old = prior.payload;
        const identical = prior.cashierNik === auth.nik && prior.deviceId === auth.device.deviceId && String(sale.sessionId || '') === String(old.sessionId || '') && String(sale.id || '') === String(old.id || '') && Math.abs((Number(sale.total) || 0) - (Number(old.total) || 0)) < 0.0001 && JSON.stringify(sale.items) === JSON.stringify(old.items) && JSON.stringify(sale.stockDeductions || []) === JSON.stringify(old.stockDeductions || []);
        if (!identical) return { status: 409, body: { ok: false, httpStatus: 409, error: 'ID transaksi sudah digunakan dengan isi transaksi yang berbeda' } };
        return { status: 200, body: { ok: true, status: 'accepted', duplicate: true, sale: old, products: this.db.masterData.products || [], stockChanges: old._serverStockChanges || [] } };
      }
      const shift = this.db.shifts.find(s => s.shiftId === String(sale.sessionId || '') && s.nik === auth.nik && s.deviceId === auth.device.deviceId && s.status === 'open');
      if (!shift) return { status: 409, body: { ok: false, httpStatus: 409, error: 'Shift Kasir tidak aktif di Server. Tutup dan buka kembali shift.' } };
      const master = JSON.parse(JSON.stringify(this.db.masterData || {}));
      if (!Array.isArray(master.products)) return { status: 409, body: { ok: false, httpStatus: 409, error: 'Master produk Server belum tersedia' } };
      const changes = [];
      for (const item of sale.items) {
        const qty = Number(item.qty) || 0;
        if (qty <= 0) return { status: 200, body: { ok: false, error: 'Jumlah produk tidak valid' } };
        const isReturn = !!item.isReturn;
        const productId = String(isReturn ? item.idProduct || '' : item.id || '');
        const product = master.products.find(p => String(p.id) === productId);
        if (!product) return { status: 409, body: { ok: false, httpStatus: 409, error: `Produk tidak ditemukan di Server: ${item.name || productId}` } };
        if (!Array.isArray(product.locations)) product.locations = [];
        if (isReturn) {
          if (!product.locations.length) return { status: 409, body: { ok: false, httpStatus: 409, error: `Lokasi stok retur tidak ditemukan untuk ${product.name || productId}` } };
          const loc = product.locations[0]; loc.qty = (Number(loc.qty) || 0) + qty;
          changes.push({ productId, productName: product.name || '', rackId: loc.rackId || '', in: qty, out: 0 });
        } else {
          let remaining = qty;
          for (const loc of product.locations) {
            if (remaining <= 0.000001) break;
            const before = Number(loc.qty) || 0; if (before <= 0) continue;
            const take = Math.min(before, remaining); loc.qty = before - take; remaining -= take;
            changes.push({ productId, productName: product.name || '', rackId: loc.rackId || '', in: 0, out: take });
          }
          if (remaining > 0.000001) return { status: 409, body: { ok: false, httpStatus: 409, error: `Stok Server tidak cukup untuk ${product.name || item.name || productId}`, available: qty - remaining, requested: qty } };
        }
        product.stock = product.locations.reduce((sum, loc) => sum + (Number(loc.qty) || 0), 0);
      }
      const deductions = Array.isArray(sale.stockDeductions) ? sale.stockDeductions : [];
      const aggregate = new Map();
      for (const entry of deductions) {
        const productId = String(entry.productId || ''), qty = Number(entry.qty) || 0;
        if (!productId || !Number.isFinite(qty) || qty <= 0) return { status: 200, body: { ok: false, error: 'Kebutuhan stok add-on tidak valid' } };
        aggregate.set(productId, (aggregate.get(productId) || 0) + qty);
      }
      for (const [productId, qty] of aggregate) {
        const product = master.products.find(p => String(p.id) === productId);
        if (!product) return { status: 409, body: { ok: false, httpStatus: 409, error: `Bahan add-on tidak ditemukan di Server: ${productId}` } };
        if (!Array.isArray(product.locations)) product.locations = [];
        let remaining = qty;
        for (const loc of product.locations) {
          if (remaining <= 0.000001) break;
          const before = Number(loc.qty) || 0; if (before <= 0) continue;
          const take = Math.min(before, remaining); loc.qty = before - take; remaining -= take;
          changes.push({ productId, productName: product.name || '', rackId: loc.rackId || '', in: 0, out: take });
        }
        if (remaining > 0.000001) return { status: 409, body: { ok: false, httpStatus: 409, error: `Stok add-on Server tidak cukup untuk ${product.name || productId}`, available: qty - remaining, requested: qty } };
        product.stock = product.locations.reduce((sum, loc) => sum + (Number(loc.qty) || 0), 0);
      }
      const committed = { ...sale, _serverStockChanges: changes };
      this.db.masterData = { ...master, products: master.products };
      this.db.masterUpdatedAt = now();
      this.db.transactions.push({ clientId, cashierNik: auth.nik, deviceId: auth.device.deviceId, createdAt: sale.createdAt || '', payload: committed });
      await this.persist();
      this.broadcast({ type: 'transaction_committed', clientTransactionId: clientId, stockChanges: changes, updatedAt: this.db.masterUpdatedAt });
      return { status: 200, body: { ok: true, status: 'accepted', duplicate: false, sale: committed, products: this.db.masterData.products, stockChanges: changes } };
    });
  }

  async commitProduction(req, authorization, deviceToken) {
    const serverTerminal = this.isServerTerminalToken(deviceToken);
    const initialAuth = serverTerminal ? null : this.authorizedSession(authorization, deviceToken);
    if (!serverTerminal && !initialAuth) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Sesi Kasir atau terminal Server tidak valid' } };
    const production = req.production || req;
    const batchId = String(production.id || production.batchId || '');
    const lines = Array.isArray(production.lines) ? production.lines : [];
    const deductions = Array.isArray(production.stockDeductions) ? production.stockDeductions : [];
    const runsInput = Array.isArray(production.runs) ? production.runs : [];
    if (!batchId || !lines.length || runsInput.length !== lines.length) {
      return { status: 200, body: { ok: false, error: 'Data Auto Produksi tidak lengkap' } };
    }
    if (!serverTerminal && (!production.sessionId || !initialAuth || !initialAuth.nik)) {
      return { status: 409, body: { ok: false, httpStatus: 409, error: 'Shift Kasir aktif diperlukan untuk Auto Produksi' } };
    }
    return this.serialized(async () => {
      const auth = serverTerminal ? null : this.authorizedSession(authorization, deviceToken);
      if (!serverTerminal && (!auth || auth.nik !== initialAuth.nik)) return { status: 401, body: { ok: false, httpStatus: 401, error: 'Sesi Kasir sudah berakhir' } };
      if (!serverTerminal) {
        const shift = this.db.shifts.find(s => s.shiftId === String(production.sessionId) && s.nik === auth.nik && s.deviceId === auth.device.deviceId && s.status === 'open');
        if (!shift) return { status: 409, body: { ok: false, httpStatus: 409, error: 'Shift Kasir tidak aktif di Server' } };
      }
      const master = JSON.parse(JSON.stringify(this.db.masterData || {}));
      if (!Array.isArray(master.products) || !Array.isArray(master.recipes)) return { status: 409, body: { ok: false, httpStatus: 409, error: 'Master produk dan resep Server belum tersedia' } };
      master.productionRuns = Array.isArray(master.productionRuns) ? master.productionRuns : [];
      master.mutations = Array.isArray(master.mutations) ? master.mutations : [];
      const duplicateRuns = master.productionRuns.filter(r => String(r.batchId || '') === batchId || String(r.id || '') === batchId);
      if (duplicateRuns.length) {
        return { status: 200, body: { ok: true, duplicate: true, batchId, products: master.products, productionRuns: master.productionRuns, productionRunsAdded: duplicateRuns, mutations: master.mutations } };
      }
      const requested = new Map();
      for (const line of lines) {
        const productId = String(line.productId || ''), qty = Number(line.qty);
        const product = master.products.find(p => String(p.id) === productId);
        const recipe = master.recipes.find(r => String(r.productId) === productId);
        if (!product || (product.itemType || 'finished') !== 'finished' || !recipe || !Number.isFinite(qty) || qty <= 0) {
          return { status: 409, body: { ok: false, httpStatus: 409, error: `Produk jadi atau resep tidak valid: ${product?.name || productId}` } };
        }
        const recipeValidation = UMKMCore.validateRecipe(productId, recipe.yieldQty, recipe.components, master.products, master.recipes.filter(r => String(r.productId) !== productId));
        if (!recipeValidation.ok) return { status: 409, body: { ok: false, httpStatus: 409, error: recipeValidation.error } };
        requested.set(productId, (requested.get(productId) || 0) + qty);
      }
      let authoritativePlan;
      try { authoritativePlan = UMKMCore.buildCombinedProductionPlan(lines, master.products, master.recipes); }
      catch (error) { return { status: 409, body: { ok: false, httpStatus: 409, error: error.message || 'Resep produksi tidak valid di Server' } }; }
      if (authoritativePlan.shortages.length) {
        const shortage = authoritativePlan.shortages[0];
        return { status: 409, body: { ok: false, httpStatus: 409, error: `Stok ${shortage.item.name} tidak cukup. Tersedia ${shortage.available}, dibutuhkan ${shortage.qty}.`, available: shortage.available, requested: shortage.qty } };
      }
      const expectedDeductions = new Map(authoritativePlan.stockNeeds.map(row => [String(row.item.id), Number(row.qty)]));
      const suppliedDeductions = new Map();
      for (const entry of deductions) {
        const productId = String(entry.productId || ''), qty = Number(entry.qty);
        if (!productId || !Number.isFinite(qty) || qty <= 0) return { status: 400, body: { ok: false, httpStatus: 400, error: 'Kebutuhan stok produksi tidak valid' } };
        suppliedDeductions.set(productId, (suppliedDeductions.get(productId) || 0) + qty);
      }
      if (expectedDeductions.size !== suppliedDeductions.size || [...expectedDeductions].some(([id, qty]) => Math.abs(qty - (suppliedDeductions.get(id) || 0)) > 0.00001)) {
        return { status: 409, body: { ok: false, httpStatus: 409, error: 'Kebutuhan bahan berbeda dari resep Server. Muat ulang data dan coba lagi.' } };
      }
      const planByProduct = new Map(authoritativePlan.plans.map(part => [String(part.product.id), part]));
      const runProducts = new Map();
      for (const run of runsInput) {
        const productId = String(run.productId || ''), qty = Number(run.qty);
        if (!requested.has(productId) || !Number.isFinite(qty) || qty <= 0 || Math.abs((runProducts.get(productId) || 0) + qty - requested.get(productId)) > 0.000001) {
          // Each output must match a requested product and total quantity exactly.
          const previous = runProducts.get(productId) || 0;
          if (!requested.has(productId) || !Number.isFinite(qty) || qty <= 0 || previous + qty - requested.get(productId) > 0.000001) {
            return { status: 409, body: { ok: false, httpStatus: 409, error: 'Rincian bukti produksi tidak cocok dengan jumlah produksi' } };
          }
        }
        runProducts.set(productId, (runProducts.get(productId) || 0) + qty);
      }
      for (const [productId, qty] of requested) {
        if (Math.abs((runProducts.get(productId) || 0) - qty) > 0.000001) return { status: 409, body: { ok: false, httpStatus: 409, error: 'Jumlah pada bukti produksi tidak sesuai' } };
      }
      const aggregate = expectedDeductions;
      const changes = [], refDate = String(production.date || new Date().toISOString().slice(0, 10)), operator = String(production.operator || (auth?.nik || 'Owner'));
      for (const [productId, qty] of aggregate) {
        const product = master.products.find(p => String(p.id) === productId);
        if (!product || product.stockTracked === false || product.itemType === 'cost') return { status: 409, body: { ok: false, httpStatus: 409, error: `Komponen stok tidak valid: ${product?.name || productId}` } };
        if (!Array.isArray(product.locations)) product.locations = [];
        const available = product.locations.reduce((sum, loc) => sum + Math.max(0, Number(loc.qty) || 0), 0);
        if (available + 0.000001 < qty) return { status: 409, body: { ok: false, httpStatus: 409, error: `Stok ${product.name || productId} tidak cukup. Tersedia ${available}, dibutuhkan ${qty}.`, available, requested: qty } };
      }
      // Apply all deductions only after every required ingredient has passed validation.
      for (const [productId, qty] of aggregate) {
        const product = master.products.find(p => String(p.id) === productId);
        let remaining = qty;
        const ordered = product.locations.slice().sort((a, b) => (String(a.rackId) === String(master.racks?.[0]?.id) ? -1 : 0) - (String(b.rackId) === String(master.racks?.[0]?.id) ? -1 : 0));
        for (const loc of ordered) {
          if (remaining <= 0.000001) break;
          const before = Math.max(0, Number(loc.qty) || 0); if (before <= 0) continue;
          const take = Math.min(before, remaining); loc.qty = before - take; remaining -= take;
          const change = { productId, productName: product.name || '', rackId: loc.rackId || '', in: 0, out: take, date: refDate, ref: batchId, type: 'Pemakaian Auto Produksi', note: `Auto Produksi · ${operator}` };
          changes.push(change); master.mutations.push({ date: new Date().toLocaleString('id-ID'), ref: batchId, type: change.type, productName: change.productName, rackId: change.rackId, in: 0, out: take, note: change.note });
        }
        product.stock = product.locations.reduce((sum, loc) => sum + (Number(loc.qty) || 0), 0);
      }
      const defaultRack = master.racks?.find(r => r.type === 'Gudang')?.id || master.racks?.[0]?.id || 'GUD-UMKM';
      const committedRuns = [];
      for (const inputRun of runsInput) {
        const product = master.products.find(p => String(p.id) === String(inputRun.productId));
        const part = planByProduct.get(String(inputRun.productId));
        if (!product || !part || Math.abs(Number(inputRun.unitCost || 0) - part.unitCost) > 0.01 || Math.abs(Number(inputRun.totalCost || 0) - part.totalCost) > 0.02) return { status: 409, body: { ok: false, httpStatus: 409, error: `Perhitungan HPP ${product?.name || inputRun.productId} berbeda dari resep Server.` } };
        if (!Array.isArray(product.locations)) product.locations = [];
        let loc = product.locations.find(x => String(x.rackId) === String(defaultRack));
        if (!loc) { loc = { rackId: defaultRack, qty: 0 }; product.locations.push(loc); }
        const qty = Number(inputRun.qty); loc.qty = (Number(loc.qty) || 0) + qty;
        product.stock = product.locations.reduce((sum, x) => sum + (Number(x.qty) || 0), 0);
        product.cost = part.unitCost;
        product.hpp = product.cost;
        const consumed = part.direct.map(row => ({ productId: String(row.item.id), name: row.item.name, category: row.category, qty: row.qty, unit: row.item.unit, cost: row.unitCost, value: row.value, stockTracked: row.stockTracked }));
        const costBreakdown = Object.fromEntries(UMKMCore.COST_CATEGORIES.map(category => [category, Number(part.summary.totals[category] || 0) * part.ratio]));
        const run = { ...inputRun, consumed, costBreakdown, totalCost: part.totalCost, unitCost: part.unitCost, batchId, operator, date: refDate };
        committedRuns.push(run); master.productionRuns.unshift(run);
        const change = { productId: String(product.id), productName: product.name || '', rackId: defaultRack, in: qty, out: 0, date: refDate, ref: batchId, type: 'Hasil Auto Produksi', note: `Auto Produksi · ${operator}` };
        changes.push(change); master.mutations.push({ date: new Date().toLocaleString('id-ID'), ref: batchId, type: change.type, productName: change.productName, rackId: change.rackId, in: qty, out: 0, note: change.note });
      }
      this.db.masterData = master; this.db.masterUpdatedAt = now();
      await this.persist();
      this.broadcast({ type: 'production_committed', batchId, stockChanges: changes, updatedAt: this.db.masterUpdatedAt });
      return { status: 200, body: { ok: true, duplicate: false, batchId, products: master.products, productionRuns: master.productionRuns, productionRunsAdded: committedRuns, mutations: master.mutations, stockChanges: changes } };
    });
  }

  async route(req) {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const method = req.method.toUpperCase(), pathname = url.pathname;
    const headers = req.headers, deviceToken = headers['x-device-token'] || '', authorization = headers.authorization || '';
    const body = await this.readBody(req);
    let result = { status: 404, body: { ok: false, error: 'Endpoint tidak ditemukan' } };
    if (method === 'OPTIONS') return { status: 204, body: {} };
    if (method === 'GET' && pathname === '/api/v1/health') result = { status: 200, body: { ok: true, service: 'UMKM POS Windows Server', platform: 'windows', storeId: this.db.storeId } };
    else if (method === 'GET' && pathname === '/api/v1/devices') result = this.isServerTerminalToken(deviceToken) ? { status: 200, body: { ok: true, devices: this.db.devices.filter(d => d.active && !String(d.deviceId).startsWith('SERVER-LOCAL-')).map(d => ({ deviceId: d.deviceId, deviceName: d.deviceName, active: true, online: !!d.lastSeen && now() - d.lastSeen <= 45000, lastSeen: d.lastSeen })) } } : { status: 401, body: { ok: false, httpStatus: 401, error: 'Akses daftar perangkat hanya tersedia dari Server.' } };
    else if (method === 'POST' && pathname === '/api/v1/pair/claim') result = await this.claimPairing(body);
    else if (method === 'POST' && pathname === '/api/v1/devices/heartbeat') result = (await this.isPairedDevice(deviceToken)) ? { status: 200, body: { ok: true, serverTime: now() } } : { status: 403, body: { ok: false, httpStatus: 403, error: 'Perangkat tidak terdaftar' } };
    else if (method === 'POST' && pathname === '/api/v1/devices/rename') result = await this.renamePairedDevice(body, deviceToken);
    else if (method === 'POST' && pathname === '/api/v1/devices/remove') result = await this.removePairedDevice(body, deviceToken);
    else if (method === 'GET' && pathname === '/api/v1/master-data') result = (await this.isPairedDevice(deviceToken)) ? { status: 200, body: { ok: true, data: this.db.masterData || {}, updatedAt: this.db.masterUpdatedAt } } : { status: 403, body: { ok: false, httpStatus: 403, error: 'Perangkat tidak terdaftar' } };
    else if (method === 'GET' && pathname === '/api/v1/stock') result = (await this.isPairedDevice(deviceToken)) ? { status: 200, body: { ok: true, products: (this.db.masterData.products || []).map(p => ({ id: p.id, stock: p.stock || 0, locations: p.locations || [] })), updatedAt: this.db.masterUpdatedAt } } : { status: 403, body: { ok: false, httpStatus: 403, error: 'Perangkat tidak terdaftar' } };
    else if (method === 'GET' && pathname === '/api/v1/employees') result = (await this.isPairedDevice(deviceToken)) ? { status: 200, body: { ok: true, employees: this.db.employees.map(e => ({ nik: e.nik, name: e.name, active: e.active })) } } : { status: 403, body: { ok: false, httpStatus: 403, error: 'Perangkat tidak terdaftar' } };
    else if (method === 'POST' && pathname === '/api/v1/auth/login') result = await this.authLogin(body, deviceToken);
    else if (method === 'POST' && pathname === '/api/v1/auth/logout') result = await this.logout(authorization, deviceToken);
    else if (method === 'POST' && pathname === '/api/v1/shifts/status') result = await this.shiftStatus(body, deviceToken);
    else if (method === 'POST' && pathname === '/api/v1/shifts/open') result = await this.openShift(body, authorization, deviceToken);
    else if (method === 'POST' && pathname === '/api/v1/shifts/close') result = await this.closeShift(body, authorization, deviceToken);
    else if (method === 'POST' && pathname === '/api/v1/transactions/checkout') result = await this.checkout(body, authorization, deviceToken);
    else if (method === 'POST' && pathname === '/api/v1/production/commit') result = await this.commitProduction(body, authorization, deviceToken);
    else if (method === 'POST' && pathname === '/api/v1/sync/transactions') {
      if (!Array.isArray(body.transactions)) result = { status: 200, body: { ok: false, error: 'Daftar transaksi tidak valid' } };
      else {
        const accepted = [];
        for (const sale of body.transactions) {
          const one = await this.checkout({ sale }, authorization, deviceToken);
          if (!one.body.ok) { result = one; break; }
          accepted.push({ clientTransactionId: sale.clientTransactionId || sale.id, status: 'synced', duplicate: !!one.body.duplicate });
          result = { status: 200, body: { ok: true, accepted } };
        }
        if (!body.transactions.length) result = { status: 200, body: { ok: true, accepted: [] } };
      }
    }
    return result;
  }

  async readBody(req) {
    const chunks = []; let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > 2 * 1024 * 1024) throw new Error('Payload terlalu besar'); chunks.push(chunk); }
    if (!chunks.length) return {};
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }

  async handleHttp(req, res) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-Token',
      'Access-Control-Allow-Private-Network': 'true',
      'Access-Control-Max-Age': '600',
      'Vary': 'Origin, Access-Control-Request-Method, Access-Control-Request-Headers',
    };
    try {
      const result = await this.route(req);
      res.writeHead(result.status, { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Connection': 'close' });
      res.end(result.status === 204 ? '' : JSON.stringify(result.body));
    } catch (error) {
      res.writeHead(400, { ...cors, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'SERVER_ERROR', message: error.message || String(error) }));
    }
  }
}

module.exports = { PosMiniLocalServer };
