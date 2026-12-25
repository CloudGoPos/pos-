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

  render(rows) {
    this.lastRows = rows;
    if (rows.length === 0) {
      this.footer.style.display = 'none';
      this.list.innerHTML = '<p style="text-align:center; color:#64748b; font-size:12px; margin-top:20px;">No matching transactions found.</p>';
      return;
    }

    document.getElementById('selectAllRet').checked = false;
    this.footer.style.display = 'flex';
    this.list.innerHTML = rows.map((r, idx) => `
      <div class="ret-item">
        <div class="ret-left">
          <input type="checkbox" class="ret-chk item-ret-chk" value="${r.rowNum}" onchange="posApp.returnMgr.updateCount()">
          <div>
            <strong>${r.itemName}</strong> (${r.qty} ${r.unit}) — <strong style="color:#059669;">${formatPeso(r.total)}</strong><br>
            <small style="color:#64748b;">${r.orNo} | ${r.date} | ${r.payment} | ${r.remarks}</small>
          </div>
        </div>
        <button type="button" class="btn-void-item" onclick="posApp.returnMgr.voidByIndex(${idx}, this)">Void</button>
      </div>
    `).join('');
    this.updateCount();
  }

  toggleAll(checked) {
    document.querySelectorAll('.item-ret-chk').forEach(chk => { chk.checked = checked; });
    this.updateCount();
  }

  updateCount() {
    const checkedCount = document.querySelectorAll('.item-ret-chk:checked').length;
    const btn = document.getElementById('voidSelectedBtn');
    btn.disabled = checkedCount === 0;
    btn.innerText = `Void Selected (${checkedCount})`;
  }

  voidByIndex(idx, btnEl) {
    const item = this.lastRows[idx];
    if (!item) return;
    this.pendingVoid = { rowNums: [item.rowNum], btnEl };
    document.getElementById('voidItemLabel').innerText = `Void "${item.itemName}"?`;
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
    this.pendingCustomer = null;
    this.lastClearancePayload = null;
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
      recent: '🧾 Recent Sales',
      utang: '📒 Utang Tracker',
      guide: '📖 Owner & Cashier User Guide'
    };
    const titleEl = document.getElementById('ownerActiveTitle');
    if (titleEl && titles[tabName]) titleEl.innerText = titles[tabName];

    document.getElementById('ownerTabOverview').style.display = tabName === 'overview' ? 'block' : 'none';
    document.getElementById('ownerTabRecent').style.display = tabName === 'recent' ? 'block' : 'none';
    document.getElementById('ownerTabUtang').style.display = tabName === 'utang' ? 'block' : 'none';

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
    render(d) {
    this.customers = d.consolidatedCustomers || [];
    this.paidCustomers = d.paidCustomers || [];
    const margin = d.totalSales > 0 ? ((d.totalProfit / d.totalSales) * 100).toFixed(1) + '%' : '0.0%';
    const mLabel = d.monthLabel || 'Current Month';

    document.getElementById('utangBadge').innerText = this.customers.length;

    const todayBannerHtml = `
      <div style="background:#0f172a; color:#fff; border-radius:10px; padding:12px 14px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; border-left:4px solid #fbbf24;">
        <div>
          <span style="display:block; font-size:10px; font-weight:bold; color:#94a3b8; text-transform:uppercase;">📅 Today's Sales</span>
          <strong style="font-size:18px; color:#fbbf24;">${formatPeso(d.todaySales)}</strong>
        </div>
        <div style="text-align:right;">
          <span style="display:block; font-size:10px; font-weight:bold; color:#94a3b8; text-transform:uppercase;">💰 Today's Profit</span>
          <strong style="font-size:18px; color:#34d399;">${formatPeso(d.todayProfit)}</strong>
        </div>
      </div>
    `;

    const monthlyKpiHtml = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase;">📊 Monthly Summary</span>
        <span style="background:#e2e8f0; color:#0f172a; padding:3px 9px; border-radius:99px; font-size:11px; font-weight:bold;">${mLabel}</span>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card hero" style="border-top-color:#1e3a8a;">
          <span>Total Sales</span>
          <strong>${formatPeso(d.totalSales)}</strong>
        </div>
        <div class="kpi-card hero" style="border-top-color:#059669;">
          <span>Net Profit (${margin})</span>
          <strong style="color:#059669;">${formatPeso(d.totalProfit)}</strong>
        </div>
        <div class="kpi-card sub" style="border-top-color:#0f766e;">
          <span>Cash Sales</span>
          <strong>${formatPeso(d.cashSales)}</strong>
        </div>
        <div class="kpi-card sub" style="border-top-color:#0284c7;">
          <span>GCash / Bank</span>
          <strong>${formatPeso(d.digitalSales)}</strong>
        </div>
        <div class="kpi-card sub" style="border-top-color:#dc2626;">
          <span>Month Utang</span>
          <strong style="color:#dc2626;">${formatPeso(d.monthUtang)}</strong>
        </div>
      </div>
    `;

    const maxCat = d.categories.length > 0 ? d.categories[0].sales : 1;
    const catHtml = d.categories.length === 0 ? '<p style="font-size:12px; color:#94a3b8;">No sales recorded this month.</p>' :
      d.categories.map(c => {
        const pct = Math.max(5, Math.round((c.sales / maxCat) * 100));
        return `<div class="bar-row">
          <div class="bar-meta"><strong>${c.name}</strong><span>${formatPeso(c.sales)}</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%;"></div></div>
        </div>`;
      }).join('');

    const topHtml = d.topItems.length === 0 ? '<p style="font-size:12px; color:#94a3b8;">No items sold yet.</p>' :
      d.topItems.map((it, i) => `
        <div class="ret-item">
          <div><strong>#${i + 1} ${it.name}</strong><br><small style="color:#64748b;">Sold: ${it.qty} ${it.unit} | Profit: ${formatPeso(it.profit)}</small></div>
          <strong style="color:#0f172a;">${formatPeso(it.sales)}</strong>
        </div>
      `).join('');

    document.getElementById('ownerTabOverview').innerHTML = `
      ${todayBannerHtml}
      ${monthlyKpiHtml}
      <h4 style="margin:0 0 10px; font-size:13px; color:#0f172a;">📦 Sales Share per Category (${mLabel})</h4>
      <div style="background:#fff; padding:12px; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:16px;">${catHtml}</div>
      <h4 style="margin:0 0 8px; font-size:13px; color:#0f172a;">🏆 Top Selling Items (${mLabel})</h4>
      <div style="background:#fff; padding:4px 12px; border-radius:8px; border:1px solid #e2e8f0;">${topHtml}</div>
    `;

    const allTimeUtangBanner = `
      <div class="kpi-card" style="border-top-color:#dc2626; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <span>Unpaid Utang (All-Time)</span>
          <strong style="font-size:20px; color:#dc2626;">${formatPeso(d.hasUtangTab ? d.totalUnpaidAllTime : d.monthUtang)}</strong>
        </div>
        <span style="background:#fee2e2; color:#b91c1c; padding:4px 10px; border-radius:99px; font-size:11px; font-weight:bold;">
          ${this.customers.length} Customer(s)
        </span>
      </div>
    `;

    if (!d.hasUtangTab) {
      document.getElementById('ownerTabUtang').innerHTML = allTimeUtangBanner + '<p style="font-size:12px; color:#64748b; text-align:center; padding:20px;">Utang Tracker is not activated for this store.</p>';
    } else {
      const unpaidSectionHtml = this.customers.length === 0
        ? '<p style="font-size:12px; color:#059669; text-align:center; padding:16px; background:#fff; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:16px;">🎉 No unpaid credit balances!</p>'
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
      const paidHistoryHtml = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin:18px 0 8px;">
          <span style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase;">✅ Settled / Paid Utang History</span>
          <span style="background:#d1fae5; color:#065f46; padding:3px 9px; border-radius:99px; font-size:11px; font-weight:bold;">Total Paid: ${formatPeso(paidTotalSum)}</span>
        </div>
        ${this.paidCustomers.length === 0
          ? '<p style="font-size:12px; color:#94a3b8; text-align:center; padding:14px; background:#fff; border-radius:8px; border:1px solid #e2e8f0;">No paid utang history yet.</p>'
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
            `).join('') + `</div>`
        }
      `;

      document.getElementById('ownerTabUtang').innerHTML = allTimeUtangBanner + unpaidSectionHtml + paidHistoryHtml;
    }
  render(d) {
    this.customers = d.consolidatedCustomers || [];
    this.paidCustomers = d.paidCustomers || [];
    const margin = d.totalSales > 0 ? ((d.totalProfit / d.totalSales) * 100).toFixed(1) + '%' : '0.0%';
    const mLabel = d.monthLabel || 'Current Month';

    document.getElementById('utangBadge').innerText = this.customers.length;

    const todayBannerHtml = `
      <div style="background:#0f172a; color:#fff; border-radius:10px; padding:12px 14px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; border-left:4px solid #fbbf24;">
        <div>
          <span style="display:block; font-size:10px; font-weight:bold; color:#94a3b8; text-transform:uppercase;">📅 Today's Sales</span>
          <strong style="font-size:18px; color:#fbbf24;">${formatPeso(d.todaySales)}</strong>
        </div>
        <div style="text-align:right;">
          <span style="display:block; font-size:10px; font-weight:bold; color:#94a3b8; text-transform:uppercase;">💰 Today's Profit</span>
          <strong style="font-size:18px; color:#34d399;">${formatPeso(d.todayProfit)}</strong>
        </div>
      </div>
    `;

    const monthlyKpiHtml = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase;">📊 Monthly Summary</span>
        <span style="background:#e2e8f0; color:#0f172a; padding:3px 9px; border-radius:99px; font-size:11px; font-weight:bold;">${mLabel}</span>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card hero" style="border-top-color:#1e3a8a;">
          <span>Total Sales</span>
          <strong>${formatPeso(d.totalSales)}</strong>
        </div>
        <div class="kpi-card hero" style="border-top-color:#059669;">
          <span>Net Profit (${margin})</span>
          <strong style="color:#059669;">${formatPeso(d.totalProfit)}</strong>
        </div>
        <div class="kpi-card sub" style="border-top-color:#0f766e;">
          <span>Cash Sales</span>
          <strong>${formatPeso(d.cashSales)}</strong>
        </div>
        <div class="kpi-card sub" style="border-top-color:#0284c7;">
          <span>GCash / Bank</span>
          <strong>${formatPeso(d.digitalSales)}</strong>
        </div>
        <div class="kpi-card sub" style="border-top-color:#dc2626;">
          <span>Month Utang</span>
          <strong style="color:#dc2626;">${formatPeso(d.monthUtang)}</strong>
        </div>
      </div>
    `;

    const maxCat = d.categories.length > 0 ? d.categories[0].sales : 1;
    const catHtml = d.categories.length === 0 ? '<p style="font-size:12px; color:#94a3b8;">No sales recorded this month.</p>' :
      d.categories.map(c => {
        const pct = Math.max(5, Math.round((c.sales / maxCat) * 100));
        return `<div class="bar-row">
          <div class="bar-meta"><strong>${c.name}</strong><span>${formatPeso(c.sales)}</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%;"></div></div>
        </div>`;
      }).join('');

    const topHtml = d.topItems.length === 0 ? '<p style="font-size:12px; color:#94a3b8;">No items sold yet.</p>' :
      d.topItems.map((it, i) => `
        <div class="ret-item">
          <div><strong>#${i + 1} ${it.name}</strong><br><small style="color:#64748b;">Sold: ${it.qty} ${it.unit} | Profit: ${formatPeso(it.profit)}</small></div>
          <strong style="color:#0f172a;">${formatPeso(it.sales)}</strong>
        </div>
      `).join('');

    document.getElementById('ownerTabOverview').innerHTML = `
      ${todayBannerHtml}
      ${monthlyKpiHtml}
      <h4 style="margin:0 0 10px; font-size:13px; color:#0f172a;">📦 Sales Share per Category (${mLabel})</h4>
      <div style="background:#fff; padding:12px; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:16px;">${catHtml}</div>
      <h4 style="margin:0 0 8px; font-size:13px; color:#0f172a;">🏆 Top Selling Items (${mLabel})</h4>
      <div style="background:#fff; padding:4px 12px; border-radius:8px; border:1px solid #e2e8f0;">${topHtml}</div>
    `;

    const allTimeUtangBanner = `
      <div class="kpi-card" style="border-top-color:#dc2626; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <span>Unpaid Utang (All-Time)</span>
          <strong style="font-size:20px; color:#dc2626;">${formatPeso(d.hasUtangTab ? d.totalUnpaidAllTime : d.monthUtang)}</strong>
        </div>
        <span style="background:#fee2e2; color:#b91c1c; padding:4px 10px; border-radius:99px; font-size:11px; font-weight:bold;">
          ${this.customers.length} Customer(s)
        </span>
      </div>
    `;

    if (!d.hasUtangTab) {
      document.getElementById('ownerTabUtang').innerHTML = allTimeUtangBanner + '<p style="font-size:12px; color:#64748b; text-align:center; padding:20px;">Utang Tracker is not activated for this store.</p>';
    } else {
      const unpaidSectionHtml = this.customers.length === 0
        ? '<p style="font-size:12px; color:#059669; text-align:center; padding:16px; background:#fff; border-radius:8px; border:1px solid #e2e8f0; margin-bottom:16px;">🎉 No unpaid credit balances!</p>'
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
      const paidHistoryHtml = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin:18px 0 8px;">
          <span style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase;">✅ Settled / Paid Utang History</span>
          <span style="background:#d1fae5; color:#065f46; padding:3px 9px; border-radius:99px; font-size:11px; font-weight:bold;">Total Paid: ${formatPeso(paidTotalSum)}</span>
        </div>
        ${this.paidCustomers.length === 0
          ? '<p style="font-size:12px; color:#94a3b8; text-align:center; padding:14px; background:#fff; border-radius:8px; border:1px solid #e2e8f0;">No paid utang history yet.</p>'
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
            `).join('') + `</div>`
        }
      `;

      document.getElementById('ownerTabUtang').innerHTML = allTimeUtangBanner + unpaidSectionHtml + paidHistoryHtml;
    }
    const todayBreakdownHtml = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <span style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase;">📅 Today's Transactions Breakdown</span>
        <span style="background:#0f172a; color:#fbbf24; padding:3px 9px; border-radius:99px; font-size:11px; font-weight:bold;">Total: ${formatPeso(d.todaySales)}</span>
      </div>
      <div class="kpi-grid" style="margin-bottom:14px;">
        <div class="kpi-card sub" style="border-top-color:#059669;">
          <span>Cash (Today)</span>
          <strong style="color:#059669;">${formatPeso(d.todayCash)}</strong>
        </div>
        <div class="kpi-card sub" style="border-top-color:#0284c7;">
          <span>GCash / Bank</span>
          <strong style="color:#1d4ed8;">${formatPeso(d.todayDigital)}</strong>
        </div>
        <div class="kpi-card sub" style="border-top-color:#dc2626;">
          <span>Utang (Today)</span>
          <strong style="color:#dc2626;">${formatPeso(d.todayUtang)}</strong>
        </div>
      </div>
    `;

    const recentLogsHtml = d.recentTx.length === 0 ?
      '<p style="font-size:12px; color:#94a3b8; text-align:center; padding:16px;">No recent transactions.</p>' :
      `<div style="font-size:11px; font-weight:bold; color:#475569; text-transform:uppercase; margin-bottom:8px;">🧾 Latest Transaction Logs</div>` +
      `<div style="background:#fff; padding:4px 12px; border-radius:8px; border:1px solid #e2e8f0;">` +
      d.recentTx.map(t => {
        const pay = String(t.payment || '').trim();
        let payStyle = 'background:#f1f5f9; color:#334155;';
        if (pay === 'Utang') {
          payStyle = 'background:#fee2e2; color:#dc2626;';
        } else if (pay === 'Cash') {
          payStyle = 'background:#d1fae5; color:#059669;';
        } else if (pay === 'GCash' || pay === 'Bank Transfer') {
          payStyle = 'background:#dbeafe; color:#1d4ed8;';
        }

        return `
          <div class="ret-item">
            <div>
              <strong>${t.name}</strong> (${t.qty} ${t.unit})
              <span style="${payStyle} padding:2px 7px; border-radius:4px; font-size:10px; font-weight:bold; margin-left:4px; display:inline-block;">${pay}</span><br>
              <small style="color:#64748b;">${t.date} • ${t.remarks} • ${t.orNo}</small>
            </div>
            <div style="text-align:right; flex-shrink:0;">
              <strong>${formatPeso(t.total)}</strong><br>
              <small style="color:#059669;">Profit: ${formatPeso(t.profit)}</small>
            </div>
          </div>
        `;
      }).join('') + `</div>`;

    document.getElementById('ownerTabRecent').innerHTML = todayBreakdownHtml + recentLogsHtml;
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
}

