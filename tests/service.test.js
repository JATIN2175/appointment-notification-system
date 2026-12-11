import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createAppointmentService, STATUS } from "../src/appointments/service.js";
import { normalizeMobile, normalizeName, friendlyValidationMessage } from "../src/appointments/validation.js";
import { schemaDir, tempDataDir, fakeClock } from "./helpers.js";

let dataDir, clock, service;

beforeEach(() => {
  dataDir = tempDataDir();
  clock = fakeClock();
  service = createAppointmentService({ dataDir, schemaDir, now: clock.now });
});

const register = (name = "Ravi Kumar", mobile = "9876543210") => {
  clock.tick();
  return service.register({ name, mobile });
};

describe("registration (kschema insertWithChecks)", () => {
  test("issues sequential appointment numbers and an auto primary key", () => {
    const a = register("Ravi Kumar", "9876543210");
    const b = register("Asha Verma", "9123456780");
    assert.equal(a.appointmentNo, "A-001");
    assert.equal(b.appointmentNo, "A-002");
    assert.equal(a.pk, 1);
    assert.equal(b.pk, 2);
    assert.equal(a.status, STATUS.WAITING);
    assert.equal(a.date, "2026-12-12");
  });

  test("saves appointments to a JSON file", () => {
    register();
    const file = path.join(dataDir, "appointments.json");
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(saved.length, 1);
    assert.equal(saved[0].name, "Ravi Kumar");
    assert.equal(saved[0].mobile, "9876543210");
  });

  test("normalises name and mobile before saving", () => {
    const a = service.register({ name: "  ravi    kumar ", mobile: "+91 98765-43210" });
    assert.equal(a.name, "ravi kumar");
    assert.equal(a.mobile, "9876543210");
  });

  test("rejects invalid input with friendly 400 errors (schema rules)", () => {
    assert.throws(() => service.register({ name: "R", mobile: "9876543210" }), { status: 400, message: /at least 2/ });
    assert.throws(() => service.register({ name: "Ravi", mobile: "12345" }), { status: 400, message: /10-digit/ });
    assert.throws(() => service.register({ name: "Ravi", mobile: "5876543210" }), { status: 400, message: /10-digit/ });
    assert.throws(() => service.register({ mobile: "9876543210" }), { status: 400, message: /name is required/i });
    assert.throws(() => service.register({ name: "Ravi" }), { status: 400, message: /Mobile number is required/ });
  });

  test("blocks a second active appointment for the same mobile on the same day", () => {
    register("Ravi", "9876543210");
    assert.throws(() => register("Someone", "9876543210"), { status: 409, message: /A-001/ });
  });

  test("allows the same mobile again once the earlier visit is completed", () => {
    const a = register("Ravi", "9876543210");
    service.call(a.pk);
    service.complete(a.pk);
    assert.equal(register("Ravi", "9876543210").appointmentNo, "A-002");
  });

  test("numbers restart from A-001 on a new day", () => {
    register();
    clock.set("2026-12-13T04:30:00.000Z");
    const next = service.register({ name: "Next Day", mobile: "9000000001" });
    assert.equal(next.appointmentNo, "A-001");
    assert.equal(next.date, "2026-12-13");
    assert.equal(service.list().length, 1, "list() defaults to today");
    assert.equal(service.list({ date: "2026-12-12" }).length, 1);
  });

  test("uses the clinic time zone for the day boundary", () => {
    clock.set("2026-12-12T19:00:00.000Z"); // 00:30 on 13 Dec in India
    assert.equal(service.register({ name: "Late", mobile: "9000000002" }).date, "2026-12-13");
  });
});

describe("read, update, delete", () => {
  test("get / update / remove a record", () => {
    const a = register();
    assert.deepEqual(service.get(a.pk), a);
    const updated = service.update(a.pk, { name: "Ravi K", mobile: "9000000003" });
    assert.equal(updated.name, "Ravi K");
    assert.equal(updated.mobile, "9000000003");
    assert.equal(updated.appointmentNo, "A-001", "number never changes on edit");
    service.remove(a.pk);
    assert.throws(() => service.get(a.pk), { status: 404 });
  });

  test("update validates through the schema too", () => {
    const a = register();
    assert.throws(() => service.update(a.pk, { mobile: "123" }), { status: 400 });
    assert.equal(service.get(a.pk).mobile, "9876543210", "invalid update is not written");
  });

  test("invalid ids give 400 / 404", () => {
    assert.throws(() => service.get("abc"), { status: 400 });
    assert.throws(() => service.get(99), { status: 404 });
  });
});

describe("calling and status management", () => {
  test("call moves Waiting -> Called and counts calls", () => {
    const a = register();
    const { appointment, recall } = service.call(a.pk);
    assert.equal(appointment.status, STATUS.CALLED);
    assert.equal(appointment.callCount, 1);
    assert.ok(appointment.calledAt);
    assert.equal(recall, false);
  });

  test("only one appointment is Called: calling the next completes the previous", () => {
    const a = register("Patient A", "9000000011");
    const b = register("Patient B", "9000000012");
    service.call(a.pk);
    const { completed } = service.call(b.pk);
    assert.deepEqual(completed.map((r) => r.appointmentNo), ["A-001"]);
    assert.equal(service.get(a.pk).status, STATUS.COMPLETED);
    assert.equal(service.get(b.pk).status, STATUS.CALLED);
  });

  test("callNext takes the lowest waiting number", () => {
    register("Patient A", "9000000011");
    register("Patient B", "9000000012");
    assert.equal(service.callNext().appointment.appointmentNo, "A-001");
    assert.equal(service.callNext().appointment.appointmentNo, "A-002");
    assert.throws(() => service.callNext(), { status: 404, message: /No patients/ });
  });

  test("recall re-announces the current appointment", () => {
    const a = register();
    service.call(a.pk);
    clock.tick();
    const { appointment, recall } = service.recall(a.pk);
    assert.equal(recall, true);
    assert.equal(appointment.callCount, 2);
    const b = register("Patient B", "9000000012");
    assert.throws(() => service.recall(b.pk), { status: 409 });
  });

  test("complete, requeue and setStatus follow the status rules", () => {
    const a = register();
    assert.throws(() => service.setStatus(a.pk, "Waiting"), { status: 409 });
    assert.equal(service.setStatus(a.pk, "Called").appointment.status, STATUS.CALLED);
    assert.equal(service.setStatus(a.pk, "Completed").appointment.status, STATUS.COMPLETED);
    assert.throws(() => service.call(a.pk), { status: 409, message: /already completed/ });
    const back = service.setStatus(a.pk, "Waiting").appointment;
    assert.equal(back.status, STATUS.WAITING);
    assert.equal(back.calledAt, null);
    assert.throws(() => service.setStatus(a.pk, "Cancelled"), { status: 400 });
  });
});

describe("display state", () => {
  test("is empty before anyone is called", () => {
    register();
    const s = service.state();
    assert.equal(s.current, null);
    assert.equal(s.next.length, 1);
    assert.deepEqual(s.counts, { total: 1, waiting: 1, called: 0, completed: 0 });
  });

  test("shows the most recently called appointment and its latest status", () => {
    const a = register("Patient A", "9000000011");
    const b = register("Patient B", "9000000012");
    register("Patient C", "9000000013");
    service.call(a.pk);
    clock.tick();
    service.call(b.pk);
    let s = service.state();
    assert.equal(s.current.appointmentNo, "A-002");
    assert.equal(s.current.status, STATUS.CALLED);
    assert.deepEqual(s.recent.map((r) => r.appointmentNo), ["A-001"]);
    assert.deepEqual(s.next.map((r) => r.appointmentNo), ["A-003"]);

    service.complete(b.pk);
    s = service.state();
    assert.equal(s.current.appointmentNo, "A-002", "still shown, now as Completed");
    assert.equal(s.current.status, STATUS.COMPLETED);
  });

  test("is rebuilt from the JSON file by a new service instance (server restart)", () => {
    const a = register();
    service.call(a.pk);
    const restarted = createAppointmentService({ dataDir, schemaDir, now: clock.now });
    assert.equal(restarted.state().current.appointmentNo, "A-001");
    assert.equal(restarted.state().current.status, STATUS.CALLED);
  });
});

describe("validation helpers", () => {
  test("normalizeMobile strips formatting and +91 / 0 prefixes", () => {
    assert.equal(normalizeMobile("+91 98765 43210"), "9876543210");
    assert.equal(normalizeMobile("098765-43210"), "9876543210");
    assert.equal(normalizeMobile(undefined), "");
  });
  test("normalizeName collapses whitespace", () => {
    assert.equal(normalizeName("  a   b "), "a b");
  });
  test("friendlyValidationMessage maps kschema messages", () => {
    assert.match(friendlyValidationMessage("Insert failed [appointments]: mobile format invalid"), /10-digit/);
    assert.equal(friendlyValidationMessage("something odd"), "something odd");
  });
});
