'use strict';
const { DEFAULT_SLOTS, listOrders, rescheduleOrder, pickupOrder, makeSeedOrders } = require('./schedule.cjs');

function createMockApi(initialOrders, opts = {}) {
  let state = JSON.parse(JSON.stringify(initialOrders || []));
  const slots = JSON.parse(JSON.stringify(opts.slots || DEFAULT_SLOTS));
  const read = () => JSON.parse(JSON.stringify(state));
  return {
    fetchSlots: () => Promise.resolve(JSON.parse(JSON.stringify(slots))),
    fetchAllOrders: () => Promise.resolve(read()),
    fetchOrders(query = {}) {
      try { return Promise.resolve(JSON.parse(JSON.stringify(listOrders(state, query, slots)))); }
      catch (err) { return Promise.reject(err); }
    },
    reschedule(orderId, newSlotId) {
      const res = rescheduleOrder(state, orderId, newSlotId, slots);
      if (res.ok) state = res.orders.map((o) => Object.assign({}, o));
      const found = state.filter((o) => o.id === orderId)[0] || null;
      return Promise.resolve({ ok: res.ok, code: res.code, order: found ? Object.assign({}, found) : null });
    },
    pickup(orderId, code, nowMinute) {
      const res = pickupOrder(state, orderId, code, nowMinute, slots);
      if (res.ok) state = res.orders.map((o) => Object.assign({}, o));
      const found = state.filter((o) => o.id === orderId)[0] || null;
      return Promise.resolve({ ok: res.ok, code: res.code, order: found ? Object.assign({}, found) : null });
    },
  };
}

module.exports = { createMockApi, defaultApi: createMockApi(makeSeedOrders()) };
