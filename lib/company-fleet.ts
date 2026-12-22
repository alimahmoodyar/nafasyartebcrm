import {isIsoDay,localDay} from './persian-date';
import {kinds, type DocumentKind, type FleetDocument} from './fleet-documents';
import { storage } from './storage';
import { AccessError } from './authorization';
import {
  internalMissionMember,
  missionActor,
  missionRow,
  missionUuid,
} from './staff-missions';
import type { Session } from './permissions';

export const fleetModes = [
  'document',
  'register',
  'assign',
  'cancel',
  'pickup',
  'daily',
  'reading',
  'return',
  'accept',
  'correct',
  'workshop',
  'release',
  'interval',
  'service',
  'repair',
  'resolve',
  'fine',
  'confirm_fine',
  'fine_response',
  'settle',
] as const;
const officeRole = 'office-manager';
const parts = [
  'روغن موتور',
  'فیلتر روغن',
  'فیلتر هوا',
  'فیلتر کابین',
  'فیلتر سوخت',
  'تسمه تایم',
];
const fail = (msg: string, status = 400): never => {
  throw new AccessError(msg, status);
};
function word(value: unknown, max = 200) {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    return fail('اطلاعات متنی معتبر وارد کنید.');
  return value.trim();
}
function number(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    return fail('عدد صحیح و غیرمنفی وارد کنید.');
  return value;
}
function date(value: unknown) {
  const t = Date.parse(word(value, 40));
  if (!Number.isFinite(t)) return fail('زمان معتبر لازم است.');
  return new Date(t).toISOString();
}
function photo(value: unknown) {
  const img = word(value, 110000);
  if (!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(img))
    return fail('عکس معتبر لازم است.');
  return img;
}
async function actor(user: Session) {
  const a = await missionActor(user);
  const binding = await missionRow(
    'member-role-assignment:' + a.id,
    'member_role_assignment',
  );
  const manager =
    a.admin ||
    (user.actingRole || user.profileReview
      ? (user.actingRole || user.profileReview)?.id === officeRole
      : binding?.data.bindings?.some((x: any) => x.profileId === officeRole));
  return { a, manager: !!manager, binding };
}
function insert(id: string, type: string, data: unknown, now: string) {
  return storage()
    .prepare(
      'INSERT INTO flow_entities(id,type,data,revision,created,updated) VALUES(?,?,?,1,?,?)',
    )
    .bind(id, type, JSON.stringify(data), now, now);
}
export async function fleetRead(user: Session, q: URLSearchParams) {
  const { a, manager } = await actor(user),
    db = storage(),
    vehicle = q.get('vehicle'),
    evidence = q.get('evidence');
  if (q.get('entry') === '1') {
    const has =
      manager ||
      !!(await db
        .prepare(
          "SELECT 1 FROM flow_entities WHERE type IN ('fleet_vehicle','fleet_event') AND json_extract(data,'$.driver')=? LIMIT 1",
        )
        .bind(a.id)
        .first());
    return { visible: has, manager };
  }
  if (q.has('documentKind')) {
    if (!manager) fail('دسترسی ندارید.',403);
    const kind = q.get('documentKind') as DocumentKind;
    const page = Number(q.get('page') ?? 0);
    if(!kinds.includes(kind) || !Number.isSafeInteger(page) || page<0 || page>100000)
      fail('نوع مدرک یا صفحه معتبر نیست.');
    const key = missionUuid(vehicle);
    const rs = await db.prepare(
      "SELECT id,data,created FROM flow_entities WHERE type='fleet_event' AND json_extract(data,'$.vehicle')=? AND json_extract(data,'$.mode')='document' AND json_extract(data,'$.documentKind')=? ORDER BY json_extract(data,'$.document.end') DESC,id DESC LIMIT 11 OFFSET ?",
    ).bind(key,kind,page*10).all<any>();
    return {history:rs.results.slice(0,10).map(r=>({id:r.id,at:r.created,...JSON.parse(r.data)})),more:rs.results.length>10};
  }
  if (evidence) {
    const event = await missionRow(evidence, 'fleet_event');
    if (!event || (!manager && (!a.id || event.data.driver !== a.id)))
      fail('دسترسی ندارید.', 403);
    const attachments = await missionRow(
      'fleet-photo:' + event.data.photoId,
      'fleet_photo',
    );
    return { photos: attachments?.data || {} };
  }
  const clause = manager
    ? ''
    : " AND (json_extract(data,'$.driver')=? OR id IN(SELECT json_extract(data,'$.vehicle') FROM flow_entities WHERE type='fleet_event' AND json_extract(data,'$.driver')=?))";
  const rows = await db
    .prepare(
      "SELECT id,revision,data FROM flow_entities WHERE type='fleet_vehicle'" +
        clause +
        ' ORDER BY created DESC',
    )
    .bind(...(manager ? [] : [a.id, a.id]))
    .all<any>();
  const vehicles = rows.results.map((r) => {
    const d = JSON.parse(r.data);
    const ownFines = (d.fines || []).filter(
      (f: any) => f.driver === a.id && f.confirmed,
    );
    if (!manager && d.driver !== a.id)
      return {
        id: r.id,
        revision: r.revision,
        name: d.name,
        plate: d.plate,
        stage: 'history',
        fines: ownFines,
      };
    return {
      id: r.id,
      revision: r.revision,
      ...d,
      ...(!manager ? { repairs: undefined, documents: undefined, fines: ownFines } : {}),
    };
  });
  let events: any[] = [];
  if (vehicle && vehicles.some((v) => v.id === vehicle)) {
    const rs = await db
      .prepare(
        "SELECT id,data,created FROM flow_entities WHERE type='fleet_event' AND json_extract(data,'$.vehicle')=? AND json_extract(data,'$.mode') IS NOT 'document'" +
          (manager ? '' : " AND json_extract(data,'$.driver')=?") +
          ' ORDER BY created DESC LIMIT 100',
      )
      .bind(vehicle, ...(manager ? [] : [a.id]))
      .all<any>();
    events = rs.results.map((r) => ({
      id: r.id,
      at: r.created,
      ...JSON.parse(r.data),
    }));
  }
  const members = manager
    ? (
        await db
          .prepare(
            "SELECT id,name,status,permissions FROM app_members WHERE status='active' ORDER BY name",
          )
          .all<any>()
      ).results
        .filter(internalMissionMember)
        .map((m) => ({ id: m.id, name: m.name }))
    : [];
  const missions = manager
    ? (
        await db
          .prepare(
            "SELECT id,data FROM flow_entities WHERE type='staff_mission' AND json_extract(data,'$.vehicleNeeded')=1 AND json_extract(data,'$.state') IN ('approved','travelling') AND id NOT IN(SELECT json_extract(data,'$.mission') FROM flow_entities WHERE type='fleet_vehicle' AND json_extract(data,'$.mission') IS NOT NULL AND json_extract(data,'$.stage')!='free') AND NOT EXISTS(SELECT 1 FROM flow_entities e WHERE e.type='fleet_event' AND json_extract(e.data,'$.mission')=flow_entities.id AND json_extract(e.data,'$.mode') IN ('accept','workshop')) ORDER BY updated DESC",
          )
          .all<any>()
      ).results.map((r) => {
        const d = JSON.parse(r.data);
        return {
          id: r.id,
          title: d.goal,
          members: d.memberIds,
          scheduledBy: d.vehicleScheduledBy,
          from: d.vehicleFrom,
          to: d.vehicleTo,
        };
      })
    : [];
  return { today:localDay(), vehicles, events, manager, me: a.id, members, missions, parts };
}
export async function fleetApply(user: Session, b: any) {
  const { a, manager, binding } = await actor(user),
    db = storage(),
    op = missionUuid(b.id),
    mode = b.mode;
  if (!fleetModes.includes(mode) || b.confirmed !== true)
    fail('تأیید عملیات لازم است.');
  const payload = Array.from(
    new Uint8Array(
      await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(JSON.stringify(b)),
      ),
    ),
  )
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  const previous = await db
    .prepare('SELECT kind,payload,actor FROM inventory_operations WHERE id=?')
    .bind(op)
    .first<any>();
  if (previous) {
    if (
      previous.kind !== 'fleet_' + mode ||
      previous.payload !== payload ||
      previous.actor !== user.userId
    )
      fail('شناسهٔ عملیات تکراری است.', 409);
    return { id: op };
  }
  const id = mode === 'register' ? op : missionUuid(b.vehicle),
    row = mode === 'register' ? null : await missionRow(id, 'fleet_vehicle');
  if (mode !== 'register' && (!row || row.revision !== b.revision))
    fail('اطلاعات خودرو تغییر کرده است. صفحه را تازه کنید.', 409);
  let d = row?.data || { stage: 'free', services: {}, repairs: [], fines: [] };
  const driver = d.driver || '',
    now = new Date().toISOString(),
    day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
  const driving = ['pickup', 'daily', 'reading', 'return', 'repair'].includes(
    mode,
  );
  if (
    mode === 'fine_response'
      ? !a.id ||
        user.profileReview ||
        !d.fines.some(
          (f: any) => f.id === b.item && f.confirmed && f.driver === a.id,
        )
      : driving
        ? !a.id || driver !== a.id || user.profileReview
        : !manager
  )
    fail('دسترسی انجام این اقدام را ندارید.', 403);
  const writes: D1PreparedStatement[] = [],
    guards: D1PreparedStatement[] = [];
  function guard(sql: string, ...args: any[]) {
    guards.push(
      db
        .prepare(
          'UPDATE inventory_operations SET guard=CASE WHEN (' +
            sql +
            ') THEN guard ELSE 0 END WHERE id=?',
        )
        .bind(...args, op),
    );
  }
  if (a.member)
    guard(
      'EXISTS(SELECT 1 FROM app_members WHERE id=? AND status=? AND permissions=?)',
      a.member.id,
      'active',
      a.member.permissions,
    );
  if (manager && !a.admin && !user.profileReview && !user.actingRole)
    guard(
      'EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',
      binding.id,
      binding.revision,
    );
  if (row)
    guard(
      'EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',
      id,
      row.revision,
    );
  function stage(expected: string) {
    if (d.stage !== expected)
      fail('این اقدام با وضعیت فعلی خودرو سازگار نیست.', 409);
  }
  const event: any = {
      vehicle: id,
      mode,
      driver: driving ? driver : '',
      actor: user.name,
    },
    images: Record<string, string> = {};
  function reading() {
    const km = number(b.km);
    if (km < d.km) fail('کیلومتر ثبت‌شده از قرائت قبلی کمتر است.');
    event.km = d.km = km;
  }
  if (mode === 'document') {
    const kind:DocumentKind = b.documentKind;
    if(!kinds.includes(kind)) fail('نوع مدرک معتبر نیست.');
    const old:FleetDocument | undefined = d.documents?.[kind];
    if ((old?.id ?? '') !== (b.item ?? '')) fail('مدرک تغییر کرده است. دوباره بررسی کنید.',409);
    if(!isIsoDay(b.start) || !isIsoDay(b.end) || b.start>=b.end)
      fail('تاریخ پایان باید بعد از تاریخ شروع باشد.');
    if (old && (b.end<=old.end || b.start<old.start))
      fail('دورهٔ جدید باید پس از دورهٔ قبلی به پایان برسد.');
    const document:FleetDocument = {
      id:op, issuer:word(b.issuer,160),ref:word(b.ref,80),start:b.start,end:b.end,
      ...(old ? {priorEnd:old.end,priorStart:old.start} : {}),
    };
    if (b.amount != null) {
      document.amount=number(b.amount);
      if(document.amount>1e12) fail('مبلغ معتبر نیست.');
    }
    if (b.discount != null) {
      if(kind==='inspection'||typeof b.discount!=='number'||!Number.isFinite(b.discount)||b.discount<0||b.discount>100)
        fail('درصد تخفیف باید بین صفر و صد باشد.');
      document.discount=b.discount;
    }
    if(b.photo) images.document=photo(b.photo);
    d.documents={...d.documents,[kind]:document};
    Object.assign(event,{documentKind:kind,document,previous:old?.id||null,actorId:user.userId});
  }
  if (mode === 'register') {
    d.name = word(b.name);
    d.plate = word(b.plate, 40)
      .replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)))
      .replace(/[\s\-‌]/g, '');
    if (!d.plate) fail('پلاک لازم است.');
    d.km = number(b.km);
    d.specs = b.note ? word(b.note, 1000) : '';
    images.vehicle = photo(b.photo);
    guard(
      "NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='fleet_vehicle' AND json_extract(data,'$.plate')=?)",
      d.plate,
    );
  }
  if (mode === 'assign') {
    stage('free');
    const kind = word(b.kind),
      member = await db
        .prepare(
          'SELECT id,name,permissions,status FROM app_members WHERE id=?',
        )
        .bind(word(b.driver))
        .first<any>();
    if (
      !['mission', 'independent', 'routine'].includes(kind) ||
      !internalMissionMember(member)
    )
      fail('راننده یا نوع تخصیص معتبر نیست.');
    guard(
      'EXISTS(SELECT 1 FROM app_members WHERE id=? AND status=? AND permissions=?)',
      member.id,
      'active',
      member.permissions,
    );
    guard(
      "NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='fleet_vehicle' AND json_extract(data,'$.driver')=?)",
      member.id,
    );
    d.from = date(b.from);
    d.to = kind !== 'routine' && b.to ? date(b.to) : null;
    if (d.to && d.to <= d.from) fail('بازگشت تقریبی باید پس از شروع باشد.');
    if (kind === 'mission') {
      const m = await missionRow(word(b.mission));
      if (
        !m ||
        !m.data.vehicleNeeded ||
        !['approved', 'travelling'].includes(m.data.state) ||
        !m.data.memberIds.includes(member.id)
      )
        fail('مأموریت تأییدشدهٔ این راننده لازم است.');
      d.mission = m.id;
      guard(
        "NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='fleet_event' AND json_extract(data,'$.mission')=? AND json_extract(data,'$.mode') IN ('accept','workshop'))",
        m.id,
      );
      guard(
        'EXISTS(SELECT 1 FROM flow_entities WHERE id=? AND revision=?)',
        m.id,
        m.revision,
      );
      guard(
        "NOT EXISTS(SELECT 1 FROM flow_entities WHERE type='fleet_vehicle' AND json_extract(data,'$.mission')=?)",
        m.id,
      );
    }
    Object.assign(d, {
      kind,
      driver: member.id,
      driverName: member.name,
      stage: 'reserved',
      day: null,
    });
    Object.assign(event, {
      driver: member.id,
      kind,
      from: d.from,
      to: d.to,
      mission: d.mission || null,
    });
  }
  if (mode === 'cancel' || mode === 'accept' || mode === 'workshop') {
    stage(mode === 'cancel' ? 'reserved' : 'return_review');
    event.driver = driver;
    event.mission = d.mission || null;
    Object.assign(d, {
      stage: mode === 'workshop' ? 'workshop' : 'free',
      driver: null,
      driverName: null,
      mission: null,
      kind: null,
      from: null,
      to: null,
      correction: null,
    });
  }
  if (mode === 'pickup' || mode === 'return') {
    stage(mode === 'pickup' ? 'reserved' : 'held');
    images.body = photo(b.body);
    images.meter = photo(b.meter);
    if (mode === 'return') d.beforeReturn = d.km;
    reading();
    if (mode === 'pickup') {
      d.pickupKm = d.km;
      d.pickupAt = now;
    } else {
      d.returnAt = now;
    }
    d.stage = mode === 'pickup' ? 'held' : 'return_review';
    d.correction = null;
    if (b.note) event.note = word(b.note, 1000);
  }
  if (mode === 'release') {
    stage('workshop');
    d.stage = 'free';
  }
  if (mode === 'correct') {
    stage('return_review');
    d.stage = 'held';
    d.km = d.beforeReturn;
    event.driver = driver;
    event.note = d.correction = word(b.note, 1000);
  }
  if (mode === 'daily' || mode === 'reading') {
    stage('held');
    if (mode === 'daily') {
      if (d.kind !== 'routine' || d.day === day)
        fail('شروع روزانه برای این خودرو قابل ثبت نیست.');
      d.day = day;
    }
    reading();
  }
  if (mode === 'interval' || mode === 'service') {
    const part = word(b.part);
    if (!parts.includes(part)) fail('قطعه معتبر نیست.');
    const old = d.services[part];
    if (mode === 'interval') {
      const step = number(b.step),
        warning = number(b.warning);
      if (!step || warning > step) fail('دوره یا آستانهٔ هشدار معتبر نیست.');
      d.services[part] = { ...old, step, warning };
      Object.assign(event, { part, step, warning });
    } else {
      if (!old) fail('ابتدا دورهٔ تعویض قطعه را تعریف کنید.');
      const km = number(b.km);
      if (km > d.km || km < (old.last ?? 0)) fail('کیلومتر سرویس معتبر نیست.');
      old.last = km;
      Object.assign(event, {
        part,
        km,
        date: date(b.date),
        note: b.note ? word(b.note, 1000) : '',
      });
    }
  }
  if (mode === 'repair') {
    stage('held');
    event.note = word(b.note, 1000);
    d.repairs.push({ id: op, note: event.note });
    if (b.photo) images.problem = photo(b.photo);
  }
  if (mode === 'resolve') {
    const found = d.repairs.find((x: any) => x.id === b.item);
    if (!found || found.done) fail('درخواست تعمیر باز پیدا نشد.');
    event.note = found.done = word(b.note, 1000);
    event.item = b.item;
  }
  if (mode === 'fine') {
    const ref = word(b.ref, 80);
    if (d.fines.some((x: any) => x.ref === ref))
      fail('این جریمه قبلاً ثبت شده است.');
    const at = date(b.date);
    const prev = await db
      .prepare(
        "SELECT data FROM flow_entities WHERE type='fleet_event' AND json_extract(data,'$.vehicle')=? AND json_extract(data,'$.mode') IN ('pickup','return','correct') AND created<=? ORDER BY created DESC LIMIT 1",
      )
      .bind(id, at)
      .first<any>();
    const last = prev && JSON.parse(prev.data);
    const suggested = last && last.mode !== 'return' ? last.driver : '';
    const fine = {
      id: op,
      ref,
      date: at,
      amount: number(b.amount),
      driver: suggested,
      confirmed: false,
    };
    d.fines.push(fine);
    Object.assign(event, { ref, amount: fine.amount, date: at });
  }
  if (mode === 'confirm_fine') {
    const f = d.fines.find((x: any) => x.id === b.item);
    if (!f || f.confirmed) fail('جریمهٔ بررسی‌نشده لازم است.');
    const member = await db
      .prepare('SELECT id,name,permissions,status FROM app_members WHERE id=?')
      .bind(word(b.driver))
      .first<any>();
    if (!internalMissionMember(member)) fail('رانندهٔ معتبر انتخاب کنید.');
    f.confirmed = true;
    event.driver = f.driver = member.id;
    event.item = f.id;
    event.ref = f.ref;
  }
  if (mode === 'fine_response') {
    const f = d.fines.find((x: any) => x.id === b.item);
    if (f.paid) fail('جریمه تسویه شده است.');
    event.driver = a.id;
    event.note = f.response = word(b.note, 1000);
    event.item = b.item;
    if (b.photo) images.receipt = photo(b.photo);
  }
  if (mode === 'settle') {
    const f = d.fines.find((x: any) => x.id === b.item);
    if (!f || !f.confirmed || f.paid) fail('جریمهٔ باز تأییدشده لازم است.');
    f.paid = now;
    event.item = f.id;
    event.driver = f.driver;
  }
  if (Object.keys(images).length) {
    writes.push(insert('fleet-photo:' + op, 'fleet_photo', images, now));
    event.photos = true;
  }
  writes.push(
    insert('fleet-event:' + op, 'fleet_event', { ...event, photoId: op }, now),
  );
  writes.push(
    row
      ? db
          .prepare(
            'UPDATE flow_entities SET data=?,revision=revision+1,updated=? WHERE id=?',
          )
          .bind(JSON.stringify(d), now, id)
      : insert(id, 'fleet_vehicle', d, now),
  );
  await db.batch([
    db
      .prepare(
        'INSERT INTO inventory_operations(id,kind,payload,actor,created,guard) VALUES(?,?,?,?,?,1)',
      )
      .bind(op, 'fleet_' + mode, payload, user.userId, now),
    ...guards,
    ...writes,
    db
      .prepare(
        'INSERT INTO access_audit(id,actor,target,action,after,at) VALUES(?,?,?,?,?,?)',
      )
      .bind(
        op,
        user.userId,
        id,
        'fleet_' + mode,
        JSON.stringify({ vehicle: id, mode, ...(mode==='document'?{documentKind:event.documentKind,previous:event.previous,end:event.document.end}:{} ) }),
        now,
      ),
  ]);
  return { id: op };
}
