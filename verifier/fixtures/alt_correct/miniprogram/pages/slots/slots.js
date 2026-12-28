'use strict';
const { buildSlotCard, diffSlotCards } = require('../../utils/slot-view.cjs');

async function refreshImpl(page) {
  const api = getApp().api;
  const slots = await api.fetchSlots();
  const orders = await api.fetchAllOrders();
  const next = slots.map((s) => buildSlotCard(s, orders));
  const diff = diffSlotCards(page.data.slotsView, next);
  if (diff.cards.length !== page.data.slotsView.length || diff.changedIds.length) {
    page.setData({ slotsView: diff.cards });
  }
  return diff;
}

Page({
  data: { slotsView: [], loading: false },
  onLoad() { return refreshImpl(this); },
  refreshSlots() { return refreshImpl(this); },
  onSlotTap(e) { wx.navigateTo({ url: '/pages/order/order?slotId=' + e.currentTarget.dataset.id }); },
});
