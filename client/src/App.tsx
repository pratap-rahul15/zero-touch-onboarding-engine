import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import "./index.css";

const API = "http://localhost:4000/api";

type Student = {
  id: string;
  name?: string;
  parentPhone?: string;
  parentEmail?: string;
  studentPhone?: string;
  status?: string;
  stage?: string;
  createdAt?: string;
  paused?: boolean;
};

type Notice = {
  id?: string;
  type?: string;
  channel?: string;
  recipient?: string;
  status?: string;
  message?: string;
  createdAt?: string;
};

type TrialForm = {
  name: string;
  parentPhone: string;
  parentEmail: string;
  studentPhone: string;
  croName: string;
};

type AdaptiveQuestion = {
  id: string;
  text: string;
  options: string[];
  nextByAnswer: Record<string, string>;
  active: boolean;
};

type StudentQuestionView = {
  id: string;
  text: string;
  options: string[];
};

async function api(path: string, options: RequestInit = {}): Promise<any> {
  const response = await fetch(API + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || "Request failed");
  }

  return data;
}

function asArray<T>(value: unknown, keys: string[] = []): T[] {
  if (Array.isArray(value)) return value as T[];

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    for (const key of keys) {
      if (Array.isArray(record[key])) return record[key] as T[];
    }
  }

  return [];
}

function ParentPage() {
  const token = new URLSearchParams(window.location.search).get("token") || "";

  const [form, setForm] = useState({
    parentName: "",
    parentEmail: "",
    parentPhone: "",
    studentName: "",
    studentPhone: "",
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");

    try {
      const result = await api("/parent/submit", {
        method: "POST",
        body: JSON.stringify({ token, ...form }),
      });
      setMessage(result.message || "Your details have been submitted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Submission failed.");
    } finally {
      setBusy(false);
    }
  }

  const fields = [
    {
      key: "parentName",
      label: "Parent / guardian name",
      type: "text",
      required: true,
    },
    {
      key: "parentEmail",
      label: "Email address",
      type: "email",
      required: true,
    },
    {
      key: "parentPhone",
      label: "Parent phone number",
      type: "tel",
      required: true,
    },
    { key: "studentName", label: "Student name", type: "text", required: true },
    {
      key: "studentPhone",
      label: "Student phone (optional)",
      type: "tel",
      required: false,
    },
  ] as const;

  return (
    <main className="parent-page">
      <section className="parent-card">
        <div className="brand-mark">A</div>
        <p className="eyebrow">ALCOVIA · STUDENT SUCCESS</p>
        <h1>Let's get started.</h1>
        <p className="muted">
          Complete these details to begin your student's onboarding journey.
        </p>

        {!token && (
          <div className="alert error">
            The onboarding token is missing from this link.
          </div>
        )}

        <form className="form-stack" onSubmit={submit}>
          {fields.map((field) => (
            <label key={field.key}>
              {field.label}
              <input
                type={field.type}
                required={field.required}
                value={form[field.key]}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    [field.key]: event.target.value,
                  }))
                }
                placeholder={field.label}
              />
            </label>
          ))}

          <button type="submit" disabled={busy || !token}>
            {busy ? "Submitting..." : "Submit details →"}
          </button>
        </form>

        {message && <div className="notice">{message}</div>}
        <p className="fine-print">
          Your information will be used to coordinate onboarding and app access.
        </p>
      </section>
    </main>
  );
}




function StudentQuestionsPage() {
  const studentId =
    new URLSearchParams(window.location.search).get("studentId") || "";

  const [question, setQuestion] = useState<StudentQuestionView | null>(null);
  const [selected, setSelected] = useState("");
  const [completed, setCompleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [started, setStarted] = useState(false);

  const loadQuestion = useCallback(async () => {
    if (!studentId) {
      setError("Student ID is missing from the link.");
      setLoadingQuestions(false);
      return;
    }

    setError("");
    setLoadingQuestions(true);

    try {
      const result = await api(
        "/student/questions?studentId=" + encodeURIComponent(studentId),
      );

      setQuestion(result.question || null);
      setCompleted(Boolean(result.completed));
      setSelected("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load questions.",
      );
    } finally {
      setLoadingQuestions(false);
    }
  }, [studentId]);

  async function startOnboarding() {
    if (!studentId || busy) return;

    setBusy(true);
    setError("");

    try {
      await api("/student/first-login", {
        method: "POST",
        body: JSON.stringify({ studentId }),
      });

      setStarted(true);
      await loadQuestion();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not start student onboarding.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitAnswer() {
    if (!question || !selected || busy) return;

    setBusy(true);
    setError("");

    try {
      const result = await api("/student/answer", {
        method: "POST",
        body: JSON.stringify({
          studentId,
          questionId: question.id,
          answer: selected,
        }),
      });

      setQuestion(result.question || null);
      setCompleted(Boolean(result.completed));
      setSelected("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not submit your answer.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="parent-page">
      <section className="parent-card">
        <div className="brand-mark">A</div>

        <p className="eyebrow">ALCOVIA · STUDENT SUCCESS</p>
        <h1>Your learning journey.</h1>

        <p className="muted">
          Answer a few quick questions so we can better understand your goals.
        </p>

        {!studentId ? (
          <div className="alert error">
            Student ID is missing. Please open the student onboarding link
            provided by your onboarding team.
          </div>
        ) : !started ? (
          <>
            <div className="notice">
              <h3>Ready to get started?</h3>
              Begin your student onboarding to personalize your learning
              experience.
            </div>

            {error && <div className="alert error">{error}</div>}

            <div className="form-stack">
              <button
                type="button"
                disabled={busy}
                onClick={() => void startOnboarding()}
              >
                {busy ? "Starting..." : "Start Student Onboarding →"}
              </button>
            </div>
          </>
        ) : loadingQuestions ? (
          <p className="muted">Loading your questions...</p>
        ) : error ? (
          <>
            <div className="alert error">{error}</div>
            <div className="form-stack">
              <button
                type="button"
                disabled={busy}
                onClick={() => void loadQuestion()}
              >
                Try Again
              </button>
            </div>
          </>
        ) : completed ? (
          <div className="notice">
            <h3>You're all set!</h3>
            Your onboarding questions are complete. Thanks for sharing your
            learning goals.
          </div>
        ) : question ? (
          <>
            <p className="eyebrow">YOUR NEXT QUESTION</p>
            <h2>{question.text}</h2>

            <div className="form-stack">
              {question.options.map((option: string) => (
                <button
                  key={option}
                  type="button"
                  className={
                    selected === option ? "primary-button" : "secondary-button"
                  }
                  disabled={busy}
                  onClick={() => setSelected(option)}
                >
                  {selected === option ? "✓ " : ""}
                  {option}
                </button>
              ))}

              <button
                type="button"
                disabled={!selected || busy}
                onClick={() => void submitAnswer()}
              >
                {busy ? "Saving..." : "Continue →"}
              </button>
            </div>
          </>
        ) : (
          <div className="notice">
            No next question is available. Please contact your onboarding team
            if you think something is missing.
          </div>
        )}

        <p className="fine-print">
          Your answers help us personalize your onboarding experience.
        </p>
      </section>
    </main>
  );
}


const emptyTrial: TrialForm = {
  name: "",
  parentPhone: "",
  parentEmail: "",
  studentPhone: "",
  croName: "",
};

export default function App() {
  const isParentPage = window.location.pathname.startsWith("/parent");
  const isStudentPage = window.location.pathname.startsWith("/student");

  const [students, setStudents] = useState<Student[]>([]);
  const [notifications, setNotifications] = useState<Notice[]>([]);
  const [config, setConfig] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState("Overview");
  const [trial, setTrial] = useState<TrialForm>(emptyTrial);

  const [questions, setQuestions] = useState<AdaptiveQuestion[]>([]);
  const [questionError, setQuestionError] = useState("");
  const [questionNotice, setQuestionNotice] = useState("");
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionsSaving, setQuestionsSaving] = useState(false);
  const [branchDrafts, setBranchDrafts] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    setError("");

    try {
      const results = await Promise.all([
        api("/admin/pipeline"),
        api("/admin/notifications"),
        api("/admin/config"),
      ]);

      setStudents(
        asArray<Student>(results[0], ["students", "pipeline", "data"]),
      );
      setNotifications(
        asArray<Notice>(results[1], ["notifications", "items", "data"]),
      );
      setConfig(results[2].config || results[2]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const saveSettings = async () => {
    setError("");

    try {
      await api("/admin/config", {
        method: "PATCH",
        body: JSON.stringify({
          intervalHours: Number(config.intervalHours),
          quietStart: Number(config.quietStart),
          quietEnd: Number(config.quietEnd),
          maxReminders: Number(config.maxReminders),
        }),
      });

      await refresh();
      alert("Settings saved successfully!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save settings.");
    }
  };


const loadQuestions = useCallback(async () => {
  setQuestionsLoading(true);
  setQuestionError("");
  setQuestionNotice("");

  try {
    const data = await api("/admin/questions");
    const list = Array.isArray(data) ? data : [];

    setQuestions(list);
    setBranchDrafts(
      Object.fromEntries(
        list.map((q: AdaptiveQuestion) => [
          q.id,
          JSON.stringify(q.nextByAnswer, null, 2),
        ])
      )
    );
  } catch (err) {
    setQuestionError(
      err instanceof Error ? err.message : "Could not load questions."
    );
  } finally {
    setQuestionsLoading(false);
  }
}, []);

const saveQuestions = useCallback(async () => {
  setQuestionsSaving(true);
  setQuestionError("");
  setQuestionNotice("");

  try {
    const updated = questions.map((q) => {
      let nextByAnswer: Record<string, string>;

      try {
        nextByAnswer = JSON.parse(branchDrafts[q.id] || "{}");
      } catch {
        throw new Error(`Invalid branching JSON in "${q.id}".`);
      }

      if (
        !nextByAnswer ||
        typeof nextByAnswer !== "object" ||
        Array.isArray(nextByAnswer)
      ) {
        throw new Error(`Branching rules for "${q.id}" must be a JSON object.`);
      }

      return {
        ...q,
        options: q.options.map((o) => o.trim()).filter(Boolean),
        nextByAnswer,
      };
    });

    await api("/admin/questions", {
      method: "PUT",
      body: JSON.stringify({ questions: updated }),
    });

    setQuestionNotice("Questions saved successfully.");
    await loadQuestions();
  } catch (err) {
    setQuestionError(
      err instanceof Error ? err.message : "Could not save questions."
    );
  } finally {
    setQuestionsSaving(false);
  }
}, [questions, branchDrafts, loadQuestions]);


  useEffect(() => {
    if (!isParentPage && !isStudentPage) void refresh();
  }, [isParentPage, isStudentPage, refresh]);

    useEffect(() => {
    if (tab === "Questions") {
      void loadQuestions();
    }
  }, [tab, loadQuestions]);

  if (isParentPage) return <ParentPage />;
  if (isStudentPage) return <StudentQuestionsPage />;

  async function performAction(
    successMessage: string,
    path: string,
    options: RequestInit = {},
  ) {
    setError("");
    setNotice("");

    try {
      await api(path, options);
      setNotice(successMessage);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    }
  }

  async function submitTrial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    await performAction("Trial onboarding created.", "/admin/trials", {
      method: "POST",
      body: JSON.stringify(trial),
    });

    setTrial(emptyTrial);
  }

  const attentionStudents = students.filter((student) =>
    /stuck|attention|failed|escalat/i.test(
      String(student.status || student.stage || ""),
    ),
  );

  const activeStudents = students.filter(
    (student) =>
      !/complete|active|logged.?in/i.test(
        String(student.status || student.stage || ""),
      ),
  );

  const stats = [
    { label: "Total students", value: students.length, icon: "◎" },
    { label: "In progress", value: activeStudents.length, icon: "↗" },
    { label: "Needs attention", value: attentionStudents.length, icon: "!" },
    { label: "Notifications", value: notifications.length, icon: "✉" },
  ];

  const navigation = [
    "Overview",
    "Student pipeline",
    "Notifications",
    "Create trial",
    "Questions",
    "Settings",
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="logo-row">
          <span className="brand-mark small">A</span>
          <span>
            alcovia<span className="logo-dot">.</span>
            <small>ONBOARDING ENGINE</small>
          </span>
        </div>

        <p className="nav-label">WORKSPACE</p>

        {navigation.map((item) => (
          <button
            key={item}
            className={tab === item ? "nav-item active" : "nav-item"}
            onClick={() => setTab(item)}
          >
            <span>
              {item === "Overview"
                ? "◫"
                : item === "Student Pipeline"
                  ? "◎"
                  : item === "Notifications"
                    ? "✉"
                    : item === "Create Trial"
                      ? "+"
                      : item === "Questions"
                        ? "?"
                        : "⚙"}
            </span>
            {item}
          </button>
        ))}

        <div className="sidebar-bottom">
          <span className="online-dot" /> API workspace
          <small>localhost:4000</small>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <p className="eyebrow">STUDENT SUCCESS / OPERATIONS</p>
            <h1>{tab}</h1>
          </div>
          <button className="secondary-button" onClick={() => void refresh()}>
            ↻ Refresh data
          </button>
        </header>

        {error && <div className="alert error">{error}</div>}
        {notice && <div className="alert success">{notice}</div>}

        {loading ? (
          <div className="loading">Loading your onboarding workspace...</div>
        ) : (
          <>
            {tab === "Overview" && (
              <>
                <section className="welcome-panel">
                  <div>
                    <p className="eyebrow light">OPERATIONS AT A GLANCE</p>
                    <h2>Every student, one clear journey.</h2>
                    <p>
                      Track onboarding progress, follow up on pending actions,
                      and keep families moving.
                    </p>
                  </div>
                  <div className="welcome-art">✳</div>
                </section>

                <section className="stats-grid">
                  {stats.map((stat) => (
                    <article className="stat-card" key={stat.label}>
                      <div className="stat-top">
                        <span>{stat.label}</span>
                        <span className="stat-icon">{stat.icon}</span>
                      </div>
                      <strong>{stat.value}</strong>
                      <span className="stat-foot">Live from your backend</span>
                    </article>
                  ))}
                </section>

                <section className="content-card">
                  <div className="section-heading">
                    <div>
                      <h3>Recent student activity</h3>
                      <p>Latest records from the onboarding pipeline</p>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => setTab("Student Pipeline")}
                    >
                      View pipeline →
                    </button>
                  </div>
                  <StudentTable
                    students={students.slice(0, 6)}
                    onAction={performAction}
                  />
                </section>

                <section className="content-card">
                  <div className="section-heading">
                    <div>
                      <h3>Needs attention</h3>
                      <p>Records with a status that suggests a blocker</p>
                    </div>
                    <span className="count-pill">
                      {attentionStudents.length}
                    </span>
                  </div>
                  <StudentTable
                    students={attentionStudents}
                    onAction={performAction}
                  />
                </section>
              </>
            )}

            {tab === "Student pipeline" && (
              <section className="content-card">
                <div className="section-heading">
                  <div>
                    <h3>All students</h3>
                    <p>Review progress and manage individual records</p>
                  </div>
                </div>
                <StudentTable students={students} onAction={performAction} />
              </section>
            )}

            {tab === "Notifications" && (
              <section className="content-card">
                <div className="section-heading">
                  <div>
                    <h3>Notification history</h3>
                    <p>Notification records returned by the backend</p>
                  </div>
                  <button
                    className="secondary-button"
                    onClick={() =>
                      void performAction(
                        "Reminder simulation completed.",
                        "/dev/tick",
                        { method: "POST" },
                      )
                    }
                  >
                    ▶ Simulate reminder tick
                  </button>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>TYPE</th>
                        <th>RECIPIENT</th>
                        <th>CHANNEL</th>
                        <th>STATUS</th>
                        <th>CREATED</th>
                      </tr>
                    </thead>
                    <tbody>
                      {notifications.map((item, index) => (
                        <tr key={item.id || index}>
                          <td>{item.type || item.message || "Notification"}</td>
                          <td>{item.recipient || "—"}</td>
                          <td>{item.channel || "—"}</td>
                          <td>
                            <span className="status-pill">
                              {item.status || "Unknown"}
                            </span>
                          </td>
                          <td>
                            {item.createdAt
                              ? new Date(item.createdAt).toLocaleString()
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {notifications.length === 0 && (
                  <p className="empty-state">No notifications returned yet.</p>
                )}
              </section>
            )}

            {tab === "Create trial" && (
              <section className="content-card narrow-card">
                <h3>Grant a trial</h3>
                <p>Create an onboarding journey without a payment webhook.</p>

                <form className="form-stack" onSubmit={submitTrial}>
                  {(
                    [
                      ["name", "Student name", "text", true],
                      ["parentPhone", "Parent phone", "tel", true],
                      ["parentEmail", "Parent email", "email", true],
                      [
                        "studentPhone",
                        "Student phone (optional)",
                        "tel",
                        false,
                      ],
                      ["croName", "CRO name", "text", true],
                    ] as const
                  ).map(([key, label, type, required]) => (
                    <label key={key}>
                      {label}
                      <input
                        type={type}
                        required={required}
                        value={trial[key]}
                        placeholder={label}
                        onChange={(event) =>
                          setTrial((previous) => ({
                            ...previous,
                            [key]: event.target.value,
                          }))
                        }
                      />
                    </label>
                  ))}
                  <button type="submit">Create trial onboarding →</button>
                </form>
              </section>
            )}


{tab === "Questions" && (
  <section className="content-card">
    <div className="section-heading">
      <div>
        <h3>Adaptive question editor</h3>
        <p>
          Edit question text, options, branching rules and activation.
        </p>
      </div>
      <button
        className="secondary-button"
        onClick={() => void loadQuestions()}
        disabled={questionsLoading || questionsSaving}
      >
        {questionsLoading ? "Loading..." : "Reload questions"}
      </button>
    </div>

    {questionError && <p role="alert">{questionError}</p>}
    {questionNotice && <p role="status">{questionNotice}</p>}

    {questions.map((q, index) => (
      <article className="content-card" key={q.id}>
        <h4>
          Question {index + 1}: {q.id}
        </h4>

        <div className="form-group">
          <label>Question text</label>
          <input
            value={q.text}
            onChange={(e) =>
              setQuestions((prev) =>
                prev.map((item) =>
                  item.id === q.id
                    ? { ...item, text: e.target.value }
                    : item
                )
              )
            }
          />
        </div>

        <div className="form-group">
          <label>Answer options (separate with commas)</label>
          <input
            value={q.options.join(", ")}
            onChange={(e) =>
              setQuestions((prev) =>
                prev.map((item) =>
                  item.id === q.id
                    ? {
                        ...item,
                        options: e.target.value.split(","),
                      }
                    : item
                )
              )
            }
          />
        </div>

        <div className="form-group">
          <label>Branching rules (JSON)</label>
          <textarea
            rows={4}
            value={branchDrafts[q.id] ?? "{}"}
            onChange={(e) =>
              setBranchDrafts((prev) => ({
                ...prev,
                [q.id]: e.target.value,
              }))
            }
          />
          <small>
            Map each answer to the next question ID. Use an empty object
            {" "}{"{}"} for no further question.
          </small>
        </div>

        <label>
          <input
            type="checkbox"
            checked={q.active}
            onChange={(e) =>
              setQuestions((prev) =>
                prev.map((item) =>
                  item.id === q.id
                    ? { ...item, active: e.target.checked }
                    : item
                )
              )
            }
          />
          {" "}Active
        </label>
      </article>
    ))}

    <div className="action-row">
      <button
        className="primary-button"
        onClick={() => void saveQuestions()}
        disabled={questionsSaving || questionsLoading}
      >
        {questionsSaving ? "Saving..." : "Save questions"}
      </button>
    </div>
  </section>
)}


            {tab === "Settings" && (
              <section className="content-card narrow-card">
                <h3>Reminder configuration</h3>
                <p>Update reminder timing and escalation limits.</p>

                <div className="form-group">
                  <label>Reminder interval (hours)</label>
                  <input
                    type="number"
                    min="1"
                    value={Number(config.intervalHours ?? 4)}
                    onChange={(e) =>
                      setConfig((prev: any) => ({
                        ...prev,
                        intervalHours: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="form-group">
                  <label>Quiet hours start (IST, 24-hour format)</label>
                  <input
                    type="number"
                    min="0"
                    max="23"
                    value={Number(config.quietStart ?? 8)}
                    onChange={(e) =>
                      setConfig((prev: any) => ({
                        ...prev,
                        quietStart: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="form-group">
                  <label>Quiet hours end (IST, 24-hour format)</label>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={Number(config.quietEnd ?? 20)}
                    onChange={(e) =>
                      setConfig((prev: any) => ({
                        ...prev,
                        quietEnd: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="form-group">
                  <label>Maximum reminders</label>
                  <input
                    type="number"
                    min="1"
                    value={Number(config.maxReminders ?? 3)}
                    onChange={(e) =>
                      setConfig((prev: any) => ({
                        ...prev,
                        maxReminders: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="action-row">
                  <button
                    className="primary-button"
                    onClick={() => void saveSettings()}
                  >
                    Save settings
                  </button>

                  <button
                    className="secondary-button"
                    onClick={() => void refresh()}
                  >
                    Reload settings
                  </button>
                </div>
              </section>
            )}
          </>
        )}

        <footer>Alcovia Onboarding Engine · Operations workspace</footer>
      </main>
    </div>
  );
}

function StudentTable({
  students,
  onAction,
}: {
  students: Student[];
  onAction: (
    message: string,
    path: string,
    options?: RequestInit,
  ) => Promise<void>;
}) {
  if (students.length === 0) {
    return (
      <p className="empty-state">
        No students yet. Create a trial or send a payment webhook to populate
        this list.
      </p>
    );
  }

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>STUDENT</th>
            <th>CONTACT</th>
            <th>STATUS</th>
            <th>STARTED</th>
            <th>ACTIONS</th>
          </tr>
        </thead>
        <tbody>
          {students.map((student, index) => (
            <tr key={student.id || index}>
              <td>
                <div className="student-cell">
                  <span className="avatar">
                    {(student.name || "S").slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <strong>{student.name || "Unnamed student"}</strong>
                    <small>{student.id || "No ID"}</small>
                  </span>
                </div>
              </td>
              <td>{student.parentPhone || student.parentEmail || "—"}</td>
              <td>
                <span className="status-pill">
                  {student.status || student.stage || "In progress"}
                </span>
              </td>
              <td>
                {student.createdAt
                  ? new Date(student.createdAt).toLocaleDateString()
                  : "—"}
              </td>
              <td>
                <div className="action-row">
                  <button
                    className="mini-button"
                    onClick={() =>
                      void onAction(
                        "Resend request submitted.",
                        "/admin/students/" +
                          encodeURIComponent(student.id) +
                          "/resend",
                        { method: "POST" },
                      )
                    }
                  >
                    Resend
                  </button>
                  <button
                    className="mini-button"
                    onClick={() =>
                      void onAction(
                        "Pause/resume request submitted.",
                        "/admin/students/" +
                          encodeURIComponent(student.id) +
                          "/pause",
                        {
                          method: "POST",
                          body: JSON.stringify({ paused: !student.paused }),
                        },
                      )
                    }
                  >
                    {student.paused ? "Resume" : "Pause"}
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
