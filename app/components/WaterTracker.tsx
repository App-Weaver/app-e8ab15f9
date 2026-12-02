"use client";

import { useEffect, useMemo, useState } from "react";
import { useSwipe, type SwipeDirection } from "./useSwipe";

type Entry = { id: string; amount: number; time: number };
type Unit = "ml" | "oz";
type Data = { goal: number; unit: Unit; days: Record<string, Entry[]> };

const STORAGE_KEY = "hydrate-data-v1";
const ML_PER_OZ = 29.5735;
const DEFAULT_DATA: Data = { goal: 2000, unit: "ml", days: {} };
const QUICK_ADD_ML = [150, 250, 500, 750];

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function shiftKey(key: string, delta: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + delta);
  return dateKey(d);
}

function daysBetween(from: string, to: string): number {
  return Math.round((parseKey(to).getTime() - parseKey(from).getTime()) / 86_400_000);
}

function shortDate(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function toDisplay(ml: number, unit: Unit): number {
  return unit === "ml" ? Math.round(ml) : Math.round((ml / ML_PER_OZ) * 10) / 10;
}

function fromDisplay(value: number, unit: Unit): number {
  return unit === "ml" ? value : value * ML_PER_OZ;
}

function fmt(ml: number, unit: Unit): string {
  return `${toDisplay(ml, unit).toLocaleString()} ${unit}`;
}

function sum(entries: Entry[] | undefined): number {
  return (entries ?? []).reduce((t, e) => t + e.amount, 0);
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function WaterTracker() {
  const [data, setData] = useState<Data>(DEFAULT_DATA);
  const [loaded, setLoaded] = useState(false);
  const [today, setToday] = useState(() => dateKey(new Date()));
  const [selected, setSelected] = useState(() => dateKey(new Date()));
  const [custom, setCustom] = useState("");
  const [goalInput, setGoalInput] = useState("");
  const [editingGoal, setEditingGoal] = useState(false);
  const [weekOffset, setWeekOffset] = useState(0);
  const [daySlide, setDaySlide] = useState<SwipeDirection | null>(null);
  const [weekSlide, setWeekSlide] = useState<SwipeDirection | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Data>;
        setData({
          goal: typeof parsed.goal === "number" && parsed.goal > 0 ? parsed.goal : DEFAULT_DATA.goal,
          unit: parsed.unit === "oz" ? "oz" : "ml",
          days: parsed.days && typeof parsed.days === "object" ? parsed.days : {},
        });
      }
    } catch {
      // ignore corrupted storage
    }
    const now = dateKey(new Date());
    setToday(now);
    setSelected(now);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data, loaded]);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = dateKey(new Date());
      setToday((prev) => {
        if (prev !== now) setSelected((s) => (s === prev ? now : s));
        return now;
      });
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const { unit, goal } = data;
  const entries = useMemo(
    () => [...(data.days[selected] ?? [])].sort((a, b) => b.time - a.time),
    [data.days, selected],
  );
  const total = sum(entries);
  const pct = goal > 0 ? total / goal : 0;
  const remaining = Math.max(goal - total, 0);
  const isToday = selected === today;

  useEffect(() => {
    setWeekOffset(Math.max(0, Math.floor(daysBetween(selected, today) / 7)));
  }, [selected, today]);

  const weekEnd = shiftKey(today, -7 * weekOffset);
  const week = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const key = shiftKey(weekEnd, i - 6);
      return { key, total: sum(data.days[key]) };
    });
  }, [data.days, weekEnd]);
  const weekLabel =
    weekOffset === 0
      ? "Last 7 days"
      : weekOffset === 1
        ? "Previous 7 days"
        : `${shortDate(week[0].key)} – ${shortDate(weekEnd)}`;

  function goDay(delta: number) {
    const next = shiftKey(selected, delta);
    if (daysBetween(next, today) < 0) return;
    setDaySlide(delta > 0 ? "left" : "right");
    setSelected(next);
  }

  function goWeek(delta: number) {
    const next = weekOffset - delta;
    if (next < 0) return;
    setWeekSlide(delta > 0 ? "left" : "right");
    setWeekOffset(next);
  }

  const daySwipe = useSwipe((dir) => goDay(dir === "left" ? 1 : -1));
  const weekSwipe = useSwipe((dir) => goWeek(dir === "left" ? 1 : -1));

  const streak = useMemo(() => {
    let count = 0;
    let key = today;
    if (sum(data.days[key]) < goal) key = shiftKey(key, -1);
    while (sum(data.days[key]) >= goal && goal > 0) {
      count++;
      key = shiftKey(key, -1);
    }
    return count;
  }, [data.days, goal, today]);

  const weekAvg = week.reduce((t, d) => t + d.total, 0) / 7;
  const weekMax = Math.max(goal, ...week.map((d) => d.total));

  function addWater(ml: number) {
    if (!(ml > 0)) return;
    const base = parseKey(selected);
    const now = new Date();
    if (isToday) base.setTime(now.getTime());
    else base.setHours(12, 0, 0, 0);
    const entry: Entry = { id: newId(), amount: Math.round(ml), time: base.getTime() };
    setData((d) => ({ ...d, days: { ...d.days, [selected]: [...(d.days[selected] ?? []), entry] } }));
  }

  function removeEntry(id: string) {
    setData((d) => {
      const list = (d.days[selected] ?? []).filter((e) => e.id !== id);
      const days = { ...d.days };
      if (list.length) days[selected] = list;
      else delete days[selected];
      return { ...d, days };
    });
  }

  function submitCustom(e: React.FormEvent) {
    e.preventDefault();
    const v = parseFloat(custom);
    if (v > 0) {
      addWater(fromDisplay(v, unit));
      setCustom("");
    }
  }

  function saveGoal(e: React.FormEvent) {
    e.preventDefault();
    const v = parseFloat(goalInput);
    if (v > 0) {
      setData((d) => ({ ...d, goal: Math.round(fromDisplay(v, d.unit)) }));
      setEditingGoal(false);
    }
  }

  function resetDay() {
    if (!entries.length) return;
    if (!confirm("Clear all entries for this day?")) return;
    setData((d) => {
      const days = { ...d.days };
      delete days[selected];
      return { ...d, days };
    });
  }

  const radius = 88;
  const circ = 2 * Math.PI * radius;
  const dash = circ * Math.min(pct, 1);
  const dayLabel = isToday
    ? "Today"
    : selected === shiftKey(today, -1)
      ? "Yesterday"
      : parseKey(selected).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

  if (!loaded) {
    return <div className="card loading">Loading…</div>;
  }

  return (
    <div className="grid">
      <section className="card main-card swipeable" {...daySwipe}>
        <div className="day-nav">
          <button className="icon-btn" aria-label="Previous day" onClick={() => goDay(-1)}>
            ‹
          </button>
          <h2>{dayLabel}</h2>
          <button className="icon-btn" aria-label="Next day" disabled={isToday} onClick={() => goDay(1)}>
            ›
          </button>
        </div>

        <div key={selected} className={`slide${daySlide ? ` slide-${daySlide}` : ""}`}>
          <div className="ring-wrap">
            <svg
              viewBox="0 0 200 200"
              className="ring"
              role="img"
              aria-label={`${Math.round(pct * 100)}% of daily goal`}
            >
              <circle cx="100" cy="100" r={radius} className="ring-bg" />
              <circle
                cx="100"
                cy="100"
                r={radius}
                className={`ring-fg${pct >= 1 ? " done" : ""}`}
                strokeDasharray={`${dash} ${circ}`}
                opacity={dash > 0 ? 1 : 0}
                transform="rotate(-90 100 100)"
              />
            </svg>
            <div className="ring-text">
              <span className="ring-total" data-testid="total">
                {fmt(total, unit)}
              </span>
              <span className="ring-goal">of {fmt(goal, unit)}</span>
              <span className="ring-pct">{Math.round(pct * 100)}%</span>
            </div>
          </div>

          <p className="status">
            {pct >= 1 ? "🎉 Goal reached! Great job staying hydrated." : `${fmt(remaining, unit)} to go`}
          </p>
        </div>
        <p className="swipe-hint">Swipe left or right to change day</p>

        <div className="quick-add">
          {QUICK_ADD_ML.map((ml) => (
            <button key={ml} className="add-btn" onClick={() => addWater(ml)}>
              <span className="plus">+</span>
              {fmt(ml, unit)}
            </button>
          ))}
        </div>

        <form className="custom-form" onSubmit={submitCustom}>
          <input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            placeholder={`Custom amount (${unit})`}
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            aria-label="Custom amount"
          />
          <button type="submit" className="primary" disabled={!(parseFloat(custom) > 0)}>
            Add
          </button>
        </form>
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Log</h3>
          {entries.length > 0 && (
            <button className="link-btn" onClick={resetDay}>
              Clear day
            </button>
          )}
        </div>
        {entries.length === 0 ? (
          <p className="empty">No water logged for this day yet.</p>
        ) : (
          <ul className="log">
            {entries.map((e) => (
              <li key={e.id}>
                <span className="log-amount">💧 {fmt(e.amount, unit)}</span>
                <span className="log-time">
                  {new Date(e.time).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                </span>
                <button className="icon-btn small" aria-label="Remove entry" onClick={() => removeEntry(e.id)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card swipeable" {...weekSwipe}>
        <div className="card-head">
          <button className="icon-btn small" aria-label="Previous week" onClick={() => goWeek(-1)}>
            ‹
          </button>
          <h3 data-testid="week-label">{weekLabel}</h3>
          <button
            className="icon-btn small"
            aria-label="Next week"
            disabled={weekOffset === 0}
            onClick={() => goWeek(1)}
          >
            ›
          </button>
        </div>
        <div key={weekOffset} className={`slide${weekSlide ? ` slide-${weekSlide}` : ""}`}>
          <div className="chart">
            {week.map((d) => {
              const h = weekMax > 0 ? (d.total / weekMax) * 100 : 0;
              const met = d.total >= goal;
              return (
                <button
                  key={d.key}
                  className={`bar-col${d.key === selected ? " active" : ""}`}
                  onClick={() => {
                    setDaySlide(null);
                    setSelected(d.key);
                  }}
                  title={`${d.key}: ${fmt(d.total, unit)}`}
                >
                  <div className="bar-track">
                    <div className="goal-line" style={{ bottom: `${(goal / weekMax) * 100}%` }} />
                    <div className={`bar${met ? " met" : ""}`} style={{ height: `${h}%` }} />
                  </div>
                  <span className="bar-label">
                    {parseKey(d.key).toLocaleDateString(undefined, { weekday: "narrow" })}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="stats">
            <div>
              <span className="stat-value">{fmt(weekAvg, unit)}</span>
              <span className="stat-label">Daily average</span>
            </div>
            <div>
              <span className="stat-value">{week.filter((d) => d.total >= goal).length}/7</span>
              <span className="stat-label">Goals met</span>
            </div>
            <div>
              <span className="stat-value">
                {streak} day{streak === 1 ? "" : "s"}
              </span>
              <span className="stat-label">Current streak</span>
            </div>
          </div>
        </div>
        <p className="swipe-hint">Swipe left or right to change week</p>
      </section>

      <section className="card">
        <h3>Settings</h3>
        <div className="setting-row">
          <span>Daily goal</span>
          {editingGoal ? (
            <form className="goal-form" onSubmit={saveGoal}>
              <input
                type="number"
                min="0"
                step="any"
                autoFocus
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                aria-label="Daily goal"
              />
              <span>{unit}</span>
              <button type="submit" className="primary small">
                Save
              </button>
              <button type="button" className="link-btn" onClick={() => setEditingGoal(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <button
              className="link-btn"
              onClick={() => {
                setGoalInput(String(toDisplay(goal, unit)));
                setEditingGoal(true);
              }}
            >
              {fmt(goal, unit)} · Edit
            </button>
          )}
        </div>
        <div className="setting-row">
          <span>Units</span>
          <div className="segmented" role="group" aria-label="Units">
            {(["ml", "oz"] as Unit[]).map((u) => (
              <button
                key={u}
                className={unit === u ? "on" : ""}
                aria-pressed={unit === u}
                onClick={() => {
                  setData((d) => ({ ...d, unit: u }));
                  setEditingGoal(false);
                }}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        <p className="note">Your data is stored privately in this browser.</p>
      </section>
    </div>
  );
}
