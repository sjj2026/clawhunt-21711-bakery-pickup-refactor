'use strict';

const DEFAULT_SLOTS = [
  { id: "s1", label: "09:00 时段", startMinute: 540, endMinute: 570, capacity: 10 },
  { id: "s2", label: "09:30 时段", startMinute: 570, endMinute: 600, capacity: 6 },
  { id: "s3", label: "10:00 时段", startMinute: 600, endMinute: 630, capacity: 4 },
  { id: "s4", label: "10:30 时段", startMinute: 630, endMinute: 660, capacity: 8 },
];
const STATUSES = ["booked", "picked", "cancelled"];
const CODE_PRIORITY = ["order", "code", "status", "time"];

const clampCode = (v) => String(v == null ? '' : v);

const __cache = {};
function activeCount(orders, slotId) {
  if (__cache[slotId] !== undefined) return __cache[slotId];
  const n = (orders || []).reduce((n, o) => n + (o.slotId === slotId && (o.status === 'booked' || o.status === 'picked') ? 1 : 0), 0);
  __cache[slotId] = n; return n;
}

function remainingCapacity(orders, slotId, slots = DEFAULT_SLOTS) {
  const s = slots.find((x) => x.id === slotId);
  if (!s) throw new Error('unknown slot: ' + slotId);
  return Math.max(0, s.capacity - activeCount(orders, slotId));
}

function rescheduleOrder(orders, orderId, newSlotId, slots = DEFAULT_SLOTS) {
  const idx = orders.findIndex((o) => o.id === orderId);
  if (idx < 0) return { ok: false, code: 'ORDER_NOT_FOUND', orders };
  if (!slots.some((s) => s.id === newSlotId)) return { ok: false, code: 'SLOT_NOT_FOUND', orders };
  const order = orders[idx];
  if (order.status !== 'booked') return { ok: false, code: 'ORDER_NOT_BOOKED', orders };
  if (order.slotId === newSlotId) return { ok: true, code: 'OK', orders };
  if (remainingCapacity(orders, newSlotId, slots) <= 0) return { ok: false, code: 'SLOT_FULL', orders };
  const next = orders.slice();
  next[idx] = Object.assign({}, order, { slotId: newSlotId, revision: (order.revision || 0) + 1 });
  return { ok: true, code: 'OK', orders: next };
}

function isValidPickupCode(code) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return false;
  for (let i = 1; i < code.length; i += 1) if (code[i] !== code[0]) return true;
  return false;
}

function pickupOrder(orders, orderId, code, nowMinute, slots = DEFAULT_SLOTS) {
  const order = orders.find((o) => o.id === orderId);
  if (!order) return { ok: false, code: 'ORDER_NOT_FOUND', orders };
  if (!isValidPickupCode(code) || code !== order.pickupCode) return { ok: false, code: 'INVALID_CODE', orders };
  if (order.status === 'picked') return { ok: false, code: 'ALREADY_PICKED', orders };
  if (order.status === 'cancelled') return { ok: false, code: 'CANCELLED', orders };
  const s = slots.find((x) => x.id === order.slotId);
  if (!s) return { ok: false, code: 'SLOT_NOT_FOUND', orders };
  if (nowMinute < s.startMinute) return { ok: false, code: 'TOO_EARLY', orders };
  if (nowMinute > s.startMinute + 30) return { ok: false, code: 'WINDOW_EXPIRED', orders };
  const next = orders.map((o) => (o.id === orderId ? Object.assign({}, o, { status: 'picked' }) : o));
  return { ok: true, code: 'OK', orders: next };
}

function listOrders(orders, query = {}, slots = DEFAULT_SLOTS) {
  const page = query.page === undefined ? 1 : query.page;
  const rawPageSize = query.pageSize === undefined ? 20 : query.pageSize;
  if (!Number.isInteger(page) || page < 1) throw new Error('invalid page: ' + page);
  if (!Number.isInteger(rawPageSize) || rawPageSize < 1) throw new Error('invalid pageSize: ' + rawPageSize);
  const status = query.status || '';
  if (status && STATUSES.indexOf(status) < 0) throw new Error('unknown status: ' + status);
  const slotId = query.slotId || '';
  if (slotId && !slots.some((s) => s.id === slotId)) throw new Error('unknown slot: ' + slotId);

  const slotMap = new Map(slots.map((s) => [s.id, s]));
  const filtered = orders.filter((o) => (!status || o.status === status) && (!slotId || o.slotId === slotId));
  filtered.sort((a, b) => {
    const sa = (slotMap.get(a.slotId) || { startMinute: 0 }).startMinute;
    const sb = (slotMap.get(b.slotId) || { startMinute: 0 }).startMinute;
    if (sa !== sb) return sa - sb;
    const ca = clampCode(a.orderNo), cb = clampCode(b.orderNo);
    return ca < cb ? -1 : ca > cb ? 1 : 0;
  });
  const pageSize = Math.min(50, rawPageSize);
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize).map((o) => Object.assign({}, o, {
    slotLabel: (slotMap.get(o.slotId) || { label: '' }).label,
  }));
  return { total: filtered.length, page, pageSize, items };
}

function makeSeedOrders() {
  const names = ['林晓', '陈晨', '赵一鸣', '何雨桐', '周航', '吴思远', '郑好', '许安宁'];
  const rows = [];
  let seq = 101;
  for (const s of DEFAULT_SLOTS) {
    const count = s.id === 's1' ? 4 : s.id === 's2' ? 3 : s.id === 's3' ? 2 : 3;
    for (let i = 0; i < count; i += 1) {
      rows.push({
        id: 'o' + seq,
        orderNo: 'BK-' + (1000 + seq),
        customer: names[(seq + i) % names.length],
        slotId: s.id,
        status: i === 1 && s.id === 's2' ? 'picked' : (i === 2 && s.id === 's4' ? 'cancelled' : 'booked'),
        pickupCode: '48' + String(100 + seq).slice(-3),
        revision: 0,
      });
      seq += 1;
    }
  }
  return rows;
}

module.exports = {
  DEFAULT_SLOTS, STATUSES, activeCount, remainingCapacity,
  rescheduleOrder, isValidPickupCode, pickupOrder, listOrders, makeSeedOrders,
};
