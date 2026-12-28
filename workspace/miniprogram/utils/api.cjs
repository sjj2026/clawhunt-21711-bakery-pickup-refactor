'use strict';
const S = require('./schedule.cjs');
function clone(v) { return JSON.parse(JSON.stringify(v)); }

function createMockApi(initialOrders, opts = {}) {
  let db = clone(initialOrders || []);
  const slots = clone(opts.slots || S.DEFAULT_SLOTS);
  return {
    fetchSlots: () => Promise.resolve(clone(slots)),
    fetchAllOrders: () => Promise.resolve(clone(db)),
    fetchOrders(query = {}) {
      return new Promise((resolve, reject) => {
        try { resolve(clone(S.listOrders(db, query, slots))); } catch (e) { reject(e); }
      });
    },
        reschedule(orderId, newSlotId) {
      return new Promise((resolve) => {
        setTimeout(() => {
          const r = S.rescheduleOrder(db, orderId, newSlotId, slots);
          if (r.ok) db = clone(r.orders);
          const order = r.orders.find((o) => o.id === orderId) || null;
          resolve({ ok: r.ok, code: r.code, order: clone(order) });
        }, 5);
      });
    },
    pickup(orderId, code, nowMinute) {
      const r = S.pickupOrder(db, orderId, code, nowMinute, slots);
      if (r.ok) db = clone(r.orders);
      const order = r.orders.find((o) => o.id === orderId) || null;
      return Promise.resolve({ ok: r.ok, code: r.code, order: clone(order) });
    },
  };
}

const defaultApi = createMockApi(S.makeSeedOrders());
module.exports = { createMockApi, defaultApi };
