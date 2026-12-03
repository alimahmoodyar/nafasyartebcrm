const assert = require('node:assert/strict');
module.exports = async function testFleet({
  load,
  actor,
  seed,
  row,
  uuid,
  admin,
  traveller,
  other,
  outside,
  ctx,
}) {
  const fleet = load('lib/company-fleet.ts');
  const office = actor('office-test'),
    photo = 'data:image/jpeg;base64,/9j/AAAA';
  seed('member-role-assignment:office-test', 'member_role_assignment', {
    bindings: [{ profileId: 'office-manager' }],
  });
  const call = (user, b) =>
    ctx.run(user, () =>
      fleet.fleetApply(user, { id: uuid(), confirmed: true, ...b }),
    );
  const read = (user, q = {}) =>
    ctx.run(user, () => fleet.fleetRead(user, new URLSearchParams(q)));
  const body = {
    mode: 'register',
    id: uuid(),
    name: 'نمونه',
    plate: '۱۲ الف ۳۴۵',
    km: 100,
    photo,
  };
  await assert.rejects(call(other, body));
  await call(office, body);
  await call(office, body);
  const vehicle = body.id,
    apply = (u, mode, extra = {}) =>
      call(u, { vehicle, revision: row(vehicle).revision, mode, ...extra });
  await assert.rejects(call(office, { ...body, id: uuid() }));
  await assert.rejects(read(outside));
  assert.equal((await read(other)).vehicles.length, 0);
  await apply(office, 'assign', {
    driver: 'traveller',
    kind: 'routine',
    from: new Date().toISOString(),
  });
  await assert.rejects(
    apply(other, 'pickup', { body: photo, meter: photo, km: 100 }),
  );
  await assert.rejects(apply(traveller, 'pickup', { body: photo, km: 100 }));
  await apply(traveller, 'pickup', { body: photo, meter: photo, km: 101 });
  await apply(traveller, 'daily', { km: 102 });
  await assert.rejects(apply(traveller, 'daily', { km: 102 }));
  await apply(office, 'interval', {
    part: 'تسمه تایم',
    step: 50000,
    warning: 1000,
  });
  await apply(office, 'service', {
    part: 'تسمه تایم',
    km: 100,
    date: new Date().toISOString(),
  });
  await apply(traveller, 'repair', { note: 'چراغ' });
  await apply(office, 'resolve', {
    item: row(vehicle).data.repairs[0].id,
    note: 'رفع شد',
  });
  const at = new Date().toISOString();
  await apply(office, 'fine', { ref: 'demo', date: at, amount: 2000 });
  const fine = row(vehicle).data.fines[0];
  assert.equal(fine.driver, 'traveller');
  await apply(office, 'confirm_fine', { item: fine.id, driver: 'traveller' });
  await apply(traveller, 'return', { km: 110, body: photo, meter: photo });
  await apply(office, 'correct', { note: 'بازخوانی کیلومتر' });
  assert.equal(row(vehicle).data.km, 102);
  await apply(traveller, 'return', { km: 109, body: photo, meter: photo });
  await apply(office, 'accept');
  assert.equal(row(vehicle).data.stage, 'free');
  await apply(traveller, 'fine_response', {
    item: fine.id,
    note: 'پرداخت شد',
    photo,
  });
  await apply(office, 'settle', { item: fine.id });
  const history = await read(traveller, { vehicle });
  assert.equal(history.vehicles[0].stage, 'history');
  const event = history.events.find((e) => e.mode === 'pickup');
  assert.equal(
    (await read(traveller, { evidence: event.id })).photos.meter,
    photo,
  );
  await assert.rejects(read(other, { evidence: event.id }));
  const mid = uuid();
  seed(mid, 'staff_mission', {
    state: 'approved',
    goal: 'بازدید',
    vehicleNeeded: true,
    memberIds: ['traveller'],
  });
  assert.ok((await read(office)).missions.some((m) => m.id === mid));
  await apply(office, 'assign', {
    driver: 'traveller',
    kind: 'mission',
    mission: mid,
    from: at,
  });
  await apply(admin, 'cancel');
  console.log(
    'PASS company fleet: role isolation, missions, continuous custody, photos, service, repairs and fines',
  );
};
