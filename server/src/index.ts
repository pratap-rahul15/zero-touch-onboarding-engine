
import express from "express";
import cors from "cors";
import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { DateTime } from "luxon";
import { mkdir } from "node:fs/promises";

type Student = {
  id: string;
  name: string;
  parentPhone: string;
  parentEmail: string;
  studentPhone: string;
  croName: string;
  stage: string;
  tokenHash: string;
  tokenExpiresAt: string;
  formCompletedAt: string | null;
  firstLoginAt: string | null;
  reminderCount: number;
  nextReminderAt: string;
  paused: boolean;
  createdAt: string;
};

type Notice = {
  id: string;
  studentId: string;
  channel: string;
  recipient: string;
  message: string;
  status: string;
  attempts: number;
  createdAt: string;
};

type Data = {
  students: Student[];
  events: string[];
  notifications: Notice[];
  config: {
    intervalHours: number;
    quietStart: number;
    quietEnd: number;
    maxReminders: number;
  };
};

await mkdir("data", { recursive: true });

const db = new Low<Data>(
  new JSONFile<Data>("data/store.json"),
  {
    students: [],
    events: [],
    notifications: [],
    config: {
      intervalHours: 4,
      quietStart: 8,
      quietEnd: 20,
      maxReminders: 3
    }
  }
);

await db.read();
db.data ??= {
  students: [],
  events: [],
  notifications: [],
  config: {
    intervalHours: 4,
    quietStart: 8,
    quietEnd: 20,
    maxReminders: 3
  }
};
await db.write();

const app = express();
app.use(cors());
app.use(express.json());

const now = () => DateTime.utc().toISO()!;
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");

function sameHash(a: string, b: string) {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

function queue(
  student: Student,
  channel: string,
  recipient: string,
  message: string,
  key: string
) {
  if (!recipient) return;

  if (db.data!.notifications.some(n => n.id === key)) return;

  db.data!.notifications.push({
    id: key,
    studentId: student.id,
    channel,
    recipient,
    message,
    status: "QUEUED",
    attempts: 0,
    createdAt: now()
  });
}

function deliverQueued() {
  for (const n of db.data!.notifications) {
    if (n.status !== "QUEUED") continue;
    n.attempts++;
    n.status = "SENT";
  }
}

function nextAllowedTime(value: DateTime) {
  const local = value.setZone("Asia/Kolkata");
  const { quietStart, quietEnd } = db.data!.config;

  if (local.hour < quietStart) {
    return local.set({
      hour: quietStart, minute: 0, second: 0, millisecond: 0
    });
  }

  if (local.hour >= quietEnd) {
    return local.plus({ days: 1 }).set({
      hour: quietStart, minute: 0, second: 0, millisecond: 0
    });
  }

  return local;
}

async function startOnboarding(input: any) {
  await db.read();
  const data = db.data!;

  if (!input.eventId || !input.parentPhone) {
    throw new Error("eventId and parentPhone are required");
  }

  if (data.events.includes(input.eventId)) {
    return { duplicate: true, student: null };
  }

  const rawToken = randomBytes(32).toString("hex");
  const student: Student = {
    id: randomBytes(12).toString("hex"),
    name: input.name || "New Student",
    parentPhone: input.parentPhone,
    parentEmail: input.parentEmail || "",
    studentPhone: input.studentPhone || "",
    croName: input.croName || "Unassigned CRO",
    stage: "PARENT_ONBOARDING",
    tokenHash: hash(rawToken),
    tokenExpiresAt: DateTime.utc().plus({ hours: 48 }).toISO()!,
    formCompletedAt: null,
    firstLoginAt: null,
    reminderCount: 0,
    nextReminderAt: DateTime.utc().plus({
      hours: data.config.intervalHours
    }).toISO()!,
    paused: false,
    createdAt: now()
  };

  data.events.push(input.eventId);
  data.students.push(student);

  const link = `http://localhost:5173/parent?token=${rawToken}`;

  queue(student, "WHATSAPP", student.parentPhone,
    `Complete your student's onboarding: ${link}`, `${student.id}:welcome:whatsapp`);

  queue(student, "SMS", student.parentPhone,
    `Alcovia onboarding link: ${link}`, `${student.id}:welcome:sms`);

  queue(student, "EMAIL", student.parentEmail,
    `Please complete your student's onboarding: ${link}`, `${student.id}:welcome:email`);

  queue(student, "INTERNAL", student.croName,
    `New student ${student.name} entered onboarding.`, `${student.id}:cro:new`);

  deliverQueued();
  await db.write();

  return {
    duplicate: false,
    student: { ...student, tokenHash: undefined },
    onboardingLink: link
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/admin/pipeline", async (_req, res) => {
  await db.read();
  res.json(db.data!.students.map(s => ({
    ...s, tokenHash: undefined
  })));
});

app.get("/api/admin/notifications", async (_req, res) => {
  await db.read();
  res.json(db.data!.notifications);
});

app.get("/api/admin/config", async (_req, res) => {
  await db.read();
  res.json(db.data!.config);
});

app.patch("/api/admin/config", async (req, res) => {
  await db.read();
  const c = req.body;
  const current = db.data!.config;

  for (const key of ["intervalHours", "quietStart", "quietEnd", "maxReminders"]) {
    if (c[key] !== undefined && !Number.isFinite(c[key])) {
      return res.status(400).json({ error: `${key} must be a number` });
    }
  }

  const updated = { ...current, ...c };

  if (updated.intervalHours < 1 || updated.maxReminders < 1 ||
      updated.quietStart < 0 || updated.quietStart > 23 ||
      updated.quietEnd < 1 || updated.quietEnd > 24 ||
      updated.quietStart >= updated.quietEnd) {
    return res.status(400).json({ error: "Invalid configuration" });
  }

  db.data!.config = updated;
  await db.write();
  res.json(updated);
});

app.post("/api/payment/webhook", async (req, res) => {
  try {
    const result = await startOnboarding({
      ...req.body,
      eventId: `payment:${req.body.eventId}`
    });
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: String(e) });
  }
});

app.post("/api/admin/trials", async (req, res) => {
  try {
    const result = await startOnboarding({
      ...req.body,
      eventId: `trial:${req.body.eventId}`
    });
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: String(e) });
  }
});

app.post("/api/parent/submit", async (req, res) => {
  await db.read();
  const { token, name, studentPhone } = req.body;

  if (!token) return res.status(400).json({ error: "Token required" });

  const student = db.data!.students.find(s =>
  typeof s.tokenHash === "string" &&
  sameHash(s.tokenHash, hash(String(token).trim()))
);

if (!student) {
  console.log("Onboarding token did not match any stored student.");
  return res.status(400).json({ error: "Invalid or expired link" });
}

const expiry = DateTime.fromISO(student.tokenExpiresAt);

if (!expiry.isValid || expiry.toMillis() <= DateTime.utc().toMillis()) {
  console.log("Onboarding token expired or has an invalid expiry.");
  return res.status(400).json({ error: "Invalid or expired link" });
}

  if (!student || DateTime.fromISO(student.tokenExpiresAt) < DateTime.utc()) {
    return res.status(400).json({ error: "Invalid or expired link" });
  }

  if (student.formCompletedAt) {
    return res.json({ ok: true, duplicate: true });
  }

  student.name = name || student.name;
  student.studentPhone = studentPhone || student.studentPhone;
  student.formCompletedAt = now();
  student.stage = "APP_ACTIVATION";

  queue(student, "SMS", student.parentPhone,
    "Please install the Alcovia app and log in.", `${student.id}:app:parent`);

  queue(student, "SMS", student.studentPhone,
    "Install the Alcovia app and log in.", `${student.id}:app:student`);

  deliverQueued();
  await db.write();
  res.json({ ok: true });
});

// Resend endpoint for admins to resend the onboarding link to parents
app.post("/api/admin/students/:id/resend", async (req, res) => {
  await db.read();
  const student = db.data!.students.find(s => s.id === req.params.id);

  if (!student) return res.status(404).json({ error: "Student not found" });

  const token = randomBytes(32).toString("hex");
  student.tokenHash = hash(token);
  student.tokenExpiresAt = DateTime.utc().plus({ hours: 48 }).toISO()!;

  const link = `http://localhost:5173/parent?token=${token}`;
  queue(student, "SMS", student.parentPhone,
    `Complete onboarding: ${link}`, `${student.id}:resend:${randomBytes(8).toString("hex")}`);

  deliverQueued();
  await db.write();
  res.json({ ok: true, onboardingLink: link });
});

app.post("/api/dev/tick", async (req, res) => {
  await db.read();

  const simulated = req.body.now
    ? DateTime.fromISO(req.body.now, { setZone: true }).toUTC()
    : DateTime.utc();

  if (!simulated.isValid) {
    return res.status(400).json({ error: "Invalid ISO datetime" });
  }

  const data = db.data!;
  const { intervalHours, maxReminders } = data.config;
  let remindersQueued = 0;

  for (const s of data.students) {
    if (s.paused || s.formCompletedAt ||
        s.stage !== "PARENT_ONBOARDING" ||
        DateTime.fromISO(s.nextReminderAt) > simulated ||
        s.reminderCount >= maxReminders) continue;

    const allowed = nextAllowedTime(simulated);

    if (allowed.toUTC() > simulated) {
      s.nextReminderAt = allowed.toUTC().toISO()!;
      continue;
    }

    const key = `${s.id}:reminder:${s.reminderCount + 1}`;

    queue(s, "SMS", s.parentPhone,
      `Reminder: please complete your student's onboarding.`,
      `${key}:parent`);

    queue(s, "INTERNAL", s.croName,
      `Follow-up needed for ${s.name}.`,
      `${key}:cro`);

    s.reminderCount++;
    s.nextReminderAt = simulated.plus({ hours: intervalHours }).toISO()!;
    remindersQueued++;
  }

  deliverQueued();
  await db.write();
  res.json({ simulatedTime: simulated.toISO(), remindersQueued });
});

app.post("/api/admin/students/:id/pause", async (req, res) => {
  await db.read();
  const student = db.data!.students.find(s => s.id === req.params.id);
  if (!student) return res.status(404).json({ error: "Student not found" });
  student.paused = Boolean(req.body.paused);
  await db.write();
  res.json({ ok: true, paused: student.paused });
});

app.post("/api/student/first-login", async (req, res) => {
  await db.read();
  const student = db.data!.students.find(s => s.id === req.body.studentId);
  if (!student) return res.status(404).json({ error: "Student not found" });
  if (!student.firstLoginAt) student.firstLoginAt = now();
  student.stage = "STUDENT_ONBOARDING";
  await db.write();
  res.json({ ok: true });
});

app.listen(4000, () => {
  console.log("Alcovia API running at http://localhost:4000");
});
