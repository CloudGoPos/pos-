class FuelStationManager {
  constructor(posApp) {
    this.app = posApp;
    this.isFuelMode = false;
    this.fuelItems = [];
    this.addonItems = [];
    this.selectedIdx = 0;
    this.exactLiters = 0;

    this.tankList = [];
    this.drafts = [];
    this.posLitersByGrade = {};
    this.lastClosingMap = {};
    this.editingDraftRow = 0;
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
      grid.innerHTML = '<p style="font-size:12px; color:#dc2626; grid-column:1/-1;">No fuel items found. Add items with unit "liter" in Owner > Products.</p>';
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
    const gradeSel = document.getElementById('pumpSelectGrade');
    const tankSel = document.getElementById('tankGradeSelect');
    if (!modal || !gradeSel) return;

    const optionsHtml = this.fuelItems.length > 0
      ? this.fuelItems.map(it => `<option value="${it.name}">${it.name}</option>`).join('')
      : '<option value="Unleaded">Unleaded</option>';
    gradeSel.innerHTML = optionsHtml;
    if (tankSel) tankSel.innerHTML = optionsHtml;

    modal.style.display = 'flex';
    document.getElementById('tankMiniTable').innerHTML = '<div style="color:#94a3b8;">Loading tank & shift data...</div>';
    await this.refreshPumpModalData();
  }

  closePumpModal() {
    const modal = document.getElementById('pumpMeterModal');
    if (modal) modal.style.display = 'none';
    this.resetShiftForm();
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
      this.lastClosingMap = data.lastClosingMap || {};

      this.renderTankDashboard();
      this.renderShiftCartAndSummary();
      if (!this.editingDraftRow) {
        this.onPumpSelectionChange();
      }
    } catch (err) {
      document.getElementById('tankMiniTable').innerHTML = `<div style="color:#f87171;">${err.message}</div>`;
    }
  }

  toggleTankForm() {
    const box = document.getElementById('tankUpdateBox');
    if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
  }

  async submitTankUpdate() {
    const grade = document.getElementById('tankGradeSelect').value;
    const mode = document.getElementById('tankModeSelect').value;
    const liters = parseFloat(document.getElementById('tankLitersInput').value);
    if (!grade || isNaN(liters) || liters < 0) return;

    const btn = document.getElementById('btnSaveTank');
    btn.disabled = true;
    btn.innerText = "...";

    try {
      const msg = await callApi('updateTankStock', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        grade, mode, liters
      });
      document.getElementById('tankLitersInput').value = '';
      this.toggleTankForm();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      await this.refreshPumpModalData();
    } catch (err) {
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    } finally {
      btn.disabled = false;
      btn.innerText = "Save";
    }
  }
  renderTankDashboard() {
    const tableEl = document.getElementById('tankMiniTable');
    if (!tableEl) return;

    const draftOutMap = {};
    this.drafts.forEach(d => {
      draftOutMap[d.grade] = (draftOutMap[d.grade] || 0) + Number(d.meterOut || 0);
    });

    if (this.tankList.length === 0) {
      tableEl.innerHTML = '<div style="color:#94a3b8; font-size:11px;">No tank stocks configured yet.</div>';
      return;
    }

    tableEl.innerHTML = `
      <div style="display:grid; grid-template-columns:1.2fr 1fr 1fr; font-size:10px; color:#94a3b8; border-bottom:1px solid #334155; padding-bottom:4px; margin-bottom:4px;">
        <span>VARIANT</span>
        <span style="text-align:right;">STARTING L</span>
        <span style="text-align:right;">EST. REMAINING</span>
      </div>` +
      this.tankList.map(t => {
        const used = draftOutMap[t.grade] || 0;
        const rem = Math.max(0, Math.round((t.startingLiters - used) * 100) / 100);
        const remColor = rem <= 200 ? '#f87171' : '#34d399';
        return `
          <div style="display:grid; grid-template-columns:1.2fr 1fr 1fr; padding:3px 0; border-bottom:1px dashed #1e293b;">
            <strong>${t.grade}</strong>
            <span style="text-align:right; color:#cbd5e1;">${t.startingLiters.toLocaleString()} L</span>
            <strong style="text-align:right; color:${remColor};">${rem.toLocaleString()} L</strong>
          </div>`;
      }).join('');
  }

  onPumpSelectionChange() {
    if (this.editingDraftRow) return;
    const pumpNo = document.getElementById('pumpSelectNo').value;
    const grade = document.getElementById('pumpSelectGrade').value;
    const lastClose = this.lastClosingMap[`${pumpNo}|${grade}`];

    document.getElementById('pumpOpeningInput').value = lastClose !== undefined ? lastClose : '';
    document.getElementById('pumpClosingInput').value = '';
    this.calcShiftEntryPreview();
  }

  calcShiftEntryPreview() {
    const op = parseFloat(document.getElementById('pumpOpeningInput').value) || 0;
    const cl = parseFloat(document.getElementById('pumpClosingInput').value) || 0;
    const btn = document.getElementById('btnAddShiftDraft');
    if (!btn) return;

    const labelPrefix = this.editingDraftRow ? '💾 Update' : '+ Add Shift';
    if (cl >= op && cl > 0) {
      const out = Math.round((cl - op) * 100) / 100;
      btn.disabled = false;
      btn.innerText = `${labelPrefix} (${out.toFixed(2)} L)`;
    } else {
      btn.disabled = true;
      btn.innerText = `${labelPrefix} (0.00 L)`;
    }
  }

  editShiftDraft(idx) {
    const d = this.drafts[idx];
    if (!d) return;
    this.editingDraftRow = d.rowNum;
    document.getElementById('shiftFormTitle').innerText = `✏️ Editing ${d.shift} (${d.pumpNo})`;
    document.getElementById('btnCancelShiftEdit').style.display = 'inline-block';
    document.getElementById('pumpSelectShift').value = d.shift;
    document.getElementById('pumpSelectNo').value = d.pumpNo;
    document.getElementById('pumpSelectGrade').value = d.grade;
    document.getElementById('pumpOpeningInput').value = d.opening;
    document.getElementById('pumpClosingInput').value = d.closing;
    document.getElementById('pumpNotesInput').value = d.notes || '';
    this.calcShiftEntryPreview();
  }

  resetShiftForm() {
    this.editingDraftRow = 0;
    const titleEl = document.getElementById('shiftFormTitle');
    const cancelEl = document.getElementById('btnCancelShiftEdit');
    const notesEl = document.getElementById('pumpNotesInput');
    if (titleEl) titleEl.innerText = '➕ Add Shift Meter Entry';
    if (cancelEl) cancelEl.style.display = 'none';
    if (notesEl) notesEl.value = '';
    this.onPumpSelectionChange();
  }

  async saveShiftDraft() {
    const shift = document.getElementById('pumpSelectShift').value;
    const pumpNo = document.getElementById('pumpSelectNo').value;
    const grade = document.getElementById('pumpSelectGrade').value;
    const opening = parseFloat(document.getElementById('pumpOpeningInput').value) || 0;
    const closing = parseFloat(document.getElementById('pumpClosingInput').value) || 0;
    const notes = document.getElementById('pumpNotesInput').value.trim();
    const btn = document.getElementById('btnAddShiftDraft');

    btn.disabled = true;
    btn.innerText = "Saving...";

    try {
      const msg = await callApi('savePumpDraftEntry', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        date: this.activeShiftDate || this.app.elDate.value,
        rowNum: this.editingDraftRow,
        shift, pumpNo, grade, opening, closing, notes
      });
      this.resetShiftForm();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      await this.refreshPumpModalData();
    } catch (err) {
      this.calcShiftEntryPreview();
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }

  async deleteShiftDraft(idx) {
    const d = this.drafts[idx];
    if (!d || !confirm(`Remove ${d.shift} - ${d.pumpNo} (${d.grade})?`)) return;

    try {
      const msg = await callApi('deletePumpDraftEntry', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        rowNum: d.rowNum
      });
      if (this.editingDraftRow === d.rowNum) this.resetShiftForm();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      await this.refreshPumpModalData();
    } catch (err) {
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }
  renderShiftCartAndSummary() {
    const cartEl = document.getElementById('pumpDraftCartList');
    const sumEl = document.getElementById('pumpGroupedSummary');
    const closeBox = document.getElementById('pumpDailyClosingBox');
    const closeDetails = document.getElementById('pumpDailyClosingDetails');
    const closeBtn = document.getElementById('btnCloseFuelDay');

    if (this.drafts.length === 0) {
      cartEl.innerHTML = '<p style="font-size:11px; color:#94a3b8; text-align:center; padding:10px;">No shift readings added yet for today.</p>';
      sumEl.innerHTML = '';
      closeBox.style.display = 'none';
      closeBtn.disabled = true;
      return;
    }

    cartEl.innerHTML = this.drafts.map((d, idx) => `
      <div class="ret-item" style="padding:7px 0;">
        <div style="font-size:12px;">
          <strong>${d.shift} • ${d.pumpNo} — ${d.grade}</strong><br>
          <small style="color:#64748b;">${d.opening} → ${d.closing} (<strong>${d.meterOut} L</strong>)${d.notes ? ' • ' + d.notes : ''}</small>
        </div>
        <div style="display:flex; gap:5px;">
          <button type="button" class="btn-add" style="padding:4px 7px; font-size:10px;" onclick="posApp.fuelMgr.editShiftDraft(${idx})">✏️</button>
          <button type="button" class="btn-void-item" style="padding:4px 7px; font-size:10px;" onclick="posApp.fuelMgr.deleteShiftDraft(${idx})">🗑️</button>
        </div>
      </div>`).join('');

    const groups = {};
    const dailyOutByGrade = {};

    this.drafts.forEach(d => {
      const gKey = `${d.shift} — ${d.pumpNo}`;
      if (!groups[gKey]) groups[gKey] = [];
      groups[gKey].push(d);
      dailyOutByGrade[d.grade] = Math.round(((dailyOutByGrade[d.grade] || 0) + d.meterOut) * 1000) / 1000;
    });

    sumEl.innerHTML = Object.keys(groups).map(gKey => {
      const rowsHtml = groups[gKey].map(r => {
        const prod = this.fuelItems.find(it => it.name.toLowerCase() === r.grade.toLowerCase());
        const estSales = prod ? (r.meterOut * prod.price) : 0;
        return `
          <div style="display:grid; grid-template-columns:1.2fr 1fr 1.2fr; font-size:12px; padding:3px 0; border-top:1px dashed #e2e8f0;">
            <span>${r.grade}</span>
            <span style="text-align:right; font-weight:bold;">${r.meterOut.toFixed(2)} L</span>
            <span style="text-align:right; color:#059669; font-weight:bold;">${formatPeso(estSales)}</span>
          </div>`;
      }).join('');

      return `
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:8px 10px; margin-bottom:6px;">
          <div style="font-size:11px; font-weight:bold; color:#0f172a; margin-bottom:4px;">⛽ ${gKey}</div>
          <div style="display:grid; grid-template-columns:1.2fr 1fr 1.2fr; font-size:10px; color:#64748b; padding-bottom:2px;">
            <span>VARIANT</span>
            <span style="text-align:right;">TOTAL OUT</span>
            <span style="text-align:right;">GROSS VALUE</span>
          </div>
          ${rowsHtml}
        </div>`;
    }).join('');

    let grandCashPeso = 0;
    const lines = Object.keys(dailyOutByGrade).map(gr => {
      const outL = dailyOutByGrade[gr];
      const posL = Number(this.posLitersByGrade[gr] || 0);
      const netCashL = Math.max(0, Math.round((outL - posL) * 1000) / 1000);
      const prod = this.fuelItems.find(it => it.name.toLowerCase() === gr.toLowerCase());
      const cashPeso = prod ? Math.round((netCashL * prod.price) * 100) / 100 : 0;
      grandCashPeso += cashPeso;
      return `<div>• <strong>${gr}:</strong> ${outL.toFixed(2)} L out − ${posL.toFixed(2)} L POS = <strong>${netCashL.toFixed(2)} L (${formatPeso(cashPeso)})</strong></div>`;
    }).join('');

    closeDetails.innerHTML = lines + `<div style="margin-top:6px; padding-top:6px; border-top:1px solid #a7f3d0; font-size:13px;">Total Cash to Post: <strong>${formatPeso(grandCashPeso)}</strong></div>`;
    closeBox.style.display = 'block';
    closeBtn.disabled = false;
  }

  async closeFuelDayNow() {
    if (!confirm("Close today's fuel shifts and post consolidated Cash Sales to Google Sheets?")) return;
    const btn = document.getElementById('btnCloseFuelDay');
    btn.disabled = true;
    btn.innerText = "Closing & Posting...";

    try {
      const msg = await callApi('closePumpDay', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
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
