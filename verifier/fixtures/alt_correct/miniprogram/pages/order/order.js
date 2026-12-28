'use strict';
Page({
  data: { orders: [], total: 0, page: 1, pageSize: 10, status: '', slotId: '', nowMinute: 570, errorMsg: '' },
  onLoad(q) {
    this.setData({ slotId: (q && q.slotId) || '' });
    return this.loadOrders();
  },
  loadOrders() {
    return getApp().api.fetchOrders({
      slotId: this.data.slotId || undefined,
      status: this.data.status || undefined,
      page: this.data.page,
      pageSize: this.data.pageSize,
    }).then((res) => {
      this.setData({ orders: res.items, total: res.total, page: res.page, pageSize: res.pageSize, errorMsg: '' });
      return res;
    });
  },
  onPickup(e) {
    const d = e.currentTarget.dataset;
    return getApp().api.pickup(d.id, d.code, this.data.nowMinute).then(async (r) => {
      if (r.ok) { await this.loadOrders(); } else { this.setData({ errorMsg: r.code }); }
      return r;
    });
  },
});
