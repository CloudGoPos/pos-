class PosApp {
  constructor() {
    const params = new URLSearchParams(window.location.search);
    this.clientId = (params.get('id') || '').trim();
    this.masterMap = {};
    this.catalogList = [];
    this.cart = [];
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
    this.auth = new PinAuth(this.clientId, (items) => this.loadCatalog(items));
    this.offlineSync = new OfflineSyncManager(this.clientId);

  }

  async start() {
    this.setTodayDate();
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
        if (this.catalogList.length > 0) {
      this.fuelMgr.loadCatalog(this.catalogList);
    }
    this.auth.btn.innerText = "Unlock POS";
    if (triggerAutoUnlock) {
      this.auth.setStoreValidity(boot.isValidClient);
    }
  }


  setTodayDate() {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    this.elDate.value = now.toISOString().slice(0, 10);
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


  loadCatalog(items) {
    this.masterMap = {};
    this.catalogList = items || [];
    this.catalogList.forEach(item => {
    this.masterMap[item.name.toLowerCase()] = item;
    });
    this.resetEntryBox();
    this.renderCart();
    this.fuelMgr.loadCatalog(this.catalogList);  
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
    this.resetEntryBox();
    this.renderCart();
    if (showToast) this.showStatus("Form and cart cleared.", "#e2e8f0", "#334155");
     if (this.fuelMgr) this.fuelMgr.resetInputs();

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
  }

  updateSubmitState() {
    const isUtang = this.elPayment.value === 'Utang';
    const hasRemarks = this.elRemarks.value.trim().length > 0;
    const missingCustomer = isUtang && !hasRemarks;

    this.elRemarks.classList.toggle('input-invalid', missingCustomer);

    const canSubmit = this.cart.length > 0 &&
                      this.auth.isValidClient &&
                      Boolean(this.auth.activePin) &&
                      !missingCustomer;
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

    this.elGrandTotal.innerText = formatPeso(grandTotal);
    this.updateSubmitState();
  }

async submit() {
  if (this.cart.length === 0) return;
  if (!this.elDate.value) {
    this.showStatus("Please select a date.", "#fee2e2", "#b91c1c");
    return;
  }

  const grandTotal = this.cart.reduce((sum, it) => sum + (it.qty * it.price), 0);
  const payload = {
    clientId: this.clientId,
    pin: this.auth.activePin,
    receiptNo: this.receipt.generateOrNumber(),
    date: this.elDate.value,
    paymentType: this.elPayment.value,
    remarks: this.elRemarks.value.trim(),
    items: [...this.cart],
    grandTotal: grandTotal
  };

 this.offlineSync.enqueue(payload);
 this.receipt.recordAndShow(payload);
 this.resetForm(false);

 if (!navigator.onLine) {
   this.showStatus("📴 Saved offline! Will auto-sync once internet returns.", "#fef3c7", "#92400e");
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
}

window.addEventListener('beforeunload', (e) => {
  if (posApp && posApp.offlineSync && posApp.offlineSync.getQueue().length > 0) {
    e.preventDefault();
    e.returnValue = '';
  }
});


const posApp = new PosApp();
window.onload = () => posApp.start();
