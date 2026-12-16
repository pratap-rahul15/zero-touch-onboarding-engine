import express from "express";
import cors from "cors";
import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { randomUUID } from "node:crypto";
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
  answers?: Record<string, string>;
  nextReminderAt: string;
  paused: boolean;
  createdAt: string;
  parentName?: string;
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

type AdaptiveQuestion = {
  id: string;
  text: string;
  options: string[];
  nextByAnswer: Record<string, string>;
  active: boolean;
};

type Data = {
  students: Student[];
  events: string[];
  notifications: Notice[];
  questions: AdaptiveQuestion[];
  config: {
    intervalHours: number;
    quietStart: number;
    quietEnd: number;
    maxReminders: number;
  };
};

const defaultQuestions: AdaptiveQuestion[] = [
  {
    id: "learning_goal",
    text: "What is your main learning goal?",
    options: ["School studies", "Competitive exams", "Skill development"],
    nextByAnswer: {
      "School studies": "study_level",
      "Competitive exams": "exam_type",
      "Skill development": "skill_area",
    },
    active: true,
  },
  {
    id: "study_level",
    text: "Which school level are you studying in?",
    options: ["Middle school", "High school", "Higher secondary"],
    nextByAnswer: {},
    active: true,
  },
  {
    id: "exam_type",
    text: "Which exam are you preparing for?",
    options: ["JEE", "NEET", "Other"],
    nextByAnswer: {},
    active: true,
  },
  {
    id: "skill_area",
    text: "Which skill do you want to develop?",
    options: ["Coding", "Communication", "Problem solving"],
    nextByAnswer: {},
    active: true,
  },
];

await mkdir("data", { recursive: true });

const db = new Low<Data>(new JSONFile<Data>("data/store.json"), {
  students: [],
  events: [],
  notifications: [],
  questions: defaultQuestions,
  config: {
    intervalHours: 4,
    quietStart: 8,
    quietEnd: 20,
    maxReminders: 3,
  },
});

await db.read();

db.data ??= {
  students: [],
  events: [],
  notifications: [],
  questions: defaultQuestions,
  config: {
    intervalHours: 4,
    quietStart: 8,
    quietEnd: 20,
    maxReminders: 3,
  },
};

db.data.questions ??= defaultQuestions;

for (const student of db.data.students) {
  student.answers ??= {};
}

await db.write();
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
  key: string,
) {
  if (!recipient) return;

  if (db.data!.notifications.some((n) => n.id === key)) return;

  db.data!.notifications.push({
    id: key,
    studentId: student.id,
    channel,
    recipient,
    message,
    status: "QUEUED",
    attempts: 0,
    createdAt: now(),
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
      hour: quietStart,
      minute: 0,
      second: 0,
      millisecond: 0,
    });
  }

  if (local.hour >= quietEnd) {
    return local.plus({ days: 1 }).set({
      hour: quietStart,
      minute: 0,
      second: 0,
      millisecond: 0,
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
    nextReminderAt: DateTime.utc()
      .plus({
        hours: data.config.intervalHours,
      })
      .toISO()!,
    paused: false,
    createdAt: now(),
  };

  data.events.push(input.eventId);
  data.students.push(student);

  const link = `http://localhost:5173/parent?token=${rawToken}`;

  queue(
    student,
    "WHATSAPP",
    student.parentPhone,
    `Complete your student's onboarding: ${link}`,
    `${student.id}:welcome:whatsapp`,
  );

  queue(
    student,
    "SMS",
    student.parentPhone,
    `Alcovia onboarding link: ${link}`,
    `${student.id}:welcome:sms`,
  );

  queue(
    student,
    "EMAIL",
    student.parentEmail,
    `Please complete your student's onboarding: ${link}`,
    `${student.id}:welcome:email`,
  );

  queue(
    student,
    "INTERNAL",
    student.croName,
    `New student ${student.name} entered onboarding.`,
    `${student.id}:cro:new`,
  );

  deliverQueued();
  await db.write();

  return {
    duplicate: false,
    student: { ...student, tokenHash: undefined },
    onboardingLink: link,
  };
}

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/api/admin/pipeline", async (_req, res) => {
  await db.read();
  res.json(
    db.data!.students.map((s) => ({
      ...s,
      tokenHash: undefined,
    })),
  );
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

  for (const key of [
    "intervalHours",
    "quietStart",
    "quietEnd",
    "maxReminders",
  ]) {
    if (c[key] !== undefined && !Number.isFinite(c[key])) {
      return res.status(400).json({ error: `${key} must be a number` });
    }
  }

  const updated = { ...current, ...c };

  if (
    updated.intervalHours < 1 ||
    updated.maxReminders < 1 ||
    updated.quietStart < 0 ||
    updated.quietStart > 23 ||
    updated.quietEnd < 1 ||
    updated.quietEnd > 24 ||
    updated.quietStart >= updated.quietEnd
  ) {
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
      eventId: `payment:${req.body.eventId}`,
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
      eventId: `trial:${req.body.eventId || randomUUID()}`,
    });
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: String(e) });
  }
});

app.post("/api/parent/submit", async (req, res) => {
  await db.read();

  const {
    token,
    parentName,
    parentEmail,
    parentPhone,
    studentName,
    studentPhone,
  } = req.body;

  if (!token) {
    return res.status(400).json({ error: "Token required" });
  }

  const student = db.data!.students.find(
    (s) =>
      typeof s.tokenHash === "string" &&
      sameHash(s.tokenHash, hash(String(token).trim())),
  );

  if (!student) {
    return res.status(400).json({ error: "Invalid or expired link" });
  }

  const expiry = DateTime.fromISO(student.tokenExpiresAt);

  if (!expiry.isValid || expiry.toMillis() <= DateTime.utc().toMillis()) {
    return res.status(400).json({ error: "Invalid or expired link" });
  }

  if (student.formCompletedAt) {
    return res.json({ ok: true, duplicate: true });
  }

  if (!studentName || !parentPhone) {
    return res.status(400).json({
      error: "Student name and parent phone are required",
    });
  }

  student.name = String(studentName).trim();
  student.parentEmail = String(parentEmail || "").trim();
  student.parentPhone = String(parentPhone).trim();
  student.studentPhone = String(studentPhone || "").trim();

  student.formCompletedAt = now();
  student.stage = "APP_ACTIVATION";

  queue(
    student,
    "SMS",
    student.parentPhone,
    "Please install the Alcovia app and log in.",
    `${student.id}:app:parent`,
  );

  if (student.studentPhone) {
    queue(
      student,
      "SMS",
      student.studentPhone,
      "Install the Alcovia app and log in.",
      `${student.id}:app:student`,
    );
  }

  deliverQueued();
  await db.write();

  res.json({ ok: true });
});

// Resend endpoint for admins to resend the onboarding link to parents
app.post("/api/admin/students/:id/resend", async (req, res) => {
  await db.read();
  const student = db.data!.students.find((s) => s.id === req.params.id);

  if (!student) return res.status(404).json({ error: "Student not found" });

  const token = randomBytes(32).toString("hex");
  student.tokenHash = hash(token);
  student.tokenExpiresAt = DateTime.utc().plus({ hours: 48 }).toISO()!;

  const link = `http://localhost:5173/parent?token=${token}`;
  queue(
    student,
    "SMS",
    student.parentPhone,
    `Complete onboarding: ${link}`,
    `${student.id}:resend:${randomBytes(8).toString("hex")}`,
  );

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
    if (
      s.paused ||
      s.formCompletedAt ||
      s.stage !== "PARENT_ONBOARDING" ||
      DateTime.fromISO(s.nextReminderAt) > simulated
    )
      continue;

    if (s.reminderCount >= maxReminders) {
      const escalationKey = `${s.id}:escalation`;

      queue(
        s,
        "INTERNAL",
        s.croName,
        `ESCALATION: ${s.name} is still stuck at parent onboarding after ${s.reminderCount} reminders. Please follow up.`,
        escalationKey,
      );

      continue;
    }

    const allowed = nextAllowedTime(simulated);

    if (allowed.toUTC() > simulated) {
      s.nextReminderAt = allowed.toUTC().toISO()!;
      continue;
    }

    const key = `${s.id}:reminder:${s.reminderCount + 1}`;

    queue(
      s,
      "SMS",
      s.parentPhone,
      `Reminder: please complete your student's onboarding.`,
      `${key}:parent`,
    );

    queue(
      s,
      "INTERNAL",
      s.croName,
      `Follow-up needed for ${s.name}.`,
      `${key}:cro`,
    );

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
  const student = db.data!.students.find((s) => s.id === req.params.id);
  if (!student) return res.status(404).json({ error: "Student not found" });
  student.paused = Boolean(req.body.paused);
  await db.write();
  res.json({ ok: true, paused: student.paused });
});

function getNextQuestion(student: Student) {
  const questions = db.data!.questions;
  const answers = student.answers ?? {};
  let questionId = "learning_goal";
  const visited = new Set<string>();

  while (questionId && !visited.has(questionId)) {
    visited.add(questionId);

    const question = questions.find((q) => q.id === questionId && q.active);

    if (!question) return null;

    const answer = answers[question.id];

    if (answer === undefined) return question;

    if (!question.options.includes(answer)) return null;

    const nextQuestionId = question.nextByAnswer[answer];

    if (!nextQuestionId) {
      break;
    }

    questionId = nextQuestionId;
    if (!questionId) return null;
  }

  return null;
}

app.get("/api/student/questions", async (req, res) => {
  await db.read();

  const student = db.data!.students.find(
    (s) => s.id === String(req.query.studentId || ""),
  );

  if (!student) {
    return res.status(404).json({ error: "Student not found" });
  }

  if (!student.firstLoginAt) {
    return res.status(400).json({ error: "Student has not logged in" });
  }

  res.json({
    question: getNextQuestion(student),
    answers: student.answers ?? {},
    completed: !getNextQuestion(student),
  });
});

app.post("/api/student/answer", async (req, res) => {
  await db.read();

  const { studentId, questionId, answer } = req.body;

  const student = db.data!.students.find((s) => s.id === studentId);

  if (!student) {
    return res.status(404).json({ error: "Student not found" });
  }

  if (!student.firstLoginAt) {
    return res.status(400).json({ error: "Student has not logged in" });
  }

  const current = getNextQuestion(student);

  if (!current || current.id !== questionId) {
    return res.status(400).json({
      error: "This question is not the current question",
    });
  }

  if (!current.options.includes(answer)) {
    return res.status(400).json({ error: "Invalid answer option" });
  }

  student.answers ??= {};
  student.answers[current.id] = answer;

  await db.write();

  res.json({
    ok: true,
    question: getNextQuestion(student),
    completed: !getNextQuestion(student),
  });
});

app.get("/api/admin/questions", async (_req, res) => {
  await db.read();
  res.json(db.data!.questions);
});

app.put("/api/admin/questions", async (req, res) => {
  const questions = req.body.questions;

  if (!Array.isArray(questions) || !questions.length) {
    return res.status(400).json({
      error: "A non-empty questions array is required",
    });
  }

  const ids = new Set<string>();

  for (const q of questions) {
    if (
      typeof q.id !== "string" ||
      !q.id.trim() ||
      ids.has(q.id) ||
      typeof q.text !== "string" ||
      !Array.isArray(q.options) ||
      q.options.length === 0 ||
      q.options.some((o: unknown) => typeof o !== "string") ||
      !q.nextByAnswer ||
      typeof q.nextByAnswer !== "object" ||
      Array.isArray(q.nextByAnswer) ||
      typeof q.active !== "boolean"
    ) {
      return res.status(400).json({
        error: "Invalid question definition",
      });
    }

    ids.add(q.id);
  }

  for (const q of questions) {
    for (const target of Object.values(q.nextByAnswer)) {
      if (
        typeof target !== "string" ||
        !questions.some(
          (candidate: AdaptiveQuestion) => candidate.id === target,
        )
      ) {
        return res.status(400).json({
          error: `Invalid next question target in ${q.id}`,
        });
      }
    }
  }

  await db.read();
  db.data!.questions = questions;
  await db.write();

  res.json({ ok: true, questions });
});

app.post("/api/student/first-login", async (req, res) => {
  await db.read();
  const student = db.data!.students.find((s) => s.id === req.body.studentId);
  if (!student) return res.status(404).json({ error: "Student not found" });
  if (!student.firstLoginAt) student.firstLoginAt = now();
  student.stage = "STUDENT_ONBOARDING";
  await db.write();
  res.json({ ok: true });
});

app.listen(4000, () => {
  console.log("Alcovia API running at http://localhost:4000");
});
