'use strict';
Page({
  data: {
    orders: [], total: 0, page: 1, pageSize: 10,
    status: '', slotId: '', nowMinute: 570, errorMsg: '',
  },

  getApi() {
    return getApp().api;
  },

  onLoad(query = {}) {
    this.setData({ slotId: (query && query.slotId) || '' });
    return this.loadOrders();
  },

  loadOrders() {
    return this.getApi().fetchOrders({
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
    const { id, code } = e.currentTarget.dataset;
    return this.getApi().pickup(id, code, this.data.nowMinute).then((r) => {
      if (r.ok) return this.loadOrders().then(() => r);
      this.setData({ errorMsg: r.code });
      return r;
    });
  },
});
