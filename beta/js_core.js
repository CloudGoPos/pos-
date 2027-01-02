//const GAS_API_URL = "https://script.google.com/macros/s/AKfycbyZa7hALLcr7fBCna04uJvRMSVH2h2eG7dWLYL0XXDYz7h-mHlWIcx3yK11FWADLH0/exec";
const GAS_API_URL = "https://script.google.com/macros/s/AKfycbxwuaGp9hlMT8381DEQBSs4BIsclhkJAxP0y63L-6fwewgChn1Jo07KYZDq77IjoguV/exec";
async function callApi(action, payload = {}) {
  const res = await fetch(GAS_API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, payload })
  });
  const json = await res.json();
  if (!json.ok) {
    throw new Error(json.error || "Server error occurred.");
  }
  return json.data;
}

function formatPeso(n) {
  return '₱' + Number(n || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

class PinAuth {
  constructor(clientId, onUnlockSuccess) {
    this.clientId = clientId;
    this.isValidClient = false;
    this.activePin = "";
    this.onUnlockSuccess = onUnlockSuccess;

    this.overlay = document.getElementById('pinOverlay');
    this.input = document.getElementById('pinInput');
    this.btn = document.getElementById('unlockBtn');
    this.errBox = document.getElementById('pinError');
  }

  setStoreValidity(isValid) {
    this.isValidClient = isValid;
    if (!isValid || !this.clientId) {
      this.showError("⚠️ Invalid Store URL. Please use the link with ?id=...");
      this.btn.disabled = true;
      return;
    }
    this.btn.disabled = false;
    const savedPin = sessionStorage.getItem('pos_pin_' + this.clientId);
    if (savedPin) {
      this.input.value = savedPin;
      this.unlock();
    }
  }

  async unlock() {
    const pinVal = this.input.value.trim();
    if (!pinVal) {
      this.showError("Please enter your Store PIN.");
      return;
    }

    const offlinePinKey = 'pos_offline_pin_' + this.clientId;
    const offlineCatKey = 'pos_offline_cat_' + this.clientId;

    this.btn.disabled = true;
    this.btn.innerText = "Verifying...";
    this.errBox.style.display = "none";

    try {
      const res = await callApi('verifyPinAndGetConfig', { clientId: this.clientId, pin: pinVal });
      this.btn.disabled = false;
      this.btn.innerText = "Unlock POS";

      if (res && res.valid) {
        this.activePin = pinVal;
        sessionStorage.setItem('pos_pin_' + this.clientId, pinVal);
        localStorage.setItem(offlinePinKey, pinVal);
        localStorage.setItem(offlineCatKey, JSON.stringify(res.items || []));
        this.overlay.style.display = 'none';
        this.onUnlockSuccess(res.items || [], res);

      } else {
        sessionStorage.removeItem('pos_pin_' + this.clientId);
        this.showError(res ? res.message : "Incorrect PIN.");
      }
    } catch (err) {
      this.btn.disabled = false;
      this.btn.innerText = "Unlock POS";

      const savedOfflinePin = localStorage.getItem(offlinePinKey);
      const savedOfflineCat = localStorage.getItem(offlineCatKey);
      if (savedOfflinePin && savedOfflinePin === pinVal && savedOfflineCat) {
        this.activePin = pinVal;
        sessionStorage.setItem('pos_pin_' + this.clientId, pinVal);
        this.overlay.style.display = 'none';
        this.onUnlockSuccess(JSON.parse(savedOfflineCat));
        posApp.showStatus("📴 Offline Mode: Sales will auto-sync once internet returns.", "#fef3c7", "#92400e");
      } else {
        this.showError("Offline / Connection Error: Connect to internet once to sync PIN.");
      }
    }
  }


  lock() {
    this.activePin = "";
    sessionStorage.removeItem('pos_pin_' + this.clientId);
    this.input.value = "";
    this.overlay.style.display = 'flex';
  }

  showError(msg) {
    this.errBox.innerText = msg;
    this.errBox.style.display = "block";
  }
}

class DirectBluetoothPrinter {
  constructor() {
    this.savedDevice = null;
    this.characteristic = null;
    this.isPrinting = false;
    this.services = [
      '000018f0-0000-1000-8000-00805f9b34fb',
      '49535343-fe7d-4ae5-8fa9-9fafd205e455',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2'
    ];
  }

  async connectGatt(device) {
    const self = this;
    const gatt = await device.gatt.connect();
    const list = await gatt.getPrimaryServices();
    this.characteristic = null;

    const known = list.filter(function(s) {
      return self.services.includes(s.uuid);
    });
    const others = list.filter(function(s) {
      return !self.services.includes(s.uuid);
    });
    const ordered = known.concat(others);

    for (let i = 0; i < ordered.length; i++) {
      const chList = await ordered[i].getCharacteristics();
      const target = chList.find(function(c) {
        return c.properties.writeWithoutResponse || c.properties.write;
      });
      if (target) {
        this.characteristic = target;
        break;
      }
    }

    if (!this.characteristic) throw new Error("No writable BLE print channel.");
  }

  async print(data) {
    if (this.isPrinting) return;
    if (!navigator.bluetooth) {
      posApp.showStatus("❌ Web Bluetooth not supported on this browser. Use Chrome.", "#fee2e2", "#b91c1c");
      return;
    }

    this.isPrinting = true;
    try {
      // 1-Time Pairing + Auto-Remember kahit mag-refresh ang browser
      if (!this.savedDevice) {
        if (navigator.bluetooth.getDevices) {
          try {
            const permitted = await navigator.bluetooth.getDevices();
            if (permitted && permitted.length > 0) {
              this.savedDevice = permitted[0];
            }
          } catch (e) {}
        }

        if (!this.savedDevice) {
          posApp.showStatus("🔵 Select your GOOJPRT printer...", "#dbeafe", "#1d4ed8");
          this.savedDevice = await navigator.bluetooth.requestDevice({
            acceptAllDevices: true,
            optionalServices: this.services
          });
        }

        this.savedDevice.addEventListener('gattserverdisconnected', () => {
          this.characteristic = null;
        });
      }


      // Auto-Reconnect kung natulog ang Bluetooth sa background
      if (!this.savedDevice.gatt.connected || !this.characteristic) {
        posApp.showStatus("🔄 Connecting to printer...", "#dbeafe", "#1d4ed8");
        await this.connectGatt(this.savedDevice);
      }

      posApp.showStatus("🖨️ Printing receipt...", "#dbeafe", "#1d4ed8");

      const encoder = new TextEncoder();
      const ESC = '\x1B';
      const INIT = ESC + '@';
      const ALIGN_CENTER = ESC + 'a\x01';
      const ALIGN_LEFT = ESC + 'a\x00';
      const BOLD_ON = ESC + 'E\x01';
      const BOLD_OFF = ESC + 'E\x00';
      const LINE = '--------------------------------\n';

      const storeName = this.cleanText((window.APP_CONFIG && window.APP_CONFIG.storeName) || "CLOUDGO POS").toUpperCase();
      const orNo = this.cleanText(data.receiptNo || data.orNo || "N/A");
      const dateStr = this.cleanText(data.date || "");
      const payType = this.cleanText(data.paymentType || "Cash");
      const customer = this.cleanText(data.remarks || data.customer || "Walk-in");

      const grandTotal = Number(data.grandTotal ?? data.total ?? 0);
      const isClearance = orNo === "UTANG-CLEARANCE";

      let escpos = INIT;
      escpos += ALIGN_CENTER + BOLD_ON + storeName + '\n' + BOLD_OFF;
      escpos += (isClearance ? "Utang Clearance Receipt\n" : "Official Sales Acknowledgement\n");
      escpos += LINE;

      escpos += ALIGN_LEFT;
      if (!isClearance) escpos += `OR No: ${orNo}\n`;
      escpos += `Date: ${dateStr}\n`;
      escpos += `Payment: ${payType}\n`;
      escpos += `Customer: ${customer}\n`;
      escpos += LINE;

   const itemsList = data.items || [];
   itemsList.forEach((item, idx) => {
     if (isClearance) {
       if (idx > 0) escpos += '- - - - - - - - - - - - - - - -\n';
       const orTitle = `OR: ${this.cleanText(item.orNo || '')}`;
       const dateLeft = `  Date: ${this.cleanText(item.orDate || '')}`;
       const amtRight = this.formatMoney(item.price || 0);
       const spaceCount = Math.max(1, 32 - dateLeft.length - amtRight.length);

       escpos += BOLD_ON + orTitle + '\n' + BOLD_OFF;
       escpos += dateLeft + ' '.repeat(spaceCount) + amtRight + '\n';

       (item.subItems || []).forEach(sub => {
         escpos += this.formatSubItem(this.cleanText(sub));
       });
     } else {
          const rawQty = Number(item.qty || 0);
          const dispQty = Number(rawQty.toFixed(3));
          const price = Number(item.price || 0);
          const unit = this.cleanText(item.unit || 'pcs');
          const lineTotal = this.formatMoney(item.subtotal ?? (rawQty * price));

          escpos += this.wrapText(this.cleanText(item.name || 'Item'), 32);
          const qtyText = `  ${dispQty} ${unit} x ${this.formatMoney(price)}`;
          const spaceCount = Math.max(1, 32 - qtyText.length - lineTotal.length);
          escpos += qtyText + ' '.repeat(spaceCount) + lineTotal + '\n';

     }
   });

   escpos += LINE;
    const totalLabel = isClearance ? "TOTAL CLEARED:" : "TOTAL:";
    escpos += BOLD_ON + this.formatRow(totalLabel, "PHP " + this.formatMoney(grandTotal)) + BOLD_OFF;

    const tendered = Number(data.cashTendered || 0);
    const changeAmt = Number(data.changeAmount || 0);
    if (payType.toLowerCase() === 'cash' && Math.sign(tendered) === 1) {
      escpos += this.formatRow("CASH TENDERED:", "PHP " + this.formatMoney(tendered));
      escpos += BOLD_ON + this.formatRow("CHANGE (SUKLI):", "PHP " + this.formatMoney(changeAmt)) + BOLD_OFF;
    }

    escpos += LINE;


      escpos += ALIGN_LEFT;
      escpos += "\nReceived by / Signature:\n\n";
      escpos += "________________________________\n";
      escpos += ALIGN_CENTER + `${customer}\n`;
      escpos += LINE;

      escpos += ALIGN_CENTER + (isClearance ? "Account Settled in Full.\n" : "Thank you for your purchase!\n");
      escpos += "Powered by CloudGo POS\n\n\n\n";

      const bytes = encoder.encode(escpos);
      for (let i = 0; i < bytes.length; i += 20) {
        const chunk = bytes.slice(i, i + 20);
        if (this.characteristic.properties.writeWithoutResponse) {
          await this.characteristic.writeValueWithoutResponse(chunk);
        } else {
          await this.characteristic.writeValue(chunk);
        }
        await new Promise(r => setTimeout(r, 20));
      }

     posApp.showStatus("✅ Receipt printed!", "#d1fae5", "#065f46");

      // Kusang isara ang receipt o clearance modal pagkatapos mag-print
      setTimeout(() => {
        const recModal = document.getElementById('receiptModal');
        const utangModal = document.getElementById('utangSummaryModal');
        if (recModal) recModal.style.display = 'none';
        if (utangModal) utangModal.style.display = 'none';
      }, 600);

      
    } catch (err) {
      this.savedDevice = null;
      this.characteristic = null;
      posApp.showStatus("Print failed: " + err.message, "#fee2e2", "#b91c1c");
    } finally {
      this.isPrinting = false;
    }
  }

  formatRow(label, value) {
    const spaceCount = Math.max(1, 32 - label.length - value.length);
    return label + ' '.repeat(spaceCount) + value + '\n';
  }

    formatMoney(n) {
    return Number(n || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  formatSubItem(cleanSub) {
    const parts = cleanSub.split(/\s+-\s+PHP\s+/i);
    if (parts.length === 2) {
      const left = '  - ' + parts[0].trim();
      const right = parts[1].trim();
      if (left.length + 1 + right.length <= 32) {
        return left + ' '.repeat(32 - left.length - right.length) + right + '\n';
      }
      return this.wrapText(left, 32) + ' '.repeat(Math.max(1, 32 - right.length)) + right + '\n';
    }
    return this.wrapText('  - ' + cleanSub, 32);
  }

    wrapText(text, maxWidth = 32) {
    const words = String(text || '').split(' ');
    let lines = '';
    let current = '';
    words.forEach(w => {
      if ((current + (current ? ' ' : '') + w).length <= maxWidth) {
        current += (current ? ' ' : '') + w;
      } else {
        if (current) lines += current + '\n';
        current = w.slice(0, maxWidth);
      }
    });
    if (current) lines += current + '\n';
    return lines;
  }

    cleanText(str) {
    return String(str || '')
      .replace(/₱/g, 'PHP ')
      .replace(/[Ññ]/g, m => (m === 'Ñ' ? 'N' : 'n'))
      .replace(/[–—]/g, '-')
      .replace(/[•·]/g, '-')
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/[^\x20-\x7E\n]/g, '');
  }


}

class ReceiptManager {
  constructor() {
    this.isEnabled = false;
    this.lastPayload = null;
    this.btn = document.getElementById('receiptBtn');
    this.modal = document.getElementById('receiptModal');
    this.btPrinter = new DirectBluetoothPrinter();
  }

  setEnabled(flag) {
    this.isEnabled = Boolean(flag);
    if (this.isEnabled && this.btn) this.btn.innerText = "🧾 Receipt";
  }

  generateOrNumber() {
    let termId = localStorage.getItem('cg_term_id');
    if (!termId) {
      termId = Math.random().toString(36).substring(2, 5).toUpperCase();
      localStorage.setItem('cg_term_id', termId);
    }
    const now = new Date();
    const pad = (n) => (n < 10 ? '0' + n : n);
    return 'OR-' + termId + '-' +
      String(now.getFullYear()).slice(-2) +
      pad(now.getMonth() + 1) +
      pad(now.getDate()) + '-' +
      pad(now.getHours()) +
      pad(now.getMinutes()) +
      pad(now.getSeconds());
  }

  recordAndShow(payload) {
    this.lastPayload = payload;
    if (this.isEnabled) {
      this.btn.disabled = false;
      this.open(payload);
    }
  }

  openLast() {
    if (!this.isEnabled) {
      posApp.showStatus("🔒 E-Receipt Preview & Print is a Premium Add-on feature.", "#fef3c7", "#92400e");
      return;
    }
    if (this.lastPayload) this.open(this.lastPayload);
  }

  open(data) {
    document.getElementById('recMeta').innerHTML =
      '<strong>OR No: ' + (data.receiptNo || 'N/A') + '</strong><br>' +
      'Date: ' + data.date + '<br>' +
      'Payment: ' + data.paymentType + '<br>' +
      'Customer: ' + (data.remarks || 'Walk-in');

    const tbody = document.getElementById('recItems');
    tbody.innerHTML = '';
    const isClearance = String(data.receiptNo || '') === 'UTANG-CLEARANCE';

    (data.items || []).forEach(function(it) {
      const tr = document.createElement('tr');
      const tdLeft = document.createElement('td');
      const tdRight = document.createElement('td');
      tdRight.style.textAlign = 'right';

      if (isClearance) {
        const b = document.createElement('strong');
        b.innerText = String(it.orNo || '') + ' (' + String(it.orDate || '') + ')';
        tdLeft.appendChild(b);

        (it.subItems || []).forEach(function(sub) {
          const line = document.createElement('div');
          line.style.cssText = 'font-size:10px; color:#475569; padding-left:6px;';
          line.innerText = '- ' + sub;
          tdLeft.appendChild(line);
        });

        tdRight.innerText = formatPeso(Number(it.price || 0));
      } else {
        const dispQty = Number(Number(it.qty || 0).toFixed(3));
        const sub = formatPeso(it.qty * it.price);
        const nameEl = document.createElement('span');
        nameEl.innerText = it.name;
        const br = document.createElement('br');
        const sm = document.createElement('small');
        sm.innerText = dispQty + ' ' + it.unit + ' x ' + formatPeso(it.price);
        tdLeft.append(nameEl, br, sm);
        tdRight.innerText = sub;
      }

      tr.append(tdLeft, tdRight);
      tbody.appendChild(tr);
    });

    document.getElementById('recTotal').innerText = formatPeso(data.grandTotal);

    const ccBox = document.getElementById('recCashChangeBox');
    if (ccBox) {
      ccBox.innerHTML = '';
      const tendered = Number(data.cashTendered || 0);
      const changeAmt = Number(data.changeAmount || 0);
      if (data.paymentType === 'Cash' && Math.sign(tendered) === 1) {
        ccBox.style.display = 'block';

        const r1 = document.createElement('div');
        r1.style.cssText = 'display:flex; justify-content:space-between;';
        const l1 = document.createElement('span');
        l1.innerText = 'Cash Tendered:';
        const v1 = document.createElement('span');
        v1.innerText = formatPeso(tendered);
        r1.append(l1, v1);

        const r2 = document.createElement('div');
        r2.style.cssText = 'display:flex; justify-content:space-between; font-weight:bold; color:#059669;';
        const l2 = document.createElement('span');
        l2.innerText = 'Change (Sukli):';
        const v2 = document.createElement('span');
        v2.innerText = formatPeso(changeAmt);
        r2.append(l2, v2);

        ccBox.append(r1, r2);
      } else {
        ccBox.style.display = 'none';
      }
    }

    this.modal.style.display = 'flex';

}
  
close() {
this.modal.style.display = 'none';
}
printViaBridge(customPayload = null) {
const data = customPayload || this.lastPayload;
if (data) this.btPrinter.print(data);
}
}

class OfflineSyncManager {
  constructor(clientId) {
    this.clientId = clientId;
    this.storageKey = 'cg_offline_queue_' + clientId;
    this.isSyncing = false;

    window.addEventListener('online', () => {
      const jitter = Math.floor(Math.random() * 2000);
      setTimeout(() => this.syncAll(true), jitter);
    });
  }

  getQueue() {
    try {
      return JSON.parse(localStorage.getItem(this.storageKey) || '[]');
    } catch (e) {
      return [];
    }
  }

  saveQueue(list) {
    localStorage.setItem(this.storageKey, JSON.stringify(list));
    this.updateBadge();
  }

  enqueue(payload) {
    const q = this.getQueue();
    if (!q.some(item => item.receiptNo === payload.receiptNo)) {
      q.push(payload);
      this.saveQueue(q);
    }
  }

  updateBadge() {
    const bar = document.getElementById('offlineSyncBtn');
    if (!bar) return;
    const count = this.getQueue().length;
    if (count > 0) {
      bar.style.display = 'block';
      bar.innerText = this.isSyncing
        ? `🔄 Syncing ${count} offline receipt(s)...`
        : `🟡 ${count} offline receipt(s) pending — Tap to view`;
    } else {
      bar.style.display = 'none';
    }
  }


  async syncAll(isAuto = false, isLiveCheckout = false) {
    if (this.isSyncing || !navigator.onLine) return;
    let queue = this.getQueue();
    if (queue.length === 0) {
      this.updateBadge();
      return;
    }

    this.isSyncing = true;
    this.updateBadge();
    let syncedCount = 0;

    while (queue.length > 0) {
      const current = queue[0];
      try {
        await callApi('saveSales', current);
        queue.shift();
        this.saveQueue(queue);
        syncedCount++;
      } catch (err) {
        if (err.message && err.message.toLowerCase().includes("unauthorized")) {
          queue.shift();
          this.saveQueue(queue);
        } else {
          break;
        }
      }
    }

    this.isSyncing = false;
    this.updateBadge();

    if (syncedCount > 0 && typeof posApp !== 'undefined') {
      this.closeModal();
      const msg = (isLiveCheckout && syncedCount === 1)
        ? "✅ Sale saved!"
        : `✅ Synced ${syncedCount} offline receipt(s) to Google Sheets!`;
      posApp.showStatus(msg, "#d1fae5", "#065f46");
    } else if (!isAuto && queue.length > 0 && typeof posApp !== 'undefined') {
      posApp.showStatus("⚠️ Still offline or weak signal. Will retry automatically.", "#fef3c7", "#92400e");
    }
  }


    openModal() {
    const q = this.getQueue();
    const listEl = document.getElementById('offlineQueueList');
    if (!listEl) return;

    if (q.length === 0) {
      listEl.innerHTML = '<p style="text-align:center; color:#059669; font-size:12px; padding:16px;">✅ All receipts are synced!</p>';
    } else {
      listEl.innerHTML = q.map(p => {
        const itemsTxt = (p.items || []).map(it => `${it.qty} ${it.unit} ${it.name}`).join(', ');
        return `
          <div class="ret-item" style="flex-direction:column; align-items:flex-start; gap:3px;">
            <div style="display:flex; justify-content:space-between; width:100%;">
              <strong style="color:#0f172a;">${p.receiptNo}</strong>
              <strong style="color:#059669;">${formatPeso(p.grandTotal)}</strong>
            </div>
            <small style="color:#64748b;">${p.date} • ${p.paymentType} • ${p.remarks || 'Walk-in'}</small>
            <small style="color:#334155;">${itemsTxt}</small>
          </div>
        `;
      }).join('');
    }

    document.getElementById('offlineQueueModal').style.display = 'flex';
  }

  closeModal() {
    const modal = document.getElementById('offlineQueueModal');
    if (modal) modal.style.display = 'none';
  }
}

  // ============================================================================
// CUSTOM BRANDED DIALOG HELPER (Replaces generic browser prompt/confirm)
// ============================================================================
const uiDialog = {
  _open({ icon = '⛽', title = 'CloudGo POS', message = '', showInput = false, inputType = 'text', inputMode = 'text', placeholder = '', defaultValue = '', okText = 'Confirm', okColor = '' }) {
    return new Promise((resolve) => {
      const overlay = document.getElementById('customAppDialog');
      const iconEl = document.getElementById('dlgIcon');
      const titleEl = document.getElementById('dlgTitle');
      const msgEl = document.getElementById('dlgMessage');
      const inputWrap = document.getElementById('dlgInputWrap');
      const inputEl = document.getElementById('dlgInput');
      const okBtn = document.getElementById('dlgOkBtn');
      const cancelBtn = document.getElementById('dlgCancelBtn');

      if (!overlay) {
        resolve(showInput ? prompt(message, defaultValue) : confirm(message));
        return;
      }

      iconEl.innerText = icon;
      titleEl.innerText = title;
      msgEl.innerText = message;
      okBtn.innerText = okText;
      okBtn.style.background = okColor || '';

      if (showInput) {
        inputWrap.style.display = 'block';
        inputEl.type = inputType;
        inputEl.setAttribute('inputmode', inputMode);
        inputEl.placeholder = placeholder;
        inputEl.value = defaultValue;
      } else {
        inputWrap.style.display = 'none';
        inputEl.value = '';
      }

      const cleanup = (val) => {
        overlay.style.display = 'none';
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        inputEl.onkeydown = null;
        resolve(val);
      };

      okBtn.onclick = () => cleanup(showInput ? inputEl.value : true);
      cancelBtn.onclick = () => cleanup(showInput ? null : false);
      inputEl.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          cleanup(inputEl.value);
        }
      };

      overlay.style.display = 'flex';
      if (showInput) {
        setTimeout(() => { inputEl.focus(); inputEl.select(); }, 50);
      }
    });
  },

  confirm(opts) {
    return this._open({ ...opts, showInput: false });
  },

  prompt(opts) {
    return this._open({ ...opts, showInput: true });
  }
};
