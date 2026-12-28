'use strict';
function buildSlotCard(slot, orders) {
  const used = orders.filter((o) => o.slotId === slot.id && o.status !== 'cancelled').length;
  const remaining = Math.max(0, slot.capacity - used);
  const ratio = slot.capacity ? remaining / slot.capacity : 0;
  const level = remaining === 0 ? 'full' : (ratio <= 0.25 ? 'tight' : 'ok');
  return { id: slot.id, label: slot.label, capacity: slot.capacity, used, remaining, remainingText: '剩 ' + remaining + ' 份', level };
}
function sameCard(a, b) {
  const keys = ['id', 'label', 'capacity', 'used', 'remaining', 'level'];
  return keys.every((k) => a[k] === b[k]) && String(a.remainingText).includes(String(b.remaining));
}
function diffSlotCards(prevCards, nextCards) {
  const prevMap = new Map();
  (prevCards || []).forEach((p) => prevMap.set(p.id, p));
  const changedIds = [];
  const cards = nextCards.map((n) => {
    const prev = prevMap.get(n.id);
    if (prev && sameCard(prev, n)) return prev;
    changedIds.push(n.id);
    return n;
  });
  return { cards, changedIds };
}
module.exports = { buildSlotCard, diffSlotCards };
