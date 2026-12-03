
import { useState, useEffect, useCallback, useRef } from "react";

import {
  Layers,
  Users,
  ClipboardList,
  CheckCircle2,
  CalendarDays,
  Activity,
  Wifi,
  WifiOff,
  Plus,
  Video,
  Mic,
  MessageSquare,
  Clock,
  X,
  BriefcaseBusiness,
  AlertCircle,
} from "lucide-react";
import CandidateForm from "./components/CandidateForm";
import InterviewRoom from "./components/InterviewRoom";
import JoinInterview from "./components/JoinInterview";


// ==========================================
// API CONFIGURATION
// ==========================================

const API_BASE = (
  import.meta.env.VITE_API_URL || ""
).replace(/\/$/, "");

const WS_URL =
  import.meta.env.VITE_WS_URL ||
  `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${
    window.location.host
  }/ws`;

const STAGES = [
  "Applied",
  "Screening",
  "Interviewing",
  "Offer",
];

const PRIORITY_COLORS = {
  Low: "bg-slate-100 text-slate-700",
  Medium: "bg-amber-100 text-amber-700",
  High: "bg-red-100 text-red-700",
};

const STATUS_COLORS = {
  Pending: "bg-slate-100 text-slate-600",
  "In Progress": "bg-blue-100 text-blue-700",
  "Interview Scheduled": "bg-purple-100 text-purple-700",
  Completed: "bg-emerald-100 text-emerald-700",
};

const STAGE_COLORS = {
  Applied: "bg-slate-100 text-slate-700",
  Screening: "bg-blue-100 text-blue-700",
  Interviewing: "bg-purple-100 text-purple-700",
  Offer: "bg-emerald-100 text-emerald-700",
};

const MODE_ICONS = {
  Video: Video,
  Voice: Mic,
  Chat: MessageSquare,
};

const EMPTY_TASK = {
  title: "",
  description: "",
  priority: "Medium",
  candidate_id: "",
};


// ==========================================
// REUSABLE API REQUEST FUNCTION
// ==========================================

async function apiRequest(path, method = "GET", body) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
    },
    ...(body !== undefined
      ? { body: JSON.stringify(body) }
      : {}),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));

    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : JSON.stringify(
            data.detail || `Request failed: ${response.status}`
          )
    );
  }

  if (response.status === 204) return null;

  return response.json();
}


// ==========================================
// REUSABLE UI COMPONENTS
// ==========================================

function StatCard({ title, value, icon: Icon }) {
  return (
    <div className="card">
      <div className="flex items-center justify-between">
        <span className="text-sm text-slate-500">
          {title}
        </span>

        <div className="rounded-xl bg-indigo-50 p-2">
          <Icon size={20} className="text-indigo-600" />
        </div>
      </div>

      <h2 className="mt-3 text-3xl font-bold">
        {value}
      </h2>
    </div>
  );
}

function EmptyState({ icon: Icon, title, description }) {
  return (
    <div className="py-12 text-center">
      <Icon
        size={40}
        className="mx-auto mb-3 text-slate-300"
      />

      <h3 className="font-semibold text-slate-700">
        {title}
      </h3>

      <p className="mt-1 text-sm text-slate-500">
        {description}
      </p>
    </div>
  );
}


// ==========================================
// MAIN APPLICATION
// ==========================================

export default function App() {
  const [role, setRole] = useState("employer");

  const [state, setState] = useState({
    candidates: [],
    tasks: [],
    interviews: [],
  });

  const [connected, setConnected] = useState(false);
  const [apiOnline, setApiOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);

  const [taskForm, setTaskForm] = useState({
    ...EMPTY_TASK,
  });

  const [selectedTask, setSelectedTask] = useState(null);

  const [interviewForm, setInterviewForm] = useState({
    mode: "Video",
    scheduled_time: "",
  });

  const [notes, setNotes] = useState({});
  const [activeRoom, setActiveRoom] = useState(() =>
    new URLSearchParams(window.location.search).get("room")
  );
  const [showJoinRoom, setShowJoinRoom] = useState(false);

  const requestVersion = useRef(0);

  const { candidates, tasks, interviews } = state;

  const isEmployer = role === "employer";


  // ==========================================
  // FETCH LIVE DASHBOARD STATE
  // ==========================================

  const fetchState = useCallback(async () => {
    const version = ++requestVersion.current;

    try {
      const data = await apiRequest("/api/state");

      if (version !== requestVersion.current) return;

      if (
        !Array.isArray(data.candidates) ||
        !Array.isArray(data.tasks) ||
        !Array.isArray(data.interviews)
      ) {
        throw new Error("Invalid dashboard API response.");
      }

      setState({
        candidates: data.candidates,
        tasks: data.tasks,
        interviews: data.interviews,
      });

      setApiOnline(true);
      setSyncError("");
    } catch (err) {
      if (version !== requestVersion.current) return;

      setApiOnline(false);
      setSyncError(err.message);
    } finally {
      if (version === requestVersion.current) {
        setLoading(false);
      }
    }
  }, []);

  // ==========================================
  // WEBSOCKET + POLLING FALLBACK
  // ==========================================

  useEffect(() => {
    let socket;
    let reconnectTimer;
    let disposed = false;

    function connectWebSocket() {
      if (disposed) return;

      socket = new WebSocket(WS_URL);

      socket.onopen = () => {
        if (disposed) return;

        setConnected(true);
        fetchState();
      };

      socket.onmessage = () => {
        if (!disposed) {
          fetchState();
        }
      };

      socket.onerror = () => {
        socket.close();
      };

      socket.onclose = () => {
        if (disposed) return;

        setConnected(false);

        reconnectTimer = setTimeout(
          connectWebSocket,
          3000
        );
      };
    }

    fetchState();
    connectWebSocket();

    // Poll every 5 seconds as a synchronization safety net.
    const pollingTimer = setInterval(() => {
      fetchState();
    }, 5000);

    return () => {
      disposed = true;
      requestVersion.current++;

      clearInterval(pollingTimer);
      clearTimeout(reconnectTimer);

      if (socket) {
        socket.close();
      }
    };
  }, [fetchState]);


  // ==========================================
  // TASK ASSIGNMENT
  // ==========================================
async function createCandidate(candidateData) {
  await apiRequest(
    "/api/candidates",
    "POST",
    candidateData
  );

  await fetchState();
}

  async function assignTask(event) {
    event.preventDefault();

    setBusy(true);
    setActionError("");

    try {
      await apiRequest("/api/tasks", "POST", {
        title: taskForm.title.trim(),
        description: taskForm.description.trim(),
        priority: taskForm.priority,
        candidate_id: Number(taskForm.candidate_id),
      });

      setTaskForm({ ...EMPTY_TASK });

      await fetchState();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }


  // ==========================================
  // VIRTUAL HR TASK UPDATES
  // ==========================================

  async function updateTask(task, status, progress) {
    setBusy(true);
    setActionError("");

    try {
      await apiRequest(
        `/api/tasks/${task.id}`,
        "PATCH",
        {
          status,
          progress,
          vhr_notes:
            notes[task.id] ?? task.vhr_notes ?? "",
        }
      );

      await fetchState();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function joinRoom(roomCode) {
    const code = roomCode?.trim();
    if (!code) return;
    const url = new URL(window.location.href);
    url.searchParams.set("room", code);
    window.history.replaceState({}, "", url.toString());
    setActiveRoom(code);
    setShowJoinRoom(false);
    setActionError("");
  }

  function leaveRoom() {
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    window.history.replaceState({}, "", url.toString());
    setActiveRoom(null);
    setShowJoinRoom(true);
  }

  // ==========================================
  // INTERVIEW SCHEDULING
  // ==========================================

  function openInterviewModal(task) {
    setSelectedTask(task);

    setInterviewForm({
      mode: "Video",
      scheduled_time: "",
    });

    setActionError("");
  }

  async function scheduleInterview(event) {
    event.preventDefault();

    if (!selectedTask) return;

    const scheduledDate = new Date(
      interviewForm.scheduled_time
    );

    if (
      Number.isNaN(scheduledDate.getTime()) ||
      scheduledDate <= new Date()
    ) {
      setActionError("Select a future interview time.");
      return;
    }

    setBusy(true);
    setActionError("");

    try {
      await apiRequest("/api/interviews", "POST", {
        candidate_id: selectedTask.candidate_id,
        task_id: selectedTask.id,
        mode: interviewForm.mode,
        scheduled_time: scheduledDate.toISOString(),
      });

      setSelectedTask(null);

      await fetchState();
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }


  // ==========================================
  // DERIVED DASHBOARD DATA
  // ==========================================

  const completedTasks = tasks.filter(
    (task) => task.status === "Completed"
  ).length;

  const activeTasks = tasks.length - completedTasks;

  function getCandidate(candidateId) {
    return candidates.find(
      (candidate) => candidate.id === candidateId
    );
  }


  // ==========================================
  // INTERVIEW ROOM ROUTING
  // ==========================================

  if (activeRoom) {
    return <InterviewRoom key={activeRoom} roomCode={activeRoom} onLeave={leaveRoom} />;
  }

  if (showJoinRoom) {
    return <JoinInterview onJoin={joinRoom} onBack={() => setShowJoinRoom(false)} />;
  }

  // ==========================================
  // DASHBOARD UI
  // ==========================================

  return (
    <div className="min-h-screen bg-slate-50">

      {/* TOP NAVBAR */}

      <header className="sticky top-0 z-30 border-b
                         border-slate-200 bg-white">

        <div className="mx-auto flex max-w-7xl flex-wrap
                        items-center justify-between
                        gap-4 px-6 py-4">

          <div className="flex items-center gap-3">

            <div className="rounded-xl bg-indigo-600
                            p-3 text-white">
              <Layers size={24} />
            </div>

            <div>
              <h1 className="text-xl font-bold">
                Salarite ATS
              </h1>

              <p className="text-xs text-slate-500">
                Recruitment Management System
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">

            <span
              className={`flex items-center gap-2 rounded-full
                          px-3 py-1.5 text-xs font-medium ${
                connected && apiOnline
                  ? "bg-green-100 text-green-700"
                  : apiOnline
                  ? "bg-amber-100 text-amber-700"
                  : "bg-red-100 text-red-700"
              }`}
            >
              {connected && apiOnline ? (
                <>
                  <Wifi size={14} />
                  WebSocket Live
                </>
              ) : (
                <>
                  <WifiOff size={14} />
                  {apiOnline
                    ? "Polling Mode"
                    : "API Unavailable"}
                </>
              )}
            </span>

          </div>

          <button type="button" onClick={() => setShowJoinRoom(true)}
                  className="btn-secondary flex items-center gap-2">
            <Video size={16} /> Join with Room Code
          </button>

          {/* ROLE SWITCHER */}

          <div className="flex rounded-xl bg-slate-100 p-1">

            <button
              onClick={() => setRole("employer")}
              className={`rounded-lg px-4 py-2 text-sm ${
                isEmployer
                  ? "bg-white font-semibold text-indigo-600 shadow-sm"
                  : "text-slate-600"
              }`}
            >
              Employer Console
            </button>

            <button
              onClick={() => setRole("vhr")}
              className={`rounded-lg px-4 py-2 text-sm ${
                !isEmployer
                  ? "bg-white font-semibold text-indigo-600 shadow-sm"
                  : "text-slate-600"
              }`}
            >
              Virtual HR Workspace
            </button>

          </div>
        </div>
      </header>


      <main className="mx-auto max-w-7xl px-6 py-8">

        {/* PAGE HEADING */}

        <div className="mb-6">
          <h2 className="text-2xl font-bold">
            {isEmployer
              ? "Employer Console"
              : "Virtual HR Workspace"}
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            {isEmployer
              ? "Assign recruitment tasks and monitor progress."
              : "Execute recruitment tasks and schedule interviews."}
          </p>
        </div>


        {/* ERROR MESSAGES */}

        {(syncError || actionError) && (
          <div role="alert"
               className="mb-5 flex items-center gap-3
                          rounded-xl border border-red-200
                          bg-red-50 p-4 text-sm text-red-700">

            <AlertCircle size={20} />

            <span className="flex-1">
              {actionError || syncError}
            </span>

            <button
              aria-label="Dismiss action error"
              onClick={() => setActionError("")}
            >
              <X size={18} />
            </button>

          </div>
        )}


        {/* STATISTICS */}

        <div className="mb-6 grid grid-cols-2
                        gap-4 lg:grid-cols-4">

          <StatCard
            title="Total Candidates"
            value={candidates.length}
            icon={Users}
          />

          <StatCard
            title="Active Tasks"
            value={activeTasks}
            icon={ClipboardList}
          />

          <StatCard
            title="Completed Tasks"
            value={completedTasks}
            icon={CheckCircle2}
          />

          <StatCard
            title="Booked Interviews"
            value={interviews.length}
            icon={CalendarDays}
          />

        </div>


        <div className="grid grid-cols-1 items-start
                        gap-6 lg:grid-cols-[340px_1fr]">

          {/* LEFT COLUMN */}

          <aside className="space-y-6">
            {isEmployer && (
                <CandidateForm onCreate={createCandidate} />
            )}

            {/* EMPLOYER TASK ASSIGNMENT FORM */}

            {isEmployer && (
              <section className="card">

                <h2 className="mb-5 flex items-center
                               gap-2 font-semibold">

                  <Plus size={20}
                        className="text-indigo-600" />

                  Assign New Task
                </h2>

                <form
                  onSubmit={assignTask}
                  className="space-y-4"
                >

                  <label className="block text-sm font-medium">
                    Task Title

                    <input
                      className="input-field mt-1"
                      placeholder="Enter task title"
                      required
                      value={taskForm.title}
                      onChange={(e) =>
                        setTaskForm({
                          ...taskForm,
                          title: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="block text-sm font-medium">
                    Candidate

                    <select
                      className="input-field mt-1"
                      required
                      value={taskForm.candidate_id}
                      onChange={(e) =>
                        setTaskForm({
                          ...taskForm,
                          candidate_id: e.target.value,
                        })
                      }
                    >
                      <option value="">
                        Select candidate
                      </option>

                      {candidates.map((candidate) => (
                        <option
                          key={candidate.id}
                          value={candidate.id}
                        >
                          {candidate.name} — {candidate.role}
                        </option>
                      ))}

                    </select>
                  </label>

                  <label className="block text-sm font-medium">
                    Priority

                    <select
                      className="input-field mt-1"
                      value={taskForm.priority}
                      onChange={(e) =>
                        setTaskForm({
                          ...taskForm,
                          priority: e.target.value,
                        })
                      }
                    >
                      <option>Low</option>
                      <option>Medium</option>
                      <option>High</option>
                    </select>
                  </label>

                  <label className="block text-sm font-medium">
                    Description

                    <textarea
                      className="input-field mt-1"
                      rows={4}
                      required
                      placeholder="Describe the recruitment task"
                      value={taskForm.description}
                      onChange={(e) =>
                        setTaskForm({
                          ...taskForm,
                          description: e.target.value,
                        })
                      }
                    />
                  </label>

                  {candidates.length === 0 && (
                    <p className="text-xs text-amber-600">
                      Add a candidate before assigning tasks.
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={
                      busy ||
                      candidates.length === 0 ||
                      !taskForm.candidate_id ||
                      !taskForm.title.trim() ||
                      !taskForm.description.trim()
                    }
                    className="btn-primary w-full"
                  >
                    Assign to Virtual HR
                  </button>

                </form>
              </section>
            )}


            {/* ATS CANDIDATE PIPELINE */}

            <section className="card">

              <h2 className="mb-5 flex items-center
                             gap-2 font-semibold">

                <Users size={20}
                       className="text-indigo-600" />

                ATS Candidate Pipeline
              </h2>

              <div className="space-y-4">

                {STAGES.map((stage) => {
                  const count = candidates.filter(
                    (candidate) =>
                      candidate.stage === stage
                  ).length;

                  const percentage = candidates.length
                    ? (count / candidates.length) * 100
                    : 0;

                  return (
                    <div key={stage}>

                      <div className="mb-1 flex
                                      justify-between text-sm">
                        <span>{stage}</span>
                        <span className="font-semibold">
                          {count}
                        </span>
                      </div>

                      <div className="h-2 overflow-hidden
                                      rounded-full bg-slate-100">

                        <div
                          className="h-full rounded-full
                                     bg-indigo-500
                                     transition-all duration-500"
                          style={{ width: `${percentage}%` }}
                        />

                      </div>
                    </div>
                  );
                })}

              </div>

              <div className="mt-5 space-y-3
                              border-t border-slate-100 pt-4">

                {candidates.length === 0 && (
                  <p className="text-center text-sm
                                text-slate-500">
                    No candidates available.
                  </p>
                )}

                {candidates.map((candidate) => (
                  <div
                    key={candidate.id}
                    className="rounded-xl border
                               border-slate-100 p-3"
                  >

                    <p className="font-medium">
                      {candidate.name}
                    </p>

                    <p className="mb-2 text-xs text-slate-500">
                      {candidate.role}
                    </p>

                    <span
                      className={`rounded-full px-2 py-1
                                  text-xs font-medium ${
                        STAGE_COLORS[candidate.stage] ||
                        "bg-slate-100"
                      }`}
                    >
                      {candidate.stage}
                    </span>

                  </div>
                ))}

              </div>
            </section>
          </aside>


          {/* MAIN PANEL */}

          <div className="space-y-6">

            {/* LIVE TASK FEED */}

            <section className="card">

              <div className="mb-5 flex items-center
                              justify-between">

                <h2 className="flex items-center
                               gap-2 font-semibold">

                  <Activity size={20}
                            className="text-indigo-600" />

                  Live Task Feed
                </h2>

                <span className="text-xs text-slate-500">
                  {tasks.length} tasks
                </span>

              </div>

              {loading ? (
                <p className="py-10 text-center text-slate-500">
                  Loading dashboard...
                </p>
              ) : tasks.length === 0 ? (
                <EmptyState
                  icon={ClipboardList}
                  title="No tasks assigned"
                  description="Recruitment tasks will appear here."
                />
              ) : (
                <div className="space-y-4">

                  {tasks.map((task) => {
                    const candidate = getCandidate(
                      task.candidate_id
                    );

                    const completed =
                      task.status === "Completed";

                    const progress = Math.max(
                      0,
                      Math.min(100, Number(task.progress) || 0)
                    );

                    return (
                      <article
                        key={task.id}
                        className="rounded-xl border
                                   border-slate-200 p-5"
                      >

                        <div className="flex flex-wrap
                                        items-start
                                        justify-between gap-3">

                          <div>
                            <h3 className="font-semibold">
                              {task.title}
                            </h3>

                            <p className="mt-1 flex items-center
                                          gap-1 text-xs
                                          text-slate-500">

                              <BriefcaseBusiness size={14} />

                              {candidate?.name ||
                                "Unknown candidate"}

                              {" · "}

                              {candidate?.role || ""}
                            </p>
                          </div>

                          <span
                            className={`rounded-full px-3 py-1
                                        text-xs font-medium ${
                              PRIORITY_COLORS[task.priority] ||
                              "bg-slate-100"
                            }`}
                          >
                            {task.priority} Priority
                          </span>

                        </div>

                        <p className="mt-3 text-sm text-slate-600">
                          {task.description}
                        </p>


                        {/* TASK STATUS */}

                        <div className="mt-4 flex items-center
                                        justify-between">

                          <span
                            className={`rounded-full px-3 py-1
                                        text-xs font-medium ${
                              STATUS_COLORS[task.status] ||
                              "bg-slate-100"
                            }`}
                          >
                            {task.status}
                          </span>

                          <span className="text-sm font-bold">
                            {progress}%
                          </span>

                        </div>


                        {/* PROGRESS BAR */}

                        <div
                          role="progressbar"
                          aria-label={`${task.title} progress`}
                          aria-valuenow={progress}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          className="mt-3 h-2.5 overflow-hidden
                                     rounded-full bg-slate-100"
                        >

                          <div
                            className={`h-full rounded-full
                                        transition-all duration-500 ${
                              completed
                                ? "bg-emerald-500"
                                : "bg-indigo-500"
                            }`}
                            style={{ width: `${progress}%` }}
                          />

                        </div>


                        {/* VIRTUAL HR EXECUTION NOTES */}

                        <div className="mt-4 rounded-lg
                                        bg-slate-50 p-3">

                          <p className="mb-1 text-xs font-semibold
                                        text-slate-500">
                            Virtual HR Execution Notes
                          </p>

                          {isEmployer ? (
                            <p className="whitespace-pre-wrap
                                          text-sm text-slate-700">
                              {task.vhr_notes ||
                                "No execution notes yet."}
                            </p>
                          ) : (
                            <textarea
                              className="input-field"
                              rows={2}
                              disabled={completed}
                              placeholder="Enter execution notes..."
                              value={
                                notes[task.id] ??
                                task.vhr_notes ??
                                ""
                              }
                              onChange={(e) =>
                                setNotes((previous) => ({
                                  ...previous,
                                  [task.id]: e.target.value,
                                }))
                              }
                            />
                          )}

                        </div>


                        {/* VIRTUAL HR ACTION BUTTONS */}

                        {!isEmployer && !completed && (
                          <div className="mt-4 flex
                                          flex-wrap gap-2">

                            <button
                              disabled={
                                busy ||
                                progress >= 50 ||
                                task.status === "Interview Scheduled"
                              }
                              onClick={() =>
                                updateTask(
                                  task,
                                  "In Progress",
                                  50
                                )
                              }
                              className="btn-secondary"
                            >
                              Mark 50% In Progress
                            </button>

                            <button
                              disabled={busy}
                              onClick={() =>
                                openInterviewModal(task)
                              }
                              className="btn-primary flex
                                         items-center gap-2"
                            >
                              <CalendarDays size={16} />

                              Schedule Inbuilt Interview
                            </button>

                            <button
                              disabled={busy}
                              onClick={() =>
                                updateTask(
                                  task,
                                  "Completed",
                                  100
                                )
                              }
                              className="flex items-center gap-2
                                         rounded-lg bg-emerald-600
                                         px-4 py-2.5 text-sm
                                         font-medium text-white
                                         hover:bg-emerald-700"
                            >
                              <CheckCircle2 size={16} />

                              Complete Task
                            </button>

                            <button
                              disabled={busy}
                              className="btn-secondary"
                              onClick={() =>
                                updateTask(
                                  task,
                                  task.status,
                                  progress
                                )
                              }
                            >
                              Save Notes
                            </button>

                          </div>
                        )}

                      </article>
                    );
                  })}

                </div>
              )}
            </section>


            {/* BOOKED INTERVIEWS */}

            <section className="card">

              <h2 className="mb-5 flex items-center
                             gap-2 font-semibold">

                <CalendarDays size={20}
                              className="text-indigo-600" />

                Booked Interviews
              </h2>

              {interviews.length === 0 ? (
                <EmptyState
                  icon={Video}
                  title="No interviews scheduled"
                  description="Booked interviews will appear here."
                />
              ) : (
                <div className="space-y-3">

                  {interviews.map((interview) => {
                    const ModeIcon =
                      MODE_ICONS[interview.mode] ||
                      CalendarDays;

                    const candidate = getCandidate(
                      interview.candidate_id
                    );

                    return (
                      <div
                        key={interview.id}
                        className="flex flex-wrap items-center
                                   gap-4 rounded-xl border
                                   border-slate-200 p-4"
                      >

                        <div className="rounded-xl
                                        bg-indigo-50 p-3">

                          <ModeIcon
                            size={24}
                            className="text-indigo-600"
                          />

                        </div>

                        <div className="flex-1">

                          <h3 className="font-semibold">
                            {candidate?.name ||
                              "Unknown candidate"}
                          </h3>

                          <p className="text-sm text-slate-500">
                            {interview.mode} Interview
                          </p>

                          <p className="mt-1 flex items-center
                                        gap-1 text-xs
                                        text-slate-500">

                            <Clock size={14} />

                            {new Date(
                              interview.scheduled_time
                            ).toLocaleString("en-IN", {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}

                          </p>

                        </div>

                        <div className="text-right">

                          <p className="text-xs text-slate-500">
                            Room Code
                          </p>

                          <code className="font-semibold
                                           text-indigo-600">
                            {interview.room_code}
                          </code>

                          <p className="mt-1 text-xs
                                        text-slate-600">
                            {interview.status}
                          </p>

                          {!isEmployer && interview.status === "Scheduled" && (
                            <button type="button"
                                    onClick={() => joinRoom(interview.room_code)}
                                    className="btn-primary mt-3 flex items-center gap-2">
                              <ModeIcon size={16} /> Join Interview
                            </button>
                          )}

                        </div>

                      </div>
                    );
                  })}

                </div>
              )}
            </section>

          </div>
        </div>
      </main>


      {/* INTERVIEW SCHEDULING MODAL */}

      {selectedTask && (
        <div className="fixed inset-0 z-50 flex
                        items-center justify-center
                        bg-black/50 p-4 backdrop-blur-sm">

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="interview-title"
            className="w-full max-w-lg rounded-2xl
                       bg-white p-6 shadow-xl"
          >

            <div className="mb-5 flex items-center
                            justify-between">

              <h2 id="interview-title"
                  className="text-xl font-bold">
                Schedule Inbuilt Interview
              </h2>

              <button
                disabled={busy}
                aria-label="Close modal"
                onClick={() => setSelectedTask(null)}
              >
                <X size={22} />
              </button>

            </div>

            <p className="mb-5 text-sm text-slate-500">
              Candidate:{" "}
              {getCandidate(selectedTask.candidate_id)?.name}
            </p>

            <form
              onSubmit={scheduleInterview}
              className="space-y-5"
            >

              <div>

                <p className="mb-2 text-sm font-medium">
                  Select Interview Mode
                </p>

                <div className="grid grid-cols-3 gap-3">

                  {Object.entries(MODE_ICONS).map(
                    ([mode, Icon]) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={
                          interviewForm.mode === mode
                        }
                        onClick={() =>
                          setInterviewForm({
                            ...interviewForm,
                            mode,
                          })
                        }
                        className={`flex flex-col items-center
                                    gap-2 rounded-xl border
                                    p-4 transition ${
                          interviewForm.mode === mode
                            ? "border-indigo-600 bg-indigo-50 text-indigo-600"
                            : "border-slate-200 text-slate-600"
                        }`}
                      >

                        <Icon size={26} />

                        <span className="text-sm font-medium">
                          {mode}
                        </span>

                      </button>
                    )
                  )}

                </div>
              </div>

              <label className="block text-sm font-medium">
                Interview Date & Time

                <input
                  type="datetime-local"
                  className="input-field mt-2"
                  required
                  value={interviewForm.scheduled_time}
                  onChange={(e) =>
                    setInterviewForm({
                      ...interviewForm,
                      scheduled_time: e.target.value,
                    })
                  }
                />

              </label>

              <p className="text-xs text-slate-500">
                Time is entered in your browser's local timezone.
                A unique room code will be generated by the server.
              </p>

              {actionError && (
                <p role="alert"
                   className="text-sm text-red-600">
                  {actionError}
                </p>
              )}

              <div className="flex justify-end gap-3">

                <button
                  type="button"
                  disabled={busy}
                  className="btn-secondary"
                  onClick={() => setSelectedTask(null)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="btn-primary"
                >
                  {busy
                    ? "Scheduling..."
                    : "Confirm Interview"}
                </button>

              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
