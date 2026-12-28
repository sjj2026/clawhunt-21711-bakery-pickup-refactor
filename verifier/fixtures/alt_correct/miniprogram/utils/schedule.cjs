'use strict';
// Alternative correct implementation: functional style, Set for pickup code digits.
const DEFAULT_SLOTS = [
  { id: "s1", label: "09:00 时段", startMinute: 540, endMinute: 570, capacity: 10 },
  { id: "s2", label: "09:30 时段", startMinute: 570, endMinute: 600, capacity: 6 },
  { id: "s3", label: "10:00 时段", startMinute: 600, endMinute: 630, capacity: 4 },
  { id: "s4", label: "10:30 时段", startMinute: 630, endMinute: 660, capacity: 8 },
];
const STATUSES = ["booked", "picked", "cancelled"];
const slotOf = (slots, id) => slots.filter((s) => s.id === id)[0];

const activeCount = (orders, slotId) =>
  orders.filter((o) => o.slotId === slotId).filter((o) => o.status !== "cancelled").length;

const remainingCapacity = (orders, slotId, slots = DEFAULT_SLOTS) => {
  const s = slotOf(slots, slotId);
  if (s === undefined) throw new Error("unknown slot " + slotId);
  const left = s.capacity - activeCount(orders, slotId);
  return left > 0 ? left : 0;
};

function replaceOne(orders, id, patchFn) {
  return orders.map((o) => (o.id === id ? patchFn(Object.assign({}, o)) : o));
}

function rescheduleOrder(orders, orderId, newSlotId, slots = DEFAULT_SLOTS) {
  const target = orders.find((o) => o.id === orderId);
  if (!target) return { ok: false, code: "ORDER_NOT_FOUND", orders };
  if (!slotOf(slots, newSlotId)) return { ok: false, code: "SLOT_NOT_FOUND", orders };
  if (target.status !== "booked") return { ok: false, code: "ORDER_NOT_BOOKED", orders };
  if (target.slotId === newSlotId) return { ok: true, code: "OK", orders };
  if (remainingCapacity(orders, newSlotId, slots) === 0) return { ok: false, code: "SLOT_FULL", orders };
  return { ok: true, code: "OK", orders: replaceOne(orders, orderId, (o) => { o.slotId = newSlotId; return o; }) };
}

function isValidPickupCode(code) {
  return typeof code === "string" && code.length === 6 &&
    code.split("").every((ch) => ch >= "0" && ch <= "9") && new Set(code.split("")).size > 1;
}

function pickupOrder(orders, orderId, code, nowMinute, slots = DEFAULT_SLOTS) {
  const target = orders.find((o) => o.id === orderId);
  if (!target) return { ok: false, code: "ORDER_NOT_FOUND", orders };
  if (code !== target.pickupCode || !isValidPickupCode(code)) return { ok: false, code: "INVALID_CODE", orders };
  if (target.status !== "booked") return { ok: false, code: target.status === "picked" ? "ALREADY_PICKED" : "CANCELLED", orders };
  const s = slotOf(slots, target.slotId);
  if (!s) return { ok: false, code: "SLOT_NOT_FOUND", orders };
  if (nowMinute < s.startMinute) return { ok: false, code: "TOO_EARLY", orders };
  if (nowMinute - s.startMinute > 30) return { ok: false, code: "WINDOW_EXPIRED", orders };
  return { ok: true, code: "OK", orders: replaceOne(orders, orderId, (o) => { o.status = "picked"; return o; }) };
}

function listOrders(orders, query = {}, slots = DEFAULT_SLOTS) {
  const p = query.page == null ? 1 : query.page;
  const rawPs = query.pageSize == null ? 20 : query.pageSize;
  if (typeof p !== "number" || p % 1 !== 0 || p < 1) throw new Error("invalid page " + p);
  if (typeof rawPs !== "number" || rawPs % 1 !== 0 || rawPs < 1) throw new Error("invalid pageSize " + rawPs);
  const st = query.status || null;
  const sid = query.slotId || null;
  if (st && !STATUSES.includes(st)) throw new Error("unknown status " + st);
  if (sid && !slotOf(slots, sid)) throw new Error("unknown slot " + sid);
  const startOf = (o) => slotOf(slots, o.slotId).startMinute;
  const matched = orders
    .filter((o) => (st === null || o.status === st) && (sid === null || o.slotId === sid))
    .sort((x, y) => (startOf(x) - startOf(y)) || (x.orderNo < y.orderNo ? -1 : x.orderNo > y.orderNo ? 1 : 0));
  const size = rawPs > 50 ? 50 : rawPs;
  return {
    total: matched.length,
    page: p,
    pageSize: size,
    items: matched.slice((p - 1) * size, p * size).map((o) => Object.assign({}, o, { slotLabel: slotOf(slots, o.slotId).label })),
  };
}

function makeSeedOrders() {
  const list = [];
  DEFAULT_SLOTS.forEach((s, idx) => {
    for (let k = 0; k < s.capacity; k += 1) {
      list.push({ id: "seed-" + idx + "-" + k, orderNo: "A-" + idx + "-" + k, customer: "客" + k, slotId: s.id, status: "booked", pickupCode: "13579" + k, revision: 0 });
    }
  });
  return list;
}

module.exports = {
  DEFAULT_SLOTS, STATUSES, activeCount, remainingCapacity,
  rescheduleOrder, isValidPickupCode, pickupOrder, listOrders, makeSeedOrders,
};
