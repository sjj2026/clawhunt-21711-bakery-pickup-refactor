'use strict';
// 初始 workspace：从旧版门店收银回调逻辑迁移过来的原型。
// 基本流程能跑通，但迁移后遗留了多个业务规则与纯函数边界缺陷（详见 TASK.md）。
const DEFAULT_SLOTS = [
  { id: "s1", label: "09:00 时段", startMinute: 540, endMinute: 570, capacity: 10 },
  { id: "s2", label: "09:30 时段", startMinute: 570, endMinute: 600, capacity: 6 },
  { id: "s3", label: "10:00 时段", startMinute: 600, endMinute: 630, capacity: 4 },
  { id: "s4", label: "10:30 时段", startMinute: 630, endMinute: 660, capacity: 8 },
];
const STATUSES = ["booked", "picked", "cancelled"];

function activeCount(orders, slotId) {
    return orders.filter((o) => o.slotId === slotId).length;
}

function remainingCapacity(orders, slotId, slots = DEFAULT_SLOTS) {
  const s = slots.find((x) => x.id === slotId);
  if (!s) throw new Error('unknown slot');
  return Math.max(0, s.capacity - activeCount(orders, slotId));
}

function rescheduleOrder(orders, orderId, newSlotId, slots = DEFAULT_SLOTS) {
  const order = orders.find((o) => o.id === orderId);
  if (!order) return { ok: false, code: 'ORDER_NOT_FOUND', orders };
  if (!slots.some((s) => s.id === newSlotId)) return { ok: false, code: 'SLOT_NOT_FOUND', orders };
  if (order.status !== 'booked') return { ok: false, code: 'ORDER_NOT_BOOKED', orders };
  if (order.slotId === newSlotId) return { ok: true, code: 'OK', orders };
    order.slotId = newSlotId;
  return { ok: true, code: 'OK', orders };
}

function isValidPickupCode(code) {
    return typeof code === 'string' && code.length === 6;
}

function pickupOrder(orders, orderId, code, nowMinute, slots = DEFAULT_SLOTS) {
  const order = orders.find((o) => o.id === orderId);
  if (!order) return { ok: false, code: 'ORDER_NOT_FOUND', orders };
    if (order.status === 'picked') return { ok: false, code: 'ALREADY_PICKED', orders };
  if (order.status === 'cancelled') return { ok: false, code: 'CANCELLED', orders };
  if (!isValidPickupCode(code) || code !== order.pickupCode) return { ok: false, code: 'INVALID_CODE', orders };
  const s = slots.find((x) => x.id === order.slotId);
  if (!s) return { ok: false, code: 'SLOT_NOT_FOUND', orders };
  if (nowMinute < s.startMinute) return { ok: false, code: 'TOO_EARLY', orders };
    if (nowMinute >= s.startMinute + 30) return { ok: false, code: 'WINDOW_EXPIRED', orders };
  order.status = 'picked';
  return { ok: true, code: 'OK', orders };
}

function listOrders(orders, query = {}, slots = DEFAULT_SLOTS) {
  const page = query.page === undefined ? 1 : query.page;
  const pageSize = query.pageSize === undefined ? 20 : query.pageSize;
  if (!Number.isInteger(page) || page < 1) throw new Error('invalid page');
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new Error('invalid pageSize');
  if (query.status && STATUSES.indexOf(query.status) < 0) throw new Error('unknown status');
  if (query.slotId && !slots.some((s) => s.id === query.slotId)) throw new Error('unknown slot');
  const slotMap = new Map(slots.map((s) => [s.id, s]));
  const filtered = orders.filter((o) => (!query.status || o.status === query.status) && (!query.slotId || o.slotId === query.slotId));
    filtered.sort((a, b) => String(slotMap.get(a.slotId).startMinute).localeCompare(String(slotMap.get(b.slotId).startMinute)));
  const start = (page - 1) * pageSize;
  return {
    total: filtered.length,
    page,
    pageSize,
    items: filtered.slice(start, start + pageSize).map((o) => Object.assign({}, o, { slotLabel: slotMap.get(o.slotId).label })),
  };
}

function makeSeedOrders() {
  const rows = [];
  let seq = 101;
  for (const s of DEFAULT_SLOTS) {
    for (let i = 0; i < 3; i += 1) {
      rows.push({ id: 'o' + seq, orderNo: 'BK-' + (1000 + seq), customer: '顾客' + seq, slotId: s.id, status: 'booked', pickupCode: '482' + i + '9', revision: 0 });
      seq += 1;
    }
  }
  return rows;
}

module.exports = {
  DEFAULT_SLOTS, STATUSES, activeCount, remainingCapacity,
  rescheduleOrder, isValidPickupCode, pickupOrder, listOrders, makeSeedOrders,
};
