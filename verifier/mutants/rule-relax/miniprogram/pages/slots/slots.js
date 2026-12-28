'use strict';
const { buildSlotCard, diffSlotCards } = require('../../utils/slot-view.cjs');

Page({
  data: { slotsView: [], loading: false },

  getApi() {
    return getApp().api;
  },

  onLoad() {
    return this.refreshSlots();
  },

  refreshSlots() {
    const api = this.getApi();
    return Promise.all([api.fetchSlots(), api.fetchAllOrders()]).then(([slots, orders]) => {
      const nextCards = slots.map((s) => buildSlotCard(s, orders));
      const diff = diffSlotCards(this.data.slotsView, nextCards);
      if (diff.changedIds.length > 0) {
        this.setData({ slotsView: diff.cards });
      }
      return diff;
    });
  },

  onSlotTap(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/order/order?slotId=' + id });
  },
});
