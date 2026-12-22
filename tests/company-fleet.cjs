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
  const {fleetAlerts}=load('lib/fleet-alerts.ts');
  const {documentState}=load('lib/fleet-documents.ts');
  const atDay=d=>new Date('2027-01-'+String(d).padStart(2,'0')+'T12:00:00Z');
  const alerts=(u,d)=>fleetAlerts(u,atDay(d));
  const first={id:uuid(),documentKind:'third',issuer:'بیمه نمونه',ref:'P-1',start:'2026-01-31',end:'2027-01-31',amount:1200000,discount:12.5,photo};
  const rev=row(vehicle).revision;
  await assert.rejects(apply(traveller,'document',first));
  await assert.rejects(apply(office,'document',{...first,start:'2026-02-29'}));
  await assert.rejects(apply(office,'document',{...first,discount:110}));
  await apply(office,'document',first);
  await apply(office,'document',{...first,revision:rev});
  await assert.rejects(apply(office,'document',{...first,id:uuid(),revision:rev}));
  assert.equal(row(vehicle).revision,rev+1);
  assert.equal(row(vehicle).data.stage,'held');
  assert.equal(row(vehicle).data.km,102);
  assert.equal(JSON.stringify(await read(traveller,{vehicle})).includes('P-1'),false);
  await assert.rejects(read(traveller,{vehicle,documentKind:'third'}));
  await assert.rejects(read(traveller,{evidence:'fleet-event:'+first.id}));
  assert.equal((await read(office,{evidence:'fleet-event:'+first.id})).photos.document,photo);
  assert.equal((await alerts(other,1)).length,0);
  assert.equal((await fleetAlerts(office,new Date('2026-12-31T20:29:59Z'))).length,0);
  assert.equal((await fleetAlerts(office,new Date('2026-12-31T20:30:00Z'))).length,1);
  for(const [d,phase] of [[1,'30'],[2,'30'],[16,'15'],[24,'7'],[30,'1'],[31,'today']]){
    const list=await alerts(office,d);
    assert.equal(list.length,1);
    assert.equal(list[0].key,first.id+':'+phase);
    assert.equal(list[0].days,31-d);
  }
  for(const day of ['2027-02-01','2027-02-02']){
    assert.equal((await fleetAlerts(office,new Date(day)))[0].key,first.id+':'+day);
  }
  await apply(office,'document',{...first,id:uuid(),documentKind:'body',ref:'B1'});
  await assert.rejects(apply(office,'document',{...first,id:uuid(),documentKind:'inspection'}));
  await apply(office,'document',{...first,id:uuid(),discount:undefined,documentKind:'inspection',ref:'I1'});
  assert.equal((await alerts(office,1)).length,3);
  const renewed={...first,id:uuid(),ref:'P-2',start:'2027-02-01',end:'2028-01-31'};
  await assert.rejects(apply(office,'document',renewed));
  await assert.rejects(apply(office,'document',{...first,id:uuid(),item:first.id}));
  await apply(office,'document',{...renewed,item:first.id});
  assert.equal((await alerts(office,1)).length,2);
  assert.equal(documentState(row(vehicle).data.documents.third,'2027-01-30').group,'valid');
  assert.equal(documentState({...renewed,priorEnd:'2027-01-29',priorStart:first.start},'2027-01-30').group,'expired');
  const h=await read(office,{vehicle,documentKind:'third'});
  assert.equal(h.history.length,2);
  assert.equal(h.history[0].document.ref,'P-2');
  assert.equal(h.history[0].actorId,office.userId);
  assert.equal(h.history[1].document.ref,'P-1');
  assert.equal((await read(office,{vehicle})).vehicles[0].documents.body.ref,'B1');
  assert.equal((await read(traveller,{vehicle})).events.some(x=>x.document),false);
  assert.equal((await read(admin,{vehicle,documentKind:'third'})).history.length,2);
  assert.equal((await alerts({...admin,actingRole:{id:'office-manager'}},1)).length,2);
  assert.equal((await alerts({...admin,actingRole:{id:'treasurer'}},1)).length,0);
  console.log('PASS vehicle insurance, inspection, renewal, access, photos, Tehran alerts and gaps');
  await require('./fleet-costs.cjs')({load,ctx,actor,seed,uuid,row,office,other,traveller,admin,vehicle,photo});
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
  if(process.env.FLEET_QA_IMAGES) await require('./fleet-documents-browser.cjs')({load,ctx,office,traveller,admin});
  for(const kind of ['inspection','body']){
    const old=row(vehicle).data.documents[kind];
    const change={...renewed,id:uuid(),item:old.id,documentKind:kind,discount:undefined};
    await apply(office,'document',change);
    const list=await read(office,{vehicle,documentKind:kind});
    assert.equal(list.history.length,2);
    assert.equal(list.history[0].previous,old.id);
  }
  assert.equal((await alerts(office,1)).filter(x=>x.vehicle===vehicle).length,0);
  for(let i=0;i<11;i++){
    const old=row(vehicle).data.documents.inspection;
    await apply(office,'document',{id:uuid(),documentKind:'inspection',item:old.id,issuer:'مرکز نمونه',ref:'I'+(i+5),start:old.end,end:(2029+i)+'-01-31'});
  }
  const pages=await Promise.all([0,1].map(page=>read(office,{vehicle,documentKind:'inspection',page})));
  assert.equal(pages[0].more,true);assert.equal(pages[1].more,false);
  assert.equal(new Set(pages.flatMap(p=>p.history.map(e=>e.id))).size,13);
  for(let i=0;i<23;i++){
    const id=uuid();
    seed(id,'fleet_vehicle',{name:'sample',plate:'test-'+i,documents:{third:{id:uuid(),start:first.start,end:first.end}}});
  }
  const page0=await fleetAlerts(office,atDay(1));
  const page1=await fleetAlerts(office,atDay(1),1);
  assert.equal(page0.length,21);
  assert.equal(new Set(page0.slice(0,20).concat(page1).map(a=>a.key)).size,20+page1.length);
  console.log('PASS independent renewal of all three documents and history/alert pagination');
  console.log(
    'PASS company fleet: role isolation, missions, continuous custody, photos, service, repairs and fines',
  );
};
