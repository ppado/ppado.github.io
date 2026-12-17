/* Pure JS ISO-week helpers, statistics aggregation, SVG charts, and Markdown renderer */
(function (global) {
  "use strict";

  const WEEKDAY_KO = ["월", "화", "수", "목", "금", "토", "일"];
  const WEEK_RE = /^(\d{4})-W(\d{2})$/;
  const HHMM_RE = /^(\d{1,2}):(\d{2})$/;
  const HHMM_COMPACT_RE = /^(\d{2})(\d{2})$/;

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatLocalDate(d) {
    const dt = d || new Date();
    return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
  }

  function formatLocalHHMM(d) {
    const dt = d || new Date();
    return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  }

  function formatLocalIso(d) {
    const dt = d || new Date();
    return `${formatLocalDate(dt)}T${pad2(dt.getHours())}:${pad2(dt.getMinutes())}:${pad2(dt.getSeconds())}`;
  }

  function getWeekId(dateObj) {
    const src = dateObj || new Date();
    const utc = new Date(Date.UTC(src.getFullYear(), src.getMonth(), src.getDate()));
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const isoYear = utc.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const isoWeek = Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
    return `${isoYear}-W${pad2(isoWeek)}`;
  }

  function getWeekDates(weekId) {
    const m = WEEK_RE.exec(String(weekId || ""));
    if (!m) {
      throw new Error(`Invalid week_id: ${weekId}`);
    }
    const isoYear = parseInt(m[1], 10);
    const isoWeek = parseInt(m[2], 10);
    // Jan 4 is always in ISO week 1
    const jan4 = new Date(Date.UTC(isoYear, 0, 4));
    const jan4Day = jan4.getUTCDay() || 7;
    const week1Monday = new Date(jan4.getTime());
    week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Day - 1));
    const targetMonday = new Date(week1Monday.getTime());
    targetMonday.setUTCDate(week1Monday.getUTCDate() + (isoWeek - 1) * 7);

    const out = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(targetMonday.getTime());
      d.setUTCDate(targetMonday.getUTCDate() + i);
      out.push(`${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`);
    }
    return out;
  }

  function normalizeHHMM(value) {
    if (value === null || value === undefined) return null;
    const cleaned = String(value).trim();
    if (!cleaned) return null;
    const m = HHMM_RE.exec(cleaned) || HHMM_COMPACT_RE.exec(cleaned);
    if (!m) {
      throw new Error("시간 형식은 HH:MM 또는 HHMM 이어야 합니다 (예: 09:30)");
    }
    const hour = parseInt(m[1], 10);
    const minute = parseInt(m[2], 10);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      throw new Error("시(00~23)와 분(00~59) 범위가 올바르지 않습니다");
    }
    return `${pad2(hour)}:${pad2(minute)}`;
  }

  function formatDuration(seconds) {
    const sec = Math.max(0, Math.round(Number(seconds) || 0));
    if (sec === 0) return "0m";
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    if (m > 0) return `${m}m`;
    return `${s}s`;
  }

  function formatClock(seconds, forceHours = false) {
    const sec = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0 || forceHours) return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
    return `${pad2(m)}:${pad2(s)}`;
  }

  function parseLocalIsoMs(value) {
    if (!value) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(value));
    if (!m) return null;
    const dt = new Date(
      parseInt(m[1], 10),
      parseInt(m[2], 10) - 1,
      parseInt(m[3], 10),
      parseInt(m[4], 10),
      parseInt(m[5], 10),
      m[6] ? parseInt(m[6], 10) : 0,
      0
    );
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }

  function parseHHMMToMinutes(hhmm) {
    if (!hhmm || !String(hhmm).includes(":")) return null;
    const parts = String(hhmm).split(":");
    const h = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  }

  function computeDeskSeconds(clockIn, clockOut) {
    const inMin = parseHHMMToMinutes(clockIn);
    const outMin = parseHHMMToMinutes(clockOut);
    if (inMin === null || outMin === null) return 0;
    let diffMin = outMin - inMin;
    if (diffMin < 0) diffMin += 24 * 60;
    return Math.max(0, diffMin * 60);
  }

  function mergeIntervals(intervals) {
    const valid = intervals.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
    if (valid.length === 0) return [];
    const merged = [[valid[0][0], valid[0][1]]];
    for (let i = 1; i < valid.length; i += 1) {
      const [s, e] = valid[i];
      const prev = merged[merged.length - 1];
      if (s <= prev[1]) {
        prev[1] = Math.max(prev[1], e);
      } else {
        merged.push([s, e]);
      }
    }
    return merged;
  }

  function coveredSeconds(intervals, winStartMs, winEndMs) {
    if (winEndMs <= winStartMs) return 0;
    const clamped = [];
    for (const [s, e] of intervals) {
      const cs = Math.max(s, winStartMs);
      const ce = Math.min(e, winEndMs);
      if (ce > cs) clamped.push([cs, ce]);
    }
    let totalSec = 0;
    for (const [ms, me] of mergeIntervals(clamped)) {
      totalSec += (me - ms) / 1000;
    }
    return Math.max(0, Math.round(totalSec));
  }

  function dayWorkWindow(dStr, clockIn, clockOut, todayStr, nowMs, dayEntries) {
    if (parseHHMMToMinutes(clockIn) === null) return null;
    const workStartMs = parseLocalIsoMs(`${dStr}T${clockIn}:00`);
    if (workStartMs === null) return null;

    if (parseHHMMToMinutes(clockOut) !== null) {
      let workEndMs = parseLocalIsoMs(`${dStr}T${clockOut}:00`);
      if (workEndMs === null) return null;
      if (workEndMs < workStartMs) workEndMs += 24 * 3600 * 1000;
      return [workStartMs, workEndMs];
    }

    if (dStr === todayStr) {
      return [workStartMs, Math.max(workStartMs, nowMs)];
    }

    let latestEndMs = null;
    for (const entry of dayEntries) {
      const eMs = parseLocalIsoMs(entry.end);
      if (eMs !== null && eMs > workStartMs) {
        if (latestEndMs === null || eMs > latestEndMs) latestEndMs = eMs;
      }
    }
    return latestEndMs !== null ? [workStartMs, latestEndMs] : null;
  }

  function resolveEntryRemote(entry, dayAtt, officeWin) {
    if (typeof entry.remote === "boolean") {
      return entry.remote;
    }
    if (officeWin) {
      let sMs = parseLocalIsoMs(entry.start);
      let eMs = parseLocalIsoMs(entry.end);
      const dur = Math.max(0, Math.round(Number(entry.duration_sec) || 0));
      if (sMs !== null && eMs === null && dur > 0) eMs = sMs + dur * 1000;
      else if (eMs !== null && sMs === null && dur > 0) sMs = eMs - dur * 1000;
      if (sMs !== null && eMs !== null) {
        const midMs = (sMs + eMs) / 2;
        if (midMs < officeWin[0] || midMs > officeWin[1]) {
          return true;
        }
        return Boolean(dayAtt && dayAtt.remote);
      }
    }
    return Boolean(dayAtt && dayAtt.remote);
  }

  function computeStats(weekData, todayStrArg, nowDateArg, liveState) {
    const cfg = global.TRACKER_CONFIG;
    const nowDt = nowDateArg || new Date();
    const nowMs = nowDt.getTime();
    const today = todayStrArg || formatLocalDate(nowDt);
    const weekId = weekData.week_id;
    const weekDates = getWeekDates(weekId);

    const catIds = cfg.CATEGORIES.map((c) => c.id);
    const emptyCats = () => Object.fromEntries(catIds.map((cid) => [cid, 0]));
    const emptyModeBucket = () => ({
      has_work: false,
      desk_sec: 0,
      untracked_break_sec: 0,
      categories: emptyCats(),
      total_sec: 0,
      focus_sec: 0,
      focus_ratio: 0,
      pomodoros: 0,
    });

    const dailyMap = {};
    const dayEntriesMap = Object.fromEntries(weekDates.map((d) => [d, []]));
    const attendance = weekData.attendance || {};

    weekDates.forEach((dStr, idx) => {
      const att = attendance[dStr] || {};
      const cIn = att.clock_in || null;
      const cOut = att.clock_out || null;
      dailyMap[dStr] = {
        date: dStr,
        weekday: WEEKDAY_KO[idx],
        clock_in: cIn,
        clock_out: cOut,
        remote: Boolean(att.remote),
        work_type: "none",
        desk_sec: 0,
        untracked_break_sec: 0,
        categories: emptyCats(),
        total_sec: 0,
        pomodoros: 0,
        modes: {
          all: emptyModeBucket(),
          office: emptyModeBucket(),
          remote: emptyModeBucket(),
        },
      };
    });

    for (const entry of weekData.entries || []) {
      const dStr = entry.date || "";
      if (Object.prototype.hasOwnProperty.call(dayEntriesMap, dStr)) {
        dayEntriesMap[dStr].push(entry);
      }
    }

    const entryRemoteMap = {};
    let todayIdleSinceTs = null;

    for (const dStr of weekDates) {
      const dayInfo = dailyMap[dStr];
      const att = attendance[dStr] || {};
      const dayEntries = dayEntriesMap[dStr];
      const officeWin = dayWorkWindow(
        dStr,
        dayInfo.clock_in,
        dayInfo.clock_out,
        today,
        nowMs,
        dayEntries
      );

      let officeCount = 0;
      let remoteCount = 0;
      const officeIntervals = [];
      let latestOfficeEndMs = officeWin ? officeWin[0] : 0;

      for (const entry of dayEntries) {
        const cid = Object.prototype.hasOwnProperty.call(dayInfo.categories, entry.category)
          ? entry.category
          : "other";
        const dur = Math.max(0, Math.round(Number(entry.duration_sec) || 0));
        const isPomo = Boolean(entry.pomodoro);
        const isRemote = resolveEntryRemote(entry, att, officeWin);
        if (entry.id) entryRemoteMap[entry.id] = isRemote;

        const targetKey = isRemote ? "remote" : "office";
        if (isRemote) remoteCount += 1;
        else officeCount += 1;

        for (const key of ["all", targetKey]) {
          const m = dayInfo.modes[key];
          m.categories[cid] += dur;
          m.total_sec += dur;
          if (isPomo) m.pomodoros += 1;
        }

        let sMs = parseLocalIsoMs(entry.start);
        let eMs = parseLocalIsoMs(entry.end);
        if (sMs !== null && eMs === null && dur > 0) eMs = sMs + dur * 1000;
        else if (eMs !== null && sMs === null && dur > 0) sMs = eMs - dur * 1000;
        if (sMs !== null && eMs !== null && eMs > sMs) {
          officeIntervals.push([sMs, eMs]);
          if (!isRemote && eMs > latestOfficeEndMs) {
            latestOfficeEndMs = eMs;
          }
        }
      }

      if (officeWin) {
        const [workStartMs, workEndMs] = officeWin;
        const deskSec = Math.max(0, Math.floor((workEndMs - workStartMs) / 1000));

        if (dStr === today && liveState && liveState.active) {
          let activeElapsed = Number(liveState.accumulated_sec || 0);
          if (!liveState.paused && liveState.started_at_ts) {
            activeElapsed += Math.max(0, nowMs / 1000 - Number(liveState.started_at_ts));
          }
          if (activeElapsed > 0) {
            officeIntervals.push([nowMs - activeElapsed * 1000, nowMs]);
          }
        }

        const covSec = coveredSeconds(officeIntervals, workStartMs, workEndMs);
        const untrackedBreak = Math.max(0, deskSec - covSec);

        for (const key of ["all", "office"]) {
          const m = dayInfo.modes[key];
          m.desk_sec = deskSec;
          m.untracked_break_sec = untrackedBreak;
          m.categories.break += untrackedBreak;
          m.total_sec += untrackedBreak;
        }

        if (dStr === today && !dayInfo.clock_out && !dayInfo.remote) {
          todayIdleSinceTs = Math.max(workStartMs, latestOfficeEndMs) / 1000;
        }
      }

      dayInfo.modes.office.has_work = Boolean(dayInfo.clock_in || officeCount > 0);
      dayInfo.modes.remote.has_work = Boolean(remoteCount > 0);
      dayInfo.modes.all.has_work =
        dayInfo.modes.office.has_work || dayInfo.modes.remote.has_work;

      if (dayInfo.modes.office.has_work && dayInfo.modes.remote.has_work) {
        dayInfo.work_type = "both";
      } else if (dayInfo.modes.remote.has_work) {
        dayInfo.work_type = "remote";
      } else if (dayInfo.modes.office.has_work) {
        dayInfo.work_type = "office";
      } else {
        dayInfo.work_type = "none";
      }

      for (const m of Object.values(dayInfo.modes)) {
        m.focus_sec = m.categories.focus || 0;
        m.focus_ratio = Number((m.total_sec > 0 ? (m.focus_sec / m.total_sec) * 100 : 0).toFixed(1));
      }

      dayInfo.desk_sec = dayInfo.modes.all.desk_sec;
      dayInfo.untracked_break_sec = dayInfo.modes.all.untracked_break_sec;
      dayInfo.categories = { ...dayInfo.modes.all.categories };
      dayInfo.total_sec = dayInfo.modes.all.total_sec;
      dayInfo.pomodoros = dayInfo.modes.all.pomodoros;
    }

    const emptyWeeklyBucket = () => ({
      days: 0,
      desk_sec: 0,
      categories: emptyCats(),
      total_sec: 0,
      focus_sec: 0,
      focus_ratio: 0,
      pomodoros: 0,
      untracked_break_sec: 0,
    });

    const workModeBreakdown = {
      all: emptyWeeklyBucket(),
      office: emptyWeeklyBucket(),
      remote: emptyWeeklyBucket(),
    };

    for (const dStr of weekDates) {
      const dayInfo = dailyMap[dStr];
      for (const key of ["all", "office", "remote"]) {
        const src = dayInfo.modes[key];
        const dst = workModeBreakdown[key];
        if (src.has_work) dst.days += 1;
        dst.desk_sec += src.desk_sec;
        dst.total_sec += src.total_sec;
        dst.pomodoros += src.pomodoros;
        dst.untracked_break_sec += src.untracked_break_sec;
        for (const cid of catIds) {
          dst.categories[cid] += src.categories[cid] || 0;
        }
      }
    }

    for (const b of Object.values(workModeBreakdown)) {
      b.focus_sec = b.categories.focus || 0;
      b.focus_ratio = Number((b.total_sec > 0 ? (b.focus_sec / b.total_sec) * 100 : 0).toFixed(1));
    }

    const todayDay = dailyMap[today] || {
      clock_in: (attendance[today] || {}).clock_in || null,
      clock_out: (attendance[today] || {}).clock_out || null,
      remote: Boolean((attendance[today] || {}).remote),
      work_type: "none",
      desk_sec: 0,
      untracked_break_sec: 0,
      categories: emptyCats(),
      total_sec: 0,
      pomodoros: 0,
      modes: {
        all: emptyModeBucket(),
        office: emptyModeBucket(),
        remote: emptyModeBucket(),
      },
    };

    const todayAtt = attendance[today] || {};
    const todayClockIn = todayAtt.clock_in || null;
    const todayClockOut = todayAtt.clock_out || null;
    const todayRemote = Boolean(todayAtt.remote);
    const todayDeskSec =
      todayDay.desk_sec > 0 ? todayDay.desk_sec : computeDeskSeconds(todayClockIn, todayClockOut);

    const wAll = workModeBreakdown.all;
    const memos = weekData.memos || [];
    const memoDone = memos.filter((m) => m.done).length;

    return {
      week_id: weekId,
      today,
      weekly: {
        categories: wAll.categories,
        total_sec: wAll.total_sec,
        focus_sec: wAll.focus_sec,
        focus_ratio: wAll.focus_ratio,
        pomodoros: wAll.pomodoros,
        untracked_break_sec: wAll.untracked_break_sec,
      },
      today_stats: {
        clock_in: todayClockIn,
        clock_out: todayClockOut,
        remote: todayRemote,
        work_type: todayDay.work_type,
        desk_sec: todayDeskSec,
        categories: todayDay.categories,
        total_sec: todayDay.total_sec,
        focus_sec: todayDay.modes.all.focus_sec,
        focus_ratio: todayDay.modes.all.focus_ratio,
        pomodoros: todayDay.pomodoros,
        untracked_break_sec: todayDay.untracked_break_sec,
        idle_since_ts: todayIdleSinceTs,
        modes: todayDay.modes,
      },
      work_mode_breakdown: workModeBreakdown,
      entry_remote_map: entryRemoteMap,
      daily: weekDates.map((d) => dailyMap[d]),
      memos: {
        total: memos.length,
        done: memoDone,
        open: memos.length - memoDone,
      },
    };
  }

  function unicodeBar(pct, width = 12) {
    const clamped = Math.max(0, Math.min(100, pct));
    const filled = Math.round((clamped / 100) * width);
    return "█".repeat(filled) + "░".repeat(width - filled);
  }

  function renderMarkdown(weekData) {
    const cfg = global.TRACKER_CONFIG;
    const stats = computeStats(weekData);
    const w = stats.weekly;
    const wc = w.categories;
    const totalSec = w.total_sec;

    const lines = [
      `# ⏱️ 주간 타임 트래커 리포트 (${weekData.week_id})`,
      "",
      `> 기간: **${weekData.start_date} ~ ${weekData.end_date}** | 마지막 업데이트: \`${weekData.updated_at || ""}\``,
      "",
      "## 📊 주간 핵심 요약",
      "",
      "| 지표 | 값 |",
      "| --- | ---: |",
      `| 🎯 총 집중 시간 | **${formatDuration(wc.focus || 0)}** (${w.focus_ratio.toFixed(1)}%) |`,
      `| 🍅 완료 뽀모도로 | **${w.pomodoros}개** |`,
      `| 🍽️ 식사 시간 | ${formatDuration(wc.meal || 0)} |`,
      `| 🗣️ 토론 시간 | ${formatDuration(wc.distraction || 0)} |`,
      `| ☕ 휴식 시간 | ${formatDuration(wc.break || 0)} |`,
      `| 👥 회의 시간 | ${formatDuration(wc.commute || 0)} |`,
      `| ⏱️ 총 기록 시간 | **${formatDuration(totalSec)}** |`,
      "",
      "## 🗂️ 카테고리별 분포",
      "",
      "| 카테고리 | 시간 | 비중 | 그래프 |",
      "| --- | ---: | ---: | --- |",
    ];

    for (const cat of cfg.CATEGORIES) {
      const sec = wc[cat.id] || 0;
      const pct = totalSec > 0 ? (sec / totalSec) * 100 : 0;
      lines.push(
        `| ${cat.emoji} ${cat.label} | ${formatDuration(sec)} | ${pct.toFixed(1).padStart(5, " ")}% | \`${unicodeBar(pct)}\` |`
      );
    }

    const wmb = stats.work_mode_breakdown;
    lines.push(
      "",
      "## 🏢 출근 vs 🏡 재택 비교",
      "",
      "| 구분 | 일수 | 재실 | 🎯 집중 (비중) | 🍽️ 식사 | 🗣️ 토론 | ☕ 휴식 | 🍅 |",
      "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"
    );
    for (const [key, label] of [
      ["all", "📊 전체 합산"],
      ["office", "🏢 출근"],
      ["remote", "🏡 재택"],
    ]) {
      const b = wmb[key];
      const bc = b.categories;
      lines.push(
        `| ${label} | ${b.days}일 | ${b.desk_sec ? formatDuration(b.desk_sec) : "-"} | ` +
          `${formatDuration(bc.focus || 0)} (${b.focus_ratio.toFixed(1)}%) | ` +
          `${formatDuration(bc.meal || 0)} | ${formatDuration(bc.distraction || 0)} | ` +
          `${formatDuration(bc.break || 0)} | ${b.pomodoros} |`
      );
    }

    lines.push(
      "",
      "## 📅 일별 출퇴근 및 활동 요약",
      "",
      "> 자동 ☕ 휴식은 출근 근무(출근~퇴근) 구간에만 합산되며, 재택근무는 명시적으로 기록한 휴식만 집계됩니다.",
      "",
      "| 날짜 | 요일 | 형태 | 출근 | 퇴근 | 재실 | 🎯 집중 | 🍽️ 식사 | 🗣️ 토론 | ☕ 휴식 | 🍅 |",
      "| --- | :---: | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: |"
    );

    const workTypeLabel = {
      both: "🏢+🏡 병행",
      office: "🏢 출근",
      remote: "🏡 재택",
      none: "-",
    };

    for (const day of stats.daily) {
      const dc = day.categories;
      const modeStr = workTypeLabel[day.work_type] || "-";
      lines.push(
        `| ${day.date} | ${day.weekday} | ${modeStr} | ${day.clock_in || "-"} | ` +
          `${day.clock_out || "-"} | ${day.desk_sec ? formatDuration(day.desk_sec) : "-"} | ` +
          `${formatDuration(dc.focus || 0)} | ${formatDuration(dc.meal || 0)} | ` +
          `${formatDuration(dc.distraction || 0)} | ${formatDuration(dc.break || 0)} | ` +
          `${day.pomodoros} |`
      );
    }

    lines.push("", "## 💭 딴생각 메모", "");
    const memos = weekData.memos || [];
    if (memos.length === 0) {
      lines.push("- _(이번 주 수집된 딴생각 메모가 없습니다)_");
    } else {
      for (const memo of memos) {
        const mark = memo.done ? "x" : " ";
        const catInfo = cfg.CATEGORY_MAP[memo.category];
        const catTag = catInfo ? ` \`[${catInfo.emoji} ${catInfo.label}]\`` : "";
        lines.push(`- [${mark}] \`${memo.date || ""} ${memo.time || ""}\`${catTag} ${memo.text || ""}`);
      }
    }

    lines.push(
      "",
      "## 📋 상세 타임라인",
      "",
      "| 날짜 | 시간 | 근무 | 카테고리 | 소요 | 메모 | 🍅 |",
      "| --- | --- | :---: | --- | ---: | --- | :---: |"
    );

    const entries = [...(weekData.entries || [])].sort((a, b) =>
      (b.start || "").localeCompare(a.start || "")
    );
    if (entries.length === 0) {
      lines.push("| - | - | - | - | - | 기록된 활동이 없습니다 | - |");
    } else {
      for (const entry of entries) {
        const cat = cfg.CATEGORY_MAP[entry.category] || cfg.CATEGORY_MAP.other;
        const st = (entry.start || "").slice(11, 16);
        const en = (entry.end || "").slice(11, 16);
        const isRem = Boolean(stats.entry_remote_map[entry.id]);
        const modeTag = isRem ? "🏡 재택" : "🏢 출근";
        const noteEsc = (entry.note || "-").replace(/\|/g, "\\|");
        const pomo = entry.pomodoro ? "🍅" : "";
        lines.push(
          `| ${entry.date || ""} | ${st}~${en} | ${modeTag} | ${cat.emoji} ${cat.label} | ${formatDuration(entry.duration_sec || 0)} | ${noteEsc} | ${pomo} |`
        );
      }
    }

    lines.push("");
    return lines.join("\n");
  }

  function renderSvgDonut(totals, categories, centerLabel) {
    const total = Object.values(totals || {}).reduce((a, b) => a + Math.max(0, Number(b) || 0), 0);
    const r = 68;
    const cx = 95;
    const cy = 95;
    const c = 2 * Math.PI * r;
    let segs = "";
    if (total <= 0) {
      segs = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--svg-track)" stroke-width="22" />`;
    } else {
      let offset = 0;
      for (const cat of categories) {
        const val = Math.max(0, Number((totals || {})[cat.id] || 0));
        if (val <= 0) continue;
        const len = (val / total) * c;
        const pct = ((val / total) * 100).toFixed(1);
        segs += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${escHtml(cat.color)}" stroke-width="22" stroke-dasharray="${len.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})"><title>${escHtml(cat.label)}: ${formatDuration(val)} (${pct}%)</title></circle>`;
        offset += len;
      }
    }
    return (
      `<svg viewBox="0 0 190 190" class="donut-svg">` +
      segs +
      `<text x="${cx}" y="${cy - 6}" text-anchor="middle" class="donut-sub">${escHtml(centerLabel)}</text>` +
      `<text x="${cx}" y="${cy + 16}" text-anchor="middle" class="donut-total">${escHtml(formatDuration(total))}</text>` +
      `</svg>`
    );
  }

  function renderSvgDailyBars(daily, categories) {
    const maxSec = Math.max(3600, ...daily.map((d) => d.total_sec || 0));
    const W = 520;
    const H = 190;
    const top = 18;
    const bot = 152;
    const ch = bot - top;
    const bw = 38;
    const gap = 26;
    const sx = 58;

    let svg = "";
    for (const frac of [0.25, 0.5, 0.75, 1.0]) {
      const y = bot - ch * frac;
      svg += `<line x1="48" y1="${y.toFixed(1)}" x2="${W - 10}" y2="${y.toFixed(1)}" stroke="var(--svg-grid)" stroke-dasharray="3 3"/>`;
      svg += `<text x="44" y="${(y + 3).toFixed(1)}" text-anchor="end" class="axis-label">${escHtml(formatDuration(maxSec * frac))}</text>`;
    }
    svg += `<line x1="48" y1="${bot}" x2="${W - 10}" y2="${bot}" stroke="var(--border-strong)"/>`;

    daily.forEach((day, idx) => {
      const x = sx + idx * (bw + gap);
      let yCur = bot;
      for (const cat of categories) {
        const sec = Number((day.categories || {})[cat.id] || 0);
        if (sec <= 0) continue;
        const sh = (sec / maxSec) * ch;
        yCur -= sh;
        svg += `<rect x="${x}" y="${yCur.toFixed(1)}" width="${bw}" height="${Math.max(1.5, sh).toFixed(1)}" rx="2" fill="${escHtml(cat.color)}"><title>${escHtml(day.date)} (${escHtml(day.weekday)}) ${escHtml(cat.label)}: ${formatDuration(sec)}</title></rect>`;
      }
      if (day.total_sec > 0) {
        svg += `<text x="${x + bw / 2}" y="${Math.max(12, yCur - 4).toFixed(1)}" text-anchor="middle" class="bar-val">${escHtml(formatDuration(day.total_sec))}</text>`;
      }
      svg += `<text x="${x + bw / 2}" y="${bot + 16}" text-anchor="middle" class="axis-day">${escHtml(day.weekday)}</text>`;
      svg += `<text x="${x + bw / 2}" y="${bot + 29}" text-anchor="middle" class="axis-date">${escHtml((day.date || "").slice(5))}</text>`;
    });

    return `<svg viewBox="0 0 ${W} ${H}" class="bars-svg">${svg}</svg>`;
  }

  function renderSvgDailyTimeline(daily, entries, categories, options) {
    const opts = options || {};
    const entryRemoteMap = opts.entryRemoteMap || {};
    const workModeFilter = opts.workModeFilter || "all";
    const nowDt = opts.nowDate || new Date();
    const nowMs = nowDt.getTime();
    const todayStr = opts.todayStr || formatLocalDate(nowDt);
    const liveState = opts.liveState || null;

    const W = 720;
    const left = 68;
    const right = 18;
    const plotW = W - left - right;
    const top = 26;
    const rowH = 20;
    const rowStep = 30;
    const rows = daily || [];
    const bot = top + rows.length * rowStep + 2;
    const H = bot + 10;
    const dayMs = 24 * 3600 * 1000;

    const catById = Object.fromEntries((categories || []).map((c) => [c.id, c]));
    const fallbackCat = catById.other || (categories && categories[0]) || {
      id: "other",
      label: "기타",
      emoji: "📌",
      color: "#8b5cf6",
    };
    const breakCat = catById.break || { label: "휴식", emoji: "☕", color: "#10b981" };

    const parsedEntries = [];
    for (const entry of entries || []) {
      let sMs = parseLocalIsoMs(entry.start);
      let eMs = parseLocalIsoMs(entry.end);
      const dur = Math.max(0, Math.round(Number(entry.duration_sec) || 0));
      if (sMs !== null && eMs === null && dur > 0) eMs = sMs + dur * 1000;
      else if (eMs !== null && sMs === null && dur > 0) sMs = eMs - dur * 1000;
      if (sMs === null || eMs === null || eMs <= sMs) continue;

      const isRemote = Boolean(entryRemoteMap[entry.id]);
      if (workModeFilter === "office" && isRemote) continue;
      if (workModeFilter === "remote" && !isRemote) continue;

      parsedEntries.push({
        entry,
        sMs,
        eMs,
        dur: dur > 0 ? dur : Math.round((eMs - sMs) / 1000),
        isRemote,
        cat: catById[entry.category] || fallbackCat,
      });
    }

    let svg = "";
    for (let hr = 0; hr <= 24; hr += 1) {
      const x = left + (hr / 24) * plotW;
      svg += `<line x1="${x.toFixed(1)}" y1="${top - 4}" x2="${x.toFixed(1)}" y2="${top}" stroke="var(--border-strong)" stroke-width="1"/>`;
      if (hr % 3 === 0) {
        const isEdge = hr === 0 || hr === 24;
        svg += `<line x1="${x.toFixed(1)}" y1="${top - 4}" x2="${x.toFixed(1)}" y2="${bot - 4}" stroke="${isEdge ? "var(--border-strong)" : "var(--svg-grid)"}"${isEdge ? "" : ' stroke-dasharray="3 3"'}/>`;
        svg += `<text x="${x.toFixed(1)}" y="14" text-anchor="middle" class="axis-label">${hr}h</text>`;
      }
    }

    rows.forEach((day, idx) => {
      const rowY = top + 6 + idx * rowStep;
      const isToday = Boolean(todayStr && day.date === todayStr);
      const dayStartMs = parseLocalIsoMs(`${day.date}T00:00:00`);
      if (dayStartMs === null) return;
      const dayEndMs = dayStartMs + dayMs;
      const msToX = (ms) => left + Math.max(0, Math.min(1, (ms - dayStartMs) / dayMs)) * plotW;

      if (isToday) {
        svg += `<rect x="2" y="${rowY - 4}" width="${W - 4}" height="${rowH + 8}" rx="6" fill="var(--today-row)"/>`;
      }

      svg += `<text x="26" y="${rowY + 14}" text-anchor="end" class="axis-day${isToday ? " is-today" : ""}">${escHtml(day.weekday)}</text>`;
      svg += `<text x="${left - 8}" y="${rowY + 14}" text-anchor="end" class="axis-date">${escHtml((day.date || "").slice(5))}</text>`;
      svg += `<rect x="${left}" y="${rowY}" width="${plotW}" height="${rowH}" rx="5" fill="var(--surface)" stroke="var(--border)" stroke-width="0.9"/>`;

      if (workModeFilter !== "remote" && day.clock_in) {
        const dayRawEntries = (entries || []).filter((e) => e.date === day.date);
        const officeWin = dayWorkWindow(day.date, day.clock_in, day.clock_out, todayStr, nowMs, dayRawEntries);
        if (officeWin) {
          const cs = Math.max(officeWin[0], dayStartMs);
          const ce = Math.min(officeWin[1], dayEndMs);
          if (ce > cs) {
            const ox1 = msToX(cs);
            const ox2 = msToX(ce);
            const ow = Math.max(2, ox2 - ox1);
            const endText = day.clock_out || (isToday ? formatLocalHHMM(nowDt) : "기록끝");
            svg += `<rect x="${ox1.toFixed(1)}" y="${(rowY + 1).toFixed(1)}" width="${ow.toFixed(1)}" height="${rowH - 2}" rx="3" fill="${escHtml(breakCat.color)}" fill-opacity="0.32" stroke="${escHtml(breakCat.color)}" stroke-opacity="0.5" stroke-width="0.7"><title>${escHtml(day.date)} (${escHtml(day.weekday)}) 🏢 출근 재실 ${escHtml(day.clock_in)}~${escHtml(endText)} (미기록 구간 ☕ 자동 휴식)</title></rect>`;
          }
        }
      }

      for (const item of parsedEntries) {
        if (item.sMs >= dayEndMs || item.eMs <= dayStartMs) continue;
        const cs = Math.max(item.sMs, dayStartMs);
        const ce = Math.min(item.eMs, dayEndMs);
        const x2 = msToX(ce);
        let x1 = msToX(cs);
        const w = Math.max(2.5, x2 - x1);
        x1 = Math.min(x1, left + plotW - w);
        const stLabel = (item.entry.start || "").slice(11, 16) || formatLocalHHMM(new Date(item.sMs));
        const enLabel = (item.entry.end || "").slice(11, 16) || formatLocalHHMM(new Date(item.eMs));
        const modeTag = item.isRemote ? "🏡 재택" : "🏢 출근";
        const notePart = item.entry.note ? ` · ${item.entry.note}` : "";
        svg += `<rect x="${x1.toFixed(1)}" y="${(rowY + 1).toFixed(1)}" width="${w.toFixed(1)}" height="${rowH - 2}" rx="3" fill="${escHtml(item.cat.color)}"><title>${escHtml(day.date)} (${escHtml(day.weekday)}) ${escHtml(stLabel)}~${escHtml(enLabel)} · ${modeTag} ${escHtml(item.cat.emoji)} ${escHtml(item.cat.label)} (${formatDuration(item.dur)})${escHtml(notePart)}</title></rect>`;
      }

      if (isToday && liveState && liveState.active) {
        const liveIsRemote = typeof liveState.remote === "boolean" ? liveState.remote : Boolean(day.remote);
        const matchesMode =
          workModeFilter === "all" || (workModeFilter === "remote" ? liveIsRemote : !liveIsRemote);
        if (matchesMode) {
          let activeElapsed = Number(liveState.accumulated_sec || 0);
          if (!liveState.paused && liveState.started_at_ts) {
            activeElapsed += Math.max(0, nowMs / 1000 - Number(liveState.started_at_ts));
          }
          if (activeElapsed > 0) {
            const cs = Math.max(dayStartMs, nowMs - activeElapsed * 1000);
            const ce = Math.min(dayEndMs, nowMs);
            if (ce > cs) {
              const liveCat = catById[liveState.category] || fallbackCat;
              const x2 = msToX(ce);
              let x1 = msToX(cs);
              const w = Math.max(2.5, x2 - x1);
              x1 = Math.min(x1, left + plotW - w);
              const stLabel = formatLocalHHMM(new Date(cs));
              const enLabel = formatLocalHHMM(new Date(ce));
              const modeTag = liveIsRemote ? "🏡 재택" : "🏢 출근";
              const notePart = liveState.note ? ` · ${liveState.note}` : "";
              svg += `<rect x="${x1.toFixed(1)}" y="${(rowY + 1).toFixed(1)}" width="${w.toFixed(1)}" height="${rowH - 2}" rx="3" fill="${escHtml(liveCat.color)}" fill-opacity="0.85" stroke="var(--text)" stroke-width="0.9" stroke-dasharray="2 2"><title>${escHtml(day.date)} (${escHtml(day.weekday)}) ${escHtml(stLabel)}~${escHtml(enLabel)} · ${modeTag} ${escHtml(liveCat.emoji)} ${escHtml(liveCat.label)} 진행 중 (${formatDuration(activeElapsed)})${escHtml(notePart)}</title></rect>`;
            }
          }
        }
      }

      if (isToday && nowMs >= dayStartMs && nowMs <= dayEndMs) {
        const nx = msToX(nowMs);
        svg += `<line x1="${nx.toFixed(1)}" y1="${rowY - 2}" x2="${nx.toFixed(1)}" y2="${rowY + rowH + 2}" stroke="var(--accent)" stroke-width="1.8" stroke-linecap="round"><title>현재 시각 ${escHtml(formatLocalHHMM(nowDt))}</title></line>`;
      }
    });

    return `<svg viewBox="0 0 ${W} ${H}" class="timeline-svg" role="img" aria-label="일별 0~24시 시간대 활동 그래프">${svg}</svg>`;
  }

  global.TrackerStats = {
    escHtml,
    formatLocalDate,
    formatLocalHHMM,
    formatLocalIso,
    getWeekId,
    getWeekDates,
    normalizeHHMM,
    formatDuration,
    formatClock,
    computeStats,
    renderMarkdown,
    renderSvgDonut,
    renderSvgDailyBars,
    renderSvgDailyTimeline,
  };
})(window);
