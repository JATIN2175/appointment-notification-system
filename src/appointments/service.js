/**
 * Appointment service: all business rules, persisted through kschema.
 *
 * Storage  : one JSON file per table -> <dataDir>/appointments.json
 * Schema   : <schemaDir>/appointments.json (primary key + validation rules)
 * Library  : @keshavsoft/kschema
 *   - table.mutate.insertWithChecks  -> auto primary key (pk) + schema validation + write
 *   - table.mutate.updateWithChecks  -> schema validation + merge + write
 *   - table.mutate.deleteWithChecks  -> delete by pk
 *   - table.query.findByPk / filterByColumns -> reads
 *
 * Status flow: Waiting -> Called -> Completed
 *   - Only one appointment is "Called" at a time; calling the next patient
 *     completes the one currently with the doctor.
 *   - Calling an already-called appointment is a "recall" (re-announce).
 *   - Called/Completed appointments can be moved back to Waiting (requeue).
 */
import fs from "node:fs";
import { kschema } from "@keshavsoft/kschema";
import { AppError } from "../shared/errors.js";
import { normalizeName, normalizeMobile, friendlyValidationMessage } from "./validation.js";

export const TABLE = "appointments";
export const STATUS = Object.freeze({ WAITING: "Waiting", CALLED: "Called", COMPLETED: "Completed" });
export const STATUSES = Object.values(STATUS);

const formatNumber = (n) => `A-${String(n).padStart(3, "0")}`;
const parseNumber = (appointmentNo) => Number(String(appointmentNo).replace(/^A-/, "")) || 0;
const byNumber = (a, b) => parseNumber(a.appointmentNo) - parseNumber(b.appointmentNo);
const byCalledAtDesc = (a, b) => String(b.calledAt ?? "").localeCompare(String(a.calledAt ?? ""));

export function createAppointmentService({
  dataDir,
  schemaDir,
  timeZone = "Asia/Kolkata",
  now = () => new Date()
}) {
  fs.mkdirSync(dataDir, { recursive: true });

  // NOTE: kschema v18 reads `DataPath` / `SchemaPath` (capitalised), although
  // its README shows `dataPath`. Verified in src/utils/pathBuilder.js and
  // src/v18/config/getSchema.js of the package.
  kschema.loadConfig({ DataPath: dataDir, SchemaPath: schemaDir });
  const table = kschema.table(TABLE);

  const dayFormat = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const today = () => dayFormat.format(now()); // "YYYY-MM-DD" in clinic time zone
  const timestamp = () => now().toISOString();

  /** Run a kschema call and turn its validation errors into 400s. */
  const withKschema = (fn) => {
    try {
      return fn();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(400, friendlyValidationMessage(error.message));
    }
  };

  const listForDay = (date = today()) => table.query.filterByColumns({ date }).sort(byNumber);

  const getOrThrow = (pk) => {
    const id = Number(pk);
    if (!Number.isInteger(id) || id < 1) throw new AppError(400, "Invalid appointment id.");
    const row = table.query.findByPk(id);
    if (!row) throw new AppError(404, `Appointment #${id} was not found.`);
    return row;
  };

  // kschema's updateWithChecks validates the record it is given, so we always
  // pass the full merged row (not just the changed fields).
  const save = (row, changes) =>
    withKschema(() => table.mutate.updateWithChecks(row.pk, { ...row, ...changes }));

  const assertMobileFree = (date, mobile, exceptPk = null) => {
    const active = table.query
      .filterByColumns({ date, mobile })
      .find((r) => r.pk !== exceptPk && r.status !== STATUS.COMPLETED);
    if (active) {
      throw new AppError(
        409,
        `Mobile ${mobile} already has an active appointment today (${active.appointmentNo}).`
      );
    }
  };

  // ---------------------------------------------------------------- CRUD --

  const list = ({ date, status } = {}) => {
    const rows = listForDay(date || today());
    return status ? rows.filter((r) => r.status === status) : rows;
  };

  const get = (pk) => getOrThrow(pk);

  const register = (input = {}) => {
    const name = normalizeName(input.name);
    const mobile = normalizeMobile(input.mobile);
    const date = today();

    if (mobile) assertMobileFree(date, mobile);

    // Appointment numbers restart every day: A-001, A-002, ...
    const next = listForDay(date).reduce((max, r) => Math.max(max, parseNumber(r.appointmentNo)), 0) + 1;

    return withKschema(() =>
      table.mutate.insertWithChecks({
        appointmentNo: formatNumber(next),
        date,
        name,
        mobile,
        status: STATUS.WAITING,
        callCount: 0,
        createdAt: timestamp(),
        calledAt: null,
        completedAt: null
      })
    );
  };

  const update = (pk, input = {}) => {
    const row = getOrThrow(pk);
    const changes = {};
    if (input.name !== undefined) changes.name = normalizeName(input.name);
    if (input.mobile !== undefined) {
      changes.mobile = normalizeMobile(input.mobile);
      if (changes.mobile && changes.mobile !== row.mobile) assertMobileFree(row.date, changes.mobile, row.pk);
    }
    return save(row, changes);
  };

  const remove = (pk) => {
    const row = getOrThrow(pk);
    return withKschema(() => table.mutate.deleteWithChecks(row.pk));
  };

  // ------------------------------------------------------ status changes --

  /** Call (or recall) an appointment. Returns what changed for broadcasting. */
  const call = (pk) => {
    const row = getOrThrow(pk);
    if (row.status === STATUS.COMPLETED) {
      throw new AppError(409, `${row.appointmentNo} is already completed. Move it back to Waiting to call again.`);
    }

    const recall = row.status === STATUS.CALLED;
    const completed = recall
      ? []
      : listForDay(row.date)
          .filter((r) => r.status === STATUS.CALLED && r.pk !== row.pk)
          .map((r) => save(r, { status: STATUS.COMPLETED, completedAt: timestamp() }));

    const appointment = save(row, {
      status: STATUS.CALLED,
      calledAt: timestamp(),
      completedAt: null,
      callCount: (row.callCount ?? 0) + 1
    });

    return { appointment, recall, completed };
  };

  const callNext = () => {
    const next = listForDay().find((r) => r.status === STATUS.WAITING);
    if (!next) throw new AppError(404, "No patients are waiting.");
    return call(next.pk);
  };

  const recall = (pk) => {
    const row = getOrThrow(pk);
    if (row.status !== STATUS.CALLED) throw new AppError(409, `${row.appointmentNo} is not currently called.`);
    return call(pk);
  };

  const complete = (pk) => {
    const row = getOrThrow(pk);
    if (row.status === STATUS.COMPLETED) throw new AppError(409, `${row.appointmentNo} is already completed.`);
    return save(row, { status: STATUS.COMPLETED, completedAt: timestamp() });
  };

  const requeue = (pk) => {
    const row = getOrThrow(pk);
    if (row.status === STATUS.WAITING) throw new AppError(409, `${row.appointmentNo} is already waiting.`);
    return save(row, { status: STATUS.WAITING, calledAt: null, completedAt: null });
  };

  /** Generic status update used by PATCH /status. Always returns { appointment, recall, completed }. */
  const setStatus = (pk, status) => {
    switch (status) {
      case STATUS.CALLED:
        return call(pk);
      case STATUS.COMPLETED:
        return { appointment: complete(pk), recall: false, completed: [] };
      case STATUS.WAITING:
        return { appointment: requeue(pk), recall: false, completed: [] };
      default:
        throw new AppError(400, "Status must be Waiting, Called or Completed.");
    }
  };

  // --------------------------------------------------------------- state --

  /**
   * Snapshot pushed to every screen. `current` is the appointment most
   * recently called today (even if since completed), so the display always
   * shows the latest status and can be rebuilt after a refresh.
   */
  const state = (date = today()) => {
    const rows = listForDay(date);
    const called = rows.filter((r) => r.calledAt).sort(byCalledAtDesc);
    const current = rows.filter((r) => r.status === STATUS.CALLED).sort(byCalledAtDesc)[0] ?? called[0] ?? null;
    const count = (status) => rows.filter((r) => r.status === status).length;

    return {
      date,
      current,
      next: rows.filter((r) => r.status === STATUS.WAITING).slice(0, 5),
      recent: called.filter((r) => r.pk !== current?.pk).slice(0, 5),
      counts: {
        total: rows.length,
        waiting: count(STATUS.WAITING),
        called: count(STATUS.CALLED),
        completed: count(STATUS.COMPLETED)
      },
      generatedAt: timestamp()
    };
  };

  return { list, get, register, update, remove, call, callNext, recall, complete, requeue, setStatus, state, today };
}
