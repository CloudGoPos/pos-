class FuelStationManager {
  constructor(posApp) {
    this.app = posApp;
    this.isFuelMode = false;
    this.fuelItems = [];
    this.addonItems = [];
    this.selectedIdx = 0;
    this.posLitersToday = 0;
  }

  setEnabled(flag) {
    this.isFuelMode = Boolean(flag);
    const fuelBox = document.getElementById('fuelStationBox');
    const retailBox = document.getElementById('retailEntryBox');
    const pumpBtn = document.getElementById('btnPumpHeader');

    if (fuelBox) fuelBox.style.display = this.isFuelMode ? 'block' : 'none';
    if (retailBox) retailBox.style.display = this.isFuelMode ? 'none' : 'block';
    if (pumpBtn) pumpBtn.style.display = this.isFuelMode ? 'inline-block' : 'none';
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
      grid.innerHTML = '<p style="font-size:12px; color:#dc2626; grid-column:1/-1;">No fuel items found. Add items with unit "liter" in your Google Sheet.</p>';
      return;
    }

    grid.innerHTML = this.fuelItems.map((it, idx) => {
      const activeClass = idx === this.selectedIdx ? 'active' : '';
      return `
        <button type="button" class="fuel-grade-btn ${activeClass}" onclick="posApp.fuelMgr.selectGrade(${idx})">
          <span class="fg-name">⛽ ${it.name}</span>
          <strong class="fg-price">${formatPeso(it.price)} / L</strong>
        </button>
      `;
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
      </button>
    `).join('');
  }

  selectGrade(idx) {
    this.selectedIdx = idx;
    this.renderGrades();
    this.onPesoInput();
    const pesoEl = document.getElementById('fuelPesoInput');
    if (pesoEl) pesoEl.focus();
  }

  setPresetPeso(amount) {
    const pesoEl = document.getElementById('fuelPesoInput');
    if (!pesoEl) return;
    const current = parseFloat(pesoEl.value) || 0;
    pesoEl.value = current + Number(amount || 0);
    this.onPesoInput();
  }

  onPesoInput() {
    const grade = this.fuelItems[this.selectedIdx];
    const pesoEl = document.getElementById('fuelPesoInput');
    const literEl = document.getElementById('fuelLiterInput');
    if (!grade || !pesoEl || !literEl) return;

    const peso = parseFloat(pesoEl.value) || 0;
    // I-display sa input box ang 3 decimals, pero i-save ang exact 6 decimals para eksakto sa ₱500.00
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

 

    resetInputs() {
    const pesoEl = document.getElementById('fuelPesoInput');
    const literEl = document.getElementById('fuelLiterInput');
    if (pesoEl) pesoEl.value = '';
    if (literEl) literEl.value = '';
    this.updateCalcPreview();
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
    const logsEl = document.getElementById('pumpRecentLogs');
    const gradeSel = document.getElementById('pumpSelectGrade');
    if (!modal || !gradeSel) return;

    // I-populate ang Fuel Variants mula sa catalog (Unleaded, Premium, Diesel, etc.)
    gradeSel.innerHTML = this.fuelItems.length > 0
      ? this.fuelItems.map(it => `<option value="${it.name}">${it.name}</option>`).join('')
      : '<option value="Unleaded">Unleaded</option>';

    modal.style.display = 'flex';
    logsEl.innerHTML = '<p style="text-align:center; font-size:12px; color:#64748b; padding:12px;">Loading pump data...</p>';

    try {
      const data = await callApi('getPumpShiftData', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin
      });

      this.posLitersByGrade = data.posLitersByGrade || {};
      this.lastClosingMap = data.lastClosingMap || {};
      document.getElementById('pumpClosingInput').value = '';
      document.getElementById('pumpNotesInput').value = '';
      this.onPumpSelectionChange();

      if (!data.recentLogs || data.recentLogs.length === 0) {
        logsEl.innerHTML = '<p style="text-align:center; font-size:12px; color:#94a3b8; padding:10px;">No shift readings recorded yet.</p>';
      } else {
        logsEl.innerHTML = data.recentLogs.map(r => {
          const vColor = Math.abs(r.variance) <= 0.5 ? '#059669' : '#dc2626';
          const vSign = r.variance > 0 ? '+' : '';
          return `
            <div class="ret-item" style="font-size:12px;">
              <div>
                <strong>${r.pumpNo} • ${r.grade}</strong> <small style="color:#64748b;">(${r.date})</small><br>
                <small>Meter: ${r.opening} → ${r.closing} (<strong>${r.meterLiters} L</strong>) • ${r.notes || 'Shift'}</small>
              </div>
              <div style="text-align:right;">
                <span>POS: <strong>${r.posLiters} L</strong></span><br>
                <small style="color:${vColor}; font-weight:bold;">Var: ${vSign}${r.variance} L</small>
              </div>
            </div>
          `;
        }).join('');
      }
    } catch (err) {
      logsEl.innerHTML = `<p style="color:#dc2626; font-size:12px; text-align:center;">${err.message}</p>`;
    }
  }

  onPumpSelectionChange() {
    const pumpNo = (document.getElementById('pumpSelectNo') || {}).value || 'Pump 1';
    const grade = (document.getElementById('pumpSelectGrade') || {}).value || '';
    const key = `${pumpNo}|${grade}`;

    this.posLitersToday = Number((this.posLitersByGrade || {})[grade] || 0);
    const lastClose = (this.lastClosingMap || {})[key];

    document.getElementById('pumpPosLitersDisp').innerText = this.posLitersToday.toFixed(2) + ' L';
    document.getElementById('pumpOpeningInput').value = lastClose !== undefined ? lastClose : '';
    this.calcPumpPreview();
  }

  closePumpModal() {
    const modal = document.getElementById('pumpMeterModal');
    if (modal) modal.style.display = 'none';
  }

  calcPumpPreview() {
    const openVal = parseFloat(document.getElementById('pumpOpeningInput').value) || 0;
    const closeVal = parseFloat(document.getElementById('pumpClosingInput').value) || 0;
    const gradeName = (document.getElementById('pumpSelectGrade') || {}).value || '';
    const gradeObj = this.fuelItems.find(it => it.name === gradeName);

    const dispEl = document.getElementById('pumpDispensedDisp');
    const varEl = document.getElementById('pumpVarianceDisp');
    const bulkBox = document.getElementById('pumpBulkCashBox');
    const bulkTxt = document.getElementById('pumpBulkCashText');
    const btnOnly = document.getElementById('btnSavePumpOnly');
    const btnBulk = document.getElementById('btnSavePumpBulk');

    if (closeVal >= openVal && closeVal > 0) {
      const dispensed = Math.round((closeVal - openVal) * 1000) / 1000;
      const variance = Math.round((this.posLitersToday - dispensed) * 100) / 100;
      dispEl.innerText = dispensed.toFixed(2) + ' L';
      varEl.innerText = (variance > 0 ? '+' : '') + variance.toFixed(2) + ' L';
      varEl.style.color = Math.abs(variance) <= 0.5 ? '#059669' : '#dc2626';

      if (btnOnly) btnOnly.disabled = false;

      const remLiters = Math.round((dispensed - this.posLitersToday) * 1000) / 1000;
      if (remLiters > 0 && gradeObj) {
        const estPeso = remLiters * gradeObj.price;
        if (bulkBox) bulkBox.style.display = 'block';
        if (bulkTxt) bulkTxt.innerText = `${remLiters.toFixed(2)} L (${formatPeso(estPeso)})`;
        if (btnBulk) btnBulk.disabled = false;
      } else {
        if (bulkBox) bulkBox.style.display = 'none';
        if (btnBulk) btnBulk.disabled = true;
      }
    } else {
      dispEl.innerText = '0.00 L';
      varEl.innerText = '0.00 L';
      varEl.style.color = '#64748b';
      if (bulkBox) bulkBox.style.display = 'none';
      if (btnOnly) btnOnly.disabled = true;
      if (btnBulk) btnBulk.disabled = true;
    }
  }

  async savePumpShift(autoPostCash = false) {
    const pumpNo = document.getElementById('pumpSelectNo').value;
    const grade = document.getElementById('pumpSelectGrade').value;
    const opening = parseFloat(document.getElementById('pumpOpeningInput').value) || 0;
    const closing = parseFloat(document.getElementById('pumpClosingInput').value) || 0;
    const notes = document.getElementById('pumpNotesInput').value.trim();
    const btnOnly = document.getElementById('btnSavePumpOnly');
    const btnBulk = document.getElementById('btnSavePumpBulk');

    if (btnOnly) btnOnly.disabled = true;
    if (btnBulk) {
      btnBulk.disabled = true;
      if (autoPostCash) btnBulk.innerText = "Posting...";
    }

    try {
      const msg = await callApi('savePumpReading', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        date: this.app.elDate.value,
        pumpNo: pumpNo,
        grade: grade,
        opening: opening,
        closing: closing,
        posLiters: this.posLitersToday,
        notes: notes,
        autoPostCash: autoPostCash
      });
      if (btnBulk) btnBulk.innerText = "⚡ Post Cash & Close Shift";
      this.closePumpModal();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
    } catch (err) {
      if (btnBulk) btnBulk.innerText = "⚡ Post Cash & Close Shift";
      this.calcPumpPreview();
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }


}
