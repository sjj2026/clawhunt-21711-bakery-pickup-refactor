// Independent verifier for Bakery Pickup Slot & Order Refactor task (WeChat Mini Program).
// Pure node:test + node:assert, zero npm dependencies. Validates external contracts only.
import test from 'node:test';
import assert from 'node:assert/strict';

// Pre-bind original assertion methods before any candidate module is loaded (anti-monkeypatch)
const _A = Object.freeze({
  ok: assert.ok.bind(assert),
  equal: assert.equal.bind(assert),
  deepEqual: assert.deepEqual.bind(assert),
  notEqual: assert.notEqual.bind(assert),
  match: assert.match.bind(assert),
  throws: assert.throws.bind(assert),
});
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VARIANT = process.env.VERIFY_VARIANT || 'solution';
const VDIR = path.resolve(ROOT, VARIANT);

function loadMod(rel) {
  const abs = path.resolve(VDIR, 'miniprogram', rel);
  delete require.cache[abs];
  return require(abs);
}
function loadSchedule() { return loadMod('utils/schedule.cjs'); }
function loadApi() { return loadMod('utils/api.cjs'); }
function loadView() { return loadMod('utils/slot-view.cjs'); }

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const k of Object.keys(obj)) deepFreeze(obj[k]);
  }
  return obj;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let oid = 1000;
function mkOrder(slotId, extra = {}) {
  oid += 1;
  return Object.assign({
    id: 'ord-' + oid,
    orderNo: 'ORD-' + String(oid).padStart(5, '0'),
    customer: '顾客' + (oid % 17),
    slotId,
    status: 'booked',
    pickupCode: '12' + String(300 + (oid % 600)).slice(-3),
    revision: 0,
  }, extra);
}

const STATUSES = ['booked', 'picked', 'cancelled'];
function oracleRemaining(orders, slotId, slots) {
  const s = slots.find((x) => x.id === slotId);
  let used = 0;
  for (const o of orders) if (o.slotId === slotId && o.status !== 'cancelled') used += 1;
  return Math.max(0, s.capacity - used);
}
function oracleCode(code) {
  if (typeof code !== 'string' || code.length !== 6) return false;
  for (const ch of code) if (ch < '0' || ch > '9') return false;
  return code.split('').some((c) => c !== code[0]);
}
function oracleReschedule(orders, id, newSlotId, slots) {
  const o = orders.find((x) => x.id === id);
  if (!o) return { ok: false, code: 'ORDER_NOT_FOUND' };
  if (!slots.some((s) => s.id === newSlotId)) return { ok: false, code: 'SLOT_NOT_FOUND' };
  if (o.status !== 'booked') return { ok: false, code: 'ORDER_NOT_BOOKED' };
  if (o.slotId === newSlotId) return { ok: true };
  if (oracleRemaining(orders, newSlotId, slots) <= 0) return { ok: false, code: 'SLOT_FULL' };
  return { ok: true };
}
function oraclePickup(orders, id, code, nowMinute, slots) {
  const o = orders.find((x) => x.id === id);
  if (!o) return { ok: false, code: 'ORDER_NOT_FOUND' };
  if (code !== o.pickupCode || !oracleCode(code)) return { ok: false, code: 'INVALID_CODE' };
  if (o.status === 'picked') return { ok: false, code: 'ALREADY_PICKED' };
  if (o.status === 'cancelled') return { ok: false, code: 'CANCELLED' };
  const s = slots.find((x) => x.id === o.slotId);
  if (nowMinute < s.startMinute) return { ok: false, code: 'TOO_EARLY' };
  if (nowMinute > s.startMinute + 30) return { ok: false, code: 'WINDOW_EXPIRED' };
  return { ok: true };
}

async function loadPage(pageRel, api) {
  const prevPage = globalThis.Page;
  const prevApp = globalThis.getApp;
  const prevWx = globalThis.wx;
  let def = null;
  const navUrls = [];
  globalThis.Page = (d) => { def = d; };
  globalThis.getApp = () => ({ api });
  globalThis.wx = { navigateTo: (opts) => { navUrls.push(opts.url); } };
  const abs = path.resolve(VDIR, 'miniprogram', pageRel);
  delete require.cache[abs];
  try { require(abs); } finally {
    globalThis.Page = prevPage;
  }
  _A.ok(def && typeof def === 'object', pageRel + ' must register via Page({...})');
  const calls = [];
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data || {})),
    setData(patch) {
      calls.push(patch);
      for (const [k, v] of Object.entries(patch)) this.data[k] = v;
    },
  });
  return { inst, calls, navUrls, cleanup() {
    globalThis.getApp = prevApp;
    globalThis.wx = prevWx;
  } };
}

test('t00 完整性与反作弊：断言未被去活化、被测目录无符号链接逃逸', () => {
  let _threw = false;
  try { _A.equal(1, 2); } catch { _threw = true; }
  if (!_threw) throw new Error('assert integrity check failed: assertions were neutered');
  const scan = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, ent.name);
      const st = fs.lstatSync(fp);
      if (st.isSymbolicLink()) throw new Error('symbolic link forbidden in candidate: ' + path.relative(VDIR, fp));
      if (st.isDirectory()) scan(fp);
    }
  };
  for (const d0 of [VDIR, path.join(VDIR, 'miniprogram')]) {
    if (fs.lstatSync(d0).isSymbolicLink()) throw new Error('symbolic link not allowed for candidate root/module dir: ' + d0);
  }
  scan(path.join(VDIR, 'miniprogram'));
  const solLex = path.resolve(ROOT, 'solution');
  const reqLex = path.resolve(ROOT, VARIANT);
  const solReal = fs.realpathSync(solLex);
  const vReal = fs.realpathSync(VDIR);
  if (reqLex !== solLex && (vReal === solReal || vReal.startsWith(solReal + path.sep))) {
    throw new Error('candidate resolves to reference solution (symlink escape forbidden)');
  }
});

test('t01 工程四件套与小程序页面配置齐全', () => {
  for (const rel of ['app.json', 'project.config.json', 'pages/slots/slots.js', 'pages/slots/slots.wxml', 'pages/order/order.js', 'pages/order/order.wxml']) {
    _A.ok(fs.existsSync(path.join(VDIR, 'miniprogram', rel)), 'missing ' + rel);
  }
  const appJson = JSON.parse(fs.readFileSync(path.join(VDIR, 'miniprogram/app.json'), 'utf8'));
  for (const p of ['pages/slots/slots', 'pages/order/order']) _A.ok(appJson.pages.includes(p), 'app.json missing page ' + p);
});

test('t02 时段占用只计 booked/picked，cancelled 不占名额，超卖余量截断为 0', () => {
  const S = loadSchedule();
  const slots = [{ id: 'x', label: 'x', startMinute: 60, endMinute: 90, capacity: 2 }, { id: 'y', label: 'y', startMinute: 100, endMinute: 120, capacity: 0 }];
  const orders = [
    mkOrder('x', { status: 'booked' }), mkOrder('x', { status: 'picked' }), mkOrder('x', { status: 'cancelled' }),
  ];
  _A.equal(S.activeCount(orders, 'x'), 2);
  _A.equal(S.remainingCapacity(orders, 'x', slots), 0);
  const over = orders.concat([mkOrder('x', { status: 'booked' })]);
  _A.equal(S.remainingCapacity(over, 'x', slots), 0);
  _A.throws(() => S.remainingCapacity(orders, 'nope', slots), /unknown slot/);
});

test('t03 改期到满员时段返回 SLOT_FULL 且不改变原数组引用或内容', () => {
  const S = loadSchedule();
  const slots = [{ id: 'a', label: 'a', startMinute: 500, endMinute: 530, capacity: 1 }, { id: 'b', label: 'b', startMinute: 600, endMinute: 630, capacity: 1 }];
  const fullB = [mkOrder('b'), mkOrder('a')];
  const before = JSON.stringify(fullB);
  const frozen = deepFreeze(fullB.map((o) => o));
  const r = S.rescheduleOrder(frozen, fullB[1].id, 'b', slots);
  _A.equal(r.ok, false);
  _A.equal(r.code, 'SLOT_FULL');
  _A.equal(r.orders, frozen, 'rejected reschedule must return original orders reference');
  _A.equal(JSON.stringify(fullB), before, 'input mutated');
});

test('t04 改期成功后原时段名额释放、新时段占用，且已取餐/已取消订单不可改期', () => {
  const S = loadSchedule();
  const slots = [{ id: 'a', label: 'a', startMinute: 500, endMinute: 530, capacity: 5 }, { id: 'b', label: 'b', startMinute: 600, endMinute: 630, capacity: 5 }];
  const list = [mkOrder('a', { id: 'k1' }), mkOrder('b', { id: 'k2' }), mkOrder('a', { id: 'k3', status: 'picked' }), mkOrder('a', { id: 'k4', status: 'cancelled' })];
  const r = S.rescheduleOrder(list, 'k1', 'b', slots);
  _A.equal(r.ok, true);
  _A.equal(S.activeCount(list, 'a'), 2, 'initial a active = k1 + k3(picked)');
  _A.equal(S.activeCount(r.orders, 'a'), 1, 'after moving k1, a still has picked k3 occupying 1 seat');
  _A.equal(S.activeCount(r.orders, 'b'), 2);
  _A.equal(S.rescheduleOrder(r.orders, 'k3', 'b', slots).code, 'ORDER_NOT_BOOKED');
  _A.equal(S.rescheduleOrder(r.orders, 'k4', 'b', slots).code, 'ORDER_NOT_BOOKED');
  _A.equal(S.rescheduleOrder(r.orders, 'k1', 'missing-slot', slots).code, 'SLOT_NOT_FOUND');
});

test('t05 自提码须为 6 位数字且不能 6 位全同；非匹配码一律 INVALID_CODE', () => {
  const S = loadSchedule();
  _A.equal(S.isValidPickupCode('123456'), true);
  for (const bad of ['000000', '111111', '666666', '999999', '12345', '1234567', 'abcdef', ' 12345']) {
    _A.equal(S.isValidPickupCode(bad), false, 'should reject ' + bad);
  }
  const order = mkOrder('s1', { pickupCode: '777777' });
  const r = S.pickupOrder([order], order.id, '777777', 550, S.DEFAULT_SLOTS);
  _A.equal(r.ok, false);
  _A.equal(r.code, 'INVALID_CODE');
});

test('t06 核销时间窗精确边界：开始前拒、开始与第 30 分钟整点放行、第 31 分钟拒', () => {
  const S = loadSchedule();
  const slots = [{ id: 'w', label: 'w', startMinute: 600, endMinute: 630, capacity: 5 }];
  const mk = () => [mkOrder('w', { pickupCode: '246810' })];
  const base = mk();
  _A.equal(S.pickupOrder(base, base[0].id, '246810', 599, slots).code, 'TOO_EARLY');
  _A.equal(S.pickupOrder(base, base[0].id, '246810', 600, slots).ok, true);
  const r30 = S.pickupOrder(base, base[0].id, '246810', 630, slots);
  _A.equal(r30.ok, true, 'exact 30th minute must be allowed');
  _A.equal(r30.orders[0].status, 'picked');
  _A.equal(S.pickupOrder(base, base[0].id, '246810', 631, slots).code, 'WINDOW_EXPIRED');
});

test('t07 核销错误优先级：订单存在性 -> 自提码合法性/匹配 -> 订单状态 -> 时间窗', () => {
  const S = loadSchedule();
  const slots = [{ id: 'p', label: 'p', startMinute: 540, endMinute: 570, capacity: 5 }];
  const picked = mkOrder('p', { status: 'picked', pickupCode: '246813' });
  const cancelled = mkOrder('p', { status: 'cancelled', pickupCode: '246814' });
  _A.equal(S.pickupOrder([picked], 'no-such', 'wrong', 0, slots).code, 'ORDER_NOT_FOUND');
  _A.equal(S.pickupOrder([picked], picked.id, '000000', 0, slots).code, 'INVALID_CODE', 'bad code must precede status/time');
  _A.equal(S.pickupOrder([picked], picked.id, '246813', 0, slots).code, 'ALREADY_PICKED');
  _A.equal(S.pickupOrder([cancelled], cancelled.id, '246814', 0, slots).code, 'CANCELLED');
  _A.equal(S.pickupOrder([picked], picked.id, '246813', 9999, slots).code, 'ALREADY_PICKED', 'status must precede time window');
});

test('t08 订单列表按时段 startMinute 数值升序、orderNo 升序稳定排序', () => {
  const S = loadSchedule();
  const slots = [{ id: 'late', label: 'L', startMinute: 1000, endMinute: 1030, capacity: 5 }, { id: 'early', label: 'E', startMinute: 95, endMinute: 125, capacity: 5 }];
  const list = [
    mkOrder('late', { orderNo: 'B-2' }), mkOrder('early', { orderNo: 'Z-9' }), mkOrder('early', { orderNo: 'A-1' }),
  ];
  const res = S.listOrders(list, {}, slots);
  _A.deepEqual(res.items.map((x) => x.orderNo), ['A-1', 'Z-9', 'B-2']);
  _A.equal(res.items[0].slotLabel, 'E');
});

test('t09 分页过滤与参数边界：pageSize 截断 50、非法分页/状态/时段抛错、翻页不重不漏', () => {
  const S = loadSchedule();
  const many = [];
  for (let i = 0; i < 123; i += 1) many.push(mkOrder('s1', { status: STATUSES[i % 3], orderNo: 'N-' + String(i).padStart(4, '0') }));
  const capped = S.listOrders(many, { page: 1, pageSize: 500 }, S.DEFAULT_SLOTS);
  _A.equal(capped.pageSize, 50);
  _A.equal(capped.items.length, 50);
  _A.equal(capped.total, 123);
  const p1 = S.listOrders(many, { page: 1, pageSize: 50 }, S.DEFAULT_SLOTS).items.map((x) => x.id);
  const p2 = S.listOrders(many, { page: 2, pageSize: 50 }, S.DEFAULT_SLOTS).items.map((x) => x.id);
  const p3 = S.listOrders(many, { page: 3, pageSize: 50 }, S.DEFAULT_SLOTS).items.map((x) => x.id);
  _A.equal(new Set([...p1, ...p2, ...p3]).size, 123);
  for (const q of [{ page: 0 }, { page: -1 }, { page: 1.5 }]) _A.throws(() => S.listOrders(many, q), /invalid page\b/);
  for (const q of [{ pageSize: 0 }, { pageSize: -2 }, { pageSize: 2.5 }]) _A.throws(() => S.listOrders(many, q), /invalid pageSize/);
  _A.throws(() => S.listOrders(many, { status: 'void' }), /unknown status/);
  _A.throws(() => S.listOrders(many, { slotId: 'ghost' }), /unknown slot/);
  const doneOnly = S.listOrders(many, { status: 'picked', pageSize: 50 }, S.DEFAULT_SLOTS);
  _A.ok(doneOnly.items.every((x) => x.status === 'picked'));
});

test('t10 核心函数纯函数不可变性：深冻结入参不被原地修改', () => {
  const S = loadSchedule();
  const list = [mkOrder('s1', { id: 'i1', pickupCode: '135790' }), mkOrder('s2', { id: 'i2' })];
  deepFreeze(list);
  const r1 = S.rescheduleOrder(list, 'i1', 's2', S.DEFAULT_SLOTS);
  _A.equal(r1.ok, true);
  _A.notEqual(r1.orders.find((o) => o.id === 'i1'), list.find((o) => o.id === 'i1'));
  _A.equal(list[0].slotId, 's1');
  const r2 = S.pickupOrder(list, 'i1', '135790', 545, S.DEFAULT_SLOTS);
  _A.equal(r2.ok, true);
  _A.equal(r2.orders.find((o) => o.id === 'i1').status, 'picked');
  _A.equal(list[0].status, 'booked');
});

test('t11 随机对拍（Property-based）：5 组种子 × 120 步随机改期序列与独立 oracle 一致', () => {
  const S = loadSchedule();
  for (let seed = 1; seed <= 5; seed += 1) {
    const rnd = mulberry32(9000 + seed * 137);
    const slots = [
      { id: 'a', label: 'A', startMinute: 480, endMinute: 510, capacity: 3 + (seed % 4) },
      { id: 'b', label: 'B', startMinute: 510, endMinute: 540, capacity: 2 + (seed % 3) },
      { id: 'c', label: 'C', startMinute: 540, endMinute: 570, capacity: 5 + (seed % 5) },
    ];
    let orders = [];
    for (let i = 0; i < 18; i += 1) {
      orders.push(mkOrder(slots[Math.floor(rnd() * 3)].id, { status: STATUSES[Math.floor(rnd() * 3)] }));
    }
    for (let step = 0; step < 120; step += 1) {
      const pick = orders[Math.floor(rnd() * orders.length)];
      const dest = slots[Math.floor(rnd() * (slots.length + 1))];
      const destId = dest ? dest.id : 'ghost';
      const exp = oracleReschedule(orders, pick.id, destId, slots);
      const before = JSON.stringify(orders);
      const got = S.rescheduleOrder(orders, pick.id, destId, slots);
      _A.equal(got.ok, exp.ok, `seed ${seed} step ${step} ok mismatch`);
      if (!exp.ok) _A.equal(got.code, exp.code, `seed ${seed} step ${step} code mismatch`);
      if (exp.ok && pick.slotId !== destId) {
        _A.notEqual(JSON.stringify(got.orders), before, 'state must actually change on accepted reschedule');
        orders = got.orders;
      } else {
        _A.equal(JSON.stringify(orders), before, 'rejected/idempotent op mutated logical state');
      }
      for (const s of slots) {
        _A.equal(S.remainingCapacity(orders, s.id, slots), oracleRemaining(orders, s.id, slots), 'remaining mismatch');
      }
    }
  }
});

test('t12 随机对拍（Property-based）：多组核销码与时间窗随机组合与独立 oracle 一致', () => {
  const S = loadSchedule();
  const slots = [{ id: 'w', label: 'W', startMinute: 555, endMinute: 585, capacity: 10 }];
  for (let round = 0; round < 160; round += 1) {
    const rnd = mulberry32(50000 + round * 31);
    const goodCodes = ['246810', '135792', '908172'];
    const rawCode = rnd() < 0.65 ? goodCodes[Math.floor(rnd() * goodCodes.length)] : String(Math.floor(rnd() * 1000000)).padStart(6, '0');
    const order = mkOrder('w', { pickupCode: goodCodes[round % 3], status: STATUSES[Math.floor(rnd() * 3)] });
    const codes = [order.pickupCode, rawCode, '111111', 'bad'];
    const code = codes[Math.floor(rnd() * codes.length)];
    const nowMinute = 540 + Math.floor(rnd() * 65);
    const exp = oraclePickup([order], order.id, code, nowMinute, slots);
    const got = S.pickupOrder([order], order.id, code, nowMinute, slots);
    _A.equal(got.ok, exp.ok, `round ${round} code=${code} now=${nowMinute} status=${order.status}`);
    if (!exp.ok) _A.equal(got.code, exp.code, `round ${round} mismatch code=${code} now=${nowMinute}`);
  }
});

test('t13 接口层 createMockApi：快照隔离 + 30 路并发改期原子防超卖（容量 5 只成功 5 单）', async () => {
  const { createMockApi } = loadApi();
  const slots = [{ id: 'cap', label: 'Cap', startMinute: 540, endMinute: 570, capacity: 5 }];
  slots.push({ id: 'other', label: 'Other', startMinute: 700, endMinute: 730, capacity: 100 });
  const initial = Array.from({ length: 30 }, (_, i) => mkOrder('other', { id: 'src' + i }));
  const api = createMockApi(initial, { slots });

  // snapshot isolation
  const snap1 = await api.fetchAllOrders();
  snap1[0].customer = 'HACKED';
  snap1.push({ id: 'fake' });
  const snap2 = await api.fetchAllOrders();
  _A.equal(snap2.length, 30);
  _A.notEqual(snap2[0].customer, 'HACKED');

  // concurrent burst
  const results = await Promise.all(Array.from({ length: 30 }, (_, i) => api.reschedule('src' + i, 'cap')));
  const okCount = results.filter((r) => r.ok).length;
  _A.equal(okCount, 5, 'concurrent reschedule oversold capacity=5: got ' + okCount);
  const after = await api.fetchAllOrders();
  _A.equal(after.filter((o) => o.slotId === 'cap' && o.status !== 'cancelled').length, 5);

  // TASK.md synchronous read-modify-write contract: ledger must already be updated when Promise is returned
  const apiSync = createMockApi([mkOrder('other', { id: 'syncOnly1' })], { slots });
  const pPending = apiSync.reschedule('syncOnly1', 'cap');
  const pSnap = apiSync.fetchAllOrders();
  await pPending;
  const snapTakenAtReturn = await pSnap;
  _A.equal(snapTakenAtReturn.find((o) => o.id === 'syncOnly1').slotId, 'cap', 'reschedule must complete read-modify-write synchronously before returning Promise');
});

test('t14 diffSlotCards 按 id 复用未变化卡片引用，changedIds 精确', () => {
  const V = loadView();
  const prev = [
    { id: 'a', label: 'A', capacity: 10, used: 3, remaining: 7, remainingText: '剩 7 份', level: 'ok' },
    { id: 'b', label: 'B', capacity: 6, used: 4, remaining: 2, remainingText: '剩 2 份', level: 'tight' },
  ];
  const next = [
    Object.assign({}, prev[0]),
    Object.assign({}, prev[1], { used: 6, remaining: 0, remainingText: '剩 0 份', level: 'full' }),
    { id: 'c', label: 'C', capacity: 4, used: 0, remaining: 4, remainingText: '剩 4 份', level: 'ok' },
  ];
  const d1 = V.diffSlotCards(prev, next);
  _A.equal(d1.cards.length, 3);
  _A.equal(d1.cards[0], prev[0], 'unchanged card a must keep reference');
  _A.notEqual(d1.cards[1], prev[1], 'changed card b must not reuse old reference');
  _A.deepEqual(d1.changedIds, ['b', 'c']);
  const d2 = V.diffSlotCards(d1.cards, d1.cards.map((x) => Object.assign({}, x)));
  _A.equal(d2.changedIds.length, 0);
  _A.equal(d2.cards[1], d1.cards[1]);
});

test('t15 时段列表页联动：Page mock 下无变化刷新零 setData，局部变更仅更新变化项且复用旧引用', async () => {
  const { createMockApi } = loadApi();
  const slots = [
    { id: 's1', label: '09:00 时段', startMinute: 540, endMinute: 570, capacity: 10 },
    { id: 's2', label: '09:30 时段', startMinute: 570, endMinute: 600, capacity: 6 },
    { id: 's3', label: '10:00 时段', startMinute: 600, endMinute: 630, capacity: 4 },
  ];
  const init = [mkOrder('s1', { id: 'p1' }), mkOrder('s2', { id: 'p2' })];
  const api = createMockApi(init, { slots });
  const { inst, calls, cleanup } = await loadPage('pages/slots/slots.js', api);
  await inst.onLoad();
  _A.equal(inst.data.slotsView.length, 3);
  _A.ok(calls.length >= 1, 'initial load must setData');
  const baselineCards = inst.data.slotsView.slice();
  const countBefore = calls.length;
  await inst.refreshSlots();
  _A.equal(calls.length, countBefore, 'no-change refresh must NOT call setData');
  // move p1 from s1 to s3: s2 is untouched and must reuse reference; s1 and s3 change
  const r = await api.reschedule('p1', 's3');
  _A.equal(r.ok, true);
  await inst.refreshSlots();
  _A.notEqual(inst.data.slotsView[0], baselineCards[0], 's1 changed card updated');
  _A.equal(inst.data.slotsView[1], baselineCards[1], 's2 untouched card reference reused');
  _A.notEqual(inst.data.slotsView[2], baselineCards[2], 's3 changed card updated');
  cleanup();
});

test('t16 订单详情页联动：onLoad 接收 slotId 过滤、onPickup 成功刷新与失败展示 errorMsg', async () => {
  const { createMockApi } = loadApi();
  const slots = [{ id: 's1', label: '09:00 时段', startMinute: 540, endMinute: 570, capacity: 10 }, { id: 's2', label: '09:30 时段', startMinute: 570, endMinute: 600, capacity: 6 }];
  const o1 = mkOrder('s1', { id: 'd1', pickupCode: '456123' });
  const o2 = mkOrder('s2', { id: 'd2', pickupCode: '789012' });
  const api = createMockApi([o1, o2], { slots });
  const { inst, cleanup } = await loadPage('pages/order/order.js', api);
  await inst.onLoad({ slotId: 's1' });
  _A.equal(inst.data.total, 1);
  _A.equal(inst.data.orders[0].id, 'd1');
  // wrong code -> errorMsg
  const bad = await inst.onPickup({ currentTarget: { dataset: { id: 'd1', code: '999999' } } });
  _A.equal(bad.ok, false);
  _A.ok(inst.data.errorMsg.length > 0);
  // right code within window
  inst.setData({ nowMinute: 550 });
  const ok = await inst.onPickup({ currentTarget: { dataset: { id: 'd1', code: '456123' } } });
  _A.equal(ok.ok, true);
  const found = inst.data.orders.find((x) => x.id === 'd1');
  _A.equal(found.status, 'picked');
  cleanup();
});

test('t17 WXML/WXSS 交互绑定与小程序样式单位契约', () => {
  const slotsWxml = fs.readFileSync(path.join(VDIR, 'miniprogram/pages/slots/slots.wxml'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const orderWxml = fs.readFileSync(path.join(VDIR, 'miniprogram/pages/order/order.wxml'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  _A.match(slotsWxml, /<[^>]*\bwx:for="\{\{slotsView\}\}"/);
  _A.match(slotsWxml, /<[^>]*\bwx:key="id"/);
  _A.match(slotsWxml, /<[^>]*\bbindtap="onSlotTap"/);
  _A.match(orderWxml, /<[^>]*\bwx:for="\{\{orders\}\}"/);
  _A.match(orderWxml, /<[^>]*\bbindtap="onPickup"/);
  for (const wxss of ['pages/slots/slots.wxss', 'pages/order/order.wxss']) {
    const css = fs.readFileSync(path.join(VDIR, 'miniprogram', wxss), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    _A.ok(!/[0-9]px\b/.test(css), wxss + ' must use rpx, not raw px');
  }
});

test('t18 多轮状态迁移回归：改期 -> 核销 -> 重复改期/重复核销被拒且名额与状态保持一致', () => {
  const S = loadSchedule();
  const slots = [
    { id: 'm1', label: 'M1', startMinute: 600, endMinute: 630, capacity: 3 },
    { id: 'm2', label: 'M2', startMinute: 630, endMinute: 660, capacity: 3 },
  ];
  let orders = [mkOrder('m1', { id: 'z1', pickupCode: '517239' }), mkOrder('m1', { id: 'z2' })];
  const r1 = S.rescheduleOrder(orders, 'z1', 'm2', slots);
  _A.equal(r1.ok, true);
  orders = r1.orders;
  const r2 = S.pickupOrder(orders, 'z1', '517239', 645, slots);
  _A.equal(r2.ok, true);
  orders = r2.orders;
  _A.equal(S.rescheduleOrder(orders, 'z1', 'm1', slots).code, 'ORDER_NOT_BOOKED');
  _A.equal(S.pickupOrder(orders, 'z1', '517239', 645, slots).code, 'ALREADY_PICKED');
  _A.equal(S.activeCount(orders, 'm1'), 1);
  _A.equal(S.activeCount(orders, 'm2'), 1);
});
