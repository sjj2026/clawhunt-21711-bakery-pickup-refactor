'use strict';
const { activeCount } = require('./schedule.cjs');

function buildSlotCard(slot, orders) {
  const used = activeCount(orders, slot.id);
  const remaining = Math.max(0, slot.capacity - used);
  let level = 'ok';
  if (remaining === 0) level = 'full';
  else if (slot.capacity > 0 && remaining / slot.capacity <= 0.25) level = 'tight';
  return {
    id: slot.id,
    label: slot.label,
    capacity: slot.capacity,
    used,
    remaining,
    remainingText: '剩 ' + remaining + ' 份',
    level,
  };
}

function diffSlotCards(prevCards, nextCards) {
  const prevById = new Map((prevCards || []).map((c) => [c.id, c]));
  const changedIds = [];
  const cards = nextCards.map((n) => {
    const p = prevById.get(n.id);
    if (p && p.label === n.label && p.capacity === n.capacity && p.used === n.used &&
        p.remaining === n.remaining && p.remainingText === n.remainingText && p.level === n.level) {
      return p;
    }
    changedIds.push(n.id);
    return n;
  });
  return { cards, changedIds };
}

module.exports = { buildSlotCard, diffSlotCards };
