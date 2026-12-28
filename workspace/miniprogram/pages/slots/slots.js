'use strict';
const { buildSlotCard, diffSlotCards } = require('../../utils/slot-view.cjs');
Page({
  data: { slotsView: [], loading: false },
  onLoad() { return this.refreshSlots(); },
  refreshSlots() {
    const api = getApp().api;
    return Promise.all([api.fetchSlots(), api.fetchAllOrders()]).then(([slots, orders]) => {
      const nextCards = slots.map((s) => buildSlotCard(s, orders));
      const diff = diffSlotCards(this.data.slotsView, nextCards);
      this.setData({ slotsView: diff.cards });
      return diff;
    });
  },
  onSlotTap(e) {
    wx.navigateTo({ url: '/pages/order/order?slotId=' + e.currentTarget.dataset.id });
  },
});
