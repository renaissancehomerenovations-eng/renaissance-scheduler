import { useState, useCallback, useEffect } from "react";

// ─── Defaults ─────────────────────────────────────────────────────────────────
const DEFAULT_EMPLOYEES = [
  { id: "e1", name: "Marcus Rivera", role: "Project Manager", type: "employee", color: "#D4822A", avatar: "MR" },
  { id: "e2", name: "Jake Thompson", role: "Lead Carpenter", type: "employee", color: "#2A7D4F", avatar: "JT" },
  { id: "e3", name: "Sofia Chen", role: "Interior Designer", type: "employee", color: "#7B4A9E", avatar: "SC" },
  { id: "e4", name: "Derek Mills", role: "Electrician", type: "employee", color: "#C0392B", avatar: "DM" },
  { id: "e5", name: "Priya Patel", role: "Plumber", type: "employee", color: "#1A6B8A", avatar: "PP" },
  { id: "e6", name: "Lena Kowalski", role: "Painter", type: "employee", color: "#8B6914", avatar: "LK" },
];
const DEFAULT_CONTRACTORS = [
  { id: "c1", name: "Apex Roofing Co.", role: "Roofing", type: "contractor", color: "#4A4A8A", avatar: "AR" },
  { id: "c2", name: "SteelFrame LLC", role: "Structural", type: "contractor", color: "#5A7A3A", avatar: "SF" },
  { id: "c3", name: "ProTile & Stone", role: "Tile/Flooring", type: "contractor", color: "#8A4A4A", avatar: "PT" },
  { id: "c4", name: "Green HVAC", role: "HVAC", type: "contractor", color: "#2A7A7A", avatar: "GH" },
  { id: "c5", name: "Elite Landscaping", role: "Landscaping", type: "contractor", color: "#4A8A4A", avatar: "EL" },
];
const DEFAULT_JOBSITES = [
  { id: "j1", name: "Oakwood Flip", address: "412 Oakwood Dr", type: "flip", status: "active", color: "#E8761A" },
  { id: "j2", name: "Maple New Build", address: "8 Maple Creek Rd", type: "construction", status: "active", color: "#1A8A4A" },
  { id: "j3", name: "Riverside Remodel", address: "309 River Bend", type: "remodel", status: "active", color: "#1A5A9E" },
  { id: "j4", name: "Highland Rental", address: "22 Highland Ave", type: "rental", status: "active", color: "#8A2A9E" },
  { id: "j5", name: "Cedar View Flip", address: "117 Cedar View Ln", type: "flip", status: "planned", color: "#C05A1A" },
];

const TYPE_LABELS = { flip: "🏚 Flip", construction: "🏗 New Build", remodel: "🔨 Remodel", rental: "🏠 Rental" };
const STATUS_COLORS = { active: "#2A8A4A", planned: "#D4822A", completed: "#6A7A8A" };
const COLORS = ["#D4822A","#2A7D4F","#7B4A9E","#C0392B","#1A6B8A","#8B6914","#4A4A8A","#5A7A3A","#8A4A4A","#2A7A7A","#4A8A4A","#E8761A","#1A8A4A","#1A5A9E","#8A2A9E"];

function initials(name) {
  return name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
}
function uid() { return Math.random().toString(36).slice(2, 9); }
function dateKey(date) { return date.toISOString().split("T")[0]; }
function formatDate(date) { return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); }
function getWeekDays(date) {
  const d = new Date(date); const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setDate(diff));
  return Array.from({ length: 7 }, (_, i) => { const dd = new Date(monday); dd.setDate(monday.getDate() + i); return dd; });
}
function getMonthDays(date) {
  const year = date.getFullYear(), month = date.getMonth();
  const firstDay = new Date(year, month, 1), lastDay = new Date(year, month + 1, 0);
  const startPad = (firstDay.getDay() + 6) % 7, days = [];
  for (let i = 0; i < startPad; i++) days.push({ date: new Date(year, month, 1 - startPad + i), currentMonth: false });
  for (let i = 1; i <= lastDay.getDate(); i++) days.push({ date: new Date(year, month, i), currentMonth: true });
  while (days.length % 7 !== 0) { const last = days[days.length-1].date; const d = new Date(last); d.setDate(last.getDate()+1); days.push({ date: d, currentMonth: false }); }
  return days;
}

// ─── Persistent Storage Hook ──────────────────────────────────────────────────
function usePersisted(key, defaultValue) {
  const [value, setValue] = useState(defaultValue);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const result = await window.storage.get(key);
        if (result && result.value !== undefined) {
          setValue(JSON.parse(result.value));
        }
      } catch {
        // Key doesn't exist yet — use default
      }
      setLoaded(true);
    })();
  }, [key]);

  const set = useCallback(async (updater) => {
    setValue(prev => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      window.storage.set(key, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, [key]);

  return [value, set, loaded];
}

// ─── Slack Modal ──────────────────────────────────────────────────────────────
function SlackModal({ onClose, scheduleData, allPeople, jobsites, savedWebhook, onSaveWebhook }) {
  const [webhook, setWebhook] = useState(savedWebhook || "");
  const [selectedDate, setSelectedDate] = useState(dateKey(new Date()));
  const [status, setStatus] = useState("idle");
  const [preview, setPreview] = useState(false);

  const buildMessage = () => {
    const day = scheduleData[selectedDate] || {};
    const lines = [`*🏗 Renaissance Home Renovations — Daily Schedule*`, `*📅 ${new Date(selectedDate + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}*\n`];
    const entries = Object.entries(day).filter(([,v]) => v.length > 0);
    if (!entries.length) { lines.push("_No assignments scheduled for this day._"); }
    else {
      entries.forEach(([jobId, personIds]) => {
        const job = jobsites.find(j => j.id === jobId); if (!job) return;
        lines.push(`*${TYPE_LABELS[job.type]} ${job.name}*`);
        lines.push(`📍 ${job.address}`);
        const people = personIds.map(pid => allPeople.find(p => p.id === pid)).filter(Boolean);
        const emps = people.filter(p => p.type === "employee"), cons = people.filter(p => p.type === "contractor");
        if (emps.length) lines.push(`👷 ${emps.map(p => `${p.name} _(${p.role})_`).join(", ")}`);
        if (cons.length) lines.push(`🔧 ${cons.map(p => `${p.name} _(${p.role})_`).join(", ")}`);
        lines.push("");
      });
    }
    lines.push("_Sent from Renaissance Scheduler_");
    return lines.join("\n");
  };

  const send = async () => {
    if (!webhook.trim()) { setStatus("error-webhook"); return; }
    onSaveWebhook(webhook);
    setStatus("sending");
    try {
      await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: buildMessage() }), mode: "no-cors" });
      setStatus("sent");
    } catch { setStatus("error-send"); }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#1A1F2E", border: "1px solid #2E3650", borderRadius: 16, width: "100%", maxWidth: 560, maxHeight: "90vh", overflowY: "auto", padding: 32 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 40, height: 40, background: "#4A154B", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20 }}>⚡</div>
            <div>
              <div style={{ color: "#F0F4FF", fontWeight: 700, fontSize: 18 }}>Send to Slack</div>
              <div style={{ color: "#8A9BB8", fontSize: 12 }}>Post daily schedule to your channel</div>
            </div>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#8A9BB8", fontSize: 22, cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ color: "#8A9BB8", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 6 }}>Select Date</label>
          <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)} style={{ width: "100%", background: "#0E1220", border: "1px solid #2E3650", borderRadius: 8, padding: "10px 14px", color: "#F0F4FF", fontSize: 14, boxSizing: "border-box" }} />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label style={{ color: "#8A9BB8", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 6 }}>
            Slack Webhook URL {savedWebhook && <span style={{ color: "#2A8A4A", marginLeft: 6 }}>✓ Saved</span>}
            <a href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noreferrer" style={{ color: "#D4822A", marginLeft: 8, fontSize: 11 }}>How to get this →</a>
          </label>
          <input type="url" placeholder="https://hooks.slack.com/services/..." value={webhook} onChange={e => { setWebhook(e.target.value); setStatus("idle"); }} style={{ width: "100%", background: "#0E1220", border: `1px solid ${status === "error-webhook" ? "#C0392B" : "#2E3650"}`, borderRadius: 8, padding: "10px 14px", color: "#F0F4FF", fontSize: 13, fontFamily: "monospace", boxSizing: "border-box" }} />
          {status === "error-webhook" && <div style={{ color: "#C0392B", fontSize: 12, marginTop: 4 }}>Please enter your Slack Webhook URL</div>}
        </div>
        <button onClick={() => setPreview(p => !p)} style={{ background: "none", border: "1px solid #2E3650", borderRadius: 8, padding: "8px 16px", color: "#8A9BB8", cursor: "pointer", fontSize: 13, marginBottom: 12, width: "100%" }}>
          {preview ? "▲ Hide Preview" : "▼ Preview Message"}
        </button>
        {preview && <div style={{ background: "#0E1220", border: "1px solid #2E3650", borderRadius: 8, padding: 16, marginBottom: 20, whiteSpace: "pre-wrap", fontFamily: "monospace", fontSize: 12, color: "#A8B8D8", lineHeight: 1.6, maxHeight: 200, overflowY: "auto" }}>{buildMessage()}</div>}
        <button onClick={send} disabled={status === "sending" || status === "sent"} style={{ width: "100%", padding: 14, background: status === "sent" ? "#2A8A4A" : "#4A154B", border: "none", borderRadius: 10, color: "#FFF", fontSize: 15, fontWeight: 700, cursor: status === "sending" || status === "sent" ? "default" : "pointer", transition: "background 0.2s" }}>
          {status === "sending" ? "⏳ Sending..." : status === "sent" ? "✅ Sent to Slack!" : status === "error-send" ? "⚠ Failed — Try Again" : "⚡ Send to Slack"}
        </button>
        {status === "sent" && <div style={{ color: "#2A8A4A", fontSize: 12, marginTop: 8, textAlign: "center" }}>Your team has been notified! Webhook URL saved for next time.</div>}
        <div style={{ marginTop: 20, padding: 14, background: "#0E1220", borderRadius: 10, border: "1px solid #2E3650" }}>
          <div style={{ color: "#8A9BB8", fontSize: 11, lineHeight: 1.7 }}>
            <strong style={{ color: "#D4822A" }}>Slack Setup:</strong> Go to api.slack.com/messaging/webhooks → Create App → Incoming Webhooks → Add to your #schedule channel → Paste URL above.
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Add/Edit Person Modal ─────────────────────────────────────────────────────
function PersonModal({ person, type, onSave, onClose }) {
  const [name, setName] = useState(person?.name || "");
  const [role, setRole] = useState(person?.role || "");
  const [color, setColor] = useState(person?.color || COLORS[Math.floor(Math.random() * COLORS.length)]);

  const save = () => {
    if (!name.trim() || !role.trim()) return;
    onSave({ id: person?.id || (type[0] + uid()), name: name.trim(), role: role.trim(), type, color, avatar: initials(name.trim()) });
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#1A1F2E", border: "1px solid #2E3650", borderRadius: 16, width: "100%", maxWidth: 400, padding: 28 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <div style={{ color: "#F0F4FF", fontWeight: 700, fontSize: 16 }}>{person ? "Edit" : "Add"} {type === "employee" ? "Employee" : "Contractor"}</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#8A9BB8", fontSize: 20, cursor: "pointer" }}>✕</button>
        </div>
        {[["Name", name, setName, "Full name"], ["Role / Trade", role, setRole, "e.g. Electrician"]].map(([label, val, setter, ph]) => (
          <div key={label} style={{ marginBottom: 14 }}>
            <label style={{ color: "#8A9BB8", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 6 }}>{label}</label>
            <input value={val} onChange={e => setter(e.target.value)} placeholder={ph} style={{ width: "100%", background: "#0E1220", border: "1px solid #2E3650", borderRadius: 8, padding: "10px 14px", color: "#F0F4FF", fontSize: 14, boxSizing: "border-box" }} />
          </div>
        ))}
        <div style={{ marginBottom: 20 }}>
          <label style={{ color: "#8A9BB8", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 8 }}>Color</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {COLORS.map(c => <div key={c} onClick={() => setColor(c)} style={{ width: 28, height: 28, borderRadius: "50%", background: c, cursor: "pointer", border: color === c ? "3px solid #FFF" : "3px solid transparent", transition: "border 0.1s" }} />)}
          </div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 12, background: "none", border: "1px solid #2E3650", borderRadius: 8, color: "#8A9BB8", cursor: "pointer", fontSize: 14 }}>Cancel</button>
          <button onClick={save} style={{ flex: 2, padding: 12, background: "#D4822A", border: "none", borderRadius: 8, color: "#FFF", fontWeight: 700, cursor: "pointer", fontSize: 14 }}>Save</button>
        </div>
      </div>
    </div>
  );
}

// ─── Add/Edit Job Site Modal ───────────────────────────────────────────────────
function JobModal({ job, onSave, onClose }) {
  const [name, setName] = useState(job?.name || "");
  const [address, setAddress] = useState(job?.address || "");
  const [type, setType] = useState(job?.type || "remodel");
  const [status, setStatus] = useState(job?.status || "active");
  const [color, setColor] = useState(job?.color || COLORS[0]);

  const save = () => {
    if (!name.trim() || !address.trim()) return;
    onSave({ id: job?.id || ("j" + uid()), name: name.trim(), address: address.trim(), type, status, color });
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#1A1F2E", border: "1px solid #2E3650", borderRadius: 16, width: "100%", maxWidth: 420, padding: 28 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <div style={{ color: "#F0F4FF", fontWeight: 700, fontSize: 16 }}>{job ? "Edit" : "Add"} Job Site</div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#8A9BB8", fontSize: 20, cursor: "pointer" }}>✕</button>
        </div>
        {[["Site Name", name, setName, "e.g. Oakwood Flip"], ["Address", address, setAddress, "123 Main St"]].map(([label, val, setter, ph]) => (
          <div key={label} style={{ marginBottom: 14 }}>
            <label style={{ color: "#8A9BB8", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 6 }}>{label}</label>
            <input value={val} onChange={e => setter(e.target.value)} placeholder={ph} style={{ width: "100%", background: "#0E1220", border: "1px solid #2E3650", borderRadius: 8, padding: "10px 14px", color: "#F0F4FF", fontSize: 14, boxSizing: "border-box" }} />
          </div>
        ))}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
          <div>
            <label style={{ color: "#8A9BB8", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 6 }}>Type</label>
            <select value={type} onChange={e => setType(e.target.value)} style={{ width: "100%", background: "#0E1220", border: "1px solid #2E3650", borderRadius: 8, padding: "10px 12px", color: "#F0F4FF", fontSize: 13 }}>
              {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label style={{ color: "#8A9BB8", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 6 }}>Status</label>
            <select value={status} onChange={e => setStatus(e.target.value)} style={{ width: "100%", background: "#0E1220", border: "1px solid #2E3650", borderRadius: 8, padding: "10px 12px", color: "#F0F4FF", fontSize: 13 }}>
              {["active","planned","completed"].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div style={{ marginBottom: 20 }}>
          <label style={{ color: "#8A9BB8", fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", display: "block", marginBottom: 8 }}>Color</label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {COLORS.map(c => <div key={c} onClick={() => setColor(c)} style={{ width: 28, height: 28, borderRadius: "50%", background: c, cursor: "pointer", border: color === c ? "3px solid #FFF" : "3px solid transparent" }} />)}
          </div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 12, background: "none", border: "1px solid #2E3650", borderRadius: 8, color: "#8A9BB8", cursor: "pointer", fontSize: 14 }}>Cancel</button>
          <button onClick={save} style={{ flex: 2, padding: 12, background: "#D4822A", border: "none", borderRadius: 8, color: "#FFF", fontWeight: 700, cursor: "pointer", fontSize: 14 }}>Save</button>
        </div>
      </div>
    </div>
  );
}

// ─── Person Chip ──────────────────────────────────────────────────────────────
function PersonChip({ person, onRemove, compact = false }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, background: person.color + "22", border: `1px solid ${person.color}55`, borderRadius: 20, padding: compact ? "2px 6px 2px 3px" : "3px 8px 3px 4px", fontSize: compact ? 10 : 11 }}>
      <div style={{ width: compact ? 16 : 18, height: compact ? 16 : 18, borderRadius: "50%", background: person.color, display: "flex", alignItems: "center", justifyContent: "center", color: "#FFF", fontSize: compact ? 7 : 8, fontWeight: 800, flexShrink: 0 }}>{person.avatar}</div>
      <span style={{ color: "#D0D8F0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: compact ? 60 : 90 }}>{person.name}</span>
      {onRemove && <button onClick={onRemove} style={{ background: "none", border: "none", color: "#8A9BB8", cursor: "pointer", padding: 0, fontSize: 12, lineHeight: 1 }}>×</button>}
    </div>
  );
}

function DraggablePerson({ person, onEdit, onDelete }) {
  const [hovered, setHovered] = useState(false);
  const handleDragStart = (e) => { e.dataTransfer.setData("personId", person.id); e.dataTransfer.effectAllowed = "copy"; };
  return (
    <div draggable onDragStart={handleDragStart} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", background: hovered ? "#1E2540" : "#1A2035", border: `1px solid ${hovered ? person.color : "#2E3650"}`, borderRadius: 10, cursor: "grab", transition: "all 0.15s", userSelect: "none" }}>
      <div style={{ width: 30, height: 30, borderRadius: "50%", background: person.color, display: "flex", alignItems: "center", justifyContent: "center", color: "#FFF", fontSize: 10, fontWeight: 800, flexShrink: 0 }}>{person.avatar}</div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ color: "#E0E8FF", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{person.name}</div>
        <div style={{ color: "#8A9BB8", fontSize: 10 }}>{person.role}</div>
      </div>
      {hovered && (
        <div style={{ display: "flex", gap: 4 }}>
          <button onClick={() => onEdit(person)} style={{ background: "none", border: "none", color: "#8A9BB8", cursor: "pointer", fontSize: 13, padding: "2px 4px" }} title="Edit">✎</button>
          <button onClick={() => onDelete(person.id)} style={{ background: "none", border: "none", color: "#C0392B", cursor: "pointer", fontSize: 13, padding: "2px 4px" }} title="Delete">✕</button>
        </div>
      )}
    </div>
  );
}

function DropZone({ jobId, dateStr, assignedIds, allPeople, onDrop, onRemove, compact = false }) {
  const [over, setOver] = useState(false);
  const assigned = assignedIds.map(id => allPeople.find(p => p.id === id)).filter(Boolean);
  return (
    <div onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); const id = e.dataTransfer.getData("personId"); if (id) onDrop(jobId, dateStr, id); }}
      style={{ minHeight: compact ? 36 : 52, background: over ? "#1E2A4A" : "#0E1220", border: `1.5px dashed ${over ? "#D4822A" : "#2E3650"}`, borderRadius: 8, padding: compact ? "4px 6px" : "6px 8px", transition: "all 0.15s", display: "flex", flexWrap: "wrap", gap: 4, alignContent: "flex-start" }}>
      {assigned.map(p => <PersonChip key={p.id} person={p} compact={compact} onRemove={() => onRemove(jobId, dateStr, p.id)} />)}
      {!assigned.length && <span style={{ color: "#3A4A6A", fontSize: 11, alignSelf: "center" }}>Drop here</span>}
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function App() {
  const [view, setView] = useState("week");
  const [currentDate, setCurrentDate] = useState(new Date());
  const [activePanel, setActivePanel] = useState("people"); // people | jobs
  const [peopleTab, setPeopleTab] = useState("employees");
  const [filterType, setFilterType] = useState("all");
  const [showSlack, setShowSlack] = useState(false);
  const [modal, setModal] = useState(null); // { type: "person"|"job", data: null|obj }

  const [schedule, setSchedule, schedLoaded] = usePersisted("rhr:schedule", {});
  const [employees, setEmployees, empLoaded] = usePersisted("rhr:employees", DEFAULT_EMPLOYEES);
  const [contractors, setContractors, conLoaded] = usePersisted("rhr:contractors", DEFAULT_CONTRACTORS);
  const [jobsites, setJobsites, jobLoaded] = usePersisted("rhr:jobsites", DEFAULT_JOBSITES);
  const [slackWebhook, setSlackWebhook] = usePersisted("rhr:slack-webhook", "");

  const loaded = schedLoaded && empLoaded && conLoaded && jobLoaded;
  const allPeople = [...employees, ...contractors];
  const filteredJobs = filterType === "all" ? jobsites : jobsites.filter(j => j.type === filterType);

  const handleDrop = useCallback((jobId, dateStr, personId) => {
    setSchedule(prev => {
      const day = { ...(prev[dateStr] || {}) };
      const current = day[jobId] || [];
      if (current.includes(personId)) return prev;
      day[jobId] = [...current, personId];
      return { ...prev, [dateStr]: day };
    });
  }, [setSchedule]);

  const handleRemove = useCallback((jobId, dateStr, personId) => {
    setSchedule(prev => {
      const day = { ...(prev[dateStr] || {}) };
      day[jobId] = (day[jobId] || []).filter(id => id !== personId);
      return { ...prev, [dateStr]: day };
    });
  }, [setSchedule]);

  const getAssigned = (jobId, dateStr) => (schedule[dateStr]?.[jobId]) || [];

  const savePerson = (person) => {
    if (person.type === "employee") setEmployees(prev => prev.find(p => p.id === person.id) ? prev.map(p => p.id === person.id ? person : p) : [...prev, person]);
    else setContractors(prev => prev.find(p => p.id === person.id) ? prev.map(p => p.id === person.id ? person : p) : [...prev, person]);
    setModal(null);
  };

  const deletePerson = (id) => {
    setEmployees(prev => prev.filter(p => p.id !== id));
    setContractors(prev => prev.filter(p => p.id !== id));
  };

  const saveJob = (job) => {
    setJobsites(prev => prev.find(j => j.id === job.id) ? prev.map(j => j.id === job.id ? job : j) : [...prev, job]);
    setModal(null);
  };

  const deleteJob = (id) => {
    setJobsites(prev => prev.filter(j => j.id !== id));
    setSchedule(prev => {
      const next = {};
      Object.entries(prev).forEach(([dk, day]) => { const d = { ...day }; delete d[id]; next[dk] = d; });
      return next;
    });
  };

  const navigate = (dir) => {
    const d = new Date(currentDate);
    if (view === "day") d.setDate(d.getDate() + dir);
    else if (view === "week") d.setDate(d.getDate() + dir * 7);
    else d.setMonth(d.getMonth() + dir);
    setCurrentDate(d);
  };

  const navLabel = () => {
    if (view === "day") return formatDate(currentDate);
    if (view === "week") { const days = getWeekDays(currentDate); return `${days[0].toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${days[6].toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`; }
    return currentDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  };

  const todayKey = dateKey(new Date());
  const todayCount = Object.values(schedule[todayKey] || {}).flat().length;

  if (!loaded) return (
    <div style={{ minHeight: "100vh", background: "#080C18", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'DM Sans', sans-serif" }}>
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 36, marginBottom: 16 }}>🏗</div>
        <div style={{ color: "#8A9BB8", fontSize: 14 }}>Loading your schedule…</div>
      </div>
    </div>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#080C18", fontFamily: "'DM Sans', sans-serif", color: "#F0F4FF", display: "flex", flexDirection: "column" }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@700&display=swap'); *{box-sizing:border-box;} ::-webkit-scrollbar{width:6px;height:6px;} ::-webkit-scrollbar-track{background:#0E1220;} ::-webkit-scrollbar-thumb{background:#2E3650;border-radius:3px;} input[type="date"]::-webkit-calendar-picker-indicator{filter:invert(0.6);} select option{background:#1A2035;}`}</style>

      {/* Header */}
      <header style={{ background: "#0E1220", borderBottom: "1px solid #1E2A40", padding: "0 20px", height: 60, display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 36, height: 36, background: "linear-gradient(135deg, #D4822A, #E8A84A)", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🏗</div>
          <div>
            <div style={{ fontFamily: "'Playfair Display', serif", fontWeight: 700, fontSize: 15, color: "#F0F4FF" }}>Renaissance Home Renovations</div>
            <div style={{ fontSize: 10, color: "#8A9BB8" }}>Job Site Scheduler · Data auto-saved</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {todayCount > 0 && <div style={{ background: "#2A8A4A22", border: "1px solid #2A8A4A55", borderRadius: 20, padding: "3px 10px", fontSize: 11, color: "#4ACA7A" }}>{todayCount} assigned today</div>}
          <div style={{ background: "#1A2035", border: "1px solid #2E3650", borderRadius: 8, padding: "4px 10px", fontSize: 11, color: "#4ACA7A" }}>💾 Auto-saved</div>
          <button onClick={() => setShowSlack(true)} style={{ display: "flex", alignItems: "center", gap: 6, background: "#4A154B", border: "none", borderRadius: 8, padding: "8px 14px", color: "#FFF", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
            ⚡ Notify Slack
          </button>
        </div>
      </header>

      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Sidebar */}
        <aside style={{ width: 252, background: "#0A0F1C", borderRight: "1px solid #1E2A40", display: "flex", flexDirection: "column", overflow: "hidden", flexShrink: 0 }}>
          {/* Panel tabs */}
          <div style={{ padding: "12px 12px 0" }}>
            <div style={{ display: "flex", gap: 3, background: "#0E1220", borderRadius: 8, padding: 3, marginBottom: 10 }}>
              {[["people","👷 People"],["jobs","🏗 Job Sites"]].map(([id, label]) => (
                <button key={id} onClick={() => setActivePanel(id)} style={{ flex: 1, padding: "6px 0", background: activePanel === id ? "#1A2540" : "none", border: "none", borderRadius: 6, color: activePanel === id ? "#F0F4FF" : "#8A9BB8", fontSize: 11, fontWeight: 600, cursor: "pointer", transition: "all 0.15s" }}>{label}</button>
              ))}
            </div>
          </div>

          {activePanel === "people" && (
            <>
              <div style={{ padding: "0 12px 8px" }}>
                <div style={{ display: "flex", gap: 3, background: "#0E1220", borderRadius: 8, padding: 3, marginBottom: 8 }}>
                  {[["employees",`Staff (${employees.length})`],["contractors",`Contractors (${contractors.length})`]].map(([id,label]) => (
                    <button key={id} onClick={() => setPeopleTab(id)} style={{ flex: 1, padding: "5px 0", background: peopleTab === id ? "#1A2540" : "none", border: "none", borderRadius: 5, color: peopleTab === id ? "#F0F4FF" : "#8A9BB8", fontSize: 10, fontWeight: 600, cursor: "pointer" }}>{label}</button>
                  ))}
                </div>
                <button onClick={() => setModal({ type: "person", subtype: peopleTab === "employees" ? "employee" : "contractor", data: null })}
                  style={{ width: "100%", padding: "7px 0", background: "#1A2540", border: "1px dashed #3A5080", borderRadius: 8, color: "#A0C0F0", fontSize: 11, cursor: "pointer" }}>
                  + Add {peopleTab === "employees" ? "Employee" : "Contractor"}
                </button>
              </div>
              <div style={{ flex: 1, overflowY: "auto", padding: "0 12px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
                {(peopleTab === "employees" ? employees : contractors).map(p => (
                  <DraggablePerson key={p.id} person={p} onEdit={p => setModal({ type: "person", subtype: p.type, data: p })} onDelete={deletePerson} />
                ))}
              </div>
            </>
          )}

          {activePanel === "jobs" && (
            <>
              <div style={{ padding: "0 12px 8px" }}>
                <button onClick={() => setModal({ type: "job", data: null })}
                  style={{ width: "100%", padding: "7px 0", background: "#1A2540", border: "1px dashed #3A5080", borderRadius: 8, color: "#A0C0F0", fontSize: 11, cursor: "pointer", marginBottom: 8 }}>
                  + Add Job Site
                </button>
              </div>
              <div style={{ flex: 1, overflowY: "auto", padding: "0 12px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
                {jobsites.map(job => (
                  <div key={job.id} style={{ background: "#1A2035", border: "1px solid #2E3650", borderRadius: 10, padding: "8px 10px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                      <div style={{ width: 10, height: 10, borderRadius: "50%", background: job.color, flexShrink: 0 }} />
                      <span style={{ color: "#E0E8FF", fontSize: 12, fontWeight: 600, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{job.name}</span>
                      <button onClick={() => setModal({ type: "job", data: job })} style={{ background: "none", border: "none", color: "#8A9BB8", cursor: "pointer", fontSize: 12 }}>✎</button>
                      <button onClick={() => deleteJob(job.id)} style={{ background: "none", border: "none", color: "#C0392B", cursor: "pointer", fontSize: 12 }}>✕</button>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <span style={{ fontSize: 10, color: "#8A9BB8" }}>{TYPE_LABELS[job.type]}</span>
                      <span style={{ fontSize: 10, color: STATUS_COLORS[job.status] }}>● {job.status}</span>
                    </div>
                    <div style={{ fontSize: 10, color: "#5A6A8A", marginTop: 2 }}>📍 {job.address}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          <div style={{ padding: 12, borderTop: "1px solid #1E2A40", color: "#3A4A6A", fontSize: 10, textAlign: "center", lineHeight: 1.5 }}>
            Drag people → drop onto job sites<br/>All changes saved automatically
          </div>
        </aside>

        {/* Main */}
        <main style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {/* Toolbar */}
          <div style={{ background: "#0E1220", borderBottom: "1px solid #1E2A40", padding: "8px 16px", display: "flex", alignItems: "center", gap: 10, flexShrink: 0, flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 3, background: "#080C18", borderRadius: 7, padding: 3 }}>
              {["day","week","month"].map(v => (
                <button key={v} onClick={() => setView(v)} style={{ padding: "5px 12px", background: view === v ? "#D4822A" : "none", border: "none", borderRadius: 5, color: view === v ? "#FFF" : "#8A9BB8", fontSize: 11, fontWeight: 600, cursor: "pointer", textTransform: "capitalize", transition: "all 0.15s" }}>{v}</button>
              ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <button onClick={() => navigate(-1)} style={{ background: "#1A2035", border: "1px solid #2E3650", borderRadius: 6, width: 28, height: 28, color: "#A0B0D0", cursor: "pointer", fontSize: 14 }}>‹</button>
              <button onClick={() => setCurrentDate(new Date())} style={{ background: "#1A2035", border: "1px solid #2E3650", borderRadius: 6, padding: "4px 10px", color: "#A0B0D0", cursor: "pointer", fontSize: 11 }}>Today</button>
              <button onClick={() => navigate(1)} style={{ background: "#1A2035", border: "1px solid #2E3650", borderRadius: 6, width: 28, height: 28, color: "#A0B0D0", cursor: "pointer", fontSize: 14 }}>›</button>
              <span style={{ color: "#D0D8F0", fontWeight: 600, fontSize: 13, minWidth: 160 }}>{navLabel()}</span>
            </div>
            <div style={{ marginLeft: "auto", display: "flex", gap: 5, flexWrap: "wrap" }}>
              {["all","flip","construction","remodel","rental"].map(t => (
                <button key={t} onClick={() => setFilterType(t)} style={{ padding: "4px 9px", background: filterType === t ? "#1A2540" : "none", border: `1px solid ${filterType === t ? "#3A5080" : "#2E3650"}`, borderRadius: 5, color: filterType === t ? "#A0C0F0" : "#6A7A9A", fontSize: 10, cursor: "pointer", textTransform: "capitalize" }}>
                  {t === "all" ? "All" : TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </div>

          {/* Views */}
          <div style={{ flex: 1, overflowY: "auto", padding: 16 }}>

            {/* DAY VIEW */}
            {view === "day" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ color: "#8A9BB8", fontSize: 12, marginBottom: 2 }}>{formatDate(currentDate)}</div>
                {filteredJobs.length === 0 && <div style={{ color: "#3A4A6A", textAlign: "center", paddingTop: 60, fontSize: 14 }}>No job sites yet. Add one in the sidebar →</div>}
                {filteredJobs.map(job => (
                  <div key={job.id} style={{ background: "#0E1220", border: "1px solid #2E3650", borderRadius: 12, overflow: "hidden" }}>
                    <div style={{ background: job.color + "18", borderBottom: "1px solid #2E3650", padding: "9px 14px", display: "flex", alignItems: "center", gap: 8 }}>
                      <div style={{ width: 9, height: 9, borderRadius: "50%", background: job.color }} />
                      <span style={{ color: "#F0F4FF", fontWeight: 700, fontSize: 13 }}>{job.name}</span>
                      <span style={{ color: "#8A9BB8", fontSize: 11 }}>{TYPE_LABELS[job.type]}</span>
                      <span style={{ color: "#8A9BB8", fontSize: 11, marginLeft: "auto" }}>📍 {job.address}</span>
                      <div style={{ background: STATUS_COLORS[job.status] + "33", border: `1px solid ${STATUS_COLORS[job.status]}55`, borderRadius: 8, padding: "2px 7px", fontSize: 10, color: STATUS_COLORS[job.status] }}>{job.status}</div>
                    </div>
                    <div style={{ padding: 10 }}>
                      <DropZone jobId={job.id} dateStr={dateKey(currentDate)} assignedIds={getAssigned(job.id, dateKey(currentDate))} allPeople={allPeople} onDrop={handleDrop} onRemove={handleRemove} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* WEEK VIEW */}
            {view === "week" && (() => {
              const weekDays = getWeekDays(currentDate);
              const today = dateKey(new Date());
              return (
                <div style={{ overflowX: "auto" }}>
                  <div style={{ minWidth: 860 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "160px repeat(7, 1fr)", gap: 3, marginBottom: 3 }}>
                      <div />
                      {weekDays.map(d => {
                        const k = dateKey(d), isToday = k === today;
                        return (
                          <div key={k} style={{ textAlign: "center", padding: "6px 4px", background: isToday ? "#1E2A45" : "#0E1220", borderRadius: 7, border: isToday ? "1px solid #3A5080" : "1px solid transparent" }}>
                            <div style={{ color: "#8A9BB8", fontSize: 9, textTransform: "uppercase", letterSpacing: "0.06em" }}>{d.toLocaleDateString("en-US", { weekday: "short" })}</div>
                            <div style={{ color: isToday ? "#D4822A" : "#D0D8F0", fontWeight: 700, fontSize: 15 }}>{d.getDate()}</div>
                          </div>
                        );
                      })}
                    </div>
                    {filteredJobs.map(job => (
                      <div key={job.id} style={{ display: "grid", gridTemplateColumns: "160px repeat(7, 1fr)", gap: 3, marginBottom: 3 }}>
                        <div style={{ background: job.color + "18", border: "1px solid #2E3650", borderRadius: 7, padding: "6px 8px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                            <div style={{ width: 7, height: 7, borderRadius: "50%", background: job.color, flexShrink: 0 }} />
                            <span style={{ color: "#E0E8FF", fontWeight: 700, fontSize: 11, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{job.name}</span>
                          </div>
                          <div style={{ color: "#8A9BB8", fontSize: 9, marginTop: 2 }}>{TYPE_LABELS[job.type]}</div>
                        </div>
                        {weekDays.map(d => {
                          const k = dateKey(d);
                          return <DropZone key={k} jobId={job.id} dateStr={k} assignedIds={getAssigned(job.id, k)} allPeople={allPeople} onDrop={handleDrop} onRemove={handleRemove} compact />;
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* MONTH VIEW */}
            {view === "month" && (() => {
              const days = getMonthDays(currentDate);
              const today = dateKey(new Date());
              return (
                <div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 2 }}>
                    {["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d => <div key={d} style={{ textAlign: "center", padding: "5px 0", color: "#8A9BB8", fontSize: 10, fontWeight: 600 }}>{d}</div>)}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2 }}>
                    {days.map(({ date, currentMonth }, i) => {
                      const k = dateKey(date), isToday = k === today;
                      const daySchedule = schedule[k] || {};
                      const totalAssigned = Object.values(daySchedule).flat().length;
                      const activeEntries = Object.entries(daySchedule).filter(([,v]) => v.length > 0);
                      return (
                        <div key={i} onClick={() => { setCurrentDate(date); setView("day"); }}
                          style={{ minHeight: 80, background: isToday ? "#1A2845" : currentMonth ? "#0E1220" : "#080C15", border: `1px solid ${isToday ? "#3A5080" : "#1A2030"}`, borderRadius: 7, padding: 5, cursor: "pointer", opacity: currentMonth ? 1 : 0.4 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                            <span style={{ color: isToday ? "#D4822A" : "#A0B0D0", fontWeight: isToday ? 800 : 600, fontSize: 12 }}>{date.getDate()}</span>
                            {totalAssigned > 0 && <span style={{ background: "#D4822A22", border: "1px solid #D4822A55", borderRadius: 6, padding: "1px 4px", fontSize: 9, color: "#D4822A" }}>{totalAssigned}</span>}
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                            {activeEntries.slice(0, 3).map(([jid, pids]) => {
                              const job = jobsites.find(j => j.id === jid); if (!job) return null;
                              return <div key={jid} style={{ background: job.color + "33", borderLeft: `2px solid ${job.color}`, borderRadius: 2, padding: "1px 4px", fontSize: 9, color: "#D0D8F0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{job.name} ({pids.length})</div>;
                            })}
                            {activeEntries.length > 3 && <div style={{ fontSize: 9, color: "#8A9BB8" }}>+{activeEntries.length - 3} more</div>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ marginTop: 10, color: "#4A5A7A", fontSize: 11, textAlign: "center" }}>Click any day to drill into detail view</div>
                </div>
              );
            })()}
          </div>
        </main>
      </div>

      {/* Footer */}
      <div style={{ background: "#0A0F1C", borderTop: "1px solid #1E2A40", padding: "6px 20px", display: "flex", alignItems: "center", gap: 16, flexShrink: 0, overflowX: "auto" }}>
        <span style={{ color: "#4A5A7A", fontSize: 10, flexShrink: 0 }}>Sites:</span>
        {jobsites.map(j => (
          <div key={j.id} style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
            <div style={{ width: 7, height: 7, borderRadius: "50%", background: j.color }} />
            <span style={{ color: "#6A7A9A", fontSize: 10 }}>{j.name}</span>
          </div>
        ))}
      </div>

      {/* Modals */}
      {showSlack && <SlackModal onClose={() => setShowSlack(false)} scheduleData={schedule} allPeople={allPeople} jobsites={jobsites} savedWebhook={slackWebhook} onSaveWebhook={setSlackWebhook} />}
      {modal?.type === "person" && <PersonModal person={modal.data} type={modal.subtype} onSave={savePerson} onClose={() => setModal(null)} />}
      {modal?.type === "job" && <JobModal job={modal.data} onSave={saveJob} onClose={() => setModal(null)} />}
    </div>
  );
}
