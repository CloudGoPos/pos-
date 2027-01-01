class ReturnManager {
  constructor(posApp) {
    this.app = posApp;
    this.modal = document.getElementById('returnModal');
    this.input = document.getElementById('returnSearchInput');
    this.btn = document.getElementById('returnSearchBtn');
    this.list = document.getElementById('returnResults');
    this.footer = document.getElementById('returnFooter');
    this.lastRows = [];
    this.pendingVoid = null;
  }

  open() {
    this.input.value = '';
    this.footer.style.display = 'none';
    this.list.innerHTML = '<p style="text-align:center; color:#94a3b8; font-size:12px; margin-top:20px;">Type above to search transactions.</p>';
    this.modal.style.display = 'flex';
    setTimeout(() => this.input.focus(), 100);
  }

  close() {
    this.modal.style.display = 'none';
  }

  async search() {
    const q = this.input.value.trim();
    if (!q) return;
    this.btn.disabled = true;
    this.btn.innerText = "...";
    this.footer.style.display = 'none';
    this.list.innerHTML = '<p style="text-align:center; color:#64748b; font-size:12px; margin-top:20px;">Searching...</p>';

    try {
      const rows = await callApi('searchSalesForReturn', {
        clientId: this.app.clientId,
        pin: this.app.auth.activePin,
        query: q
      });
      this.btn.disabled = false;
      this.btn.innerText = "Search";
      this.render(rows || []);
    } catch (err) {
      this.btn.disabled = false;
      this.btn.innerText = "Search";
      this.list.innerHTML = `<p style="color:#dc2626; font-size:12px; text-align:center;">${err.message}</p>`;
    }
  }

    buildDisplayEntries(rows) {
    var list = [];
    var shfMap = {};
    rows.forEach(function(r) {
      var orStr = String(r.orNo || '');
      if (orStr.indexOf('SHF-') === 0) {
        if (!shfMap[orStr]) {
          shfMap[orStr] = {
            isShift: true,
            orNo: orStr,
            date: r.date,
            remarks: r.remarks,
            total: 0,
            rowNums: [],
            labels: []
          };
          list.push(shfMap[orStr]);
        }
        shfMap[orStr].total += Number(r.total || 0);
        shfMap[orStr].rowNums.push(r.rowNum);
        shfMap[orStr].labels.push(r.itemName + ' (' + r.qty + ' ' + r.unit + ')');
      } else {
        list.push({ isShift: false, raw: r, rowNums: [r.rowNum] });
      }
    });
    return list;
  }


    render(rows) {
    this.lastRows = this.buildDisplayEntries(rows || []);
    this.list.textContent = '';
    if (this.lastRows.length === 0) {
      this.footer.style.display = 'none';
      this.list.textContent = 'No matching transactions found.';
      return;
    }
    var self = this;
    document.getElementById('selectAllRet').checked = false;
    this.footer.style.display = 'flex';

    this.lastRows.forEach(function(item, idx) {
      var card = document.createElement('div');
      card.className = 'ret-item';
      var info = document.createElement('div');
      var title = document.createElement('strong');
      var sub = document.createElement('div');
      sub.style.fontSize = '11px';
      sub.style.color = '#64748b';

      if (item.isShift) {
        title.textContent = '⛽ ' + item.orNo + ' — ' + formatPeso(item.total);
        sub.textContent = item.date + ' | ' + item.remarks + ' | ' + item.labels.join(', ');
      } else {
        var r = item.raw;
        title.textContent = r.itemName + ' (' + r.qty + ' ' + r.unit + ') — ' + formatPeso(r.total);
        sub.textContent = r.orNo + ' | ' + r.date + ' | ' + r.payment + ' | ' + r.remarks;
      }

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-void-item';
      btn.textContent = item.isShift ? 'Void Shift' : 'Void';
      btn.onclick = function() { self.voidByIndex(idx, btn); };

      info.append(title, sub);
      card.append(info, btn);
      self.list.appendChild(card);
    });
    this.updateCount();
  }

  voidByIndex(idx, btnEl) {
    var item = this.lastRows[idx];
    if (!item) return;
    this.pendingVoid = { rowNums: item.rowNums, btnEl: btnEl };
    var label = item.isShift ? ('entire shift ' + item.orNo) : ('"' + item.raw.itemName + '"');
    document.getElementById('voidItemLabel').textContent = 'Void ' + label + '?';
    this.openVoidModal();
  }


  voidSelected() {
    const selected = Array.from(document.querySelectorAll('.item-ret-chk:checked')).map(c => Number(c.value));
    if (selected.length === 0) return;
    this.pendingVoid = { rowNums: selected, btnEl: document.getElementById('voidSelectedBtn') };
    document.getElementById('voidItemLabel').innerText = `Void ${selected.length} selected item(s)?`;
    this.openVoidModal();
  }

  openVoidModal() {
    const input = document.getElementById('voidPinInput');
    input.value = '';
    document.getElementById('voidPinModal').style.display = 'flex';
    setTimeout(() => input.focus(), 100);
  }

  closeVoidModal() {
    document.getElementById('voidPinModal').style.display = 'none';
    this.pendingVoid = null;
  }

  async confirmVoid() {
    if (!this.pendingVoid) return;
    const voidPin = document.getElementById('voidPinInput').value.trim();
    if (!voidPin) return;

    const { rowNums, btnEl } = this.pendingVoid;
    const confirmBtn = document.getElementById('confirmVoidBtn');
    confirmBtn.disabled = true;
    confirmBtn.innerText = "Deleting...";
    if (btnEl) btnEl.disabled = true;

    try {
      const msg = await callApi('voidMultipleSalesItems', {
        clientId: this.app.clientId,
        rowNums: rowNums,
        voidPin: voidPin
      });
      confirmBtn.disabled = false;
      confirmBtn.innerText = "Delete";
      this.closeVoidModal();
      this.close();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
    } catch (err) {
      confirmBtn.disabled = false;
      confirmBtn.innerText = "Delete";
      if (btnEl) btnEl.disabled = false;
      this.closeVoidModal();
      this.close();
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }
}

class OwnerDashboardManager {
  constructor(posApp) {
    this.app = posApp;
    this.isEnabled = false;
    this.activeOwnerPin = "";
    this.customers = [];
    this.paidCustomers = [];
    this.recentTx = [];
    this.groupedRecentTx = [];
    this.products = [];
    this.editingProductRow = 0;
    this.tankList = [];
    this.prodSubTab = 'stocks';
    this.activeUtangSubTab = 'unpaid';
    this.pendingCustomer = null;
    this.lastClearancePayload = null;

    this.dashData = null;
    this.dashSubTab = 'today';
    this.expCategory = 'Pasahod / Vale';
    this.expSource = 'Cash';

    this.pinModal = document.getElementById('ownerPinModal');
    this.pinInput = document.getElementById('ownerPinInput');
    this.overlay = document.getElementById('ownerOverlay');
  }

  setEnabled(flag) {
    this.isEnabled = Boolean(flag);
    const topBtn = document.querySelector('.btn-owner-top');
    if (topBtn) {
      if (this.isEnabled) {
        topBtn.innerText = "📊 Owner";
        topBtn.style.opacity = "1";
      } else {
        topBtn.innerText = "📊 Owner 🔒";
        topBtn.style.opacity = "0.75";
      }
    }
  }

  promptPin() {
    if (!this.isEnabled) {
      this.app.showStatus("🔒 Mobile Owner Dashboard is a Premium Add-on feature. Contact admin to upgrade.", "#fef3c7", "#92400e");
      return;
    }
    this.pinInput.value = '';
    this.pinModal.style.display = 'flex';
    setTimeout(() => this.pinInput.focus(), 100);
  }

  closePin() {
    this.pinModal.style.display = 'none';
  }

  close() {
    this.activeOwnerPin = "";
    this.overlay.style.display = 'none';
  }

  async verifyAndLoad() {
    const pin = this.pinInput.value.trim();
    if (!pin) return;
    const btn = document.getElementById('ownerUnlockBtn');
    btn.disabled = true;
    btn.innerText = "Loading...";

    try {
      const data = await callApi('getOwnerDashboardData', {
        clientId: this.app.clientId,
        ownerPin: pin
      });
      btn.disabled = false;
      btn.innerText = "Unlock";
      this.activeOwnerPin = pin;
      this.closePin();
      this.render(data);
      this.overlay.style.display = 'block';
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "Unlock";
      this.closePin();
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }

  async refresh() {
    if (!this.activeOwnerPin) return;
    this.app.showStatus("Refreshing owner data...", "#fef3c7", "#92400e");
    try {
      const data = await callApi('getOwnerDashboardData', {
        clientId: this.app.clientId,
        ownerPin: this.activeOwnerPin
      });
      this.render(data);
      this.app.showStatus("✅ Data updated!", "#d1fae5", "#065f46");
    } catch (err) {
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }

  toggleSidebar(force) {
    const sb = document.getElementById('ownerSidebar');
    const bd = document.getElementById('ownerSbBackdrop');
    if (!sb || !bd) return;

    const shouldOpen = typeof force === 'boolean' ? force : !sb.classList.contains('open');
    if (shouldOpen) {
      const head = document.querySelector('.owner-head');
      const topOffset = (head ? head.offsetHeight : 82) + 'px';
      sb.style.top = topOffset;
      bd.style.top = topOffset;
    }

    sb.classList.toggle('open', shouldOpen);
    bd.classList.toggle('open', shouldOpen);
  }

  switchTab(tabName, btnEl) {
    document.querySelectorAll('.o-tab').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');

    const titles = {
      overview: '🏠 Dashboard Overview',
      expenses: '💸 Store Expenses',
      utang: '📒 Utang Tracker',
      products: '📦 Products & Pricing',
      guide: '📖 Owner & Cashier User Guide'
    };
    const titleEl = document.getElementById('ownerActiveTitle');
    if (titleEl && titles[tabName]) titleEl.innerText = titles[tabName];

    document.getElementById('ownerTabOverview').style.display = tabName === 'overview' ? 'block' : 'none';
    const expTab = document.getElementById('ownerTabExpenses');
    if (expTab) expTab.style.display = tabName === 'expenses' ? 'block' : 'none';
    document.getElementById('ownerTabUtang').style.display = tabName === 'utang' ? 'block' : 'none';
    const prodTab = document.getElementById('ownerTabProducts');
    if (prodTab) prodTab.style.display = tabName === 'products' ? 'block' : 'none';

    const guideTab = document.getElementById('ownerTabGuide');
    if (guideTab) {
      guideTab.style.display = tabName === 'guide' ? 'block' : 'none';
      if (tabName === 'guide') {
        const frame = document.getElementById('userGuideFrame');
        const url = window.APP_CONFIG && window.APP_CONFIG.userManualPreviewUrl;
        if (frame && !frame.src && url) frame.src = url;
      }
    }

    this.toggleSidebar(false);
  }

  switchUtangSubTab(sub) {
    this.activeUtangSubTab = sub;
    const isUnpaid = sub === 'unpaid';
    const btnUnpaid = document.getElementById('btnUtangSubUnpaid');
    const btnPaid = document.getElementById('btnUtangSubPaid');
    const paneUnpaid = document.getElementById('utangPaneUnpaid');
    const panePaid = document.getElementById('utangPanePaid');

    if (btnUnpaid) {
      btnUnpaid.style.background = isUnpaid ? '#dc2626' : '#e2e8f0';
      btnUnpaid.style.color = isUnpaid ? '#fff' : '#334155';
    }
    if (btnPaid) {
      btnPaid.style.background = !isUnpaid ? '#059669' : '#e2e8f0';
      btnPaid.style.color = !isUnpaid ? '#fff' : '#334155';
    }
    if (paneUnpaid) paneUnpaid.style.display = isUnpaid ? 'block' : 'none';
    if (panePaid) panePaid.style.display = !isUnpaid ? 'block' : 'none';
  }

  render(d) {
    this.dashData = d;
    this.customers = d.consolidatedCustomers || [];
    this.paidCustomers = d.paidCustomers || [];
    this.recentTx = d.recentTx || [];
    this.products = d.products || [];
    this.tankList = d.tankList || [];
    this.updateLowStockBadges();

    document.getElementById('utangBadge').innerText = this.customers.length;

    const overviewEl = document.getElementById('ownerTabOverview');
    if (overviewEl) {
      const unpaidBanner = d.hasUtangTab
        ? `<div style="background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:8px 12px; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
            <span style="font-size:11px; font-weight:bold; color:#991b1b;">📒 All-Time Unpaid Utang</span>
            <strong style="font-size:14px; color:#dc2626;">${formatPeso(d.totalUnpaidAllTime || 0)}</strong>
           </div>`
        : '';

      const subTabsHtml = `
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; background:#e2e8f0; padding:4px; border-radius:8px; margin-bottom:12px;">
          <button type="button" class="dash-sub-btn" data-sub="today" style="padding:8px 4px; font-size:12px; font-weight:bold; border:none; border-radius:6px; cursor:pointer;" onclick="posApp.ownerMgr.switchDashSubTab('today')">📅 Today</button>
          <button type="button" class="dash-sub-btn" data-sub="monthly" style="padding:8px 4px; font-size:12px; font-weight:bold; border:none; border-radius:6px; cursor:pointer;" onclick="posApp.ownerMgr.switchDashSubTab('monthly')">📆 Monthly</button>
        </div>
        <div id="dashSubToday"></div>
        <div id="dashSubMonthly" style="display:none;"></div>
      `;

      overviewEl.innerHTML = unpaidBanner + subTabsHtml;
      this.renderTodayDashView(d);
      this.renderMonthlyShellView(d);
      this.switchDashSubTab(this.dashSubTab || 'today');
    }

    this.renderExpensesTab(d);
    if (!d.hasUtangTab) {
      document.getElementById('ownerTabUtang').innerHTML = '<p style="font-size:12px; color:#64748b; text-align:center; padding:20px;">Utang Tracker is not activated for this store.</p>';
    } else {
      const subTabsHtml = `
        <div style="display:flex; gap:8px; margin-bottom:12px;">
          <button type="button" id="btnUtangSubUnpaid" onclick="posApp.ownerMgr.switchUtangSubTab('unpaid')"
            style="flex:1; padding:9px 10px; border:none; border-radius:8px; font-size:12px; font-weight:bold; cursor:pointer; background:#dc2626; color:#fff;">
            ⏳ Active Utang (${this.customers.length})
          </button>
          <button type="button" id="btnUtangSubPaid" onclick="posApp.ownerMgr.switchUtangSubTab('paid')"
            style="flex:1; padding:9px 10px; border:none; border-radius:8px; font-size:12px; font-weight:bold; cursor:pointer; background:#e2e8f0; color:#334155;">
            ✅ Settled History (${this.paidCustomers.length})
          </button>
        </div>
      `;

      const activeBannerHtml = `
        <div class="kpi-card" style="border-top-color:#dc2626; margin-bottom:12px; display:flex; justify-content:space-between; align-items:center;">
          <div>
            <span>Unpaid Utang (All-Time)</span>
            <strong style="font-size:20px; color:#dc2626;">${formatPeso(d.totalUnpaidAllTime)}</strong>
          </div>
          <span style="background:#fee2e2; color:#b91c1c; padding:4px 10px; border-radius:99px; font-size:11px; font-weight:bold;">
            ${this.customers.length} Customer(s)
          </span>
        </div>
      `;

      const unpaidSectionHtml = this.customers.length === 0
        ? '<p style="font-size:12px; color:#059669; text-align:center; padding:18px; background:#fff; border-radius:8px; border:1px solid #e2e8f0;">🎉 No unpaid credit balances!</p>'
        : this.customers.map((c, idx) => {
            const orHtml = c.orList.map((g, orIdx) => `
              <div style="margin-top:6px; padding-top:6px; ${orIdx > 0 ? 'border-top:1px dashed #cbd5e1;' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px;">
                  <div style="font-size:11px; font-weight:bold; color:#334155;">
                    OR: ${g.orNo} <span style="font-weight:normal; color:#94a3b8;">(${g.date})</span> — <span style="color:#dc2626;">${formatPeso(g.orTotal)}</span>
                  </div>
                  <button type="button" class="btn-mark-paid" style="padding:4px 8px; font-size:10px;" onclick="posApp.ownerMgr.openPayModal(${idx}, ${orIdx})">✓ Mark Paid</button>
                </div>
                <div style="padding-left:8px; font-size:12px; color:#475569;">
                  ${g.items.map(it => `<div>• ${it}</div>`).join('')}
                </div>
              </div>
            `).join('');

            return `
              <div class="ret-item" style="background:#fff; padding:12px; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:8px; align-items:flex-start; flex-direction:column; gap:8px;">
                <div style="display:flex; justify-content:space-between; align-items:center; width:100%; gap:8px;">
                  <div style="font-size:14px;">
                    <strong>${c.customer}</strong> — <strong style="color:#dc2626;">${formatPeso(c.totalBalance)}</strong>
                  </div>
                  ${c.orList.length > 1 ? `<button type="button" class="btn-partial" onclick="posApp.ownerMgr.openPayModal(${idx}, -1)">✓ Pay All</button>` : ''}
                </div>
                <div style="width:100%; background:#f8fafc; padding:6px 10px 8px; border-radius:6px; border:1px solid #e2e8f0;">
                  ${orHtml}
                </div>
              </div>
            `;
          }).join('');

      const paidTotalSum = this.paidCustomers.reduce((s, p) => s + Number(p.totalCleared || 0), 0);
      const paidBannerHtml = `
        <div class="kpi-card" style="border-top-color:#059669; margin-bottom:12px; display:flex; justify-content:space-between; align-items:center;">
          <div>
            <span>Total Settled Utang</span>
            <strong style="font-size:20px; color:#059669;">${formatPeso(paidTotalSum)}</strong>
          </div>
          <span style="background:#d1fae5; color:#065f46; padding:4px 10px; border-radius:99px; font-size:11px; font-weight:bold;">
            ${this.paidCustomers.length} Record(s)
          </span>
        </div>
      `;

      const paidHistoryHtml = this.paidCustomers.length === 0
        ? '<p style="font-size:12px; color:#94a3b8; text-align:center; padding:18px; background:#fff; border-radius:8px; border:1px solid #e2e8f0;">No paid utang history yet.</p>'
        : `<div style="background:#fff; padding:4px 12px; border-radius:8px; border:1px solid #e2e8f0;">` +
          this.paidCustomers.map((p, pIdx) => `
            <div class="ret-item">
              <div>
                <strong>${p.customer}</strong>
                <span style="background:#d1fae5; color:#059669; padding:2px 6px; border-radius:4px; font-size:10px; font-weight:bold; margin-left:4px;">PAID</span><br>
                <small style="color:#64748b;">Cleared: ${p.paidDate || 'N/A'} • ${p.orList.length} OR(s) • <strong style="color:#0f172a;">${formatPeso(p.totalCleared)}</strong></small>
              </div>
              <button type="button" class="btn-add" style="padding:6px 10px; font-size:11px; white-space:nowrap;" onclick="posApp.ownerMgr.reprintClearance(${pIdx})">🖨️ Reprint</button>
            </div>
          `).join('') + `</div>`;

      document.getElementById('ownerTabUtang').innerHTML = `
        ${subTabsHtml}
        <div id="utangPaneUnpaid">
          ${activeBannerHtml}
          ${unpaidSectionHtml}
        </div>
        <div id="utangPanePaid" style="display:none;">
          ${paidBannerHtml}
          ${paidHistoryHtml}
        </div>
      `;

      this.switchUtangSubTab(this.activeUtangSubTab || 'unpaid');
    }

    this.renderProductsTab();
  }

  switchDashSubTab(sub) {
    this.dashSubTab = sub;
    document.querySelectorAll('.dash-sub-btn').forEach(btn => {
      const active = btn.getAttribute('data-sub') === sub;
      btn.style.background = active ? '#0f172a' : 'transparent';
      btn.style.color = active ? '#ffffff' : '#475569';
    });
    const tEl = document.getElementById('dashSubToday');
    const mEl = document.getElementById('dashSubMonthly');
    if (tEl) tEl.style.display = sub === 'today' ? 'block' : 'none';
    if (mEl) mEl.style.display = sub === 'monthly' ? 'block' : 'none';
  }

 renderTodayDashView(d) {
  var el = document.getElementById('dashSubToday');
  if (!el) return;
  el.textContent = '';

  var exp = Number(d.todayExpenses || 0);
  var net = Math.round((Number(d.todayProfit || 0) - exp) * 100) / 100;

  var grid = document.createElement('div');
  grid.className = 'kpi-grid';
  grid.style.gridTemplateColumns = '1fr 1fr';
  this.addKpiCard(grid, "Today's Sales", formatPeso(d.todaySales || 0));
  this.addKpiCard(grid, 'Gross Profit', formatPeso(d.todayProfit || 0), '#059669');
  this.addKpiCard(grid, "Today's Expenses", '- ' + formatPeso(exp), '#dc2626');
  this.addKpiCard(grid, 'True Net Income', formatPeso(net), net >= 0 ? '#059669' : '#dc2626');
  el.appendChild(grid);

  var remitSlot = document.createElement('div');
  remitSlot.id = 'remitSlot';
  el.appendChild(remitSlot);

  var payBox = document.createElement('div');
  payBox.className = 'kpi-card';
  payBox.style.textAlign = 'left';
  this.addPayRow(payBox, 'Cash Sales', formatPeso(d.todayCash || 0));
  this.addPayRow(payBox, 'GCash / Bank', formatPeso(d.todayDigital || 0));
  this.addPayRow(payBox, 'Utang (Credit)', formatPeso(d.todayUtang || 0), '#dc2626');
  el.appendChild(payBox);

  if (typeof OwnerRemittanceWidget !== 'undefined') OwnerRemittanceWidget.mount();
}

addKpiCard(parent, title, amount, color) {
  var card = document.createElement('div');
  card.className = 'kpi-card';
  var lbl = document.createElement('span');
  lbl.textContent = title;
  var val = document.createElement('strong');
  val.textContent = amount;
  if (color) val.style.color = color;
  card.append(lbl, val);
  parent.appendChild(card);
}

addPayRow(parent, label, val, color) {
  var row = document.createElement('div');
  row.className = 'ret-item';
  var l = document.createElement('span');
  l.textContent = label;
  var r = document.createElement('strong');
  r.textContent = val;
  if (color) r.style.color = color;
  row.append(l, r);
  parent.appendChild(row);
}



  renderMonthlyShellView(d) {
    const el = document.getElementById('dashSubMonthly');
    if (!el) return;

    const months = d.availableMonths || [d.currMonthPrefix || ''];
    const optsHtml = months.map(ym => {
      if (!ym) return '';
      const parts = ym.split('-');
      const label = new Date(Number(parts[0]), Number(parts[1]) - 1, 1)
        .toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const isCurr = ym === d.currMonthPrefix;
      return `<option value="${ym}">${label}${isCurr ? ' (Current)' : ''}</option>`;
    }).join('');

    el.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; background:#fff; padding:8px 10px; border-radius:8px; border:1px solid #cbd5e1;">
        <span style="font-size:11px; font-weight:bold; color:#475569;">📅 Viewing Month:</span>
        <select id="ownerMonthSelector" style="width:175px; font-size:12px; padding:5px 8px;" onchange="posApp.ownerMgr.onMonthSelectChange()">${optsHtml}</select>
      </div>
      <div id="monthlyReportBody"></div>
    `;

    this.renderMonthlyReportContent(d);
  }

  async onMonthSelectChange() {
    const sel = document.getElementById('ownerMonthSelector');
    const bodyEl = document.getElementById('monthlyReportBody');
    if (!sel || !bodyEl || !this.dashData) return;

    const chosenYm = sel.value;
    if (chosenYm === this.dashData.currMonthPrefix) {
      this.renderMonthlyReportContent(this.dashData);
      return;
    }

    bodyEl.innerHTML = '<p style="text-align:center; font-size:12px; color:#64748b; padding:16px;">Loading archived report...</p>';
    try {
      const rep = await callApi('getPastMonthReport', {
        clientId: this.app.clientId,
        ownerPin: this.activeOwnerPin,
        yearMonth: chosenYm
      });
      this.renderMonthlyReportContent(rep);
    } catch (err) {
      bodyEl.innerHTML = `<p style="text-align:center; font-size:12px; color:#dc2626; padding:12px;">${err.message}</p>`;
    }
  }

   

  renderMonthlyReportContent(rep) {
    const bodyEl = document.getElementById('monthlyReportBody');
    if (!bodyEl) return;

    const mExp = Number(rep.monthExpenses || 0);
    const mCashExp = Number(rep.monthCashExpenses || 0);
    const trueNetMonth = Math.round((Number(rep.totalProfit || 0) - mExp) * 100) / 100;
    const netCashMonth = Math.max(0, Math.round((Number(rep.cashSales || 0) - mCashExp) * 100) / 100);
    const netColor = trueNetMonth >= 0 ? '#059669' : '#dc2626';

    const catHtml = (rep.categories || []).length > 0
      ? rep.categories.map(c => `<div class="ret-item"><span>${c.name}</span><strong>${formatPeso(c.sales)}</strong></div>`).join('')
      : '<p style="font-size:12px; color:#94a3b8;">No category data.</p>';

    const topHtml = (rep.topItems || []).length > 0
      ? rep.topItems.map((it, i) => `
          <div class="ret-item">
            <div><strong>#${i + 1} ${it.name}</strong><br><small style="color:#64748b;">Sold: ${Number(Number(it.qty || 0).toFixed(2))} ${it.unit} | Profit: ${formatPeso(it.profit)}</small></div>
            <strong style="color:#0f172a;">${formatPeso(it.sales)}</strong>
          </div>
        `).join('')
      : '<p style="font-size:12px; color:#94a3b8;">No sales recorded for this month.</p>';

    bodyEl.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <span>Monthly Sales</span>
          <strong>${formatPeso(rep.totalSales || 0)}</strong>
        </div>
        <div class="kpi-card">
          <span>Gross Profit</span>
          <strong class="profit">${formatPeso(rep.totalProfit || 0)}</strong>
        </div>
        <div class="kpi-card">
          <span>Monthly Expenses</span>
          <strong style="color:#dc2626;">− ${formatPeso(mExp)}</strong>
        </div>
        <div class="kpi-card" style="background:#f0fdf4; border-color:#86efac;">
          <span style="color:#166534;">True Net Income</span>
          <strong style="color:${netColor};">${formatPeso(trueNetMonth)}</strong>
        </div>
      </div>

      <div style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px; margin-bottom:12px; font-size:12px;">
        <div class="ret-item"><span>💵 Net Cash (After Cash Exp.)</span><strong style="color:#059669;">${formatPeso(netCashMonth)}</strong></div>
        <div class="ret-item"><span>🏦 Total Cash Collected (Month)</span><strong style="color:#0284c7;">${formatPeso(rep.monthCollected || 0)}</strong></div>
        <div class="ret-item"><span>📱 GCash / Bank</span><strong>${formatPeso(rep.digitalSales || 0)}</strong></div>
        <div class="ret-item"><span>📒 Utang Issued</span><strong style="color:#dc2626;">${formatPeso(rep.monthUtang || 0)}</strong></div>
      </div>

      <div style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase; margin-bottom:6px;">Sales by Category</div>
      <div style="background:#fff; padding:4px 12px; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:12px;">${catHtml}</div>

      <div style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase; margin-bottom:6px;">Top Selling Items</div>
      <div style="background:#fff; padding:4px 12px; border-radius:8px; border:1px solid #e2e8f0;">${topHtml}</div>
    `;
  }

  renderExpensesTab(d) {
    const el = document.getElementById('ownerTabExpenses');
    if (!el) return;

    const cats = ['Pasahod / Vale', 'Kuryente / Tubig', 'Supplies / Misc', 'Maintenance'];
    const catBtns = cats.map(c => {
      const active = this.expCategory === c;
      const bg = active ? '#0f172a' : '#f8fafc';
      const col = active ? '#fbbf24' : '#475569';
      const bdr = active ? '#0f172a' : '#cbd5e1';
      return `<button type="button" class="exp-cat-tap" data-cat="${c}" style="padding:7px 4px; font-size:10px; font-weight:bold; border-radius:6px; border:1.5px solid ${bdr}; background:${bg}; color:${col}; cursor:pointer;" onclick="posApp.ownerMgr.selectExpCat('${c}')">${c}</button>`;
    }).join('');

    const list = d.recentExpenses || [];
    const listHtml = list.length > 0
      ? list.map(ex => `
          <div class="ret-item">
            <div>
              <strong>${ex.desc}</strong> <span style="background:#f1f5f9; color:#475569; padding:1px 5px; border-radius:4px; font-size:10px;">${ex.category}</span><br>
              <small style="color:#64748b;">${ex.date} • Paid via <strong>${ex.source}</strong></small>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <strong style="color:#dc2626;">− ${formatPeso(ex.amount)}</strong>
              <button type="button" class="btn-void-item" style="padding:4px 7px; font-size:10px;" onclick="posApp.ownerMgr.deleteExpense(${ex.rowNum}, this)">🗑️</button>
            </div>
          </div>
        `).join('')
      : '<p style="font-size:12px; color:#94a3b8; text-align:center; padding:14px;">No expenses recorded this month.</p>';

    el.innerHTML = `
      <div style="background:#fff; padding:12px; border-radius:8px; border:1px solid #cbd5e1; margin-bottom:12px;">
        <strong style="font-size:13px; color:#0f172a; display:block; margin-bottom:8px;">💸 Record Store Expense</strong>

        <label style="font-size:10px; color:#475569; display:block; margin-bottom:4px;">1. Select Category:</label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">${catBtns}</div>

        <div style="display:grid; grid-template-columns:1fr 1.3fr; gap:8px; margin-bottom:8px;">
          <div>
            <label style="font-size:10px; color:#475569;">Amount (₱) *</label>
            <input type="number" id="expAmountInput" step="any" min="0" placeholder="0.00" style="font-size:13px; padding:7px;">
          </div>
          <div>
            <label style="font-size:10px; color:#475569;">Description / Notes</label>
            <input type="text" id="expDescInput" placeholder="e.g. Vale ni Carlo / Meralco" style="font-size:12px; padding:7px;">
          </div>
        </div>

        <label style="font-size:10px; color:#475569; display:block; margin-bottom:4px;">2. Payment Source:</label>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:10px;">
          <button type="button" class="exp-src-tap" data-src="Cash" style="padding:7px; font-size:11px; font-weight:bold; border-radius:6px; border:1.5px solid #0f172a; background:#0f172a; color:#fbbf24; cursor:pointer;" onclick="posApp.ownerMgr.selectExpSource('Cash')">💵 Cash Drawer</button>
          <button type="button" class="exp-src-tap" data-src="GCash / Bank" style="padding:7px; font-size:11px; font-weight:bold; border-radius:6px; border:1.5px solid #cbd5e1; background:#f8fafc; color:#475569; cursor:pointer;" onclick="posApp.ownerMgr.selectExpSource('GCash / Bank')">📱 GCash / Bank</button>
        </div>

        <button type="button" id="btnSaveExpense" class="btn-save" style="width:100%; padding:10px; font-size:13px;" onclick="posApp.ownerMgr.saveExpense()">💾 Save Expense</button>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <span style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase;">This Month's Expenses (${list.length})</span>
        <strong style="font-size:12px; color:#dc2626;">Total: ${formatPeso(d.monthExpenses || 0)}</strong>
      </div>
      <div style="background:#fff; padding:4px 12px; border-radius:8px; border:1px solid #e2e8f0;">${listHtml}</div>
    `;
  }

  selectExpCat(cat) {
    this.expCategory = cat;
    document.querySelectorAll('.exp-cat-tap').forEach(btn => {
      const active = btn.getAttribute('data-cat') === cat;
      btn.style.background = active ? '#0f172a' : '#f8fafc';
      btn.style.color = active ? '#fbbf24' : '#475569';
      btn.style.borderColor = active ? '#0f172a' : '#cbd5e1';
    });
  }

  selectExpSource(src) {
    this.expSource = src;
    document.querySelectorAll('.exp-src-tap').forEach(btn => {
      const active = btn.getAttribute('data-src') === src;
      btn.style.background = active ? '#0f172a' : '#f8fafc';
      btn.style.color = active ? '#fbbf24' : '#475569';
      btn.style.borderColor = active ? '#0f172a' : '#cbd5e1';
    });
  }

  async saveExpense() {
    const amount = parseFloat((document.getElementById('expAmountInput') || {}).value);
    const desc = ((document.getElementById('expDescInput') || {}).value || '').trim();
    if (isNaN(amount) || amount <= 0) {
      this.app.showStatus("⚠️ Enter valid expense amount.", "#fef3c7", "#92400e");
      return;
    }

    const btn = document.getElementById('btnSaveExpense');
    btn.disabled = true;
    btn.innerText = "Saving...";

    try {
      const msg = await callApi('saveStoreExpense', {
        clientId: this.app.clientId,
        ownerPin: this.activeOwnerPin,
        date: this.app.elDate.value,
        category: this.expCategory,
        desc: desc || this.expCategory,
        amount: amount,
        source: this.expSource
      });
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "💾 Save Expense";
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }

  async deleteExpense(rowNum, btnEl) {
    const ok = await uiDialog.confirm({
      icon: '🗑️',
      title: 'Delete Expense?',
      message: 'Remove this expense record and recalculate True Net Income?',
      okText: 'Yes, Delete',
      okColor: '#dc2626'
    });
    if (!ok) return;

    if (btnEl) btnEl.disabled = true;
    try {
      const msg = await callApi('deleteStoreExpense', {
        clientId: this.app.clientId,
        ownerPin: this.activeOwnerPin,
        rowNum: rowNum
      });
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      if (btnEl) btnEl.disabled = false;
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }

  

  openPayModal(custIdx, orIdx) {
    const c = this.customers[custIdx];
    if (!c) return;
    const isPayAll = orIdx === -1;
    const targetOr = isPayAll ? "ALL" : c.orList[orIdx].orNo;
    const payAmt = isPayAll ? c.totalBalance : c.orList[orIdx].orTotal;
    const isClearingAccount = isPayAll || c.orList.length === 1;

    this.pendingCustomer = { customerObj: c, targetOr, payAmt, isClearingAccount };
    document.getElementById('markPaidLabel').innerText = isPayAll
      ? `Mark ALL ORs for ${c.customer} (${formatPeso(payAmt)}) as PAID?`
      : `Mark OR ${targetOr} for ${c.customer} (${formatPeso(payAmt)}) as PAID?`;
    document.getElementById('markPaidModal').style.display = 'flex';
  }

  closeMarkPaidModal() {
    document.getElementById('markPaidModal').style.display = 'none';
    this.pendingCustomer = null;
  }

  async confirmMarkPaid() {
    if (!this.pendingCustomer) return;
    const { customerObj, targetOr, payAmt, isClearingAccount } = this.pendingCustomer;
    const btn = document.getElementById('confirmMarkPaidBtn');
    btn.disabled = true;
    btn.innerText = "Saving...";

    try {
      await callApi('processUtangPaymentFromGui', {
        clientId: this.app.clientId,
        ownerPin: this.activeOwnerPin,
        customerName: customerObj.customer,
        targetOrNo: targetOr
      });
      btn.disabled = false;
      btn.innerText = "Yes, Mark Paid";
      this.closeMarkPaidModal();
      if (isClearingAccount) {
        this.showClearanceSummary(customerObj, payAmt);
      }
      this.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "Yes, Mark Paid";
      this.closeMarkPaidModal();
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }

  showClearanceSummary(c, finalPaidAmount) {
    const todayStr = new Date().toLocaleDateString('en-CA');
    const allOrs = [...(c.paidTodayList || []), ...(c.orList || [])];
    const grandSettled = allOrs.reduce((sum, g) => sum + Number(g.orTotal || 0), 0);

    this.lastClearancePayload = {
      receiptNo: "UTANG-CLEARANCE",
      date: todayStr,
      paymentType: "UTANG SETTLED",
      remarks: c.customer,
      items: allOrs.map(g => ({
        orNo: g.orNo,
        orDate: g.date,
        subItems: g.items || [],
        qty: 1,
        price: Number(g.orTotal || 0)
      })),
      grandTotal: grandSettled
    };

    document.getElementById('utangSumMeta').innerHTML =
      `<strong>Customer:</strong> ${c.customer}<br>` +
      `<strong>Date Cleared:</strong> ${todayStr}<br>` +
      `<strong>Final Payment:</strong> ${formatPeso(finalPaidAmount)}`;

    const itemsSection =
      `<div style="font-weight:bold; font-size:10px; color:#475569; margin-bottom:4px;">ORs &amp; ITEMS SETTLED:</div>` +
      allOrs.map(g => `
        <div style="margin-bottom:6px;">
          <strong>OR: ${g.orNo}</strong> (${g.date}) — <strong>${formatPeso(g.orTotal)}</strong><br>
          ${g.items.map(it => `<div style="padding-left:8px;">• ${it}</div>`).join('')}
        </div>
      `).join('');

    document.getElementById('utangSumItems').innerHTML = itemsSection;
    document.getElementById('utangSumTotal').innerText = formatPeso(grandSettled);
    document.getElementById('utangSummaryModal').style.display = 'flex';
  }

  reprintClearance(pIdx) {
    const p = this.paidCustomers[pIdx];
    if (!p) return;
    const allOrs = p.orList || [];
    const grandSettled = Number(p.totalCleared || 0);

    this.lastClearancePayload = {
      receiptNo: "UTANG-CLEARANCE",
      date: p.paidDate || new Date().toLocaleDateString('en-CA'),
      paymentType: "UTANG SETTLED (REPRINT)",
      remarks: p.customer,
      items: allOrs.map(g => ({
        orNo: g.orNo,
        orDate: g.date,
        subItems: g.items || [],
        qty: 1,
        price: Number(g.orTotal || 0)
      })),
      grandTotal: grandSettled
    };

    document.getElementById('utangSumMeta').innerHTML =
      `<strong>Customer:</strong> ${p.customer}<br>` +
      `<strong>Date Cleared:</strong> ${p.paidDate || 'N/A'}<br>` +
      `<strong>Status:</strong> Settled (Reprint)`;

    const itemsSection =
      `<div style="font-weight:bold; font-size:10px; color:#475569; margin-bottom:4px;">ORs &amp; ITEMS SETTLED:</div>` +
      allOrs.map(g => `
        <div style="margin-bottom:6px;">
          <strong>OR: ${g.orNo}</strong> (${g.date}) — <strong>${formatPeso(g.orTotal)}</strong><br>
          ${(g.items || []).map(it => `<div style="padding-left:8px;">• ${it}</div>`).join('')}
        </div>
      `).join('');

    document.getElementById('utangSumItems').innerHTML = itemsSection;
    document.getElementById('utangSumTotal').innerText = formatPeso(grandSettled);
    document.getElementById('utangSummaryModal').style.display = 'flex';
  }

  printClearance() {
    if (this.lastClearancePayload && this.app.receipt) {
      this.app.receipt.printViaBridge(this.lastClearancePayload);
    }
  }

  reprintOrGroup(gIdx) {
    const grp = this.groupedRecentTx[gIdx];
    if (!grp || !this.app.receipt) return;

    const items = grp.items.map(it => {
      const unitPrice = it.qty > 0 ? (it.total / it.qty) : it.total;
      return {
        name: it.name,
        qty: it.qty,
        unit: it.unit,
        price: unitPrice
      };
    });

    const payload = {
      receiptNo: grp.orNo,
      date: grp.date,
      paymentType: `${grp.payment} (REPRINT)`,
      remarks: grp.remarks,
      items: items,
      grandTotal: grp.totalSales
    };

    this.app.receipt.modal.style.zIndex = '1020';
    this.app.receipt.open(payload);
  }

  closeStockFloatModal() {
    const modal = document.getElementById('ownerStockFloatModal');
    if (modal) modal.style.display = 'none';
  }

  getLowStockCount() {
    const isFuel = window.APP_CONFIG && window.APP_CONFIG.businessType === 'Fuel';
    if (isFuel) {
      return this.tankList.filter(t => {
        const cap = t.capacityLiters > 0 ? t.capacityLiters : Math.max(t.estRemaining, 4000);
        const pct = cap > 0 ? (t.estRemaining / cap) * 100 : 0;
        return t.estRemaining <= 0 || pct <= 20;
      }).length;
    } else {
      return this.products.filter(p => {
        const maxS = p.maxStock > 0 ? p.maxStock : Math.max(p.stock, 20);
        const pct = maxS > 0 ? (p.stock / maxS) * 100 : 0;
        return p.stock <= 0 || pct <= 20;
      }).length;
    }
  }

  updateLowStockBadges() {
    const lowCount = this.getLowStockCount();
    const sideBadge = document.getElementById('ownerProdLowBadge');
    if (sideBadge) {
      if (lowCount > 0) {
        sideBadge.style.display = 'inline-block';
        sideBadge.innerText = lowCount;
      } else {
        sideBadge.style.display = 'none';
      }
    }
  }

  renderProductsTab() {
    const container = document.getElementById('ownerTabProducts');
    if (!container) return;

    const lowCount = this.getLowStockCount();
    const stockBadge = lowCount > 0
      ? ` <span style="background:#ef4444; color:#fff; font-size:10px; padding:1px 5px; border-radius:99px;">${lowCount}</span>`
      : '';

    const subNavHtml = `
      <div style="display:grid; grid-template-columns:1fr 1.15fr 1fr; gap:6px; background:#e2e8f0; padding:4px; border-radius:8px; margin-bottom:12px;">
        <button type="button" class="prod-sub-btn" data-sub="stocks" style="padding:7px 4px; font-size:11px; font-weight:bold; border:none; border-radius:6px; cursor:pointer;" onclick="posApp.ownerMgr.switchProductSubTab('stocks')">🛢️ Stocks${stockBadge}</button>
        <button type="button" class="prod-sub-btn" data-sub="add" style="padding:7px 4px; font-size:11px; font-weight:bold; border:none; border-radius:6px; cursor:pointer;" onclick="posApp.ownerMgr.switchProductSubTab('add')">➕ Add New Product</button>
        <button type="button" class="prod-sub-btn" data-sub="list" style="padding:7px 4px; font-size:11px; font-weight:bold; border:none; border-radius:6px; cursor:pointer;" onclick="posApp.ownerMgr.switchProductSubTab('list')">📋 Product List</button>
      </div>
      <div id="prodSubStocks"></div>
      <div id="prodSubAdd" style="display:none;"></div>
      <div id="prodSubList" style="display:none;"></div>
    `;

    container.innerHTML = subNavHtml;
    this.renderStocksSubTab();
    this.renderAddProductSubTab();
    this.renderListSubTab();
    this.switchProductSubTab(this.prodSubTab || 'stocks');
  }

    switchProductSubTab(subName) {
    this.prodSubTab = subName;
    document.querySelectorAll('.prod-sub-btn').forEach(btn => {
      const active = btn.getAttribute('data-sub') === subName;
      btn.style.background = active ? '#0f172a' : 'transparent';
      btn.style.color = active ? '#ffffff' : '#475569';
    });

    const sEl = document.getElementById('prodSubStocks');
    const aEl = document.getElementById('prodSubAdd');
    const lEl = document.getElementById('prodSubList');
    if (sEl) sEl.style.display = subName === 'stocks' ? 'block' : 'none';
    if (aEl) aEl.style.display = subName === 'add' ? 'block' : 'none';
    if (lEl) lEl.style.display = subName === 'list' ? 'block' : 'none';
  }

  renderStocksSubTab() {
    const el = document.getElementById('prodSubStocks');
    if (!el) return;

    const isFuel = window.APP_CONFIG && window.APP_CONFIG.businessType === 'Fuel';
    if (isFuel) {
      this.renderFuelTanksView(el);
    } else {
      this.renderRetailStocksView(el);
    }
  }

  getFuelTankTheme(gradeName, idx) {
    const g = String(gradeName || '').toLowerCase();
    if (g.includes('unlead') || g.includes('reg')) {
      return { fill: '#10b981', border: '#059669', bg: '#ecfdf5', text: '#065f46' };
    }
    if (g.includes('prem')) {
      return { fill: '#ef4444', border: '#dc2626', bg: '#fef2f2', text: '#991b1b' };
    }
    if (g.includes('diesel')) {
      return { fill: '#f59e0b', border: '#d97706', bg: '#fffbeb', text: '#92400e' };
    }
    const extras = [
      { fill: '#3b82f6', border: '#2563eb', bg: '#eff6ff', text: '#1e40af' },
      { fill: '#8b5cf6', border: '#7c3aed', bg: '#f5f3ff', text: '#5b21b6' }
    ];
    return extras[idx % extras.length];
  }
  buildInventoryValuationHtml(isFuel) {
    let totalCostVal = 0;
    let totalRetailVal = 0;

    if (isFuel) {
      this.tankList.forEach(t => {
        const remL = Math.max(0, Number(t.estRemaining || 0));
        const prod = this.products.find(p => p.name.toLowerCase() === t.grade.toLowerCase());
        const cost = prod ? Number(prod.cost || 0) : 0;
        const price = prod ? Number(prod.price || 0) : 0;
        totalCostVal += remL * cost;
        totalRetailVal += remL * price;
      });
    } else {
      this.products.forEach(p => {
        const stk = Math.max(0, Number(p.stock || 0));
        totalCostVal += stk * Number(p.cost || 0);
        totalRetailVal += stk * Number(p.price || 0);
      });
    }

    const estProfit = totalRetailVal - totalCostVal;

    return `
      <div style="background:linear-gradient(135deg, #0f172a 0%, #1e293b 100%); color:#fff; border-radius:10px; padding:10px 12px; margin-bottom:10px; display:grid; grid-template-columns:1fr 1fr; gap:8px;">
        <div>
          <div style="font-size:10px; color:#94a3b8; text-transform:uppercase;">💰 Stock Value (At Cost)</div>
          <strong style="font-size:14px; color:#fbbf24;">${formatPeso(totalCostVal)}</strong>
        </div>
        <div style="text-align:right;">
          <div style="font-size:10px; color:#94a3b8; text-transform:uppercase;">🏷️ Est. Retail Value</div>
          <strong style="font-size:14px; color:#34d399;">${formatPeso(totalRetailVal)}</strong>
          <div style="font-size:10px; color:#cbd5e1;">Est. Margin: +${formatPeso(estProfit)}</div>
        </div>
      </div>
    `;
  }

  async openDeliveryHistoryModal() {
    const modal = document.getElementById('ownerStockFloatModal');
    const titleEl = document.getElementById('floatStockModalTitle');
    const bodyEl = document.getElementById('floatStockModalBody');
    if (!modal || !bodyEl) return;

    if (titleEl) titleEl.innerText = '📜 Recent Delivery Logs';
    bodyEl.innerHTML = '<p style="text-align:center; font-size:12px; color:#64748b; padding:16px;">Loading delivery history...</p>';
    modal.style.display = 'flex';

    try {
      const logs = await callApi('getDeliveryLogs', {
        clientId: this.app.clientId,
        securityPin: this.activeOwnerPin
      });

      if (!logs || logs.length === 0) {
        bodyEl.innerHTML = '<p style="text-align:center; font-size:12px; color:#94a3b8; padding:16px;">No deliveries recorded yet.</p>';
        return;
      }

      bodyEl.innerHTML = `
        <div style="max-height:320px; overflow-y:auto;">
          ${logs.map(l => `
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:8px 10px; margin-bottom:6px; font-size:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong style="color:#0f172a;">${l.item} (+${l.qty.toLocaleString()})</strong>
                <strong style="color:#059669;">${formatPeso(l.totalCost)}</strong>
              </div>
              <div style="font-size:11px; color:#475569; margin-top:2px;">
                🏢 ${l.supplier} • <span style="color:#0284c7;">${l.orNo}</span> • ${l.date}
              </div>
              <div style="font-size:10px; color:#64748b; margin-top:2px;">
                Supplier: ${formatPeso(l.supCost)} ${l.freightUnit > 0 ? `+ Freight: ${formatPeso(l.freightUnit)}` : ''} → <strong>Base Cost: ${formatPeso(l.finalCost)}</strong>
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } catch (err) {
      bodyEl.innerHTML = `<p style="color:#dc2626; font-size:12px; text-align:center; padding:12px;">${err.message}</p>`;
    }
  }
  renderFuelTanksView(el) {
    const valBanner = this.buildInventoryValuationHtml(true);

    const tanksHtml = this.tankList.map((t, idx) => {
      const theme = this.getFuelTankTheme(t.grade, idx);
      const cap = t.capacityLiters > 0 ? t.capacityLiters : Math.max(t.estRemaining, 4000);
      const pct = Math.min(100, Math.max(0, Math.round((t.estRemaining / cap) * 100)));
      const lowTag = pct <= 20 ? `<span style="background:#ef4444; color:#fff; font-size:9px; padding:1px 5px; border-radius:4px; margin-bottom:3px;">LOW</span>` : '';

      return `
        <button type="button" class="fuel-tank-card" data-grade="${t.grade}" style="background:${theme.bg}; border:2px solid ${theme.border}; border-radius:12px; padding:12px 6px; text-align:center; display:flex; flex-direction:column; align-items:center; cursor:pointer; transition:transform 0.15s;" onclick="posApp.ownerMgr.selectTankToRefill('${t.grade}')">
          ${lowTag}
          <strong style="font-size:12px; color:${theme.text}; margin-bottom:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%;">${t.grade}</strong>
          <div style="width:46px; height:84px; border:2.5px solid ${theme.border}; border-radius:10px; background:#ffffff; position:relative; overflow:hidden; margin-bottom:6px;">
            <div style="position:absolute; bottom:0; left:0; right:0; height:${pct}%; background:${theme.fill}; transition:height 0.4s;"></div>
            <span style="position:relative; z-index:2; font-size:11px; font-weight:bold; color:#0f172a; line-height:80px; text-shadow:0 0 3px #fff;">${pct}%</span>
          </div>
          <strong style="font-size:12px; color:#0f172a;">${t.estRemaining.toLocaleString()} L</strong>
          <small style="font-size:10px; color:#64748b;">of ${cap.toLocaleString()} L</small>
        </button>
      `;
    }).join('');

    el.innerHTML = `
      ${valBanner}
      <div style="display:grid; grid-template-columns:1.4fr 1fr; gap:6px; margin-bottom:8px;">
        <button type="button" class="btn-save" style="padding:9px 6px; font-size:11px; background:#0f172a; color:#fbbf24; border:1.5px solid #f59e0b;" onclick="posApp.ownerMgr.openBatchTankerModal()">🚚 Record Delivery</button>
        <button type="button" class="btn-add" style="padding:9px 6px; font-size:11px; font-weight:bold;" onclick="posApp.ownerMgr.openBatchPumpPriceModal()">🏷️ Pump Prices</button>
      </div>
      <div style="margin-bottom:10px;">
        <button type="button" class="btn-close" style="width:100%; padding:7px; font-size:11px;" onclick="posApp.ownerMgr.openDeliveryHistoryModal()">📜 View Delivery History</button>
      </div>
      <div style="font-size:11px; color:#64748b; margin-bottom:8px; text-align:center;">Tap an individual tank below for dipstick audit / capacity:</div>
      <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px;">
        ${tanksHtml}
      </div>
    `;
  }

  openBatchPumpPriceModal() {
    const modal = document.getElementById('ownerStockFloatModal');
    const titleEl = document.getElementById('floatStockModalTitle');
    const bodyEl = document.getElementById('floatStockModalBody');
    if (!modal || !bodyEl) return;

    const fuelProds = this.products.filter(p => {
      const u = String(p.unit || '').trim().toLowerCase();
      const c = String(p.category || '').trim().toLowerCase();
      return u === 'liter' || u === 'liters' || u === 'l' || c.includes('fuel') || c.includes('gas');
    });

    if (titleEl) titleEl.innerText = '🏷️ Update Pump Selling Prices';
    if (fuelProds.length === 0) {
      bodyEl.innerHTML = '<p style="font-size:12px; color:#dc2626;">No fuel products found.</p>';
      modal.style.display = 'flex';
      return;
    }

    this.fuelPriceList = fuelProds;
    const rowsHtml = fuelProds.map((fp, idx) => `
      <div style="display:grid; grid-template-columns:1.1fr 0.9fr 1fr 0.8fr; gap:6px; align-items:center; padding:7px 8px; border-top:1px solid #e2e8f0;">
        <div>
          <strong style="font-size:12px; color:#0f172a; display:block;">${fp.name}</strong>
          <small style="font-size:10px; color:#64748b;">Cost: ${formatPeso(fp.cost)}</small>
        </div>
        <span style="font-size:12px; color:#475569;">${formatPeso(fp.price)}</span>
        <input type="number" id="fpNewPrice_${idx}" value="${fp.price}" step="any" min="0" style="font-size:12px; padding:6px;" oninput="posApp.ownerMgr.calcPumpPricePreview()">
        <span id="fpMargin_${idx}" style="text-align:right; font-size:11px; font-weight:bold; color:#059669;">+${formatPeso(fp.price - fp.cost)}</span>
      </div>
    `).join('');

    bodyEl.innerHTML = `
      <div style="font-size:11px; color:#64748b; margin-bottom:8px;">Quickly update Tuesday price hikes or rollbacks across all nozzles:</div>
      <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; overflow:hidden; margin-bottom:12px;">
        <div style="display:grid; grid-template-columns:1.1fr 0.9fr 1fr 0.8fr; background:#e2e8f0; padding:6px 8px; font-size:10px; font-weight:bold; color:#334155;">
          <span>VARIANT</span>
          <span>OLD ₱/L</span>
          <span>NEW ₱/L</span>
          <span style="text-align:right;">PROFIT</span>
        </div>
        ${rowsHtml}
      </div>
      <button type="button" id="btnSaveBatchFuelPrices" class="btn-save" style="width:100%; padding:11px; font-size:13px;" onclick="posApp.ownerMgr.submitBatchPumpPrices()">💾 Save All Pump Prices</button>
    `;

    modal.style.display = 'flex';
    this.calcPumpPricePreview();
  }

  calcPumpPricePreview() {
    (this.fuelPriceList || []).forEach((fp, idx) => {
      const inp = document.getElementById(`fpNewPrice_${idx}`);
      const mEl = document.getElementById(`fpMargin_${idx}`);
      if (!inp || !mEl) return;
      const newP = parseFloat(inp.value) || 0;
      const diff = Math.round((newP - fp.cost) * 100) / 100;
      mEl.innerText = (diff >= 0 ? '+' : '') + formatPeso(diff);
      mEl.style.color = diff >= 0 ? '#059669' : '#dc2626';
    });
  }

  async submitBatchPumpPrices() {
    const updates = [];
    (this.fuelPriceList || []).forEach((fp, idx) => {
      const inp = document.getElementById(`fpNewPrice_${idx}`);
      const newP = parseFloat(inp ? inp.value : 0);
      if (!isNaN(newP) && newP > 0) {
        updates.push({ name: fp.name, newPrice: newP });
      }
    });

    if (updates.length === 0) return;
    const btn = document.getElementById('btnSaveBatchFuelPrices');
    btn.disabled = true;
    btn.innerText = "Updating Prices...";

    try {
      const msg = await callApi('batchUpdateFuelPrices', {
        clientId: this.app.clientId,
        securityPin: this.activeOwnerPin,
        updates
      });
      this.closeStockFloatModal();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "💾 Save All Pump Prices";
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }



  openBatchTankerModal() {
    const modal = document.getElementById('ownerStockFloatModal');
    const titleEl = document.getElementById('floatStockModalTitle');
    const bodyEl = document.getElementById('floatStockModalBody');
    if (!modal || !bodyEl) return;

    if (titleEl) titleEl.innerText = '🚚 Record Tanker Delivery';

    const rowsHtml = this.tankList.map((t, idx) => {
      const prod = this.products.find(p => p.name.toLowerCase() === t.grade.toLowerCase());
      const currCost = prod && prod.cost > 0 ? prod.cost : '';

      return `
        <div style="display:grid; grid-template-columns:1.1fr 1fr 1fr; gap:6px; align-items:center; padding:6px 8px; border-top:1px solid #e2e8f0;">
          <div>
            <strong style="font-size:12px; color:#0f172a; display:block;">${t.grade}</strong>
            <small style="font-size:10px; color:#64748b;">Rem: ${t.estRemaining.toLocaleString()} L</small>
          </div>
          <input type="number" id="btLiters_${idx}" step="any" min="0" placeholder="0 L" style="font-size:12px; padding:6px;" oninput="posApp.ownerMgr.calcBatchTankerPreview()">
          <input type="number" id="btCost_${idx}" value="${currCost}" step="any" min="0" placeholder="₱/L" style="font-size:12px; padding:6px;" oninput="posApp.ownerMgr.calcBatchTankerPreview()">
        </div>
      `;
    }).join('');

    bodyEl.innerHTML = `
      <div style="display:grid; grid-template-columns:1.2fr 1fr; gap:6px; margin-bottom:8px;">
        <div>
          <label style="font-size:10px; color:#475569;">Supplier Name (Optional)</label>
          <input type="text" id="btSupplierInput" placeholder="e.g. Petron / Phoenix" style="font-size:12px; padding:6px;">
        </div>
        <div>
          <label style="font-size:10px; color:#475569;">OR / DR # (Optional)</label>
          <input type="text" id="btOrInput" placeholder="e.g. DR-1042" style="font-size:12px; padding:6px;">
        </div>
      </div>

      <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; overflow:hidden; margin-bottom:8px;">
        <div style="display:grid; grid-template-columns:1.1fr 1fr 1fr; background:#e2e8f0; padding:6px 8px; font-size:10px; font-weight:bold; color:#334155;">
          <span>TANK</span>
          <span>INCOMING (L)</span>
          <span>SUPPLIER ₱/L</span>
        </div>
        ${rowsHtml}
      </div>

      <div style="margin-bottom:8px;">
        <label style="font-size:11px; color:#475569; font-weight:bold;">🚛 Total Hauling / Delivery Fee (₱) — Optional</label>
        <input type="number" id="btFreightTotal" step="any" min="0" placeholder="e.g. 2000 (auto-divided by total liters)" style="font-size:12px; padding:6px; margin-top:2px;" oninput="posApp.ownerMgr.calcBatchTankerPreview()">
      </div>

      <div id="batchTankerPreview" style="display:none; background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:8px 10px; margin-bottom:10px; font-size:11px; color:#166534;"></div>

      <button type="button" id="btnSubmitBatchTanker" class="btn-save" style="width:100%; padding:10px; font-size:13px;" disabled onclick="posApp.ownerMgr.submitBatchTankerDelivery()">⛽ Save Tanker Delivery</button>
    `;

    modal.style.display = 'flex';
    this.calcBatchTankerPreview();
  }

  calcBatchTankerPreview() {
    const prevBox = document.getElementById('batchTankerPreview');
    const saveBtn = document.getElementById('btnSubmitBatchTanker');
    const totalFreight = parseFloat((document.getElementById('btFreightTotal') || {}).value) || 0;
    if (!prevBox || !saveBtn) return;

    let totalIncomingL = 0;
    const activeEntries = [];

    this.tankList.forEach((t, idx) => {
      const addL = parseFloat((document.getElementById(`btLiters_${idx}`) || {}).value) || 0;
      const supCost = parseFloat((document.getElementById(`btCost_${idx}`) || {}).value) || 0;
      if (addL > 0) {
        totalIncomingL += addL;
        activeEntries.push({ tank: t, addL, supCost });
      }
    });

    if (totalIncomingL <= 0) {
      prevBox.style.display = 'none';
      saveBtn.disabled = true;
      this.pendingBatchDeliveries = [];
      return;
    }

    const freightPerL = totalFreight > 0 ? Math.round((totalFreight / totalIncomingL) * 1000) / 1000 : 0;
    const computedList = [];

    const linesHtml = activeEntries.map(item => {
      const prod = this.products.find(p => p.name.toLowerCase() === item.tank.grade.toLowerCase());
      const oldCost = prod ? Number(prod.cost || 0) : 0;
      const sellPrice = prod ? Number(prod.price || 0) : 0;
      const currRem = Math.max(0, Number(item.tank.estRemaining || 0));
      const unitSupCost = item.supCost > 0 ? item.supCost : oldCost;

      let blended = unitSupCost;
      if (currRem > 0 && oldCost > 0 && unitSupCost > 0) {
        blended = ((currRem * oldCost) + (item.addL * unitSupCost)) / (currRem + item.addL);
      }
      const finalBaseCost = Math.round((blended + freightPerL) * 100) / 100;
      const profitPerL = Math.round((sellPrice - finalBaseCost) * 100) / 100;
      const pColor = profitPerL >= 0 ? '#059669' : '#dc2626';

      computedList.push({
        name: item.tank.grade,
        qty: item.addL,
        supCost: unitSupCost,
        freightPerUnit: Math.round(freightPerL * 100) / 100,
        finalBaseCost: finalBaseCost
      });

      return `
        <div style="padding:3px 0; border-top:1px dashed #bbf7d0;">
          <strong>${item.tank.grade} (+${item.addL.toLocaleString()} L):</strong>
          New Cost <strong>${formatPeso(finalBaseCost)}/L</strong> • Profit <strong style="color:${pColor};">${formatPeso(profitPerL)}/L</strong>
        </div>
      `;
    }).join('');

    this.pendingBatchDeliveries = computedList;
    saveBtn.disabled = false;
    prevBox.style.display = 'block';
    prevBox.innerHTML = `
      <div style="margin-bottom:4px;">
        Total Delivery: <strong>${totalIncomingL.toLocaleString()} L</strong>
        ${freightPerL > 0 ? ` • Freight: <strong>+${formatPeso(freightPerL)} / L</strong>` : ''}
      </div>
      ${linesHtml}
    `;
  }

  async submitBatchTankerDelivery() {
    if (!this.pendingBatchDeliveries || this.pendingBatchDeliveries.length === 0) return;

    const supplier = (document.getElementById('btSupplierInput') || {}).value || '';
    const orNumber = (document.getElementById('btOrInput') || {}).value || '';
    const btn = document.getElementById('btnSubmitBatchTanker');
    btn.disabled = true;
    btn.innerText = "Saving Delivery...";

    try {
      const msg = await callApi('saveBatchDelivery', {
        clientId: this.app.clientId,
        securityPin: this.activeOwnerPin,
        isFuel: true,
        supplier,
        orNumber,
        deliveries: this.pendingBatchDeliveries
      });
      this.closeStockFloatModal();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "⛽ Save Tanker Delivery";
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }



  selectTankToRefill(grade) {
    const modal = document.getElementById('ownerStockFloatModal');
    const titleEl = document.getElementById('floatStockModalTitle');
    const bodyEl = document.getElementById('floatStockModalBody');
    if (!modal || !bodyEl) return;

    const tank = this.tankList.find(t => t.grade.toLowerCase() === grade.toLowerCase());
    const currRem = tank ? tank.estRemaining : 0;
    const currCap = tank && tank.capacityLiters > 0 ? tank.capacityLiters : 4000;

    if (titleEl) titleEl.innerText = `⚙️ Tank Audit & Capacity: ${grade}`;
    bodyEl.innerHTML = `
      <input type="hidden" id="ownerTankGrade" value="${grade}">
      <input type="hidden" id="ownerTankMode" value="set">
      <input type="hidden" id="ownerTankComputedCost" value="0">

      <div style="font-size:11px; color:#64748b; margin-bottom:10px;">
        Use this to set max tank capacity or adjust exact liters after physical dipstick reading. (For deliveries, use <strong>Record Tanker Delivery</strong>).
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:12px;">
        <div>
          <label style="font-size:11px; color:#475569;">Exact Current Liters *</label>
          <input type="number" id="ownerTankLiters" value="${currRem}" step="any" min="0" style="font-size:13px; padding:7px;">
        </div>
        <div>
          <label style="font-size:11px; color:#475569;">Max Tank Capacity (L)</label>
          <input type="number" id="ownerTankCap" value="${currCap}" step="any" min="0" style="font-size:13px; padding:7px;">
        </div>
      </div>

      <button type="button" id="btnOwnerSaveTank" class="btn-save" style="width:100%; padding:11px; font-size:13px;" onclick="posApp.ownerMgr.saveOwnerTankDelivery()">💾 Save Tank Audit</button>
    `;

    modal.style.display = 'flex';
  }


  setTankActionTap(mode) {
    document.getElementById('ownerTankMode').value = mode;
    document.querySelectorAll('.tank-action-tap').forEach(btn => {
      const active = btn.getAttribute('data-mode') === mode;
      btn.style.background = active ? '#0f172a' : '#f8fafc';
      btn.style.color = active ? '#fbbf24' : '#475569';
      btn.style.borderColor = active ? '#0f172a' : '#cbd5e1';
    });
    const lbl = document.getElementById('ownerTankVolLabel');
    const capRow = document.getElementById('ownerTankCapRow');
    if (lbl) lbl.innerText = mode === 'set' ? 'Exact Current Liters *' : 'Liters to Refill *';
    if (capRow) capRow.style.display = mode === 'set' ? 'block' : 'none';
    this.calcFuelRefillPreview();
  }

  calcFuelRefillPreview() {
    const grade = (document.getElementById('ownerTankGrade') || {}).value || '';
    const mode = (document.getElementById('ownerTankMode') || {}).value || 'add';
    const qty = parseFloat((document.getElementById('ownerTankLiters') || {}).value) || 0;
    const supCost = parseFloat((document.getElementById('ownerTankCost') || {}).value) || 0;
    const prevBox = document.getElementById('fuelCostProfitPreview');
    const compHidden = document.getElementById('ownerTankComputedCost');
    if (!prevBox || !compHidden) return;

    const prod = this.products.find(p => p.name.toLowerCase() === grade.toLowerCase());
    const tank = this.tankList.find(t => t.grade.toLowerCase() === grade.toLowerCase());
    const sellPrice = prod ? Number(prod.price || 0) : 0;
    const oldCost = prod ? Number(prod.cost || 0) : 0;
    const heelStock = tank ? Math.max(0, Number(tank.estRemaining || 0)) : 0;

    if (supCost <= 0 && oldCost <= 0) {
      prevBox.style.display = 'none';
      compHidden.value = 0;
      return;
    }

    let finalBaseCost = supCost > 0 ? supCost : oldCost;
    let heelNote = '';
    if (mode === 'add' && qty > 0 && supCost > 0 && heelStock > 0 && oldCost > 0) {
      finalBaseCost = ((heelStock * oldCost) + (qty * supCost)) / (heelStock + qty);
      heelNote = `<div style="font-size:10px; color:#475569; margin-bottom:3px;">Heel: ${heelStock.toLocaleString()} L @ ${formatPeso(oldCost)} + Refill: ${qty.toLocaleString()} L @ ${formatPeso(supCost)}</div>`;
    }
    finalBaseCost = Math.round(finalBaseCost * 100) / 100;
    compHidden.value = finalBaseCost;

    const profitPerL = Math.round((sellPrice - finalBaseCost) * 100) / 100;
    const pColor = profitPerL >= 0 ? '#059669' : '#dc2626';

    prevBox.style.display = 'block';
    prevBox.innerHTML = `
      ${heelNote}
      <div>New Blended Base Cost: <strong>${formatPeso(finalBaseCost)} / L</strong> (Sell: ${formatPeso(sellPrice)}/L)</div>
      <div style="margin-top:2px;">Projected Profit: <strong style="color:${pColor}; font-size:12px;">${formatPeso(profitPerL)} / L</strong></div>
    `;
  }

  async saveOwnerTankDelivery() {
    const grade = document.getElementById('ownerTankGrade').value;
    const mode = document.getElementById('ownerTankMode').value;
    const liters = parseFloat(document.getElementById('ownerTankLiters').value);
    const capacity = parseFloat((document.getElementById('ownerTankCap') || {}).value) || 0;
    const newCost = parseFloat(document.getElementById('ownerTankComputedCost').value) || 0;

    if (!grade || isNaN(liters) || liters < 0) {
      this.app.showStatus("⚠️ Enter valid liters.", "#fef3c7", "#92400e");
      return;
    }

    const btn = document.getElementById('btnOwnerSaveTank');
    btn.disabled = true;
    btn.innerText = "Updating Tank...";

    try {
      const msg = await callApi('updateTankStock', {
        clientId: this.app.clientId,
        securityPin: this.activeOwnerPin,
        grade, mode, liters, capacity, newCost
      });
      this.closeStockFloatModal();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "⛽ Save Tank Update";
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }

  onTankModeChange() {
    const mode = (document.getElementById('ownerTankMode') || {}).value;
    const lbl = document.getElementById('ownerTankVolLabel');
    if (lbl) lbl.innerText = mode === 'set' ? 'Exact Current Liters *' : 'Liters to Refill *';
  }

    // ==========================================================================
  // RETAIL STOCKS VIEW (FLOATING MODAL + WEIGHTED AVG COST & PROFIT PREVIEW)
  // ==========================================================================
  promptRetailRestock(idx) {
    const p = this.products[idx];
    const modal = document.getElementById('ownerStockFloatModal');
    const titleEl = document.getElementById('floatStockModalTitle');
    const bodyEl = document.getElementById('floatStockModalBody');
    if (!p || !modal || !bodyEl) return;

    if (titleEl) titleEl.innerText = `⚙️ Stock Audit: ${p.name}`;
    bodyEl.innerHTML = `
      <input type="hidden" id="retailRestockIdx" value="${idx}">
      <input type="hidden" id="retailRestockMode" value="set">
      <input type="hidden" id="retailComputedCost" value="0">
      <input type="hidden" id="retailRestockCost" value="0">
      <input type="hidden" id="retailRestockPrice" value="0">

      <div style="font-size:11px; color:#64748b; margin-bottom:10px;">
        Set the exact physical stock count on hand. (For new deliveries, use <strong>Record Supplier Delivery</strong>).
      </div>

      <div style="margin-bottom:12px;">
        <label style="font-size:11px; color:#475569;">Exact Physical Count (${p.unit}) *</label>
        <input type="number" id="retailRestockQty" value="${p.stock}" step="any" min="0" style="font-size:14px; padding:8px;">
      </div>

      <button type="button" id="btnRetailSaveStock" class="btn-save" style="width:100%; padding:11px; font-size:13px;" onclick="posApp.ownerMgr.saveRetailRestock()">💾 Save Physical Count</button>
    `;

    modal.style.display = 'flex';
    setTimeout(() => {
      const inp = document.getElementById('retailRestockQty');
      if (inp) { inp.focus(); inp.select(); }
    }, 50);
  }

    renderRetailStocksView(el) {
    if (this.products.length === 0) {
      el.innerHTML = '<p style="font-size:12px; color:#94a3b8; text-align:center; padding:16px; background:#fff; border-radius:8px; border:1px solid #e2e8f0;">No products found. Go to Add New Product tab first.</p>';
      return;
    }

    const valBanner = this.buildInventoryValuationHtml(false);

    const sorted = [...this.products].sort((a, b) => {
      const pctA = a.maxStock > 0 ? (a.stock / a.maxStock) : 0;
      const pctB = b.maxStock > 0 ? (b.stock / b.maxStock) : 0;
      if (pctA !== pctB) return pctA - pctB;
      return a.stock - b.stock;
    });

    const cardsHtml = sorted.map(p => {
      const origIdx = this.products.indexOf(p);
      const maxS = p.maxStock > 0 ? p.maxStock : Math.max(p.stock, 20);
      const pct = Math.min(100, Math.max(0, Math.round((p.stock / maxS) * 100)));

      let barColor = '#10b981';
      let badgeBg = '#d1fae5';
      let badgeTxt = '#065f46';
      let statusLbl = 'In Stock';

      if (p.stock <= 0 || pct <= 20) {
        barColor = '#ef4444';
        badgeBg = '#fee2e2';
        badgeTxt = '#991b1b';
        statusLbl = p.stock <= 0 ? 'Out of Stock' : 'Low Stock!';
      } else if (pct <= 50) {
        barColor = '#f59e0b';
        badgeBg = '#fef3c7';
        badgeTxt = '#92400e';
        statusLbl = 'Running Low';
      }

      return `
        <div style="background:#fff; border:1px solid #e2e8f0; border-radius:8px; padding:10px 12px; margin-bottom:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
            <div>
              <strong style="font-size:13px; color:#0f172a;">${p.name}</strong>
              <span style="background:${badgeBg}; color:${badgeTxt}; padding:2px 6px; border-radius:4px; font-size:10px; font-weight:bold; margin-left:4px;">${statusLbl}</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
              <strong style="font-size:13px; color:${barColor};">${p.stock} ${p.unit}</strong>
              <button type="button" class="btn-add" style="padding:4px 8px; font-size:11px;" onclick="posApp.ownerMgr.promptRetailRestock(${origIdx})">⚙️ Audit</button>
            </div>
          </div>
          <div style="width:100%; height:8px; background:#e2e8f0; border-radius:99px; overflow:hidden;">
            <div style="width:${pct}%; height:100%; background:${barColor}; border-radius:99px; transition:width 0.3s;"></div>
          </div>
        </div>
      `;
    }).join('');

    el.innerHTML = `
      ${valBanner}
      <div style="display:grid; grid-template-columns:1.5fr 1fr; gap:6px; margin-bottom:10px;">
        <button type="button" class="btn-save" style="padding:10px 6px; font-size:11px; background:#0f172a; color:#fbbf24; border:1.5px solid #f59e0b;" onclick="posApp.ownerMgr.openBatchRetailModal()">🚚 Record Delivery</button>
        <button type="button" class="btn-close" style="padding:10px 6px; font-size:11px;" onclick="posApp.ownerMgr.openDeliveryHistoryModal()">📜 History</button>
      </div>
      <div style="font-size:11px; color:#64748b; margin-bottom:8px;">Sorted automatically: Low stock items appear at the top.</div>
      ${cardsHtml}
    `;
  }


  openBatchRetailModal() {
    const modal = document.getElementById('ownerStockFloatModal');
    const titleEl = document.getElementById('floatStockModalTitle');
    const bodyEl = document.getElementById('floatStockModalBody');
    if (!modal || !bodyEl) return;

    this.retailDelivCart = [];
    this.retailFreightMode = 'value';

    if (titleEl) titleEl.innerText = '🚚 Record Supplier Delivery';
    const escAttr = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const datalistOpts = this.products.map(p => `<option value="${escAttr(p.name)}">`).join('');

    bodyEl.innerHTML = `
      <div style="display:grid; grid-template-columns:1.2fr 1fr; gap:6px; margin-bottom:8px;">
        <div>
          <label style="font-size:10px; color:#475569;">Supplier Name (Optional)</label>
          <input type="text" id="brSupplierInput" placeholder="e.g. Holcim / ABC Trading" style="font-size:12px; padding:6px;">
        </div>
        <div>
          <label style="font-size:10px; color:#475569;">OR / DR # (Optional)</label>
          <input type="text" id="brOrInput" placeholder="e.g. OR-8821" style="font-size:12px; padding:6px;">
        </div>
      </div>

      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:8px; margin-bottom:8px;">
        <div style="margin-bottom:6px;">
          <label style="font-size:10px; color:#475569;">Select Product *</label>
          <input type="text" id="brSearchItem" list="brProdDatalist" placeholder="🔍 Search product name..." style="font-size:12px; padding:6px; background:#fff; margin-top:2px;" oninput="posApp.ownerMgr.onBatchRetailItemSelect()">
          <datalist id="brProdDatalist">${datalistOpts}</datalist>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr auto; gap:6px; align-items:end;">
          <div>
            <label style="font-size:10px; color:#475569;">Incoming Qty *</label>
            <input type="number" id="brAddQty" step="any" min="0" placeholder="e.g. 50" style="font-size:12px; padding:6px; background:#fff; margin-top:2px;">
          </div>
          <div>
            <label style="font-size:10px; color:#475569;">Supplier Cost (₱)</label>
            <input type="number" id="brAddCost" step="any" min="0" placeholder="₱ / unit" style="font-size:12px; padding:6px; background:#fff; margin-top:2px;">
          </div>
          <button type="button" class="btn-add-inline" style="padding:7px 10px; font-size:12px;" onclick="posApp.ownerMgr.addBatchRetailItem()">+ Add</button>
        </div>
      </div>

      <div id="brCartList" style="max-height:130px; overflow-y:auto; margin-bottom:8px;"></div>

      <div style="display:grid; grid-template-columns:1.1fr 1fr; gap:6px; align-items:end; margin-bottom:4px;">
        <div>
          <label style="font-size:10px; color:#475569; font-weight:bold;">🚛 Delivery Fee (₱)</label>
          <input type="number" id="brFreightTotal" step="any" min="0" placeholder="e.g. 1000" style="font-size:12px; padding:6px; margin-top:2px;" oninput="posApp.ownerMgr.calcBatchRetailPreview()">
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:4px;">
          <button type="button" class="br-split-tap" data-split="value" style="padding:7px 2px; font-size:10px; font-weight:bold; border-radius:6px; border:1.5px solid #0f172a; background:#0f172a; color:#fbbf24; cursor:pointer;" onclick="posApp.ownerMgr.setBatchRetailSplit('value')">By Value</button>
          <button type="button" class="br-split-tap" data-split="qty" style="padding:7px 2px; font-size:10px; font-weight:bold; border-radius:6px; border:1.5px solid #cbd5e1; background:#f8fafc; color:#475569; cursor:pointer;" onclick="posApp.ownerMgr.setBatchRetailSplit('qty')">Per Qty</button>
        </div>
      </div>

      <div id="brSplitHelperNote" style="font-size:10px; color:#475569; background:#f1f5f9; padding:5px 8px; border-radius:6px; margin-bottom:8px; line-height:1.35;">
        💡 <strong>By Value:</strong> Delivery fee is shared based on item price (best for mixed units like sako, box &amp; pcs).
      </div>

      <div id="batchRetailPreview" style="display:none; background:#f0fdf4; border:1px solid #86efac; border-radius:8px; padding:8px 10px; margin-bottom:10px; font-size:11px; color:#166534; max-height:110px; overflow-y:auto;"></div>

      <button type="button" id="btnSubmitBatchRetail" class="btn-save" style="width:100%; padding:10px; font-size:13px;" disabled onclick="posApp.ownerMgr.submitBatchRetailDelivery()">💾 Save Supplier Delivery</button>
    `;

    modal.style.display = 'flex';
    this.calcBatchRetailPreview();
  }

    onBatchRetailItemSelect() {
    const val = (document.getElementById('brSearchItem').value || '').trim().toLowerCase();
    const prod = this.products.find(p => p.name.toLowerCase() === val);
    if (prod && prod.cost > 0) {
      document.getElementById('brAddCost').value = prod.cost;
    }
  }

  addBatchRetailItem() {
    const rawName = (document.getElementById('brSearchItem').value || '').trim();
    const prod = this.products.find(p => p.name.toLowerCase() === rawName.toLowerCase());
    const qty = parseFloat(document.getElementById('brAddQty').value) || 0;
    const supCost = parseFloat(document.getElementById('brAddCost').value);

    if (!prod) {
      this.app.showStatus("⚠️ Please select a valid product from the list.", "#fef3c7", "#92400e");
      return;
    }
    if (qty <= 0) {
      this.app.showStatus("⚠️ Enter valid delivery quantity.", "#fef3c7", "#92400e");
      return;
    }

    const unitCost = (!isNaN(supCost) && supCost >= 0) ? supCost : Number(prod.cost || 0);
    const existing = this.retailDelivCart.find(c => c.prod.name === prod.name);
    if (existing) {
      existing.qty += qty;
      existing.supCost = unitCost;
    } else {
      this.retailDelivCart.push({ prod, qty, supCost: unitCost });
    }

    document.getElementById('brSearchItem').value = '';
    document.getElementById('brAddQty').value = '';
    document.getElementById('brAddCost').value = '';
    document.getElementById('brSearchItem').focus();
    this.calcBatchRetailPreview();
  }

  removeBatchRetailItem(idx) {
    this.retailDelivCart.splice(idx, 1);
    this.calcBatchRetailPreview();
  }

  setBatchRetailSplit(mode) {
    this.retailFreightMode = mode;
    document.querySelectorAll('.br-split-tap').forEach(btn => {
      const active = btn.getAttribute('data-split') === mode;
      btn.style.background = active ? '#0f172a' : '#f8fafc';
      btn.style.color = active ? '#fbbf24' : '#475569';
      btn.style.borderColor = active ? '#0f172a' : '#cbd5e1';
    });

    const noteEl = document.getElementById('brSplitHelperNote');
    if (noteEl) {
      noteEl.innerHTML = mode === 'value'
        ? '💡 <strong>By Value:</strong> Delivery fee is shared based on item price (best for mixed units like sako, box &amp; pcs).'
        : '💡 <strong>Per Qty:</strong> Delivery fee is divided equally across total quantity (best when all items have the same unit).';
    }

    this.calcBatchRetailPreview();
  }


  calcBatchRetailPreview() {
    const listEl = document.getElementById('brCartList');
    const prevBox = document.getElementById('batchRetailPreview');
    const saveBtn = document.getElementById('btnSubmitBatchRetail');
    const totalFreight = parseFloat((document.getElementById('brFreightTotal') || {}).value) || 0;
    if (!listEl || !prevBox || !saveBtn) return;

    if (this.retailDelivCart.length === 0) {
      listEl.innerHTML = '<div style="font-size:11px; color:#94a3b8; text-align:center; padding:8px;">No items added to delivery list yet.</div>';
      prevBox.style.display = 'none';
      saveBtn.disabled = true;
      this.pendingBatchDeliveries = [];
      return;
    }

    listEl.innerHTML = this.retailDelivCart.map((c, idx) => `
      <div style="display:flex; justify-content:space-between; align-items:center; background:#fff; border:1px solid #e2e8f0; border-radius:6px; padding:5px 8px; margin-bottom:4px; font-size:11px;">
        <span><strong>${c.prod.name}</strong> • +${c.qty} ${c.prod.unit} @ ${formatPeso(c.supCost)}</span>
        <button type="button" class="cart-del" style="padding:2px 6px; font-size:10px;" onclick="posApp.ownerMgr.removeBatchRetailItem(${idx})">✕</button>
      </div>
    `).join('');

    const totalInvoiceVal = this.retailDelivCart.reduce((s, c) => s + (c.qty * c.supCost), 0);
    const totalQty = this.retailDelivCart.reduce((s, c) => s + c.qty, 0);
    const computedList = [];

    const linesHtml = this.retailDelivCart.map(c => {
      let freightPerUnit = 0;
      if (totalFreight > 0) {
        if (this.retailFreightMode === 'value' && totalInvoiceVal > 0) {
          const share = (c.qty * c.supCost) / totalInvoiceVal;
          freightPerUnit = (totalFreight * share) / c.qty;
        } else if (totalQty > 0) {
          freightPerUnit = totalFreight / totalQty;
        }
      }

      const oldCost = Number(c.prod.cost || 0);
      const currStock = Math.max(0, Number(c.prod.stock || 0));
      let blended = c.supCost;
      if (currStock > 0 && oldCost > 0 && c.supCost > 0) {
        blended = ((currStock * oldCost) + (c.qty * c.supCost)) / (currStock + c.qty);
      }

      const finalBaseCost = Math.round((blended + freightPerUnit) * 100) / 100;
      const profit = Math.round((Number(c.prod.price || 0) - finalBaseCost) * 100) / 100;
      const pColor = profit >= 0 ? '#059669' : '#dc2626';

      computedList.push({
        name: c.prod.name,
        qty: c.qty,
        supCost: c.supCost,
        freightPerUnit: Math.round(freightPerUnit * 100) / 100,
        finalBaseCost: finalBaseCost
      });

      return `
        <div style="padding:3px 0; border-top:1px dashed #bbf7d0;">
          <strong>${c.prod.name} (+${c.qty} ${c.prod.unit}):</strong>
          New Cost <strong>${formatPeso(finalBaseCost)}</strong> • Profit <strong style="color:${pColor};">${formatPeso(profit)}</strong>
        </div>
      `;
    }).join('');

    this.pendingBatchDeliveries = computedList;
    saveBtn.disabled = false;
    prevBox.style.display = 'block';
    prevBox.innerHTML = linesHtml;
  }

  async submitBatchRetailDelivery() {
    if (!this.pendingBatchDeliveries || this.pendingBatchDeliveries.length === 0) return;

    const supplier = (document.getElementById('brSupplierInput') || {}).value || '';
    const orNumber = (document.getElementById('brOrInput') || {}).value || '';
    const btn = document.getElementById('btnSubmitBatchRetail');
    btn.disabled = true;
    btn.innerText = "Saving Delivery...";

    try {
      const msg = await callApi('saveBatchDelivery', {
        clientId: this.app.clientId,
        securityPin: this.activeOwnerPin,
        isFuel: false,
        supplier,
        orNumber,
        deliveries: this.pendingBatchDeliveries
      });
      this.closeStockFloatModal();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "💾 Save Supplier Delivery";
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }


  setRetailActionTap(mode) {
    document.getElementById('retailRestockMode').value = mode;
    document.querySelectorAll('.ret-action-tap').forEach(btn => {
      const active = btn.getAttribute('data-mode') === mode;
      btn.style.background = active ? '#0f172a' : '#f8fafc';
      btn.style.color = active ? '#fbbf24' : '#475569';
      btn.style.borderColor = active ? '#0f172a' : '#cbd5e1';
    });
    const lbl = document.getElementById('retailQtyLabel');
    if (lbl) lbl.innerText = mode === 'set' ? 'Exact Physical Count *' : 'Add Qty *';
    this.calcRetailRestockPreview();
  }

  calcRetailRestockPreview() {
    const idx = Number((document.getElementById('retailRestockIdx') || {}).value);
    const p = this.products[idx];
    const prevBox = document.getElementById('retailCostProfitPreview');
    const compHidden = document.getElementById('retailComputedCost');
    if (!p || !prevBox || !compHidden) return;

    const mode = document.getElementById('retailRestockMode').value;
    const qty = parseFloat(document.getElementById('retailRestockQty').value) || 0;
    const supCost = parseFloat(document.getElementById('retailRestockCost').value) || 0;
    const sellPrice = parseFloat(document.getElementById('retailRestockPrice').value) || Number(p.price || 0);
    const oldCost = Number(p.cost || 0);
    const currStock = Math.max(0, Number(p.stock || 0));

    let finalBaseCost = supCost > 0 ? supCost : oldCost;
    let heelNote = '';
    if (mode === 'add' && qty > 0 && supCost > 0 && currStock > 0 && oldCost > 0) {
      finalBaseCost = ((currStock * oldCost) + (qty * supCost)) / (currStock + qty);
      heelNote = `<div style="font-size:10px; color:#475569; margin-bottom:3px;">Old: ${currStock} @ ${formatPeso(oldCost)} + New: ${qty} @ ${formatPeso(supCost)}</div>`;
    }
    finalBaseCost = Math.round(finalBaseCost * 100) / 100;
    compHidden.value = finalBaseCost;

    const profit = Math.round((sellPrice - finalBaseCost) * 100) / 100;
    const pColor = profit >= 0 ? '#059669' : '#dc2626';

    prevBox.style.display = 'block';
    prevBox.innerHTML = `
      ${heelNote}
      <div>New Blended Base Cost: <strong>${formatPeso(finalBaseCost)} / ${p.unit}</strong></div>
      <div style="margin-top:2px;">Projected Profit: <strong style="color:${pColor}; font-size:12px;">${formatPeso(profit)} / ${p.unit}</strong></div>
    `;
  }
  
async saveRetailRestock() {
    const idx = Number(document.getElementById('retailRestockIdx').value);
    const p = this.products[idx];
    if (!p) return;

    const mode = document.getElementById('retailRestockMode').value;
    const qty = parseFloat(document.getElementById('retailRestockQty').value);
    const newCost = parseFloat(document.getElementById('retailComputedCost').value) || 0;
    const newPrice = parseFloat(document.getElementById('retailRestockPrice').value) || 0;

    if (isNaN(qty) || qty < 0) {
      this.app.showStatus("⚠️ Enter valid stock quantity.", "#fef3c7", "#92400e");
      return;
    }

    const btn = document.getElementById('btnRetailSaveStock');
    btn.disabled = true;
    btn.innerText = "Saving...";

    try {
      const msg = await callApi('updateRetailStock', {
        clientId: this.app.clientId,
        securityPin: this.activeOwnerPin,
        rowNum: p.rowNum,
        mode, qty, newCost, newPrice
      });
      this.closeStockFloatModal();
      this.app.showStatus(msg, "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.innerText = "💾 Save Physical Count";
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
}

  renderAddProductSubTab() {
    const el = document.getElementById('prodSubAdd');
    if (!el) return;

    const isFuel = window.APP_CONFIG && window.APP_CONFIG.businessType === 'Fuel';
    const defaultCat = isFuel ? 'Fuel' : 'General';
    const defaultUnit = isFuel ? 'liter' : 'pcs';

    el.innerHTML = `
      <div style="background:#fff; padding:12px; border-radius:8px; border:1px solid #cbd5e1;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <strong id="prodFormTitle" style="font-size:13px; color:#0f172a;">➕ Add New Product</strong>
          <button type="button" id="btnCancelEditProd" style="display:none; background:#f1f5f9; color:#475569; border:none; padding:4px 8px; border-radius:4px; font-size:11px; cursor:pointer;" onclick="posApp.ownerMgr.resetProductForm()">Cancel Edit</button>
        </div>

        <div style="margin-bottom:8px;">
          <label style="font-size:11px; color:#475569;">Item Name *</label>
          <input type="text" id="prodNameInput" placeholder="${isFuel ? 'e.g. Unleaded / Diesel' : 'e.g. Semento (40kg)'}">
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
          <div>
            <label style="font-size:11px; color:#475569;">Category</label>
            <input type="text" id="prodCatInput" value="${defaultCat}" placeholder="e.g. Construction">
          </div>
          <div>
            <label style="font-size:11px; color:#475569;">Unit</label>
            <input type="text" id="prodUnitInput" value="${defaultUnit}" placeholder="pcs / sako / liter">
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
          <div>
            <label style="font-size:11px; color:#475569;">Base Cost (₱)</label>
            <input type="number" id="prodCostInput" step="any" min="0" placeholder="0.00" oninput="posApp.ownerMgr.calcAddProductMargin()">
          </div>
          <div>
            <label style="font-size:11px; color:#475569;">Selling Price (₱) *</label>
            <input type="number" id="prodPriceInput" step="any" min="0" placeholder="0.00" oninput="posApp.ownerMgr.calcAddProductMargin()">
          </div>
        </div>

        <div id="prodMarginPreview" style="display:none; border-radius:6px; padding:7px 9px; margin-bottom:8px; font-size:11px;"></div>

        <div id="prodInitStockWrap" style="margin-bottom:10px;">
          <label style="font-size:11px; color:#475569;">Opening / Initial Stock (Optional)</label>
          <input type="number" id="prodInitStockInput" step="any" min="0" placeholder="0">
        </div>

        <button type="button" id="btnSaveProd" class="btn-save" style="width:100%; padding:10px; font-size:13px;" onclick="posApp.ownerMgr.saveProduct()">💾 Save Product</button>
      </div>
    `;
  }

  calcAddProductMargin() {
    const box = document.getElementById('prodMarginPreview');
    if (!box) return;
    const cost = parseFloat(document.getElementById('prodCostInput').value) || 0;
    const price = parseFloat(document.getElementById('prodPriceInput').value);

    if (isNaN(price) || price <= 0) {
      box.style.display = 'none';
      return;
    }

    const profit = Math.round((price - cost) * 100) / 100;
    const marginPct = price > 0 ? Math.round((profit / price) * 1000) / 10 : 0;

    box.style.display = 'block';
    if (profit < 0) {
      box.style.background = '#fef2f2';
      box.style.border = '1px solid #fecaca';
      box.style.color = '#991b1b';
      box.innerHTML = `⚠️ <strong>Loss Warning:</strong> Selling price is lower than Base Cost (${formatPeso(profit)} / unit).`;
    } else {
      box.style.background = '#f0fdf4';
      box.style.border = '1px solid #86efac';
      box.style.color = '#166534';
      box.innerHTML = `📈 Profit: <strong>+${formatPeso(profit)}</strong> per unit • Margin: <strong>${marginPct}%</strong>`;
    }
  }
    editProduct(idx) {
    const p = this.products[idx];
    if (!p) return;
    this.switchProductSubTab('add');
    this.editingProductRow = p.rowNum;
    document.getElementById('prodFormTitle').innerText = `✏️ Editing: ${p.name}`;
    document.getElementById('btnCancelEditProd').style.display = 'inline-block';
    document.getElementById('prodNameInput').value = p.name;
    document.getElementById('prodCatInput').value = p.category;
    document.getElementById('prodUnitInput').value = p.unit;
    document.getElementById('prodCostInput').value = p.cost;
    document.getElementById('prodPriceInput').value = p.price;
    const initWrap = document.getElementById('prodInitStockWrap');
    if (initWrap) initWrap.style.display = 'none';
    document.getElementById('btnSaveProd').innerText = '💾 Update Product';
    this.calcAddProductMargin();
       //  Safely scroll Owner Console to top
    const ownerContent = document.querySelector('.owner-content');
    
    if (ownerContent) {
      ownerContent.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
  }

  resetProductForm() {
    const isFuel = window.APP_CONFIG && window.APP_CONFIG.businessType === 'Fuel';
    this.editingProductRow = 0;
    document.getElementById('prodFormTitle').innerText = '➕ Add New Product';
    document.getElementById('btnCancelEditProd').style.display = 'none';
    document.getElementById('prodNameInput').value = '';
    document.getElementById('prodCatInput').value = isFuel ? 'Fuel' : 'General';
    document.getElementById('prodUnitInput').value = isFuel ? 'liter' : 'pcs';
    document.getElementById('prodCostInput').value = '';
    document.getElementById('prodPriceInput').value = '';
    const initInp = document.getElementById('prodInitStockInput');
    const initWrap = document.getElementById('prodInitStockWrap');
    const marginBox = document.getElementById('prodMarginPreview');
    if (initInp) initInp.value = '';
    if (initWrap) initWrap.style.display = 'block';
    if (marginBox) marginBox.style.display = 'none';
    document.getElementById('btnSaveProd').innerText = '💾 Save Product';
  }

  async saveProduct() {
    const name = document.getElementById('prodNameInput').value.trim();
    const category = document.getElementById('prodCatInput').value.trim() || 'General';
    const unit = document.getElementById('prodUnitInput').value.trim() || 'pcs';
    const cost = parseFloat(document.getElementById('prodCostInput').value) || 0;
    const price = parseFloat(document.getElementById('prodPriceInput').value);
    const initialStock = parseFloat((document.getElementById('prodInitStockInput') || {}).value) || 0;

    if (!name || isNaN(price) || price < 0) {
      this.app.showStatus("⚠️ Please enter valid item name and selling price.", "#fef3c7", "#92400e");
      return;
    }

    const btn = document.getElementById('btnSaveProd');
    btn.disabled = true;
    btn.innerText = "Saving...";

    try {
      const res = await callApi('saveStoreProduct', {
        clientId: this.app.clientId,
        securityPin: this.activeOwnerPin,
        rowNum: this.editingProductRow,
        name, category, unit, cost, price, initialStock
      });

      btn.disabled = false;
      this.resetProductForm();
      if (res && res.items) {
        localStorage.setItem('pos_offline_cat_' + this.app.clientId, JSON.stringify(res.items));
        this.app.loadCatalog(res.items);
      }
      this.app.showStatus(res.message || "✅ Product saved!", "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.innerText = this.editingProductRow ? '💾 Update Product' : '💾 Save Product';
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }



  renderListSubTab() {
    const el = document.getElementById('prodSubList');
    if (!el) return;

    el.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
        <span style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase;">📋 Product List (${this.products.length})</span>
        <input type="text" id="prodSearchInput" placeholder="Search item..." style="width:150px; padding:5px 8px; font-size:12px;" oninput="posApp.ownerMgr.filterProductsList()">
      </div>
      <div id="prodListContainer"></div>
    `;
    this.filterProductsList();
  }

  filterProductsList() {
    const listEl = document.getElementById('prodListContainer');
    if (!listEl) return;

    const q = String((document.getElementById('prodSearchInput') || {}).value || '').trim().toLowerCase();
    const filtered = q
      ? this.products.filter(p => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
      : this.products;

    if (filtered.length === 0) {
      listEl.innerHTML = '<p style="font-size:12px; color:#94a3b8; text-align:center; padding:16px; background:#fff; border-radius:8px; border:1px solid #e2e8f0;">No products found.</p>';
      return;
    }

    listEl.innerHTML = `<div style="background:#fff; padding:4px 12px; border-radius:8px; border:1px solid #e2e8f0;">` +
      filtered.map(p => {
        const origIdx = this.products.indexOf(p);
        const profit = p.price - p.cost;
        return `
          <div class="ret-item">
            <div>
              <strong>${p.name}</strong> <small style="color:#64748b;">(${p.category} • ${p.unit})</small><br>
              <small style="color:#475569;">Cost: ${formatPeso(p.cost)} • Sell: <strong style="color:#0f172a;">${formatPeso(p.price)}</strong> • <span style="color:#059669;">Profit: ${formatPeso(profit)}</span></small>
            </div>
            <div style="display:flex; gap:6px; flex-shrink:0;">
              <button type="button" class="btn-add" style="padding:5px 8px; font-size:11px;" onclick="posApp.ownerMgr.editProduct(${origIdx})">✏️ Edit</button>
              <button type="button" class="btn-void-item" style="padding:5px 8px; font-size:11px;" onclick="posApp.ownerMgr.deleteProduct(${origIdx}, this)">🗑️</button>
            </div>
          </div>
        `;
      }).join('') + `</div>`;
  }

  async deleteProduct(idx, btnEl) {
    const p = this.products[idx];
    if (!p) return;

    const ok = await uiDialog.confirm({
      icon: '🗑️',
      title: `Delete "${p.name}"?`,
      message: 'This item will be permanently removed from your product list.',
      okText: 'Yes, Delete',
      okColor: '#dc2626'
    });
    if (!ok) return;

    if (btnEl) btnEl.disabled = true;
    try {
        const res = await callApi('deleteStoreProduct', {
          clientId: this.app.clientId,
          ownerPin: this.activeOwnerPin,
          rowNum: p.rowNum
        });
      if (res && res.items) {
        localStorage.setItem('pos_offline_cat_' + this.app.clientId, JSON.stringify(res.items));
        this.app.loadCatalog(res.items);
      }
      this.app.showStatus(res.message || "🗑️ Deleted!", "#d1fae5", "#065f46");
      this.refresh();
    } catch (err) {
      if (btnEl) btnEl.disabled = false;
      this.app.showStatus(err.message, "#fee2e2", "#b91c1c");
    }
  }
}

var OwnerRemittanceWidget = {
  summary: null,

  getOwnerPin: function() {
    if (typeof posApp !== 'undefined' && posApp.ownerMgr) {
      return posApp.ownerMgr.activeOwnerPin || '';
    }
    return '';
  },

  mount: function() {
    var host = document.getElementById('dashSubToday') || document.getElementById('ownerTabOverview');
    if (!host) return;

    var card = document.getElementById('ownerRemittanceCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'ownerRemittanceCard';
      card.style.cssText = 'background:#f8fafc; border:1.5px solid #cbd5e1; border-radius:10px; padding:12px; margin-bottom:12px;';
      host.insertBefore(card, host.firstChild);
    }
    this.load(card);
  },

  load: async function(card) {
    card.innerText = 'Loading Cash Float & Remittance...';
    try {
      var res = await callApi('getCashFloatSummary', { clientId: posApp.clientId });
      this.summary = res;
      this.render(card);
      if (typeof posApp !== 'undefined' && posApp.syncLiveCashFromServer) {
        posApp.syncLiveCashFromServer(Number(res.currentDrawerCash || 0));
      }
    } catch (e) {
      card.innerText = 'Remittance Error: ' + e.message;
    }
  },


  render: function(card) {
    var self = this;
    var s = this.summary;
    card.innerHTML = '';

    var title = document.createElement('div');
    title.style.cssText = 'font-weight:bold; font-size:13px; color:#0f172a; margin-bottom:6px;';
    title.innerText = '🏦 Cash Remittance & Carry-Over Float';

    var info = document.createElement('div');
    info.style.cssText = 'font-size:11px; color:#334155; line-height:1.5; margin-bottom:8px;';
    info.innerText = 'Opening Float: ' + formatPeso(s.openingFloat) +
      ' | + Cash Sales: ' + formatPeso(s.cashSalesToday) +
      ' | - Expenses: ' + formatPeso(s.cashExpensesToday) +
      ' | - Collected: ' + formatPeso(s.collectedToday);

    var curBox = document.createElement('div');
    curBox.style.cssText = 'font-size:13px; font-weight:bold; color:#059669; margin-bottom:8px;';
    curBox.innerText = 'Total Cash in Drawer Now: ' + formatPeso(s.currentDrawerCash);

    var inp = document.createElement('input');
    inp.type = 'number';
    inp.placeholder = 'Enter Cash Collected (₱)...';
    inp.style.marginBottom = '6px';

    var tomLine = document.createElement('div');
    tomLine.style.cssText = 'font-size:12px; font-weight:bold; color:#0284c7; margin-bottom:8px;';
    tomLine.innerText = '💵 Float Left for Tomorrow: ' + formatPeso(s.currentDrawerCash);

    inp.oninput = function() {
      var col = parseFloat(inp.value) || 0;
      var left = Math.max(0, Math.round((s.currentDrawerCash - col) * 100) / 100);
      tomLine.innerText = '💵 Float Left for Tomorrow: ' + formatPeso(left);
    };

    var row = document.createElement('div');
    row.style.cssText = 'display:flex; gap:6px;';
    var btnSave = document.createElement('button');
    btnSave.type = 'button';
    btnSave.className = 'btn-save';
    btnSave.style.cssText = 'flex:1; padding:8px; font-size:12px;';
    btnSave.innerText = '✓ Save Collection';
    btnSave.onclick = function() { self.save(false, inp.value, btnSave, card); };

    var btnInit = document.createElement('button');
    btnInit.type = 'button';
    btnInit.className = 'sukli-pill';
    btnInit.style.cssText = 'padding:8px; font-size:11px;';
    btnInit.innerText = 'Set Initial Float';
    btnInit.onclick = function() { self.save(true, inp.value, btnInit, card); };

     row.append(btnSave, btnInit);
    card.append(title, info, curBox, inp, tomLine, row);

    if (s.recentCollections && s.recentCollections.length > 0) {
      var histBox = document.createElement('div');
      histBox.style.cssText = 'margin-top:10px; padding-top:8px; border-top:1px dashed #cbd5e1; font-size:11px; color:#475569;';
      var hTitle = document.createElement('div');
      hTitle.style.cssText = 'font-weight:bold; color:#0f172a; margin-bottom:4px;';
      hTitle.innerText = '📜 Recent Collections (Last 5):';
      histBox.appendChild(hTitle);

      s.recentCollections.forEach(function(item) {
        var line = document.createElement('div');
        line.style.cssText = 'display:flex; justify-content:space-between; padding:2px 0;';
        line.innerText = item.date + ' • Collected: ' + formatPeso(item.collected) + ' (Left: ' + formatPeso(item.floatLeft) + ')';
        histBox.appendChild(line);
      });
      card.appendChild(histBox);
    }

  },

  save: async function(isInitial, rawVal, btn, card) {
    var amt = parseFloat(rawVal);
    if (isNaN(amt)) {
      posApp.showStatus('Enter a valid amount first.', '#fee2e2', '#b91c1c');
      return;
    }
    var pin = this.getOwnerPin();
    if (!pin) {
      pin = await uiDialog.prompt({
        icon: '🔐',
        title: 'Owner PIN Required',
        message: 'Enter Owner PIN to record cash collection:',
        inputType: 'password',
        inputMode: 'numeric',
        placeholder: 'Owner PIN',
        okText: 'Confirm'
      });
      if (!pin) return;
    }

    var origText = btn.innerText;
    btn.disabled = true;
    btn.innerText = 'Saving...';
    try {
      var msg = await callApi('recordCashRemittance', {
        clientId: posApp.clientId,
        ownerPin: pin,
        isInitialSetup: isInitial,
        collectedAmount: isInitial ? 0 : amt,
        initialFloat: isInitial ? amt : 0
      });
      posApp.showStatus(msg, '#d1fae5', '#065f46');
      await this.load(card);
    } catch (e) {
      btn.disabled = false;
      btn.innerText = origText;
      posApp.showStatus(e.message, '#fee2e2', '#b91c1c');
    }
  }

    mount: function() {
    var host = document.getElementById('remitSlot') || document.getElementById('dashSubToday');
    if (!host) return;
    var card = document.getElementById('ownerRemittanceCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'ownerRemittanceCard';
      card.className = 'kpi-card';
      card.style.textAlign = 'left';
      card.style.marginBottom = '12px';
      host.appendChild(card);
    }
    this.load(card);
  },


  render: function(card) {
    var self = this;
    var d = this.summary;
    card.textContent = '';

    var big = document.createElement('strong');
    big.style.fontSize = '18px';
    big.style.color = '#059669';
    big.textContent = '💵 Cash in Drawer: ' + formatPeso(d.currentDrawerCash);

    var meta = document.createElement('div');
    meta.style.fontSize = '11px';
    meta.textContent = 'Float: ' + formatPeso(d.openingFloat) + ' | +Sales: ' + formatPeso(d.cashSalesToday) + ' | -Exp: ' + formatPeso(d.cashExpensesToday) + ' | -Col: ' + formatPeso(d.collectedToday);

    var amtBox = document.createElement('input');
    amtBox.type = 'number';
    amtBox.placeholder = 'Cash Collected (₱)...';

    var leftLbl = document.createElement('div');
    leftLbl.style.fontSize = '12px';
    leftLbl.style.fontWeight = 'bold';
    leftLbl.textContent = 'Tomorrow Float: ' + formatPeso(d.currentDrawerCash);

    amtBox.oninput = function() {
      var val = parseFloat(amtBox.value) || 0;
      leftLbl.textContent = 'Tomorrow Float: ' + formatPeso(Math.max(0, Math.round((d.currentDrawerCash - val) * 100) / 100));
    };

    var goBtn = document.createElement('button');
    goBtn.type = 'button';
    goBtn.className = 'btn-save';
    goBtn.textContent = '✓ Collect Cash';
    goBtn.onclick = function() { self.save(false, amtBox.value, goBtn, card); };

    card.append(big, meta, amtBox, leftLbl, goBtn);
  },
};


