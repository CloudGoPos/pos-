class FuelStationManager {
  constructor(posApp) {
    this.app = posApp;
    this.isFuelMode = false;
    this.fuelItems = [];
    this.addonItems = [];
    this.selectedIdx = 0;
    this.exactLiters = 0;

    this.sessionId = 'sess_' + Math.random().toString(36).substring(2, 10);
    this.isEditUnlocked = false;
    this.currentLockInfo = null;
    this.selectedShift = 'AM';
    this.selectedPump = 'Pump 1';

    this.tankList = [];
    this.drafts = [];
    this.posLitersByGrade = {};
    this.nonCashLitersByGrade = {};
    this.nonCashPesoByGrade = {};
    this.lastClosingMap = {};
    this.activeShiftDate = '';
    this.midnightTimerStarted = false;
  }

  setEnabled(flag) {
    this.isFuelMode = Boolean(flag);
    const fuelBox = document.getElementById('fuelStationBox');
    const retailBox = document.getElementById('retailEntryBox');
    const pumpBtn = document.getElementById('btnPumpHeader');

    if (fuelBox) fuelBox.style.display = this.isFuelMode ? 'block' : 'none';
    if (retailBox) retailBox.style.display = this.isFuelMode ? 'none' : 'block';
    if (pumpBtn) pumpBtn.style.display = this.isFuelMode ? 'inline-block' : 'none';

    if (this.isFuelMode && !this.midnightTimerStarted) {
      this.midnightTimerStarted = true;
      this.startMidnightWatcher();
    }
  }

  startMidnightWatcher() {
    let lastKnownDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    setInterval(async () => {
      if (!this.isFuelMode || !this.app.auth.activePin || !navigator.onLine) return;
      const nowDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
      if (nowDate !== lastKnownDate) {
        const yesterday = lastKnownDate;
        lastKnownDate = nowDate;
        try {
          await callApi('closePumpDay', {
            clientId: this.app.clientId,
            pin: this.app.auth.activePin,
            sessionId: this.sessionId,
            date: yesterday
          });
          this.app.showStatus(`🕛 Midnight Auto-Close: Posted ${yesterday} Fuel Summary!`, "#d1fae5", "#065f46");
        } catch (e) {}
      }
    }, 60000);
  }

  loadCatalog(items) {
    if (!this.isFuelMode) return;
    const list = items || [];

    this.fuelItems = list.filter(it => {
      const u = String(it.unit || '').trim().toLowerCase();
      const c = String(it.category || '').trim().toLowerCase();
      return u === 'liter' || u === 'liters' || u === 'l' || c.includes('fuel') || c.includes('gas');
    });

    this.addonItems = list.filter(it => !this.fuelItems.includes(it));
    this.selectedIdx = 0;
    this.renderGrades();
    this.renderAddons();
  }

  renderGrades() {
    const grid = document.getElementById('fuelGradeGrid');
    if (!grid) return;

    if (this.fuelItems.length === 0) {
      grid.innerHTML = '<p style="font-size:12px; color:#dc2626; grid-column:1/-1;">No fuel items found. Add items with unit "liter" in Owner &gt; Products.</p>';
      return;
    }

    grid.innerHTML = this.fuelItems.map((it, idx) => {
      const activeClass = idx === this.selectedIdx ? 'active' : '';
      return `
        <button type="button" class="fuel-grade-btn ${activeClass}" onclick="posApp.fuelMgr.selectGrade(${idx})">
          <span class="fg-name">⛽ ${it.name}</span>
          <strong class="fg-price">${formatPeso(it.price)} / L</strong>
        </button>`;
    }).join('');

    this.updateCalcPreview();
  }

  renderAddons() {
    const wrap = document.getElementById('fuelAddonsWrap');
    const listEl = document.getElementById('fuelAddonChips');
    if (!wrap || !listEl) return;

    if (this.addonItems.length === 0) {
      wrap.style.display = 'none';
      return;
    }

    wrap.style.display = 'block';
    listEl.innerHTML = this.addonItems.map((it, idx) => `
      <button type="button" class="fuel-addon-chip" onclick="posApp.fuelMgr.addAddon(${idx})">
        + ${it.name} (${formatPeso(it.price)})
      </button>`).join('');
  }

  selectGrade(idx) {
    this.selectedIdx = idx;
    this.renderGrades();
    this.onPesoInput();
  }


  setPresetPeso(amount) {
    const grade = this.fuelItems[this.selectedIdx];
    const pesoEl = document.getElementById('fuelPesoInput');
    if (!grade || !pesoEl) {
      this.app.showStatus("Select a fuel grade first.", "#fef3c7", "#92400e");
      return;
    }
    pesoEl.value = amount;
    this.onPesoInput();
    this.addFuelToCart();
  }



  onPesoInput() {
    const grade = this.fuelItems[this.selectedIdx];
    const pesoEl = document.getElementById('fuelPesoInput');
    const literEl = document.getElementById('fuelLiterInput');
    if (!grade || !pesoEl || !literEl) return;

    const peso = parseFloat(pesoEl.value) || 0;
    this.exactLiters = grade.price > 0 ? Math.round((peso / grade.price) * 1000000) / 1000000 : 0;
    literEl.value = peso > 0 ? (Math.round(this.exactLiters * 1000) / 1000) : '';
    this.updateCalcPreview(peso);
  }

  onLiterInput() {
    const grade = this.fuelItems[this.selectedIdx];
    const pesoEl = document.getElementById('fuelPesoInput');
    const literEl = document.getElementById('fuelLiterInput');
    if (!grade || !pesoEl || !literEl) return;

    const liters = parseFloat(literEl.value) || 0;
    this.exactLiters = liters;
    const peso = Math.round((liters * grade.price) * 100) / 100;
    pesoEl.value = liters > 0 ? peso : '';
    this.updateCalcPreview(peso);
  }

  updateCalcPreview(overridePeso = null) {
    const grade = this.fuelItems[this.selectedIdx];
    const literEl = document.getElementById('fuelLiterInput');
    const subEl = document.getElementById('fuelEntrySubtotal');
    const addBtn = document.getElementById('fuelAddCartBtn');
    if (!grade || !literEl || !subEl || !addBtn) return;

    const liters = parseFloat(literEl.value) || 0;
    const total = overridePeso !== null ? overridePeso : (liters * grade.price);
    subEl.innerText = formatPeso(total);
    addBtn.disabled = !(liters > 0 && this.app.auth.activePin);

    const clearBtn = document.getElementById('clearBtn') || document.querySelector('.btn-clear');
    if (clearBtn && this.isFuelMode) {
      clearBtn.disabled = (this.app.cart.length === 0 && liters <= 0);
    }
  }

  resetInputs() {
    this.exactLiters = 0;
    const pesoEl = document.getElementById('fuelPesoInput');
    const literEl = document.getElementById('fuelLiterInput');
    if (pesoEl) pesoEl.value = '';
    if (literEl) literEl.value = '';
    this.updateCalcPreview();
  }

  addFuelToCart() {
    const grade = this.fuelItems[this.selectedIdx];
    const literEl = document.getElementById('fuelLiterInput');
    if (!grade || !literEl) return;

    const dispQty = parseFloat(literEl.value) || 0;
    const qty = this.exactLiters > 0 ? this.exactLiters : dispQty;
    if (qty <= 0) return;

    this.app.cart.push({
      name: grade.name,
      category: grade.category,
      qty: qty,
      unit: grade.unit || 'liter',
      cost: grade.cost,
      price: grade.price
    });

    this.resetInputs();
    this.app.renderCart();
  }

  addAddon(addonIdx) {
    const item = this.addonItems[addonIdx];
    if (!item) return;

    const existingIdx = this.app.cart.findIndex(c => c.name === item.name && c.price === item.price);
    if (existingIdx > -1) {
      this.app.cart[existingIdx].qty += 1;
    } else {
      this.app.cart.push({
        name: item.name,
        category: item.category,
        qty: 1,
        unit: item.unit || 'pcs',
        cost: item.cost,
        price: item.price
      });
    }
    this.app.renderCart();
    this.app.showStatus(`Added 1 ${item.name}`, "#d1fae5", "#065f46");
  }
  async openPumpModal() {
    if (!this.app.auth.activePin) return;
    const modal = document.getElementById('pumpMeterModal');
    if (!modal) return;

    this.isEditUnlocked = false;
    modal.style.display = 'flex';
    document.getElementById('tankMiniTable').innerHTML = '<div style="color:#94a3b8;">Loading tank & shift data...</div>';
    await this.refreshPumpModalData();
  }

  async closePumpModal() {
    const modal = document.getElementById('pumpMeterModal');
    if (modal) modal.style.display = 'none';
    if (this.isEditUnlocked) {
      this.isEditUnlocked = false;
      try {
        await callApi('releasePumpLock', {
          clientId: this.app.clientId,
          sessionId: this.sessionId
        });
      } catch (e) {}
    }
  }

  async refreshPumpModalData() {
    try {
      const data = await callApi('getPumpShiftData', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin
      });

      this.activeShiftDate = data.todayStr || '';
      this.tankList = data.tankList || [];
      this.drafts = data.drafts || [];
      this.posLitersByGrade = data.posLitersByGrade || {};
      this.nonCashLitersByGrade = data.nonCashLitersByGrade || {};
      this.nonCashPesoByGrade = data.nonCashPesoByGrade || {};
      this.lastClosingMap = data.lastClosingMap || {};
      this.currentLockInfo = data.lockInfo || null;

      if (this.currentLockInfo && this.currentLockInfo.sessionId === this.sessionId && this.currentLockInfo.expiresAt > Date.now()) {
        this.isEditUnlocked = true;
      } else {
        this.isEditUnlocked = false;
      }

      this.applyLockUI();
      this.renderTankDashboard();
      this.renderVariantMeterTable();
      this.renderShiftCartAndSummary();
    } catch (err) {
      document.getElementById('tankMiniTable').innerHTML = `<div style="color:#f87171;">${err.message}</div>`;
    }
  }

  applyLockUI() {
    const banner = document.getElementById('pumpLockBanner');
    const statusTxt = document.getElementById('pumpLockStatusText');
    const btnUnlock = document.getElementById('btnUnlockPump');
    const btnForce = document.getElementById('btnForceUnlockPump');
    const btnDone = document.getElementById('btnLockPumpDone');
    const editSec = document.getElementById('pumpEditSection');
    const closeSec = document.getElementById('pumpDailyClosingSection');

    if (this.isEditUnlocked) {
      const editor = (this.currentLockInfo && this.currentLockInfo.editorName) || 'You';
      banner.style.background = '#dcfce7';
      banner.style.borderColor = '#86efac';
      statusTxt.style.color = '#166534';
      statusTxt.innerText = `🔓 Editing Unlocked (${editor})`;
      btnUnlock.style.display = 'none';
      btnForce.style.display = 'none';
      btnDone.style.display = 'inline-block';
      editSec.style.display = 'block';
      closeSec.style.display = 'block';
    } else if (this.currentLockInfo && this.currentLockInfo.expiresAt > Date.now()) {
      const minsLeft = Math.max(1, Math.ceil((this.currentLockInfo.expiresAt - Date.now()) / 60000));
      banner.style.background = '#fef2f2';
      banner.style.borderColor = '#fecaca';
      statusTxt.style.color = '#991b1b';
      statusTxt.innerText = `🔒 Locked by ${this.currentLockInfo.editorName} (~${minsLeft}m left) • View Only`;
      btnUnlock.style.display = 'none';
      btnForce.style.display = 'inline-block';
      btnDone.style.display = 'none';
      editSec.style.display = 'none';
      closeSec.style.display = 'none';
    } else {
      banner.style.background = '#f1f5f9';
      banner.style.borderColor = '#cbd5e1';
      statusTxt.style.color = '#334155';
      statusTxt.innerText = '🔒 View Only Mode';
      btnUnlock.style.display = 'inline-block';
      btnForce.style.display = 'none';
      btnDone.style.display = 'none';
      editSec.style.display = 'none';
      closeSec.style.display = 'none';
    }
  }

async requestEditLock(forceUnlock = false) {
  let securityPin = '';
  if (forceUnlock) {
    const pinPrompt = await uiDialog.prompt({
      icon: '⚡',
      title: 'Force Unlock Shift',
      message: 'Enter Owner or Trusted Staff PIN to take over editing:',
      inputType: 'password',
      inputMode: 'numeric',
      placeholder: 'Enter PIN',
      okText: 'Verify PIN',
      okColor: '#dc2626'
    });
    if (!pinPrompt || !pinPrompt.trim()) return;
    securityPin = pinPrompt.trim();
  }

  const savedName = localStorage.getItem('cg_last_attendant_' + this.app.clientId) || '';
  const namePrompt = await uiDialog.prompt({
    icon: '👤',
    title: 'Attendant Check-In',
    message: 'Enter Attendant Name to unlock shift meter editing:',
    placeholder: 'e.g. Angel Mae',
    defaultValue: savedName,
    okText: 'Unlock Shift'
  });
  if (!namePrompt || !namePrompt.trim()) return;
  const editorName = namePrompt.trim();
  localStorage.setItem('cg_last_attendant_' + this.app.clientId, editorName);

    const btn = forceUnlock ? document.getElementById('btnForceUnlockPump') : document.getElementById('btnUnlockPump');
    if (btn) btn.disabled = true;

    try {
      const res = await callApi('claimPumpLock', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        sessionId: this.sessionId,
        editorName,
        forceUnlock,
        securityPin
      });

      if (res.acquired) {
        this.isEditUnlocked = true;
        this.currentLockInfo = res.lockInfo;
        const attInput = document.getElementById('pumpAttendantInput');
        if (attInput && !attInput.value) attInput.value = editorName;
        this.applyLockUI();
        this.renderVariantMeterTable();
        this.renderShiftCartAndSummary();
      } else {
        this.currentLockInfo = res.lockInfo;
        this.applyLockUI();
        this.app.showStatus(`🔒 Currently being edited by ${res.lockInfo.editorName}.`, "#fef3c7", "#92400e");
      }
    } catch (err) {
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async releaseEditLock() {
    this.isEditUnlocked = false;
    this.currentLockInfo = null;
    this.applyLockUI();
    this.renderShiftCartAndSummary();
    try {
      await callApi('releasePumpLock', {
        clientId: this.app.clientId,
        sessionId: this.sessionId
      });
    } catch (e) {}
  }
  renderTankDashboard() {
    const box = document.getElementById('tankMiniTable');
    if (!box) return;
    box.innerHTML = '';

    const usedMap = {};
    this.drafts.forEach(function(entry) {
      const k = String(entry.grade || '').trim().toLowerCase();
      usedMap[k] = (usedMap[k] || 0) + Number(entry.meterOut || 0);
    });

    if (this.tankList.length === 0) {
      const emptyMsg = document.createElement('div');
      emptyMsg.style.cssText = 'color:#94a3b8; font-size:11px;';
      emptyMsg.innerText = 'No tank stocks configured yet.';
      box.appendChild(emptyMsg);
      return;
    }

    const hdr = document.createElement('div');
    hdr.style.cssText = 'display:grid; grid-template-columns:1.3fr 1fr; font-size:10px; color:#94a3b8; border-bottom:1px solid #334155; padding-bottom:4px; margin-bottom:4px;';
    const hLeft = document.createElement('span');
    hLeft.innerText = 'VARIANT';
    const hRight = document.createElement('span');
    hRight.style.textAlign = 'right';
    hRight.innerText = 'EST. REMAINING';
    hdr.append(hLeft, hRight);
    box.appendChild(hdr);

    this.tankList.forEach(function(tank) {
      const k = String(tank.grade || '').trim().toLowerCase();
      const used = usedMap[k] || 0;
      const rem = Math.max(0, Math.round((Number(tank.startingLiters || 0) - used) * 100) / 100);
      const isLow = !(rem > 200);

      const row = document.createElement('div');
      row.style.cssText = 'display:grid; grid-template-columns:1.3fr 1fr; padding:4px 0; border-bottom:1px dashed #1e293b;';

      const nameEl = document.createElement('strong');
      nameEl.innerText = tank.grade;

      const remEl = document.createElement('strong');
      remEl.style.textAlign = 'right';
      remEl.style.color = isLow ? '#f87171' : '#34d399';
      remEl.innerText = rem.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' L';

      row.append(nameEl, remEl);
      box.appendChild(row);
    });
  }


  selectShiftTap(val) {
    this.selectedShift = val;
    document.querySelectorAll('.shift-tap').forEach(btn => {
      const active = btn.getAttribute('data-val') === val;
      btn.classList.toggle('active', active);
      btn.style.background = active ? '#0f172a' : '#eff6ff';
      btn.style.color = active ? '#fbbf24' : '#1d4ed8';
    });
  }

  selectPumpTap(val) {
    this.selectedPump = val;
    document.querySelectorAll('.pump-tap').forEach(btn => {
      const active = btn.getAttribute('data-val') === val;
      btn.classList.toggle('active', active);
      btn.style.background = active ? '#0f172a' : '#eff6ff';
      btn.style.color = active ? '#fbbf24' : '#1d4ed8';
    });
    this.renderVariantMeterTable();
  }

  renderVariantMeterTable() {
    const bodyEl = document.getElementById('pumpVariantTableBody');
    if (!bodyEl) return;

    if (this.fuelItems.length === 0) {
      bodyEl.innerHTML = '<div style="padding:10px; font-size:12px; color:#dc2626;">No fuel variants found.</div>';
      return;
    }

    bodyEl.innerHTML = this.fuelItems.map((it, idx) => {
      const key = `${this.selectedPump}|${it.name}`;
      const lastClose = this.lastClosingMap[key] !== undefined ? this.lastClosingMap[key] : '';
      return `
        <div style="display:grid; grid-template-columns:1.1fr 1fr 1fr 0.8fr; gap:4px; align-items:center; padding:6px 8px; border-top:1px solid #e2e8f0;">
          <strong style="font-size:12px; color:#0f172a;">${it.name}</strong>
          <input type="number" id="tblOpen_${idx}" data-grade="${it.name}" value="${lastClose}" step="any" placeholder="0.00" style="font-size:12px; padding:5px;" oninput="posApp.fuelMgr.validateBatchTable()">
          <input type="number" id="tblClose_${idx}" data-grade="${it.name}" step="any" placeholder="Closing" style="font-size:12px; padding:5px;" oninput="posApp.fuelMgr.validateBatchTable()">
          <span id="tblOut_${idx}" style="text-align:right; font-size:12px; font-weight:bold; color:#059669;">0.00</span>
        </div>`;
    }).join('');

    this.validateBatchTable();
  }

  validateBatchTable() {
    const attName = ((document.getElementById('pumpAttendantInput') || {}).value || '').trim();
    const saveBtn = document.getElementById('btnSaveBatchShift');
    let validCount = 0;

    this.fuelItems.forEach((it, idx) => {
      const opEl = document.getElementById(`tblOpen_${idx}`);
      const clEl = document.getElementById(`tblClose_${idx}`);
      const outEl = document.getElementById(`tblOut_${idx}`);
      if (!opEl || !clEl || !outEl) return;

      const op = parseFloat(opEl.value) || 0;
      const cl = parseFloat(clEl.value);
      if (!isNaN(cl) && cl >= op && cl > 0) {
        const diff = Math.round((cl - op) * 100) / 100;
        outEl.innerText = diff.toFixed(2);
        outEl.style.color = '#059669';
        validCount++;
      } else if (!isNaN(cl) && cl < op) {
        outEl.innerText = 'Err';
        outEl.style.color = '#dc2626';
      } else {
        outEl.innerText = '0.00';
        outEl.style.color = '#64748b';
      }
    });

    if (saveBtn) {
      saveBtn.disabled = !(attName.length > 0 && validCount > 0);
      saveBtn.innerText = validCount > 0
        ? `+ Add ${validCount} Shift Reading(s)`
        : '+ Add Shift Readings';
    }
  }

  async submitBatchShift() {
    const attendant = document.getElementById('pumpAttendantInput').value.trim();
    if (!attendant) return;
    localStorage.setItem('cg_last_attendant_' + this.app.clientId, attendant);

    const entries = [];
    this.fuelItems.forEach((it, idx) => {
      const op = parseFloat(document.getElementById(`tblOpen_${idx}`).value) || 0;
      const cl = parseFloat(document.getElementById(`tblClose_${idx}`).value);
      if (!isNaN(cl) && cl >= op && cl > 0) {
        entries.push({ grade: it.name, opening: op, closing: cl });
      }
    });

    if (entries.length === 0) return;
    const btn = document.getElementById('btnSaveBatchShift');
    btn.disabled = true;
    btn.innerText = "Saving Readings...";

    try {
      const msg = await callApi('savePumpBatchDrafts', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        sessionId: this.sessionId,
        date: this.activeShiftDate || this.app.elDate.value,
        shift: this.selectedShift,
        pumpNo: this.selectedPump,
        attendant,
        entries
      });
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      await this.refreshPumpModalData();
    } catch (err) {
      this.validateBatchTable();
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }

 async editShiftDraft(idx) {
  const d = this.drafts[idx];
  if (!d || !this.isEditUnlocked) return;

  const newCloseStr = await uiDialog.prompt({
    icon: '✏️',
    title: `Edit ${d.grade} (${d.pumpNo})`,
    message: `${d.attendant} • ${d.shift} Shift (Opening Meter: ${d.opening})`,
    inputType: 'number',
    inputMode: 'decimal',
    defaultValue: String(d.closing),
    okText: 'Update Meter'
  });
  if (newCloseStr === null) return;
  const newClose = parseFloat(newCloseStr);
  if (isNaN(newClose) || newClose < d.opening) {
    this.app.showStatus("⚠️ Closing meter cannot be less than Opening meter.", "#fee2e2", "#b91c1c");
    return;
  }

  try {
    const msg = await callApi('savePumpDraftEntry', {
      clientId: this.app.clientId,
      pin: this.app.auth.activePin,
      sessionId: this.sessionId,
      date: d.date,
      rowNum: d.rowNum,
      shift: d.shift,
      pumpNo: d.pumpNo,
      grade: d.grade,
      opening: d.opening,
      closing: newClose,
      attendant: d.attendant
    });
    this.app.showStatus(msg, "#d1fae5", "#065f46");
    await this.refreshPumpModalData();
  } catch (err) {
    this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
  }
}

async deleteShiftDraft(idx) {
  const d = this.drafts[idx];
  if (!d || !this.isEditUnlocked) return;

  const ok = await uiDialog.confirm({
    icon: '🗑️',
    title: 'Remove Shift Entry?',
    message: `Delete ${d.attendant}'s reading for ${d.shift} • ${d.pumpNo} (${d.grade})?`,
    okText: 'Yes, Remove',
    okColor: '#dc2626'
  });
  if (!ok) return;

  try {
    const msg = await callApi('deletePumpDraftEntry', {
      clientId: this.app.clientId,
      pin: this.app.auth.activePin,
      sessionId: this.sessionId,
      rowNum: d.rowNum
    });
    this.app.showStatus(msg, "#d1fae5", "#065f46");
    await this.refreshPumpModalData();
  } catch (err) {
    this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
  }
}

renderShiftCartAndSummary() {
      const self = this;
      const cartEl = document.getElementById('pumpDraftCartList');
      const sumEl = document.getElementById('pumpGroupedSummary');
      const closeBox = document.getElementById('pumpDailyClosingBox');
      const closeDetails = document.getElementById('pumpDailyClosingDetails');
      const closeBtn = document.getElementById('btnCloseFuelDay');
      cartEl.innerHTML = '';
      sumEl.innerHTML = '';
      if (this.drafts.length === 0) {
      const emptyDiv = document.createElement('div');
      emptyDiv.style.cssText = 'background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:14px; text-align:center; font-size:12px; color:#94a3b8;';
      emptyDiv.innerText = 'No shift readings recorded yet for today.';
      cartEl.appendChild(emptyDiv);
      if (closeBox) closeBox.style.display = 'none';
      if (closeBtn) closeBtn.style.display = 'none';
      return;
      }
      this.drafts.forEach(function(d) {
      const card = document.createElement('div');
      card.style.cssText = 'background:#fff; border:1px solid #cbd5e1; border-radius:8px; padding:10px 12px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:8px;';
      const left = document.createElement('div');
      const topLine = document.createElement('div');
      topLine.style.cssText = 'font-size:13px; font-weight:bold; color:#0f172a;';
      topLine.innerText = '👤 ' + (d.attendant || 'Attendant') + ' • ' + d.shift + ' • ' + d.pumpNo;

    // 1. Bigger & Clearer Recorded Shift Entries Cards
    cartEl.innerHTML = this.drafts.map((d, idx) => {
      const actionBtns = this.isEditUnlocked
        ? `<div style="display:flex; gap:6px; flex-shrink:0;">
            <button type="button" class="btn-add" style="padding:6px 10px; font-size:11px;" onclick="posApp.fuelMgr.editShiftDraft(${idx})">✏️ Edit</button>
            <button type="button" class="btn-void-item" style="padding:6px 10px; font-size:11px;" onclick="posApp.fuelMgr.deleteShiftDraft(${idx})">🗑️</button>
           </div>`
        : '';

      return `
        <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; padding:10px 12px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <div>
            <div style="font-size:13px; font-weight:bold; color:#0f172a;">👤 ${d.attendant || 'Attendant'} • ${d.shift} • ${d.pumpNo}</div>
            <div style="font-size:12px; color:#334155; margin-top:2px;">⛽ <strong>${d.grade}</strong>: ${d.opening} → ${d.closing} (<strong style="color:#059669;">${d.meterOut.toFixed(2)} L</strong>)</div>
          </div>
          ${actionBtns}
        </div>`;
    }).join('');

    // 2. Group Handover Summary per Attendant & Pump #
    const handoverGroups = {};
    const dailyOutByGrade = {};

    this.drafts.forEach(d => {
      const att = d.attendant || 'Attendant';
      const hKey = `${att} (${d.shift}) — ${d.pumpNo}`;
      if (!handoverGroups[hKey]) handoverGroups[hKey] = [];
      handoverGroups[hKey].push(d);
      dailyOutByGrade[d.grade] = Math.round(((dailyOutByGrade[d.grade] || 0) + d.meterOut) * 1000) / 1000;
    });

    sumEl.innerHTML = Object.keys(handoverGroups).map(hKey => {
      let groupTotalLiters = 0;
      let groupGrossPeso = 0;

      const rowsHtml = handoverGroups[hKey].map(r => {
        const prod = this.fuelItems.find(it => it.name.toLowerCase() === r.grade.toLowerCase());
        const estSales = prod ? (r.meterOut * prod.price) : 0;
        groupTotalLiters += r.meterOut;
        groupGrossPeso += estSales;

        return `
          <div style="display:grid; grid-template-columns:1.2fr 1fr 1.2fr; font-size:12px; padding:4px 0; border-top:1px dashed #e2e8f0;">
            <span>${r.grade}</span>
            <span style="text-align:right; font-weight:bold;">${r.meterOut.toFixed(2)} L</span>
            <span style="text-align:right; color:#0f172a; font-weight:bold;">${formatPeso(estSales)}</span>
          </div>`;
      }).join('');

      return `
        <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; padding:10px 12px; margin-bottom:8px;">
          <div style="font-size:12px; font-weight:bold; color:#0f172a; margin-bottom:5px;">🤝 ${hKey}</div>
          <div style="display:grid; grid-template-columns:1.2fr 1fr 1.2fr; font-size:10px; color:#64748b; padding-bottom:2px;">
            <span>VARIANT</span>
            <span style="text-align:right;">TOTAL OUT</span>
            <span style="text-align:right;">GROSS VALUE</span>
          </div>
          ${rowsHtml}
          <div style="display:grid; grid-template-columns:1.2fr 1fr 1.2fr; font-size:12px; padding-top:6px; margin-top:4px; border-top:1.5px solid #cbd5e1; font-weight:bold; color:#0f172a;">
            <span>SUBTOTAL</span>
            <span style="text-align:right; color:#0284c7;">${groupTotalLiters.toFixed(2)} L</span>
            <span style="text-align:right; color:#059669;">${formatPeso(groupGrossPeso)}</span>
          </div>
        </div>`;
    }).join('');

    // 3. Daily Consolidated Handover (Includes Cash POS, Deducts Utang / Bank Transfer / GCash)
    let grandGrossPeso = 0;
    let grandNonCashPeso = 0;
    let grandPostCashPeso = 0;

    const lines = Object.keys(dailyOutByGrade).map(gr => {
      const outL = dailyOutByGrade[gr];
      const allPosL = Number(this.posLitersByGrade[gr] || 0);
      const nonCashL = Number(this.nonCashLitersByGrade[gr] || 0);
      const nonCashPeso = Number(this.nonCashPesoByGrade[gr] || 0);
      const prod = this.fuelItems.find(it => it.name.toLowerCase() === gr.toLowerCase());
      const price = prod ? prod.price : 0;

      const grossPeso = Math.round((outL * price) * 100) / 100;
      const netPostCashL = Math.max(0, Math.round((outL - allPosL) * 1000) / 1000);
      const netPostCashPeso = Math.round((netPostCashL * price) * 100) / 100;

      grandGrossPeso += grossPeso;
      grandNonCashPeso += nonCashPeso;
      grandPostCashPeso += netPostCashPeso;

      return `<div>• <strong>${gr}:</strong> ${outL.toFixed(2)} L (${formatPeso(grossPeso)}) ${nonCashL > 0 ? `<span style="color:#dc2626;">− ${nonCashL.toFixed(2)} L Utang/Bank</span>` : ''}</div>`;
    }).join('');

    const totalCashHandover = Math.max(0, Math.round((grandGrossPeso - grandNonCashPeso) * 100) / 100);

    closeDetails.innerHTML = lines + `
      <div style="margin-top:6px; padding-top:6px; border-top:1px solid #a7f3d0; font-size:12px;">
        <div>Total Meter Gross Value: <strong>${formatPeso(grandGrossPeso)}</strong></div>
        ${grandNonCashPeso > 0 ? `<div style="color:#dc2626;">Less Non-Cash POS (Utang / Bank / GCash): <strong>− ${formatPeso(grandNonCashPeso)}</strong></div>` : ''}
        <div style="font-size:13px; color:#065f46; margin-top:3px;">💵 Total Cash Handover Expected: <strong>${formatPeso(totalCashHandover)}</strong></div>
        <div style="font-size:11px; color:#047857;">(Unrecorded Cash to Auto-Post: ${formatPeso(grandPostCashPeso)})</div>
      </div>`;

    closeBox.style.display = 'block';
    if (closeBtn) closeBtn.disabled = false;
  }

async closeFuelDayNow() {
  const ok = await uiDialog.confirm({
    icon: '⚡',
    title: 'Close Fuel Day?',
    message: "Close today's fuel shifts and post consolidated Cash Sales to Google Sheets?",
    okText: 'Yes, Close & Post'
  });
  if (!ok) return;

  const btn = document.getElementById('btnCloseFuelDay');
  btn.disabled = true;
  btn.innerText = "Closing & Posting...";


    try {
      const msg = await callApi('closePumpDay', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        sessionId: this.sessionId,
        date: this.activeShiftDate || this.app.elDate.value
      });
      btn.innerText = "⚡ Close Day & Post Consolidated Sales";
      this.closePumpModal();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "⚡ Close Day & Post Consolidated Sales";
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }
}
(function initMobileFuelPolish() {
  function applyGradeColors() {
    const grid = document.getElementById('fuelGradeGrid');
    if (!grid) return;
    const btns = grid.querySelectorAll('.fuel-grade-btn');
    btns.forEach(function(btn) {
      const txt = btn.innerText.toLowerCase();
      btn.classList.remove('grade-unleaded', 'grade-premium', 'grade-diesel');
      if (txt.includes('unleaded') || txt.includes('regular') || txt.includes('91')) {
        btn.classList.add('grade-unleaded');
      } else if (txt.includes('premium') || txt.includes('95') || txt.includes('97')) {
        btn.classList.add('grade-premium');
      } else if (txt.includes('diesel')) {
        btn.classList.add('grade-diesel');
      }
    });
  }

  function setupCompactFuelHeader() {
    const fuelBox = document.getElementById('fuelStationBox');
    const remEl = document.getElementById('remarks');
    if (!fuelBox || !remEl) return;

    const remWrap = remEl.parentElement;
    if (remWrap) {
      remWrap.classList.add('remarks-col');
      remWrap.style.display = 'block';
    }

    const oldLink = document.getElementById('fuelNoteToggleLink');
    if (oldLink) oldLink.remove();

    if (fuelBox.style.display !== 'none' && window.matchMedia('(max-width: 480px)').matches) {
      const retBtn = document.querySelector('.btn-return-top');
      if (retBtn) retBtn.innerText = '↩ Void';
    }
  }

  window.addEventListener('DOMContentLoaded', function() {
    const grid = document.getElementById('fuelGradeGrid');
    if (grid) {
      const obs = new MutationObserver(applyGradeColors);
      obs.observe(grid, { childList: true, subtree: true });
      applyGradeColors();
    }

    const fuelBox = document.getElementById('fuelStationBox');
    if (fuelBox) {
      const boxObs = new MutationObserver(setupCompactFuelHeader);
      boxObs.observe(fuelBox, { attributes: true, attributeFilter: ['style'] });
      setupCompactFuelHeader();
    }
  });
})();

    const grid = document.getElementById('fuelGradeGrid');
    if (grid && !document.getElementById('fuelHelperNote')) {
      const note = document.createElement('p');
      note.id = 'fuelHelperNote';
      note.className = 'fuel-helper-note';
      note.innerText = 'Tap preset amount or type below for custom amount / liters:';
      grid.parentNode.insertBefore(note, grid.nextSibling);
    }

