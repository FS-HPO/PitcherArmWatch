import React, { useState, useEffect, useCallback } from "react";
import {
  ComposedChart, LineChart, Line, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ReferenceArea, ReferenceLine, ResponsiveContainer, Legend,
} from "recharts";
import {
  AlertTriangle, Moon, Dumbbell, Activity, ChevronLeft, Users,
  TrendingDown, Minus, CircleDot, Plus, Trash2, ClipboardList,
  Stethoscope, ShieldCheck, UserRound, Lock, RefreshCw, Loader2, Globe,
} from "lucide-react";

/* ---------------------------------------------------------------
   DESIGN TOKENS — dugout-at-night / scoreboard aesthetic
--------------------------------------------------------------- */
const C = {
  bg: "#14171C",
  surface: "#1C2027",
  surfaceRaised: "#252A33",
  border: "#333944",
  borderSoft: "#2A2F38",
  text: "#E9E7E0",
  muted: "#8B909C",
  faint: "#5C616C",
  seam: "#C6402B",
  safe: "#4F9D74",
  watch: "#D4A15C",
  elevated: "#C97A3E",
  high: "#C6402B",
  pending: "#565B66",
};

const TIER_COLOR = { safe: C.safe, watch: C.watch, elevated: C.elevated, high: C.high, pending: C.pending };
const TIER_LABEL = { safe: "Safe", watch: "Watch", elevated: "Elevated", high: "High Risk", pending: "No Data Yet" };

/* ---------------------------------------------------------------
   DATE HELPERS — real calendar dates drive everything now
--------------------------------------------------------------- */
function fmtDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function parseDate(s) { return new Date(s + "T00:00:00"); }
function addDays(d, n) { const nd = new Date(d); nd.setDate(nd.getDate() + n); return nd; }
function todayDate() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function todayStr() { return fmtDate(todayDate()); }
function shortDate(dateStr) { return parseDate(dateStr).toLocaleDateString("en-US", { month: "numeric", day: "numeric" }); }
function fullDate(dateStr) { return parseDate(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }); }
function sortByDate(arr) { return [...arr].sort((a, b) => a.date.localeCompare(b.date)); }

/* ---------------------------------------------------------------
   SEEDED RNG
--------------------------------------------------------------- */
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------
   MOCK DATA GENERATION (raw, date-stamped entries)
--------------------------------------------------------------- */
const NUM_DAYS = 35;
const STRENGTH_ENTRIES = 8;
const READINESS_DAYS = 14;

function genOutingsRaw(rand, profile, today) {
  const raw = [];
  for (let i = NUM_DAYS - 1; i >= 0; i--) {
    const date = fmtDate(addDays(today, -i));
    const r = rand();
    if (r < profile.gameRate) {
      const pitches = 55 + Math.floor(rand() * 40);
      raw.push({ date, context: "game", pitches, load: Math.round(pitches * 1.3 * profile.loadScale) });
    } else if (r < profile.gameRate + profile.penRate) {
      const pitches = 15 + Math.floor(rand() * 25);
      raw.push({ date, context: "bullpen", pitches, load: Math.round(pitches * 1.0 * profile.loadScale) });
    } else if (r < profile.gameRate + profile.penRate + profile.programRate) {
      const pitches = 8 + Math.floor(rand() * 20);
      raw.push({ date, context: "program", pitches, load: Math.round(pitches * 0.7 * profile.loadScale) });
    }
  }
  if (profile.lateSpike) {
    raw.forEach((e) => {
      const diffDays = Math.round((today - parseDate(e.date)) / 86400000);
      if (diffDays < 6) e.load = Math.round(e.load * 1.6);
    });
  }
  return raw;
}

function genStrengthRaw(rand, profile, today) {
  const base = { bicep: 32, tricep: 30, grip: 90, er: 18, ir: 24 };
  let current = { ...base };
  const entries = [];
  for (let w = 0; w < STRENGTH_ENTRIES; w++) {
    const daysAgo = (STRENGTH_ENTRIES - 1 - w) * 7;
    const date = fmtDate(addDays(today, -daysAgo));
    ["bicep", "tricep", "grip", "er", "ir"].forEach((m) => {
      let drift = (rand() - 0.48) * 2.2;
      if (profile.erDecline && m === "er" && w >= STRENGTH_ENTRIES - 2) drift -= 3.2;
      current[m] = Math.max(5, current[m] + drift);
    });
    entries.push({
      date,
      bicep: +current.bicep.toFixed(1), tricep: +current.tricep.toFixed(1), grip: +current.grip.toFixed(1),
      er: +current.er.toFixed(1), ir: +current.ir.toFixed(1),
      erIrRatio: +(current.er / current.ir).toFixed(2),
    });
  }
  return entries;
}

function genReadinessRaw(rand, profile, today) {
  const entries = [];
  for (let i = READINESS_DAYS - 1; i >= 0; i--) {
    const date = fmtDate(addDays(today, -i));
    let sleepQ = 5 + rand() * 4;
    let fatigue = 2 + rand() * 4;
    let soreness = 2 + rand() * 3;
    let armSore = 1 + rand() * 3;
    if (profile.poorReadinessTail && i < 4) {
      sleepQ -= 2.5; fatigue += 3; soreness += 2; armSore += 2.5;
    }
    sleepQ = Math.min(10, Math.max(1, sleepQ));
    fatigue = Math.min(10, Math.max(1, fatigue));
    soreness = Math.min(10, Math.max(1, soreness));
    armSore = Math.min(10, Math.max(1, armSore));
    const composite = Math.max(0, Math.min(100, Math.round(
      (sleepQ * 10 * 0.35) + ((10 - fatigue) * 10 * 0.25) + ((10 - soreness) * 10 * 0.2) + ((10 - armSore) * 10 * 0.2)
    )));
    entries.push({ date, sleepQ: +sleepQ.toFixed(1), fatigue: +fatigue.toFixed(1), soreness: +soreness.toFixed(1), armSore: +armSore.toFixed(1), composite });
  }
  return entries;
}

/* ---------------------------------------------------------------
   AGGREGATION — build a continuous daily series (rest days = 0 load)
   so 7d/28d rolling windows reflect real elapsed calendar time.
--------------------------------------------------------------- */
function aggregateDaily(rawEntries) {
  if (rawEntries.length === 0) return [];
  const map = {};
  rawEntries.forEach((e) => {
    if (!map[e.date]) map[e.date] = { date: e.date, gameLoad: 0, penLoad: 0, progLoad: 0 };
    if (e.context === "game") map[e.date].gameLoad += e.load;
    else if (e.context === "bullpen") map[e.date].penLoad += e.load;
    else map[e.date].progLoad += e.load;
  });
  const dates = Object.keys(map).sort();
  const start = parseDate(dates[0]);
  const end = parseDate(dates[dates.length - 1]);
  const days = [];
  for (let cur = new Date(start); cur <= end; cur = addDays(cur, 1)) {
    const key = fmtDate(cur);
    const base = map[key] || { date: key, gameLoad: 0, penLoad: 0, progLoad: 0 };
    days.push({ ...base, load: base.gameLoad + base.penLoad + base.progLoad });
  }
  return withRolling(days);
}

function withRolling(days) {
  return days.map((d, i) => {
    const w7 = days.slice(Math.max(0, i - 6), i + 1);
    const w28 = days.slice(Math.max(0, i - 27), i + 1);
    const acute = w7.reduce((s, x) => s + x.load, 0) / w7.length;
    const chronic = i >= 13 ? w28.reduce((s, x) => s + x.load, 0) / w28.length : null;
    const acwr = chronic && chronic > 0.5 ? acute / chronic : null;
    return { ...d, acute: +acute.toFixed(1), chronic: chronic ? +chronic.toFixed(1) : null, acwr: acwr ? +acwr.toFixed(2) : null };
  });
}

function mean(arr) { return arr.reduce((s, x) => s + x, 0) / arr.length; }
function std(arr) { const m = mean(arr); return Math.sqrt(mean(arr.map((x) => (x - m) ** 2))); }

/* ---------------------------------------------------------------
   RISK ASSESSMENT
--------------------------------------------------------------- */
function assessPitcher(p) {
  const outingsWithAcwr = p.outings.filter((d) => d.acwr !== null);
  const latestOuting = outingsWithAcwr.length ? outingsWithAcwr[outingsWithAcwr.length - 1] : null;
  const acwr = latestOuting ? latestOuting.acwr : null;
  const chronic = latestOuting ? latestOuting.chronic : null;
  const acwrFlag = acwr !== null && (acwr > 1.27 || acwr < 0.7);
  const acwrHigh = acwr !== null && acwr > 1.27;

  let erZ = null, strengthFlag = false;
  if (p.strength.length >= 3) {
    const priorEntries = p.strength.slice(0, -1);
    const erHistory = priorEntries.map((w) => w.er);
    const erMean = mean(erHistory), erStd = std(erHistory) || 1;
    const latestEr = p.strength[p.strength.length - 1].er;
    erZ = +((latestEr - erMean) / erStd).toFixed(2);
    strengthFlag = erZ < -1.5;
  }

  let readinessAvg = null, readinessFlag = false;
  if (p.readiness.length >= 1) {
    const last3 = p.readiness.slice(-3).map((d) => d.composite);
    readinessAvg = Math.round(mean(last3));
    readinessFlag = readinessAvg < 50;
  }

  const hasAnyData = acwr !== null || erZ !== null || readinessAvg !== null;
  const flagCount = [acwrFlag, strengthFlag, readinessFlag].filter(Boolean).length;
  let tier = "pending";
  if (hasAnyData) {
    tier = "safe";
    if (acwrHigh && (strengthFlag || readinessFlag)) tier = "high";
    else if (flagCount >= 2) tier = "elevated";
    else if (flagCount === 1) tier = "watch";
  }

  return { acwr, chronic, acwrFlag, acwrHigh, erZ, strengthFlag, readinessAvg, readinessFlag, tier };
}

function buildRoster() {
  const today = todayDate();
  const defs = [
    { id: "p1", name: "J. Alvarez", level: "College · RHP", profile: { gameRate: 0.16, penRate: 0.28, programRate: 0.18, loadScale: 1, lateSpike: true, erDecline: true, poorReadinessTail: true }, seed: 11 },
    { id: "p2", name: "T. Okafor", level: "College · LHP", profile: { gameRate: 0.14, penRate: 0.25, programRate: 0.2, loadScale: 0.95, lateSpike: false, erDecline: false, poorReadinessTail: false }, seed: 22 },
    { id: "p3", name: "M. Delgado", level: "Pro Affiliate · RHP", profile: { gameRate: 0.18, penRate: 0.22, programRate: 0.15, loadScale: 1.1, lateSpike: false, erDecline: true, poorReadinessTail: false }, seed: 33 },
    { id: "p4", name: "R. Shaw", level: "Post-Op UCL · RHP", profile: { gameRate: 0, penRate: 0.1, programRate: 0.5, loadScale: 0.6, lateSpike: false, erDecline: false, poorReadinessTail: false }, seed: 44 },
    { id: "p5", name: "K. Nakamura", level: "College · RHP", profile: { gameRate: 0.15, penRate: 0.26, programRate: 0.16, loadScale: 1, lateSpike: false, erDecline: false, poorReadinessTail: false }, seed: 55 },
    { id: "p6", name: "D. Foster", level: "HS Showcase · LHP", profile: { gameRate: 0.2, penRate: 0.2, programRate: 0.14, loadScale: 0.9, lateSpike: false, erDecline: false, poorReadinessTail: true }, seed: 66 },
  ];
  return defs.map((d) => {
    const rand = mulberry32(d.seed);
    const outingsRaw = genOutingsRaw(rand, d.profile, today);
    const strength = genStrengthRaw(rand, d.profile, today);
    const readiness = genReadinessRaw(rand, d.profile, today);
    const p = { id: d.id, name: d.name, level: d.level, outingsRaw, outings: aggregateDaily(outingsRaw), strength, readiness };
    p.assessment = assessPitcher(p);
    return p;
  });
}

/* ---------------------------------------------------------------
   PERSISTENCE — shared storage so everyone with the link sees the
   same roster. Assessment is derived, so it's stripped before save
   and recomputed on load (keeps stored data smaller & consistent).
--------------------------------------------------------------- */
const STORAGE_KEY = "mound-watch-roster-v1";

function serializeRoster(roster) {
  return JSON.stringify(roster.map(({ assessment, ...rest }) => rest));
}

function deserializeRoster(json) {
  const parsed = JSON.parse(json);
  return parsed.map((p) => {
    const withDerived = { ...p, outings: aggregateDaily(p.outingsRaw || []) };
    withDerived.assessment = assessPitcher(withDerived);
    return withDerived;
  });
}

async function loadRosterFromStorage() {
  const res = await window.storage.get(STORAGE_KEY, true);
  return res ? deserializeRoster(res.value) : null;
}

async function saveRosterToStorage(roster) {
  await window.storage.set(STORAGE_KEY, serializeRoster(roster), true);
}

/* ---------------------------------------------------------------
   SMALL UI PRIMITIVES
--------------------------------------------------------------- */
function Stitch() {
  return (
    <div style={{
      height: 6, width: "100%", margin: "18px 0",
      backgroundImage: `repeating-linear-gradient(90deg, transparent 0 10px, ${C.seam}66 10px 12px, transparent 12px 22px)`,
      opacity: 0.7,
    }} />
  );
}

function RiskDot({ tier, size = 10 }) {
  return <span style={{ display: "inline-block", width: size, height: size, borderRadius: 999, background: TIER_COLOR[tier], boxShadow: tier === "high" ? `0 0 8px ${TIER_COLOR[tier]}` : "none", flexShrink: 0 }} />;
}

function Chip({ children, color }) {
  return (
    <span style={{
      fontFamily: "'IBM Plex Mono', monospace", fontSize: 11, letterSpacing: 0.4,
      padding: "3px 8px", borderRadius: 5, border: `1px solid ${color}55`, color,
      background: `${color}14`, whiteSpace: "nowrap",
    }}>{children}</span>
  );
}

function Label({ children }) {
  return (
    <div style={{
      fontFamily: "'Oswald', sans-serif", textTransform: "uppercase", letterSpacing: 1.2,
      fontSize: 11, color: C.muted, marginBottom: 6, fontWeight: 500,
    }}>{children}</div>
  );
}

function Card({ children, style }) {
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.borderSoft}`, borderRadius: 10, padding: 18, ...style }}>
      {children}
    </div>
  );
}

function FieldWrap({ label, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11.5, color: C.muted, marginBottom: 5, fontFamily: "'Space Grotesk', sans-serif" }}>{label}</div>
      {children}
    </div>
  );
}

const inputStyle = {
  width: "100%", boxSizing: "border-box", background: C.bg, border: `1px solid ${C.border}`,
  borderRadius: 6, padding: "8px 10px", color: C.text, fontFamily: "'IBM Plex Mono', monospace",
  fontSize: 13, outline: "none", colorScheme: "dark",
};

function NumberField({ label, value, onChange, min = 0, max = 999, step = 1 }) {
  return (
    <FieldWrap label={label}>
      <input type="number" style={inputStyle} value={value} min={min} max={max} step={step}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} />
    </FieldWrap>
  );
}

function DateField({ label, value, onChange, max }) {
  return (
    <FieldWrap label={label}>
      <input type="date" style={inputStyle} value={value} max={max} onChange={(e) => onChange(e.target.value)} />
    </FieldWrap>
  );
}

function SelectField({ label, value, onChange, options }) {
  return (
    <FieldWrap label={label}>
      <select style={{ ...inputStyle, appearance: "none" }} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </FieldWrap>
  );
}

function PrimaryButton({ children, onClick, style }) {
  return (
    <button onClick={onClick} style={{
      fontFamily: "'Oswald', sans-serif", textTransform: "uppercase", letterSpacing: 0.8, fontSize: 12.5,
      background: C.seam, color: "#fff", border: "none", borderRadius: 6, padding: "9px 16px",
      cursor: "pointer", display: "flex", alignItems: "center", gap: 6, ...style,
    }}>{children}</button>
  );
}

function GhostButton({ children, onClick, style }) {
  return (
    <button onClick={onClick} style={{
      fontFamily: "'Space Grotesk', sans-serif", fontSize: 12.5, background: "transparent", color: C.muted,
      border: `1px solid ${C.border}`, borderRadius: 6, padding: "8px 14px", cursor: "pointer",
      display: "flex", alignItems: "center", gap: 6, ...style,
    }}>{children}</button>
  );
}

/* ---------------------------------------------------------------
   TOP-LEVEL ROLE NAV
--------------------------------------------------------------- */
const ROLES = [
  { id: "trainer", label: "Athletic Trainer", icon: Stethoscope },
  { id: "coach", label: "Coach", icon: ShieldCheck },
  { id: "pitcher", label: "Pitcher", icon: UserRound },
];

function RoleNav({ role, setRole }) {
  return (
    <div style={{ display: "flex", gap: 6, marginBottom: 4 }}>
      {ROLES.map((r) => {
        const Icon = r.icon;
        const active = role === r.id;
        return (
          <button key={r.id} onClick={() => setRole(r.id)} style={{
            display: "flex", alignItems: "center", gap: 6, fontFamily: "'Oswald', sans-serif",
            textTransform: "uppercase", letterSpacing: 0.6, fontSize: 12, padding: "8px 14px",
            borderRadius: 7, border: `1px solid ${active ? C.seam : C.border}`,
            background: active ? `${C.seam}1F` : "transparent", color: active ? C.text : C.muted,
            cursor: "pointer",
          }}>
            <Icon size={13} /> {r.label}
          </button>
        );
      })}
    </div>
  );
}

function SubNav({ items, active, onChange }) {
  return (
    <div style={{ display: "flex", gap: 18, borderBottom: `1px solid ${C.borderSoft}`, marginBottom: 18 }}>
      {items.map((it) => (
        <button key={it.id} onClick={() => onChange(it.id)} style={{
          background: "none", border: "none", cursor: "pointer", padding: "0 0 10px 0",
          fontFamily: "'Space Grotesk', sans-serif", fontSize: 13.5,
          color: active === it.id ? C.text : C.faint,
          borderBottom: active === it.id ? `2px solid ${C.seam}` : "2px solid transparent",
        }}>{it.label}</button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------
   ADD / REMOVE PLAYER
--------------------------------------------------------------- */
function ManageRoster({ onAdd }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [level, setLevel] = useState("College · RHP");

  const submit = () => {
    if (!name.trim()) return;
    onAdd(name.trim(), level);
    setName(""); setOpen(false);
  };

  return (
    <Card style={{ marginBottom: 18 }}>
      {!open ? (
        <PrimaryButton onClick={() => setOpen(true)}><Plus size={14} /> Add Player</PrimaryButton>
      ) : (
        <div>
          <Label>New Player</Label>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div style={{ flex: "1 1 200px" }}>
              <FieldWrap label="Name">
                <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. C. Rivera" />
              </FieldWrap>
            </div>
            <div style={{ flex: "1 1 200px" }}>
              <SelectField label="Level / Throws" value={level} onChange={setLevel} options={[
                { value: "HS Showcase · RHP", label: "HS Showcase · RHP" },
                { value: "HS Showcase · LHP", label: "HS Showcase · LHP" },
                { value: "College · RHP", label: "College · RHP" },
                { value: "College · LHP", label: "College · LHP" },
                { value: "Pro Affiliate · RHP", label: "Pro Affiliate · RHP" },
                { value: "Pro Affiliate · LHP", label: "Pro Affiliate · LHP" },
                { value: "Post-Op UCL · RHP", label: "Post-Op UCL · RHP" },
                { value: "Post-Op UCL · LHP", label: "Post-Op UCL · LHP" },
              ]} />
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              <PrimaryButton onClick={submit}>Save</PrimaryButton>
              <GhostButton onClick={() => setOpen(false)}>Cancel</GhostButton>
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: C.faint }}>New players start with no logged data — use the Data Entry page to begin tracking them.</div>
        </div>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------
   ROSTER VIEW (Athletic Trainer — full detail + manage)
--------------------------------------------------------------- */
function RosterView({ roster, onSelect, onAddPlayer, onRemovePlayer }) {
  const counts = { safe: 0, watch: 0, elevated: 0, high: 0, pending: 0 };
  roster.forEach((p) => counts[p.assessment.tier]++);

  return (
    <div>
      <ManageRoster onAdd={onAddPlayer} />

      <div style={{ display: "flex", gap: 14, marginBottom: 22, flexWrap: "wrap" }}>
        {["high", "elevated", "watch", "safe", "pending"].map((t) => (
          <Card key={t} style={{ flex: "1 1 120px", display: "flex", alignItems: "center", gap: 10 }}>
            <RiskDot tier={t} size={14} />
            <div>
              <div style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 22, color: C.text, lineHeight: 1 }}>{counts[t]}</div>
              <div style={{ fontSize: 10.5, color: C.muted, textTransform: "uppercase", letterSpacing: 0.6 }}>{TIER_LABEL[t]}</div>
            </div>
          </Card>
        ))}
      </div>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: "28px 1.5fr 0.9fr 0.8fr 0.8fr 0.9fr 34px", gap: 10, padding: "12px 18px", borderBottom: `1px solid ${C.borderSoft}` }}>
          {["", "Pitcher", "ACWR", "Chronic", "ER Δ", "Readiness", ""].map((h, i) => (
            <div key={i} style={{ fontFamily: "'Oswald', sans-serif", fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: C.faint }}>{h}</div>
          ))}
        </div>
        {roster.map((p) => {
          const a = p.assessment;
          return (
            <div key={p.id} style={{
              display: "grid", gridTemplateColumns: "28px 1.5fr 0.9fr 0.8fr 0.8fr 0.9fr 34px", gap: 10,
              padding: "14px 18px", borderBottom: `1px solid ${C.borderSoft}`,
              alignItems: "center", transition: "background 0.15s",
            }}
              onMouseEnter={(e) => (e.currentTarget.style.background = C.surfaceRaised)}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <RiskDot tier={a.tier} />
              <div onClick={() => onSelect(p.id)} style={{ cursor: "pointer" }}>
                <div style={{ color: C.text, fontSize: 14, fontWeight: 500 }}>{p.name}</div>
                <div style={{ color: C.faint, fontSize: 11 }}>{p.level}</div>
              </div>
              <div onClick={() => onSelect(p.id)} style={{ cursor: "pointer", fontFamily: "'IBM Plex Mono', monospace", color: a.acwrFlag ? TIER_COLOR[a.acwrHigh ? "high" : "watch"] : C.text }}>
                {a.acwr !== null ? a.acwr.toFixed(2) : "—"}
              </div>
              <div onClick={() => onSelect(p.id)} style={{ cursor: "pointer", fontFamily: "'IBM Plex Mono', monospace", color: C.muted }}>{a.chronic !== null ? a.chronic.toFixed(1) : "—"}</div>
              <div onClick={() => onSelect(p.id)} style={{ cursor: "pointer", fontFamily: "'IBM Plex Mono', monospace", display: "flex", alignItems: "center", gap: 4, color: a.strengthFlag ? C.high : C.muted }}>
                {a.erZ === null ? "—" : (<>{a.strengthFlag ? <TrendingDown size={13} /> : <Minus size={13} />}{a.erZ.toFixed(1)}σ</>)}
              </div>
              <div onClick={() => onSelect(p.id)} style={{ cursor: "pointer", fontFamily: "'IBM Plex Mono', monospace", color: a.readinessFlag ? C.high : C.text }}>{a.readinessAvg ?? "—"}</div>
              <button onClick={() => { if (window.confirm(`Remove ${p.name} from the roster?`)) onRemovePlayer(p.id); }} style={{
                background: "none", border: "none", color: C.faint, cursor: "pointer", padding: 4, borderRadius: 5,
              }} title="Remove player">
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
        {roster.length === 0 && (
          <div style={{ padding: 24, color: C.faint, fontSize: 13, textAlign: "center" }}>No players on the roster yet — add one above.</div>
        )}
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------
   COACH ROSTER (workload/risk only — no strength/readiness detail)
--------------------------------------------------------------- */
function CoachRosterView({ roster, onSelect }) {
  return (
    <div>
      <Card style={{ marginBottom: 18, display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Lock size={15} color={C.faint} style={{ marginTop: 2, flexShrink: 0 }} />
        <div style={{ fontSize: 12.5, color: C.faint }}>
          Strength testing and subjective readiness detail are visible to clinical staff only. Coaches see workload status and overall risk tier.
        </div>
      </Card>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: "28px 2fr 1fr 1fr", gap: 10, padding: "12px 18px", borderBottom: `1px solid ${C.borderSoft}` }}>
          {["", "Pitcher", "ACWR", "Status"].map((h, i) => (
            <div key={i} style={{ fontFamily: "'Oswald', sans-serif", fontSize: 11, letterSpacing: 1, textTransform: "uppercase", color: C.faint }}>{h}</div>
          ))}
        </div>
        {roster.map((p) => {
          const a = p.assessment;
          return (
            <div key={p.id} onClick={() => onSelect(p.id)} style={{
              display: "grid", gridTemplateColumns: "28px 2fr 1fr 1fr", gap: 10, padding: "14px 18px",
              borderBottom: `1px solid ${C.borderSoft}`, alignItems: "center", cursor: "pointer",
            }}
              onMouseEnter={(e) => (e.currentTarget.style.background = C.surfaceRaised)}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <RiskDot tier={a.tier} />
              <div>
                <div style={{ color: C.text, fontSize: 14, fontWeight: 500 }}>{p.name}</div>
                <div style={{ color: C.faint, fontSize: 11 }}>{p.level}</div>
              </div>
              <div style={{ fontFamily: "'IBM Plex Mono', monospace", color: a.acwrFlag ? TIER_COLOR[a.acwrHigh ? "high" : "watch"] : C.text }}>
                {a.acwr !== null ? a.acwr.toFixed(2) : "—"}
              </div>
              <Chip color={TIER_COLOR[a.tier]}>{TIER_LABEL[a.tier]}</Chip>
            </div>
          );
        })}
      </Card>
    </div>
  );
}

function CoachPitcherDetail({ p, onBack }) {
  return (
    <div>
      <button onClick={onBack} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: C.muted, fontSize: 13, cursor: "pointer", padding: 0, marginBottom: 16 }}>
        <ChevronLeft size={15} /> Roster
      </button>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 18 }}>
        <div>
          <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 26, color: C.text }}>{p.name}</div>
          <div style={{ color: C.faint, fontSize: 13 }}>{p.level}</div>
        </div>
        <Chip color={TIER_COLOR[p.assessment.tier]}>{TIER_LABEL[p.assessment.tier]}</Chip>
      </div>
      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Activity size={15} color={C.muted} />
          <Label>Workload · ACWR</Label>
        </div>
        <WorkloadChart outings={p.outings} />
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------
   CHARTS (shared)
--------------------------------------------------------------- */
const tooltipStyle = { background: C.surfaceRaised, border: `1px solid ${C.border}`, borderRadius: 8, fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, color: C.text };

function AlertBanner({ p }) {
  const a = p.assessment;
  const reasons = [];
  if (a.acwrHigh) reasons.push("ACWR above 1.27");
  else if (a.acwrFlag) reasons.push("ACWR outside 0.7–1.3");
  if (a.strengthFlag) reasons.push(`ER strength ${a.erZ.toFixed(1)}σ below trend`);
  if (a.readinessFlag) reasons.push(`Readiness averaging ${a.readinessAvg}/100`);

  return (
    <Card style={{ borderColor: `${TIER_COLOR[a.tier]}66`, background: `${TIER_COLOR[a.tier]}0F`, display: "flex", gap: 14, alignItems: "flex-start", marginBottom: 20 }}>
      <AlertTriangle size={20} color={TIER_COLOR[a.tier]} style={{ marginTop: 2, flexShrink: 0 }} />
      <div>
        <div style={{ fontFamily: "'Oswald', sans-serif", textTransform: "uppercase", letterSpacing: 1, color: TIER_COLOR[a.tier], fontSize: 14 }}>
          {TIER_LABEL[a.tier]}{reasons.length === 0 && a.tier !== "pending" ? " — nothing flagged" : ""}
        </div>
        {reasons.length > 0 && (
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            {reasons.map((r, i) => <Chip key={i} color={TIER_COLOR[a.tier]}>{r}</Chip>)}
          </div>
        )}
        {a.tier === "pending" && <div style={{ fontSize: 12, color: C.faint, marginTop: 4 }}>Log an outing, strength test, or readiness check-in to begin risk tracking.</div>}
      </div>
    </Card>
  );
}

function WorkloadChart({ outings }) {
  if (outings.length === 0) return <div style={{ color: C.faint, fontSize: 13, padding: "20px 0" }}>No outings logged yet.</div>;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <ComposedChart data={outings} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
        <CartesianGrid stroke={C.borderSoft} vertical={false} />
        <XAxis dataKey="date" tick={{ fill: C.faint, fontSize: 11 }} tickFormatter={shortDate} minTickGap={24} />
        <YAxis yAxisId="load" tick={{ fill: C.faint, fontSize: 11 }} width={34} />
        <YAxis yAxisId="acwr" orientation="right" domain={[0, 2]} tick={{ fill: C.faint, fontSize: 11 }} width={30} />
        <ReferenceArea yAxisId="acwr" y1={0.7} y2={1.3} fill={C.safe} fillOpacity={0.08} />
        <ReferenceLine yAxisId="acwr" y={1.27} stroke={C.high} strokeDasharray="4 3" />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={fullDate} />
        <Bar yAxisId="load" dataKey="gameLoad" stackId="l" fill={C.seam} name="Game" />
        <Bar yAxisId="load" dataKey="penLoad" stackId="l" fill={C.watch} name="Bullpen" />
        <Bar yAxisId="load" dataKey="progLoad" stackId="l" fill={C.faint} name="Program" />
        <Line yAxisId="acwr" type="monotone" dataKey="acwr" stroke={C.text} strokeWidth={2} dot={false} name="ACWR" connectNulls />
        <Legend wrapperStyle={{ fontSize: 11, color: C.muted }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function StrengthChart({ strength, metric }) {
  if (strength.length === 0) return <div style={{ color: C.faint, fontSize: 13, padding: "20px 0" }}>No strength tests logged yet.</div>;
  const vals = strength.map((w) => w[metric]);
  const priorVals = vals.length > 1 ? vals.slice(0, -1) : vals;
  const m = mean(priorVals), s = std(priorVals) || 1;
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={strength} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
        <CartesianGrid stroke={C.borderSoft} vertical={false} />
        <XAxis dataKey="date" tick={{ fill: C.faint, fontSize: 11 }} tickFormatter={shortDate} minTickGap={24} />
        <YAxis tick={{ fill: C.faint, fontSize: 11 }} width={34} domain={["auto", "auto"]} />
        <ReferenceLine y={m} stroke={C.muted} strokeDasharray="2 2" />
        <ReferenceLine y={m + s} stroke={C.watch} strokeDasharray="3 3" />
        <ReferenceLine y={m - s} stroke={C.watch} strokeDasharray="3 3" />
        <ReferenceLine y={m + 2 * s} stroke={C.elevated} strokeDasharray="3 3" />
        <ReferenceLine y={m - 2 * s} stroke={C.elevated} strokeDasharray="3 3" />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={fullDate} />
        <Line type="monotone" dataKey={metric} stroke={C.seam} strokeWidth={2.5} dot={{ r: 3, fill: C.seam }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function ReadinessChart({ readiness }) {
  if (readiness.length === 0) return <div style={{ color: C.faint, fontSize: 13, padding: "20px 0" }}>No check-ins logged yet.</div>;
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={readiness} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
        <CartesianGrid stroke={C.borderSoft} vertical={false} />
        <XAxis dataKey="date" tick={{ fill: C.faint, fontSize: 11 }} tickFormatter={shortDate} minTickGap={24} />
        <YAxis domain={[0, 100]} tick={{ fill: C.faint, fontSize: 11 }} width={30} />
        <ReferenceLine y={50} stroke={C.high} strokeDasharray="4 3" />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={fullDate} />
        <Line type="monotone" dataKey="composite" stroke={C.safe} strokeWidth={2.5} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/* ---------------------------------------------------------------
   PITCHER DETAIL (full — used by trainer drill-down and pitcher self-view)
--------------------------------------------------------------- */
function PitcherDetail({ p, onBack }) {
  const [metric, setMetric] = useState("er");
  const metricLabels = { bicep: "Bicep", tricep: "Tricep", grip: "Grip", er: "Shoulder ER", ir: "Shoulder IR" };

  return (
    <div>
      {onBack && (
        <button onClick={onBack} style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: C.muted, fontSize: 13, cursor: "pointer", padding: 0, marginBottom: 16 }}>
          <ChevronLeft size={15} /> Roster
        </button>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 18 }}>
        <div>
          <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 28, color: C.text, letterSpacing: 0.5 }}>{p.name}</div>
          <div style={{ color: C.faint, fontSize: 13 }}>{p.level}</div>
        </div>
        <Chip color={TIER_COLOR[p.assessment.tier]}>{TIER_LABEL[p.assessment.tier]}</Chip>
      </div>

      <AlertBanner p={p} />

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Activity size={15} color={C.muted} />
          <Label>Workload · ACWR (7d ÷ 28d)</Label>
        </div>
        <WorkloadChart outings={p.outings} />
      </Card>

      <Card style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Dumbbell size={15} color={C.muted} />
            <Label>Isometric Strength</Label>
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {Object.keys(metricLabels).map((m) => (
              <button key={m} onClick={() => setMetric(m)} style={{
                fontFamily: "'IBM Plex Mono', monospace", fontSize: 10.5, padding: "4px 8px", borderRadius: 5,
                border: `1px solid ${metric === m ? C.seam : C.border}`,
                background: metric === m ? `${C.seam}22` : "transparent",
                color: metric === m ? C.text : C.muted, cursor: "pointer",
              }}>{metricLabels[m]}</button>
            ))}
          </div>
        </div>
        <StrengthChart strength={p.strength} metric={metric} />
        <div style={{ display: "flex", gap: 16, fontSize: 11, color: C.faint, marginTop: 4 }}>
          <span>— trend mean</span>
          <span style={{ color: C.watch }}>-- ±1σ</span>
          <span style={{ color: C.elevated }}>-- ±2σ</span>
        </div>
      </Card>

      <Card>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <Moon size={15} color={C.muted} />
          <Label>Subjective Readiness · composite score</Label>
        </div>
        <ReadinessChart readiness={p.readiness} />
      </Card>
    </div>
  );
}

/* ---------------------------------------------------------------
   DATA ENTRY PAGE (shared — trainer picks any pitcher, pitcher is locked to self)
--------------------------------------------------------------- */
function DataEntryPage({ roster, lockedPitcherId, onAddOuting, onAddStrength, onAddReadiness }) {
  const [pitcherId, setPitcherId] = useState(lockedPitcherId || (roster[0] && roster[0].id) || "");
  const [section, setSection] = useState("outing");
  const today = todayStr();

  const activeId = lockedPitcherId || pitcherId;
  const activePitcher = roster.find((p) => p.id === activeId);

  const [outingDate, setOutingDate] = useState(today);
  const [context, setContext] = useState("bullpen");
  const [pitches, setPitches] = useState(25);

  const [strengthDate, setStrengthDate] = useState(today);
  const [bicep, setBicep] = useState(30);
  const [tricep, setTricep] = useState(28);
  const [grip, setGrip] = useState(85);
  const [er, setEr] = useState(17);
  const [ir, setIr] = useState(23);

  const [readinessDate, setReadinessDate] = useState(today);
  const [sleepQ, setSleepQ] = useState(7);
  const [fatigue, setFatigue] = useState(4);
  const [soreness, setSoreness] = useState(3);
  const [armSore, setArmSore] = useState(2);

  const [confirmMsg, setConfirmMsg] = useState("");
  const flash = (msg) => { setConfirmMsg(msg); setTimeout(() => setConfirmMsg(""), 2200); };

  if (roster.length === 0) {
    return <Card><div style={{ color: C.faint, fontSize: 13 }}>No players on the roster yet — add one from the Roster page first.</div></Card>;
  }

  return (
    <div>
      <Card style={{ marginBottom: 18 }}>
        {lockedPitcherId ? (
          <FieldWrap label="Logging for">
            <div style={{ ...inputStyle, color: C.text, opacity: 0.85 }}>{activePitcher ? activePitcher.name : "—"}</div>
          </FieldWrap>
        ) : (
          <SelectField label="Pitcher" value={pitcherId} onChange={setPitcherId}
            options={roster.map((p) => ({ value: p.id, label: `${p.name} — ${p.level}` }))} />
        )}
      </Card>

      <SubNav
        items={[
          { id: "outing", label: "Log Outing" },
          { id: "strength", label: "Strength Test" },
          { id: "readiness", label: "Readiness Check-in" },
        ]}
        active={section}
        onChange={setSection}
      />

      {confirmMsg && (
        <div style={{ marginBottom: 14, color: C.safe, fontSize: 13, fontFamily: "'IBM Plex Mono', monospace" }}>✓ {confirmMsg}</div>
      )}

      {section === "outing" && (
        <Card>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 160px" }}>
              <DateField label="Date of session / game" value={outingDate} onChange={setOutingDate} max={today} />
            </div>
            <div style={{ flex: "1 1 180px" }}>
              <SelectField label="Context" value={context} onChange={setContext} options={[
                { value: "game", label: "Game" },
                { value: "bullpen", label: "Bullpen" },
                { value: "program", label: "Flat-ground / Throwing Program" },
              ]} />
            </div>
            <div style={{ flex: "1 1 140px" }}>
              <NumberField label="Pitch count" value={pitches} onChange={setPitches} min={0} max={150} />
            </div>
          </div>
          <PrimaryButton onClick={() => {
            onAddOuting(activeId, { date: outingDate, context, pitches: Number(pitches) || 0 });
            flash(`Outing logged for ${fullDate(outingDate)}`);
          }}><ClipboardList size={14} /> Log Outing</PrimaryButton>
        </Card>
      )}

      {section === "strength" && (
        <Card>
          <div style={{ marginBottom: 4 }}>
            <div style={{ maxWidth: 220 }}>
              <DateField label="Test date" value={strengthDate} onChange={setStrengthDate} max={today} />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 16 }}>
            <NumberField label="Bicep (lb)" value={bicep} onChange={setBicep} min={0} max={200} step={0.5} />
            <NumberField label="Tricep (lb)" value={tricep} onChange={setTricep} min={0} max={200} step={0.5} />
            <NumberField label="Grip (lb)" value={grip} onChange={setGrip} min={0} max={300} step={0.5} />
            <NumberField label="Shoulder ER (lb)" value={er} onChange={setEr} min={0} max={100} step={0.5} />
            <NumberField label="Shoulder IR (lb)" value={ir} onChange={setIr} min={0} max={100} step={0.5} />
          </div>
          <PrimaryButton onClick={() => {
            onAddStrength(activeId, { date: strengthDate, bicep: Number(bicep), tricep: Number(tricep), grip: Number(grip), er: Number(er), ir: Number(ir) });
            flash(`Strength test logged for ${fullDate(strengthDate)}`);
          }}><Dumbbell size={14} /> Log Strength Test</PrimaryButton>
        </Card>
      )}

      {section === "readiness" && (
        <Card>
          <div style={{ marginBottom: 4 }}>
            <div style={{ maxWidth: 220 }}>
              <DateField label="Check-in date" value={readinessDate} onChange={setReadinessDate} max={today} />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 16 }}>
            <NumberField label="Sleep quality (1–10)" value={sleepQ} onChange={setSleepQ} min={1} max={10} />
            <NumberField label="Fatigue (1–10, higher = worse)" value={fatigue} onChange={setFatigue} min={1} max={10} />
            <NumberField label="General soreness (1–10)" value={soreness} onChange={setSoreness} min={1} max={10} />
            <NumberField label="Arm soreness (1–10)" value={armSore} onChange={setArmSore} min={1} max={10} />
          </div>
          <PrimaryButton onClick={() => {
            onAddReadiness(activeId, { date: readinessDate, sleepQ: Number(sleepQ), fatigue: Number(fatigue), soreness: Number(soreness), armSore: Number(armSore) });
            flash(`Readiness check-in submitted for ${fullDate(readinessDate)}`);
          }}><Moon size={14} /> Submit Check-in</PrimaryButton>
        </Card>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------
   ROOT
--------------------------------------------------------------- */
export default function PitcherWorkloadDashboard() {
  const [roster, setRoster] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [syncState, setSyncState] = useState("idle"); // idle | saving | synced | error
  const [role, setRole] = useState("trainer");

  const [trainerPage, setTrainerPage] = useState("roster");
  const [selectedPitcherId, setSelectedPitcherId] = useState(null);

  const [coachSelectedId, setCoachSelectedId] = useState(null);

  const [selfId, setSelfId] = useState("");
  const [pitcherPage, setPitcherPage] = useState("dashboard");

  // ---- initial load from shared storage ----
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const loaded = await loadRosterFromStorage();
        if (!mounted) return;
        if (loaded) {
          setRoster(loaded);
        } else {
          const initial = buildRoster();
          setRoster(initial);
          saveRosterToStorage(initial).catch(() => {});
        }
      } catch (e) {
        const initial = buildRoster();
        if (mounted) setRoster(initial);
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, []);

  // ---- default "logged in as" once roster arrives ----
  useEffect(() => {
    if (!selfId && roster.length > 0) setSelfId(roster[0].id);
  }, [roster, selfId]);

  // ---- light polling so other people's edits eventually show up ----
  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const loaded = await loadRosterFromStorage();
        if (loaded) setRoster(loaded);
      } catch (e) { /* ignore transient errors */ }
    }, 12000);
    return () => clearInterval(interval);
  }, []);

  const persist = useCallback(async (nextRoster) => {
    setSyncState("saving");
    try {
      await saveRosterToStorage(nextRoster);
      setSyncState("synced");
    } catch (e) {
      setSyncState("error");
    }
  }, []);

  const setRosterAndPersist = (updater) => {
    setRoster((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      persist(next);
      return next;
    });
  };

  const updatePitcher = (id, updater) => {
    setRosterAndPersist((prev) => prev.map((p) => {
      if (p.id !== id) return p;
      const next = updater(p);
      next.assessment = assessPitcher(next);
      return next;
    }));
  };

  const handleAddOuting = (id, { date, context, pitches }) => {
    updatePitcher(id, (p) => {
      const mult = context === "game" ? 1.3 : context === "bullpen" ? 1.0 : 0.7;
      const nextRaw = [...p.outingsRaw, { date, context, pitches, load: Math.round(pitches * mult) }];
      return { ...p, outingsRaw: nextRaw, outings: aggregateDaily(nextRaw) };
    });
  };

  const handleAddStrength = (id, values) => {
    updatePitcher(id, (p) => {
      const entry = { ...values, erIrRatio: +(values.er / values.ir).toFixed(2) };
      return { ...p, strength: sortByDate([...p.strength, entry]) };
    });
  };

  const handleAddReadiness = (id, { date, sleepQ, fatigue, soreness, armSore }) => {
    updatePitcher(id, (p) => {
      const composite = Math.max(0, Math.min(100, Math.round(
        (sleepQ * 10 * 0.35) + ((10 - fatigue) * 10 * 0.25) + ((10 - soreness) * 10 * 0.2) + ((10 - armSore) * 10 * 0.2)
      )));
      const entry = { date, sleepQ, fatigue, soreness, armSore, composite };
      return { ...p, readiness: sortByDate([...p.readiness, entry]) };
    });
  };

  const handleAddPlayer = (name, level) => {
    const id = "p" + Math.random().toString(36).slice(2, 9);
    const p = { id, name, level, outingsRaw: [], outings: [], strength: [], readiness: [] };
    p.assessment = assessPitcher(p);
    setRosterAndPersist((prev) => [...prev, p]);
  };

  const handleRemovePlayer = (id) => {
    setRosterAndPersist((prev) => prev.filter((p) => p.id !== id));
    if (selectedPitcherId === id) setSelectedPitcherId(null);
    if (coachSelectedId === id) setCoachSelectedId(null);
    if (selfId === id) {
      const fallback = roster.find((p) => p.id !== id);
      setSelfId(fallback ? fallback.id : "");
    }
  };

  const handleManualSync = async () => {
    setSyncState("saving");
    try {
      const loaded = await loadRosterFromStorage();
      if (loaded) setRoster(loaded);
      setSyncState("synced");
    } catch (e) {
      setSyncState("error");
    }
  };

  const handleResetDemoData = () => {
    if (!window.confirm("Reset to the original demo roster? This replaces the shared data everyone sees.")) return;
    const initial = buildRoster();
    setRoster(initial);
    persist(initial);
  };

  const selectedTrainerPitcher = roster.find((p) => p.id === selectedPitcherId);
  const selectedCoachPitcher = roster.find((p) => p.id === coachSelectedId);
  const selfPitcher = roster.find((p) => p.id === selfId);

  const SyncBadge = () => {
    if (syncState === "saving") return <Chip color={C.watch}><span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Loader2 size={11} className="mw-spin" /> Saving…</span></Chip>;
    if (syncState === "error") return <Chip color={C.high}>Sync failed</Chip>;
    if (syncState === "synced") return <Chip color={C.safe}>Synced</Chip>;
    return null;
  };

  if (isLoading) {
    return (
      <div style={{ background: C.bg, minHeight: 480, padding: 24, borderRadius: 14, color: C.text, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <style>{`@import url('https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Space+Grotesk:wght@400;500&family=IBM+Plex+Mono:wght@400;500&display=swap'); @keyframes mw-spin { to { transform: rotate(360deg); } } .mw-spin { animation: mw-spin 1s linear infinite; }`}</style>
        <div style={{ display: "flex", alignItems: "center", gap: 10, color: C.muted, fontFamily: "'Space Grotesk', sans-serif", fontSize: 14 }}>
          <Loader2 size={18} className="mw-spin" /> Loading shared roster…
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: C.bg, minHeight: 480, padding: 24, fontFamily: "'Space Grotesk', sans-serif", borderRadius: 14, color: C.text }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Space+Grotesk:wght@400;500&family=IBM+Plex+Mono:wght@400;500&display=swap');
        @keyframes mw-spin { to { transform: rotate(360deg); } }
        .mw-spin { animation: mw-spin 1s linear infinite; }
      `}</style>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 2, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <CircleDot size={18} color={C.seam} />
          <div style={{ fontFamily: "'Oswald', sans-serif", fontSize: 20, letterSpacing: 1.5, textTransform: "uppercase" }}>Mound Watch</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <SyncBadge />
          <button onClick={handleManualSync} title="Pull latest shared data" style={{
            background: "none", border: `1px solid ${C.border}`, borderRadius: 6, padding: "6px 8px",
            color: C.muted, cursor: "pointer", display: "flex", alignItems: "center",
          }}>
            <RefreshCw size={13} />
          </button>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: C.faint, fontSize: 12, marginBottom: 14 }}>
        <Globe size={12} />
        Shared roster — visible to everyone with this link. Workload · Strength · Readiness (mock starting data, real calendar dates).
      </div>

      <RoleNav role={role} setRole={(r) => { setRole(r); setSelectedPitcherId(null); setCoachSelectedId(null); }} />
      <Stitch />

      {role === "trainer" && (
        selectedTrainerPitcher ? (
          <PitcherDetail p={selectedTrainerPitcher} onBack={() => setSelectedPitcherId(null)} />
        ) : (
          <>
            <SubNav
              items={[{ id: "roster", label: "Roster" }, { id: "entry", label: "Data Entry" }]}
              active={trainerPage}
              onChange={setTrainerPage}
            />
            {trainerPage === "roster" && (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Users size={15} color={C.muted} />
                    <Label>Roster</Label>
                  </div>
                  <GhostButton onClick={handleResetDemoData} style={{ padding: "5px 10px", fontSize: 11.5 }}>Reset Demo Data</GhostButton>
                </div>
                <RosterView roster={roster} onSelect={setSelectedPitcherId} onAddPlayer={handleAddPlayer} onRemovePlayer={handleRemovePlayer} />
              </>
            )}
            {trainerPage === "entry" && (
              <DataEntryPage roster={roster} lockedPitcherId={null}
                onAddOuting={handleAddOuting} onAddStrength={handleAddStrength} onAddReadiness={handleAddReadiness} />
            )}
          </>
        )
      )}

      {role === "coach" && (
        selectedCoachPitcher ? (
          <CoachPitcherDetail p={selectedCoachPitcher} onBack={() => setCoachSelectedId(null)} />
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <Users size={15} color={C.muted} />
              <Label>Roster</Label>
            </div>
            <CoachRosterView roster={roster} onSelect={setCoachSelectedId} />
          </>
        )
      )}

      {role === "pitcher" && (
        <>
          <Card style={{ marginBottom: 18 }}>
            <SelectField label="Logged in as" value={selfId} onChange={setSelfId}
              options={roster.length ? roster.map((p) => ({ value: p.id, label: p.name })) : [{ value: "", label: "No players yet" }]} />
          </Card>
          {roster.length === 0 ? (
            <Card><div style={{ color: C.faint, fontSize: 13 }}>No players on the roster yet.</div></Card>
          ) : (
            <>
              <SubNav
                items={[{ id: "dashboard", label: "My Dashboard" }, { id: "entry", label: "Log Data" }]}
                active={pitcherPage}
                onChange={setPitcherPage}
              />
              {pitcherPage === "dashboard" && selfPitcher && <PitcherDetail p={selfPitcher} onBack={null} />}
              {pitcherPage === "entry" && (
                <DataEntryPage roster={roster} lockedPitcherId={selfId}
                  onAddOuting={handleAddOuting} onAddStrength={handleAddStrength} onAddReadiness={handleAddReadiness} />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
