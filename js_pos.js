class CashierUtangManager {
  constructor(app) {
    this.app = app;
    this.modal = document.getElementById('cashierUtangModal');
    this.list = [];
    this.selectedCust = null;
    this.targetOr = 'ALL';
    this.targetAmount = 0;
  }

  async open() {
    if (!this.app.auth.activePin) return;
    this.selectedCust = null;
    this.buildShell();
    this.modal.style.display = 'flex';
    const body = document.getElementById('cuBody');
    body.innerText = 'Loading unpaid utang records...';
    try {
      this.list = await callApi('getCashierUtangList', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin
      });
      this.renderCustomerList('');
    } catch (e) {
      body.innerText = e.message;
    }
  }

  close() {
    if (this.modal) this.modal.style.display = 'none';
  }
  
  buildShell() {
    const self = this;
    this.modal.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'return-box';
    box.style.cssText = 'max-width:440px; max-height:90vh; overflow-y:auto;';

    const top = document.createElement('div');
    top.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;';
    const title = document.createElement('h3');
    title.style.cssText = 'margin:0; font-size:16px; color:#0f172a;';
    title.innerText = '📒 Bayad Utang (Cashier)';
    const xBtn = document.createElement('button');
    xBtn.type = 'button';
    xBtn.className = 'cart-del';
    xBtn.innerText = '✕';
    xBtn.onclick = function() { self.close(); };
    top.append(title, xBtn);

    const search = document.createElement('input');
    search.type = 'text';
    search.placeholder = 'Search customer name...';
    search.style.marginBottom = '10px';
    search.oninput = function() { self.renderCustomerList(this.value); };

    const body = document.createElement('div');
    body.id = 'cuBody';
    box.append(top, search, body);
    this.modal.appendChild(box);
  }
  
  renderCustomerList(query) {
    const self = this;
    const body = document.getElementById('cuBody');
    if (!body) return;
    body.innerHTML = '';

    const q = String(query || '').trim().toLowerCase();
    const matches = this.list.filter(function(c) {
      return c.customer.toLowerCase().includes(q);
    });

    if (matches.length === 0) {
      const emp = document.createElement('p');
      emp.style.cssText = 'text-align:center; color:#64748b; font-size:12px; padding:16px;';
      emp.innerText = 'No unpaid utang found.';
      body.appendChild(emp);
      return;
    }

    matches.forEach(function(cust) {
      const card = document.createElement('div');
      card.className = 'ret-item';
      card.style.cssText = 'flex-direction:column; align-items:stretch; gap:8px; margin-bottom:8px;';

      const row = document.createElement('div');
      row.style.cssText = 'display:flex; justify-content:space-between; align-items:center;';
      const nameEl = document.createElement('strong');
      nameEl.style.color = '#0f172a';
      nameEl.innerText = cust.customer;
      const balEl = document.createElement('strong');
      balEl.style.color = '#dc2626';
      balEl.innerText = formatPeso(cust.totalBalance);
      row.append(nameEl, balEl);

      const btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px;';

      const payAllBtn = document.createElement('button');
      payAllBtn.type = 'button';
      payAllBtn.className = 'btn-save';
      payAllBtn.style.cssText = 'padding:6px 10px; font-size:11px;';
      payAllBtn.innerText = 'Pay Full (' + formatPeso(cust.totalBalance) + ')';
      payAllBtn.onclick = function() {
        self.openSukliForm(cust, 'ALL', cust.totalBalance);
      };
      btnRow.appendChild(payAllBtn);

      cust.orList.forEach(function(orObj) {
        const orBtn = document.createElement('button');
        orBtn.type = 'button';
        orBtn.className = 'sukli-pill';
        orBtn.style.cssText = 'padding:6px 8px; font-size:11px;';
        orBtn.innerText = orObj.orNo + ' (' + formatPeso(orObj.orTotal) + ')';
        orBtn.onclick = function() {
          self.openSukliForm(cust, orObj.orNo, orObj.orTotal);
        };
        btnRow.appendChild(orBtn);
      });

      card.append(row, btnRow);
      body.appendChild(card);
    });
  }

    openSukliForm(cust, targetOr, amount) {
    const self = this;
    this.selectedCust = cust;
    this.targetOr = targetOr;
    this.targetAmount = Math.round(amount * 100) / 100;

    const body = document.getElementById('cuBody');
    if (!body) return;
    body.innerHTML = '';

    const summary = document.createElement('div');
    summary.style.cssText = 'background:#f1f5f9; padding:10px; border-radius:8px; margin-bottom:10px;';
    const line1 = document.createElement('div');
    line1.style.cssText = 'font-weight:bold; color:#0f172a; font-size:14px;';
    line1.innerText = cust.customer + ' (' + (targetOr === 'ALL' ? 'Full Balance' : targetOr) + ')';
    const line2 = document.createElement('div');
    line2.style.cssText = 'font-size:16px; font-weight:bold; color:#dc2626; margin-top:4px;';
    line2.innerText = 'Amount Due: ' + formatPeso(this.targetAmount);
    summary.append(line1, line2);

    const calcBox = document.createElement('div');
    calcBox.className = 'sukli-box';

    const row = document.createElement('div');
    row.className = 'sukli-row';
    const lbl = document.createElement('label');
    lbl.style.cssText = 'margin:0; font-size:13px; color:#0f172a;';
    lbl.innerText = '💵 Cash Tendered (₱)';
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.className = 'sukli-input';
    inp.step = 'any';
    inp.min = '0';
    inp.placeholder = '0.00';
    row.append(lbl, inp);

    const pills = document.createElement('div');
    pills.className = 'sukli-pills';

    const sukliRow = document.createElement('div');
    sukliRow.className = 'sukli-display';
    const sLbl = document.createElement('span');
    sLbl.style.cssText = 'font-size:12px; font-weight:bold; color:#475569;';
    sLbl.innerText = 'SUKLI (CHANGE):';
    const sVal = document.createElement('span');
    sVal.className = 'sukli-val';
    sVal.innerText = '₱0.00';
    sukliRow.append(sLbl, sVal);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex; gap:8px; margin-top:12px;';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn-close';
    backBtn.innerText = '← Back';
    backBtn.onclick = function() { self.renderCustomerList(''); };

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'btn-save';
    okBtn.style.cssText = 'flex:1; padding:10px; font-size:13px;';
    okBtn.innerText = '✓ Confirm Payment';

    function recalc() {
      const raw = inp.value.trim();
      const paid = parseFloat(raw) || 0;
      if (raw === '') {
        sVal.innerText = '₱0.00';
        sVal.classList.remove('short');
        okBtn.disabled = false;
        return { paid: self.targetAmount, change: 0 };
      }
      const diff = Math.round((paid - self.targetAmount) * 100) / 100;
      if (Math.sign(diff) === -1) {
        sVal.innerText = 'Kulang: ' + formatPeso(Math.abs(diff));
        sVal.classList.add('short');
        okBtn.disabled = true;
        return { paid: paid, change: 0 };
      }
      sVal.innerText = formatPeso(diff);
      sVal.classList.remove('short');
      okBtn.disabled = false;
      return { paid: paid, change: diff };
    }

    inp.oninput = recalc;

    [
      { text: 'Exact', val: 0 },
      { text: '+₱100', val: 100 },
      { text: '+₱500', val: 500 },
      { text: '+₱1,000', val: 1000 }
    ].forEach(function(p) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = p.val === 0 ? 'sukli-pill exact' : 'sukli-pill';
      b.innerText = p.text;
      b.onclick = function() {
        const cur = parseFloat(inp.value) || 0;
        inp.value = (p.val === 0 ? self.targetAmount : cur + p.val).toFixed(2);
        recalc();
      };
      pills.appendChild(b);
    });

    okBtn.onclick = function() {
      const res = recalc();
      if (!okBtn.disabled) self.submitPayment(res.paid, res.change, okBtn);
    };

    calcBox.append(row, pills, sukliRow);
    actions.append(backBtn, okBtn);
    body.append(summary, calcBox, actions);
    setTimeout(function() { inp.focus(); }, 50);
  }

  async submitPayment(tendered, changeAmt, btn) {
    btn.disabled = true;
    btn.innerText = 'Saving...';
    try {
      await callApi('processCashierUtangPayment', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        customerName: this.selectedCust.customer,
        targetOrNo: this.targetOr
      });

      const self = this;
      const clearedOrs = this.selectedCust.orList.filter(function(o) {
        return self.targetOr === 'ALL' || o.orNo === self.targetOr;
      });

      const receiptPayload = {
        receiptNo: 'UTANG-CLEARANCE',
        date: this.app.elDate.value,
        paymentType: 'Cash',
        remarks: this.selectedCust.customer,
        grandTotal: this.targetAmount,
        cashTendered: tendered,
        changeAmount: changeAmt,
        items: clearedOrs.map(function(o) {
          return {
            orNo: o.orNo,
            orDate: o.date,
            price: o.orTotal,
            subItems: o.items
          };
        })
      };

      this.close();
      
      this.app.addLiveCash(this.targetAmount);
      this.app.showStatus('✅ Utang paid! Sukli: ' + formatPeso(changeAmt), '#d1fae5', '#065f46');
      if (this.app.receipt && this.app.receipt.isEnabled) {
        this.app.receipt.recordAndShow(receiptPayload);
      }
    } catch (e) {
      btn.disabled = false;
      btn.innerText = '✓ Confirm Payment';
      this.app.showStatus(e.message, '#fee2e2', '#b91c1c');
    }
  }
}

  
class PosApp {
  constructor() {
    const params = new URLSearchParams(window.location.search);
    this.clientId = (params.get('id') || '').trim();
    this.masterMap = {};
    this.catalogList = [];
    this.cart = [];
    this.discount = null;
    this.statusTimer = null;

    this.elSubmitBtn = document.getElementById('submitBtn');
    this.elGrandTotal = document.getElementById('grandTotalDisplay');
    this.elStatus = document.getElementById('statusMsg');
    this.elDate = document.getElementById('salesDate');
    this.elPayment = document.getElementById('paymentType');
    this.elRemarks = document.getElementById('remarks');

    this.elName = document.getElementById('entryName');
    this.elQty = document.getElementById('entryQty');
    this.elUnit = document.getElementById('entryUnit');
    this.elPrice = document.getElementById('entryPrice');
    this.elHint = document.getElementById('entryInvalidHint');
    this.elEntrySub = document.getElementById('entrySubtotal');
    this.elAddCartBtn = document.getElementById('addToCartBtn');
    this.elCartContainer = document.getElementById('cartContainer');
    this.elCartCount = document.getElementById('cartCount');
    this.elDropdown = document.getElementById('searchDropdown');

    this.receipt = new ReceiptManager();
    this.returnMgr = new ReturnManager(this);
    this.ownerMgr = new OwnerDashboardManager(this);
    this.fuelMgr = new FuelStationManager(this);
    this.utangPayMgr = new CashierUtangManager(this);
    const self = this;
    this.auth = new PinAuth(this.clientId, function(items, meta) {
      self.loadCatalog(items, meta);
    });

    this.offlineSync = new OfflineSyncManager(this.clientId);
    

  }

  async start() {
    this.setTodayDate();
    this.initCashBadges();
    this.initNetworkIndicator();
    this.offlineSync.updateBadge();
    this.offlineSync.syncAll(true);

    if (!this.clientId) {
      this.auth.setStoreValidity(false);
      return;
    }

    const cacheKey = 'cg_boot_' + this.clientId;
    const cachedRaw = localStorage.getItem(cacheKey);
    let hasCache = false;

    // 1. INSTANT BOOT: Kung nabuksan na dati ang store sa phone na ito, i-load agad sa loob ng 0ms!
    if (cachedRaw) {
      try {
        const cachedBoot = JSON.parse(cachedRaw);
        this.applyBootConfig(cachedBoot);
        hasCache = true;
      } catch (e) {}
    }

    // 2. BACKGROUND SYNC: Kunin ang latest store status nang hindi pinaghihintay ang cashier
    try {
      if (!hasCache) {
        this.auth.btn.disabled = true;
        this.auth.btn.innerText = "Loading Store...";
      }
      const boot = await callApi('getStoreBootInfo', { clientId: this.clientId });
      localStorage.setItem(cacheKey, JSON.stringify(boot));
      this.applyBootConfig(boot, !hasCache);
    } catch (err) {
      if (!hasCache) {
        this.auth.btn.innerText = "Unlock POS";
        this.auth.showError("Connection error: " + err.message);
      }
    }
  }

  applyBootConfig(boot, triggerAutoUnlock = true) {
    window.APP_CONFIG = boot;
    document.title = boot.storeName || "CloudGo POS";
    document.querySelectorAll('.dynamic-store-name').forEach(el => {
      el.innerText = boot.storeName || "CloudGo POS";
    });
    this.receipt.setEnabled(boot.enableReceipt);
    this.ownerMgr.setEnabled(boot.enableOwnerGui);
    this.fuelMgr.setEnabled(boot.businessType === 'Fuel');
    this.isCashHidden = (boot.businessType !== 'Fuel');
    this.updateCashBadges();

    if (this.catalogList.length > 0) {
      this.fuelMgr.loadCatalog(this.catalogList);
    }
    this.auth.btn.innerText = "Unlock POS";
    if (triggerAutoUnlock || boot.isValidClient === false) {
      this.auth.setStoreValidity(boot.isValidClient);
    }

    const uBtn = document.getElementById('btnUtangHeader');
    if (uBtn) {
      uBtn.style.display = boot.enableOwnerGui ? 'inline-flex' : 'none';
    }
  }


  setTodayDate() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    //this.elDate.value = now.toISOString().slice(0, 10);
     this.elDate.value = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  }

  initNetworkIndicator() {
  const updateDot = () => {
    const dot = document.getElementById('netStatusDot');
    const txt = document.getElementById('netStatusText');
    if (!dot || !txt) return;

    if (navigator.onLine) {
      dot.style.background = '#10b981';
      dot.style.boxShadow = '0 0 6px #10b981';
      txt.innerText = 'Online';
      txt.style.color = '';
    } else {
      dot.style.background = '#fbbf24';
      dot.style.boxShadow = '0 0 6px #fbbf24';
      txt.innerText = 'Offline';
      txt.style.color = '#fbbf24';
    }
  };

  updateDot();
  window.addEventListener('online', updateDot);
  window.addEventListener('offline', updateDot);
}


  loadCatalog(items, meta) {
    this.masterMap = {};
    this.catalogList = items || [];
    this.catalogList.forEach(function(item) {
      this.masterMap[item.name.toLowerCase()] = item;
    }, this);
    this.resetEntryBox();
    this.renderCart();
    this.fuelMgr.loadCatalog(this.catalogList);
    if (meta && (meta.currentDrawerCash !== undefined || meta.todayCashTotal !== undefined)) {
      var drawerVal = meta.currentDrawerCash !== undefined ? meta.currentDrawerCash : meta.todayCashTotal;
      this.syncLiveCashFromServer(Number(drawerVal || 0));
    }

    this.refreshLiveCash();
  }


  resetEntryBox() {
    this.elName.value = '';
    this.elName.classList.remove('input-invalid');
    this.elHint.style.display = 'none';
    if (this.elDropdown) this.elDropdown.style.display = 'none';
    this.elQty.value = '1';
    this.elUnit.value = 'pcs';
    this.elPrice.value = '0';
    this.elPrice.min = '0';
    this.elPrice.classList.remove('input-invalid');
    this.elEntrySub.innerText = '₱0.00';
    this.elAddCartBtn.disabled = true;
  }

  resetForm(showToast) {
    this.setTodayDate();
    this.elPayment.value = 'Cash';
    this.onPaymentChange();
    this.elRemarks.value = '';
    this.cart = [];
    this.discount = null;
    this.resetEntryBox();
    this.renderCart();
    this.updateSukliDisplay();
    if (showToast) this.showStatus("Cleared.", "#e2e8f0", "#334155");
    if (this.fuelMgr) this.fuelMgr.resetInputs();
    const cashIn = document.getElementById('cashTenderedInput');
    if (cashIn) cashIn.value = '';
    this.updateSukliDisplay();
  }

  getSubtotal() {
    const raw = this.cart.reduce(function(acc, item) {
      return acc + (item.qty * item.price);
    }, 0);
    return Math.round(raw * 100) / 100;
  }

  getCartTotal() {
    const sub = this.getSubtotal();
    if (!this.discount || sub <= 0) {
      this.discount = null;
      return sub;
    }
    var discAmt = this.discount.type === 'percent'
      ? Math.round((sub * (this.discount.value / 100)) * 100) / 100
      : Number(this.discount.value || 0);
    discAmt = Math.min(sub, Math.max(0, discAmt));
    this.discount.amount = discAmt;
    return Math.max(0, Math.round((sub - discAmt) * 100) / 100);
  }


  setExactCash() {
    const inp = document.getElementById('cashTenderedInput');
    if (inp) {
      inp.value = this.getCartTotal().toFixed(2);
      this.updateSubmitState();
    }
  }

  addCashDenom(val) {
    const inp = document.getElementById('cashTenderedInput');
    if (inp) {
      const cur = parseFloat(inp.value) || 0;
      inp.value = (cur + val).toFixed(2);
      this.updateSubmitState();
    }
  }

  onCashTenderedInput() {
    this.updateSubmitState();
  }


  updateSukliDisplay() {
    const box = document.getElementById('sukliCalcBox');
    const inp = document.getElementById('cashTenderedInput');
    const out = document.getElementById('sukliAmountDisplay');
    if (!box || !inp || !out) return false;

    const total = this.getCartTotal();
    const isCash = this.elPayment.value === 'Cash';
    box.style.display = (isCash && total !== 0) ? 'block' : 'none';
    if (!isCash || total === 0) return true;

    const raw = inp.value.trim();
    const paid = parseFloat(raw) || 0;
    if (raw === '') {
      out.innerText = '₱0.00';
      out.classList.remove('short');
      return true;
    }

    const diff = Math.round((paid - total) * 100) / 100;
    if (Math.sign(diff) === -1) {
      out.innerText = 'Kulang: ' + formatPeso(Math.abs(diff));
      out.classList.add('short');
      return false;
    }
    out.innerText = formatPeso(diff);
    out.classList.remove('short');
    return true;
  }


  onPaymentChange() {
    const isUtang = this.elPayment.value === 'Utang';
    const lbl = document.getElementById('remarksLabel');
    if (lbl) {
      lbl.innerHTML = isUtang
        ? 'Customer Name <span style="color:#dc2626;">(Required) *</span>'
        : 'Remarks / Customer (Optional)';
    }
    this.elRemarks.placeholder = isUtang
      ? 'Enter customer full name...'
      : 'e.g. John Doe / OR #123';
    this.updateSubmitState();
    this.updateSukliDisplay();
  }

  updateSubmitState() {
    const isUtang = this.elPayment.value === 'Utang';
    const hasRemarks = this.elRemarks.value.trim().length > 0;
    const missingCustomer = isUtang && !hasRemarks;
    const hasEnoughCash = this.updateSukliDisplay();

    this.elRemarks.classList.toggle('input-invalid', missingCustomer);

    const canSubmit = this.cart.length > 0 &&
                      this.auth.isValidClient &&
                      Boolean(this.auth.activePin) &&
                      !missingCustomer && hasEnoughCash;
                      this.elSubmitBtn.disabled = !canSubmit;
  }
  showSearchDropdown() {
    if (!this.auth.activePin || this.catalogList.length === 0) return;
    const raw = this.elName.value.trim().toLowerCase();
    const keywords = raw.split(/\s+/).filter(Boolean);

    if (keywords.length === 0) {
      this.elDropdown.style.display = 'none';
      return;
    }

    const matches = this.catalogList.filter(item => {
      const target = (item.name + ' ' + item.category).toLowerCase();
      return keywords.every(kw => target.includes(kw));
    }).slice(0, 20);

    if (matches.length === 0) {
      this.elDropdown.innerHTML = '<div style="padding:10px 12px; font-size:12px; color:#94a3b8;">No matching items found.</div>';
    } else {
      this.elDropdown.innerHTML = matches.map(it => {
        const safeName = it.name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
        return `
          <div class="search-opt" onmousedown="posApp.selectSearchItem('${safeName}')">
            <div>
              <strong>${it.name}</strong>
              <span class="search-opt-cat">${it.category} • per ${it.unit}</span>
            </div>
            <span class="search-opt-price">${formatPeso(it.price)}</span>
          </div>
        `;
      }).join('');
    }
    this.elDropdown.style.display = 'block';
  }

  selectSearchItem(itemName) {
    this.elName.value = itemName;
    this.elDropdown.style.display = 'none';
    this.onEntryInput(false);
    this.elQty.focus();
    this.elQty.select();
  }

  onEntryBlur() {
    setTimeout(() => {
      if (this.elDropdown) this.elDropdown.style.display = 'none';
      this.onEntryInput(true);
    }, 150);
  }

  onEntryInput(showWarning = false) {
    const val = this.elName.value.trim().toLowerCase();
    const found = this.masterMap[val];

    if (!showWarning) {
      this.showSearchDropdown();
    }

    if (found) {
      this.elName.classList.remove('input-invalid');
      this.elHint.style.display = 'none';
      this.elUnit.value = found.unit;
      this.elPrice.value = found.price;
      this.elPrice.min = found.cost;
      if (!showWarning) this.elDropdown.style.display = 'none';
    } else {
      const shouldAlert = showWarning && val.length > 0;
      this.elName.classList.toggle('input-invalid', shouldAlert);
      this.elHint.style.display = shouldAlert ? 'block' : 'none';
    }
    this.updateEntryPreview();
  }

  updateEntryPreview() {
    const nameVal = this.elName.value.trim().toLowerCase();
    const found = this.masterMap[nameVal];
    const qtyVal = parseFloat(this.elQty.value) || 0;
    const priceVal = parseFloat(this.elPrice.value) || 0;
    const costVal = found ? found.cost : 0;

    this.elEntrySub.innerText = formatPeso(qtyVal * priceVal);

    const isPriceValid = !isNaN(priceVal) && priceVal >= costVal && priceVal > 0;
    this.elPrice.classList.toggle('input-invalid', nameVal.length > 0 && !isPriceValid);

    const isReady = Boolean(found) && qtyVal > 0 && isPriceValid && this.auth.activePin;
    this.elAddCartBtn.disabled = !isReady;
  }

  addToCart() {
    const nameVal = this.elName.value.trim().toLowerCase();
    const found = this.masterMap[nameVal];
    const qty = parseFloat(this.elQty.value);
    const price = parseFloat(this.elPrice.value);
    const unit = this.elUnit.value.trim() || found.unit || 'pcs';

    if (!found || isNaN(qty) || qty <= 0 || isNaN(price) || price < found.cost) return;

    const existingIdx = this.cart.findIndex(it => it.name.toLowerCase() === found.name.toLowerCase() && it.price === price && it.unit === unit);
    if (existingIdx > -1) {
      this.cart[existingIdx].qty = Math.round((this.cart[existingIdx].qty + qty) * 100) / 100;
    } else {
      this.cart.push({
        name: found.name,
        category: found.category,
        qty: qty,
        unit: unit,
        cost: found.cost,
        price: price
      });
    }

    this.resetEntryBox();
    this.renderCart();
    this.elName.focus();
  }

  removeFromCart(idx) {
    this.cart.splice(idx, 1);
    this.renderCart();
  }

  renderCart() {
    this.elCartCount.innerText = this.cart.length;
    if (this.cart.length === 0) {
      this.elCartContainer.innerHTML = '<div class="cart-empty">Cart is empty. Search and add an item above.</div>';
      this.elGrandTotal.innerText = '₱0.00';
      this.updateSubmitState();
      this.renderDiscountBar();
      return;
    }

    let grandTotal = 0;
    this.elCartContainer.innerHTML = this.cart.map((it, idx) => {
      const sub = it.qty * it.price;
      grandTotal += sub;
      return `
        <div class="cart-row">
          <div>
            <strong>${it.name}</strong><br>
            <small style="color:#64748b;">${it.qty} ${it.unit} x ${formatPeso(it.price)}</small>
          </div>
          <div style="display:flex; align-items:center; gap:10px;">
            <strong style="color:#0f172a;">${formatPeso(sub)}</strong>
            <button type="button" class="cart-del" onclick="posApp.removeFromCart(${idx})" title="Remove">✕</button>
          </div>
        </div>
      `;
    }).join('');

    this.elGrandTotal.innerText = formatPeso(this.getCartTotal());
    this.renderDiscountBar();
    this.updateSubmitState();

  }

  renderDiscountBar() {
    var slot = document.getElementById('posDiscountSlot');
    if (!slot && this.elCartContainer && this.elCartContainer.parentElement) {
      slot = document.createElement('div');
      slot.id = 'posDiscountSlot';
      slot.style.marginTop = '8px';
      this.elCartContainer.parentElement.insertBefore(slot, this.elCartContainer.nextSibling);
    }
    if (!slot) return;
    slot.textContent = '';
    if (this.cart.length === 0) return;

    var self = this;
    var row = document.createElement('div');
    row.style.display = 'flex';
    row.style.justifyContent = 'space-between';
    row.style.alignItems = 'center';

    if (this.discount && this.discount.amount > 0) {
      var lbl = document.createElement('span');
      lbl.style.fontSize = '12px';
      lbl.style.fontWeight = 'bold';
      lbl.style.color = '#059669';
      lbl.textContent = '🏷️ ' + this.discount.label + ': -' + formatPeso(this.discount.amount);

      var rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'cart-del';
      rmBtn.textContent = '✕';
      rmBtn.onclick = function() {
        self.discount = null;
        self.renderCart();
      };
      row.append(lbl, rmBtn);
    } else {
      var addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'sukli-pill';
      addBtn.style.fontSize = '11px';
      addBtn.textContent = '🏷️ + Add Discount';
      addBtn.onclick = function() { self.promptCartDiscount(); };
      row.appendChild(addBtn);
    }
    slot.appendChild(row);
  }

    async promptCartDiscount() {
    var sub = this.getSubtotal();
    if (sub <= 0) return;

    var raw = await uiDialog.prompt({
      icon: '🏷️',
      title: 'Apply Cart Discount',
      message: 'Enter amount (e.g. 50) or percentage (e.g. 10% or 20%):',
      inputType: 'text',
      placeholder: '50 or 10%',
      okText: 'Next'
    });
    if (!raw) return;

    var clean = String(raw).trim();
    var isPct = clean.endsWith('%');
    var num = parseFloat(clean.replace('%', ''));
    if (isNaN(num) || Math.sign(num) !== 1) {
      this.showStatus('Invalid discount value.', '#fee2e2', '#b91c1c');
      return;
    }
    if (isPct && num > 100) num = 100;

    var pin = await uiDialog.prompt({
      icon: '🔐',
      title: 'Owner PIN Required',
      message: 'Enter Owner PIN to authorize ' + (isPct ? num + '%' : formatPeso(num)) + ' discount:',
      inputType: 'password',
      inputMode: 'numeric',
      placeholder: 'Owner PIN',
      okText: 'Apply Discount'
    });
    if (!pin) return;

    this.discount = {
      type: isPct ? 'percent' : 'fixed',
      value: num,
      label: isPct ? ('Discount (' + num + '%)') : 'Discount',
      amount: 0,
      ownerPin: String(pin).trim()
    };
    this.renderCart();
    this.showStatus('🏷️ Discount applied!', '#d1fae5', '#065f46');
  }


  
  async submit() {
    if (this.cart.length === 0) return;
    if (!this.elDate.value) {
      this.showStatus("Select a date.", "#fee2e2", "#b91c1c");
      return;
    }
    if (!this.updateSukliDisplay()) {
      this.showStatus("Kulang ang Cash Tendered.", "#fee2e2", "#b91c1c");
      return;
    }


    const total = this.getCartTotal();
    const cashInp = document.getElementById('cashTenderedInput');
    const rawPaid = cashInp ? parseFloat(cashInp.value) : NaN;
    const isCash = this.elPayment.value === 'Cash';
    const paid = (isCash && !isNaN(rawPaid) && rawPaid !== 0) ? rawPaid : total;
    const change = isCash ? Math.max(0, Math.round((paid - total) * 100) / 100) : 0;

    const finalItems = [...this.cart];
    if (this.discount && Math.sign(this.discount.amount) === 1) {
      finalItems.push({
        name: this.discount.label,
        category: 'Discount',
        qty: 1,
        unit: 'disc',
        cost: 0,
        price: -Math.abs(this.discount.amount),
        ownerPin: this.discount.ownerPin || ''
      });
    }


    const txData = {
      clientId: this.clientId,
      pin: this.auth.activePin,
      receiptNo: this.receipt.generateOrNumber(),
      date: this.elDate.value,
      paymentType: this.elPayment.value,
      remarks: this.elRemarks.value.trim(),
      items: finalItems,
      discountOwnerPin: this.discount ? (this.discount.ownerPin || '') : '',
      grandTotal: total,
      cashTendered: paid,
      changeAmount: change
    };

    this.offlineSync.enqueue(txData);
    if (isCash) this.addLiveCash(total);
    this.receipt.recordAndShow(txData);
    this.resetForm(false);

    if (!navigator.onLine) {
      this.showStatus("Saved offline.", "#fef3c7", "#92400e");
      return;
    }

    this.offlineSync.syncAll(true, true);
  }



  showStatus(text, bg, color) {
    if (this.statusTimer) clearTimeout(this.statusTimer);
    this.elStatus.style.display = "block";
    this.elStatus.style.background = bg;
    this.elStatus.style.color = color;
    this.elStatus.innerText = text;
    this.statusTimer = setTimeout(() => { this.elStatus.style.display = "none"; }, 5000);
  }

    getTodayCashKey() {
    const d = (this.elDate && this.elDate.value) ? this.elDate.value : 'today';
    return 'cg_cash_' + this.clientId + '_' + d;
  }

  getLiveCashTotal() {
    const raw = localStorage.getItem(this.getTodayCashKey());
    return Math.round((parseFloat(raw) || 0) * 100) / 100;
  }

  addLiveCash(amount) {
    const next = Math.round((this.getLiveCashTotal() + Number(amount || 0)) * 100) / 100;
    localStorage.setItem(this.getTodayCashKey(), String(Math.max(0, next)));
    this.updateCashBadges();
  }

initCashBadges() {
  var self = this;
  this.isCashHidden = false;
  var boxIds = ['fuelStationBox', 'retailEntryBox'];
  for (var i = 0; i < boxIds.length; i++) {
    var box = document.getElementById(boxIds[i]);
    if (!box || !box.firstElementChild) continue;
    var hdr = box.firstElementChild;
    hdr.classList.add('pos-sec-hdr');
    if (!hdr.querySelector('.cash-drawer-badge')) {
      var badge = document.createElement('span');
      badge.className = 'cash-drawer-badge';
      badge.style.cursor = 'pointer';
      badge.onclick = function() {
        self.isCashHidden = !self.isCashHidden;
        self.updateCashBadges();
      };
      hdr.appendChild(badge);
    }
  }
  this.updateCashBadges();
}

updateCashBadges() {
  var val = this.isCashHidden ? '•••••' : formatPeso(this.getLiveCashTotal());
  var label = '💵 Cash: ' + val;
  var badges = document.querySelectorAll('.cash-drawer-badge');
  for (var i = 0; i < badges.length; i++) {
    badges[i].innerText = label;
  }
}

syncLiveCashFromServer(serverCash) {
  var offlineCash = 0;
  var today = this.elDate ? this.elDate.value : '';
  if (this.offlineSync) {
    var q = this.offlineSync.getQueue();
    for (var i = 0; i < q.length; i++) {
      if (q[i].date === today && q[i].paymentType === 'Cash') {
        offlineCash += Number(q[i].grandTotal || 0);
      }
    }
  }
  var total = Math.round((serverCash + offlineCash) * 100) / 100;
  localStorage.setItem(this.getTodayCashKey(), String(Math.max(0, total)));
  this.updateCashBadges();
}

    async refreshLiveCash() {
    if (!this.clientId || !this.auth || !this.auth.activePin || !navigator.onLine) return;
    try {
      var res = await callApi('getCashFloatSummary', {
        clientId: this.clientId,
        pin: this.auth.activePin
      });
      if (res && res.currentDrawerCash !== undefined) {
        this.syncLiveCashFromServer(Number(res.currentDrawerCash || 0));
      }
    } catch (e) {}
  }



}

window.addEventListener('beforeunload', (e) => {
  if (posApp && posApp.offlineSync && posApp.offlineSync.getQueue().length > 0) {
    e.preventDefault();
    e.returnValue = '';
  }
});


const posApp = new PosApp();
window.onload = () => posApp.start();

window.addEventListener('online', function() {
  setTimeout(async function() {
    if (typeof posApp !== 'undefined' && posApp.clientId && posApp.syncLiveCashFromServer) {
      try {
        var res = await callApi('getCashFloatSummary', { clientId: posApp.clientId });
        posApp.syncLiveCashFromServer(Number(res.currentDrawerCash || 0));
      } catch (e) {}
    }
  }, 4000);
});

var lastKnownPosDate = new Date().toLocaleDateString('en-CA');
setInterval(async function() {
  var nowDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  if (nowDate !== lastKnownPosDate) {
    lastKnownPosDate = nowDate;
    if (typeof posApp !== 'undefined' && posApp.elDate) {
      posApp.elDate.value = nowDate;
      if (posApp.clientId && posApp.syncLiveCashFromServer) {
        try {
          var res = await callApi('getCashFloatSummary', { clientId: posApp.clientId });
          posApp.syncLiveCashFromServer(Number(res.currentDrawerCash || 0));
        } catch (e) {}
      }
    }
  }
}, 60000);

window.addEventListener('DOMContentLoaded', function() {
  var uModal = document.getElementById('cashierUtangModal');
  if (!uModal) return;
  var wasOpen = false;
  var obs = new MutationObserver(async function() {
    var isOpen = uModal.style.display === 'flex' || uModal.style.display === 'block';
    if (wasOpen && !isOpen && typeof posApp !== 'undefined' && posApp.clientId && posApp.syncLiveCashFromServer) {
      try {
        var res = await callApi('getCashFloatSummary', { clientId: posApp.clientId });
        posApp.syncLiveCashFromServer(Number(res.currentDrawerCash || 0));
      } catch (e) {}
    }
    wasOpen = isOpen;
  });
  obs.observe(uModal, { attributes: true, attributeFilter: ['style'] });
});


document.addEventListener('visibilitychange', function() {
  if (!document.hidden && typeof posApp !== 'undefined' && posApp.refreshLiveCash) {
    posApp.refreshLiveCash();
  }
});

setInterval(function() {
  if (!document.hidden && typeof posApp !== 'undefined' && posApp.refreshLiveCash) {
    posApp.refreshLiveCash();
  }
}, 60000);
