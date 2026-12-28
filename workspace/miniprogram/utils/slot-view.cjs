'use strict';
function buildSlotCard(slot, orders) {
  const used = orders.filter((o) => o.slotId === slot.id).length;
  const remaining = Math.max(0, slot.capacity - used);
  return {
    id: slot.id, label: slot.label, capacity: slot.capacity,
    used, remaining,
    remainingText: '剩 ' + remaining + ' 份',
    level: remaining === 0 ? 'full' : (slot.capacity && remaining / slot.capacity <= 0.25 ? 'tight' : 'ok'),
  };
}
function diffSlotCards(prevCards, nextCards) {
  return { cards: nextCards.map((n) => Object.assign({}, n)), changedIds: nextCards.map((n) => n.id) };
}
module.exports = { buildSlotCard, diffSlotCards };
