import { useState, useEffect, useRef, useCallback } from "react";

// ─── Color Palette ───
const COLORS = [
  "#E74C3C", "#3498DB", "#2ECC71", "#F39C12", "#9B59B6",
  "#1ABC9C", "#E67E22", "#34495E", "#D35400", "#16A085",
  "#C0392B", "#2980B9", "#27AE60", "#F1C40F", "#8E44AD",
];

const ALGO_NAMES = {
  fcfs: "First-Come First-Served",
  sjf_np: "SJF (Non-Preemptive)",
  sjf_p: "SJF (Preemptive / SRTF)",
  priority_np: "Priority (Non-Preemptive)",
  priority_p: "Priority (Preemptive)",
  rr: "Round Robin",
  mlfq: "Multilevel Feedback Queue",
};

const ALGO_SHORT = {
  fcfs: "FCFS", sjf_np: "SJF", sjf_p: "SRTF",
  priority_np: "Pri(NP)", priority_p: "Pri(P)", rr: "RR", mlfq: "MLFQ",
};

// ════════════════════════════════════════════════════════════════
// ─── SCHEDULING ENGINE (Deliverable 1) ───
// ════════════════════════════════════════════════════════════════
function runScheduler(processes, algorithm, timeQuantum, mlfqQueues) {
  const procs = processes.map((p) => ({
    ...p, remaining: p.burst, completed: false, startTime: -1, endTime: -1, waitTime: 0,
  }));
  const gantt = [], snapshots = [], maxTime = 300;
  if (procs.length === 0) return { gantt: [], metrics: {}, snapshots: [] };
  switch (algorithm) {
    case "fcfs": return runFCFS(procs, gantt, snapshots);
    case "sjf_np": return runSJF_NP(procs, gantt, snapshots);
    case "sjf_p": return runSJF_P(procs, gantt, snapshots, maxTime);
    case "priority_np": return runPriority_NP(procs, gantt, snapshots);
    case "priority_p": return runPriority_P(procs, gantt, snapshots, maxTime);
    case "rr": return runRR(procs, gantt, snapshots, timeQuantum, maxTime);
    case "mlfq": return runMLFQ(procs, gantt, snapshots, mlfqQueues, maxTime);
    default: return { gantt: [], metrics: {}, snapshots: [] };
  }
}

function calcMetrics(procs, gantt) {
  const completed = procs.filter((p) => p.completed);
  if (completed.length === 0) return {};
  const totalWait = completed.reduce((s, p) => s + p.waitTime, 0);
  const totalTurnaround = completed.reduce((s, p) => s + (p.endTime - p.arrival), 0);
  const lastEnd = Math.max(...completed.map((p) => p.endTime));
  const firstArrival = Math.min(...procs.map((p) => p.arrival));
  const cpuBusy = gantt.filter((g) => g.pid !== "idle").reduce((s, g) => s + (g.end - g.start), 0);
  return {
    avgWait: (totalWait / completed.length).toFixed(2),
    avgTurnaround: (totalTurnaround / completed.length).toFixed(2),
    cpuUtil: ((cpuBusy / (lastEnd - firstArrival)) * 100).toFixed(1),
    throughput: (completed.length / lastEnd).toFixed(3),
    completionOrder: completed.sort((a, b) => a.endTime - b.endTime).map((p) => p.name),
  };
}

function snap(time, procs, running) {
  return {
    time,
    ready: procs.filter((p) => p.arrival <= time && !p.completed && p.remaining > 0 && p.id !== running).map((p) => p.name),
    running: running ? procs.find((p) => p.id === running)?.name || null : null,
    completed: procs.filter((p) => p.completed).map((p) => p.name),
    waiting: procs.filter((p) => p.arrival > time).map((p) => p.name),
  };
}

function runFCFS(procs, gantt, snapshots) {
  const sorted = [...procs].sort((a, b) => a.arrival - b.arrival || a.id - b.id);
  let time = 0;
  for (const p of sorted) {
    if (time < p.arrival) { gantt.push({ pid: "idle", start: time, end: p.arrival }); time = p.arrival; }
    snapshots.push(snap(time, procs, p.id));
    p.startTime = time; p.waitTime = time - p.arrival;
    gantt.push({ pid: p.id, name: p.name, start: time, end: time + p.burst, color: p.color });
    time += p.burst; p.remaining = 0; p.endTime = time; p.completed = true;
    snapshots.push(snap(time, procs, null));
  }
  return { gantt, metrics: calcMetrics(procs, gantt), snapshots };
}

function runSJF_NP(procs, gantt, snapshots) {
  let time = 0, done = 0;
  while (done < procs.length) {
    const avail = procs.filter((p) => p.arrival <= time && !p.completed);
    if (avail.length === 0) { const next = procs.filter((p) => !p.completed).sort((a, b) => a.arrival - b.arrival)[0]; gantt.push({ pid: "idle", start: time, end: next.arrival }); time = next.arrival; continue; }
    const p = avail.sort((a, b) => a.burst - b.burst || a.arrival - b.arrival)[0];
    snapshots.push(snap(time, procs, p.id));
    p.startTime = p.startTime === -1 ? time : p.startTime; p.waitTime = time - p.arrival;
    gantt.push({ pid: p.id, name: p.name, start: time, end: time + p.burst, color: p.color });
    time += p.burst; p.remaining = 0; p.endTime = time; p.completed = true; done++;
    snapshots.push(snap(time, procs, null));
  }
  return { gantt, metrics: calcMetrics(procs, gantt), snapshots };
}

function runSJF_P(procs, gantt, snapshots, maxTime) {
  let time = 0, done = 0, prev = null;
  while (done < procs.length && time < maxTime) {
    const avail = procs.filter((p) => p.arrival <= time && !p.completed);
    if (avail.length === 0) { const next = procs.filter((p) => !p.completed).sort((a, b) => a.arrival - b.arrival)[0]; if (!next) break; if (prev) gantt.push(prev); prev = null; gantt.push({ pid: "idle", start: time, end: next.arrival }); time = next.arrival; continue; }
    const p = avail.sort((a, b) => a.remaining - b.remaining || a.arrival - b.arrival)[0];
    if (p.startTime === -1) p.startTime = time;
    if (prev && prev.pid === p.id) { prev.end = time + 1; } else { if (prev) gantt.push(prev); prev = { pid: p.id, name: p.name, start: time, end: time + 1, color: p.color }; }
    if (time % 2 === 0) snapshots.push(snap(time, procs, p.id));
    p.remaining--; time++;
    if (p.remaining === 0) { p.completed = true; p.endTime = time; p.waitTime = p.endTime - p.arrival - p.burst; done++; }
  }
  if (prev) gantt.push(prev);
  return { gantt, metrics: calcMetrics(procs, gantt), snapshots };
}

function runPriority_NP(procs, gantt, snapshots) {
  let time = 0, done = 0;
  while (done < procs.length) {
    const avail = procs.filter((p) => p.arrival <= time && !p.completed);
    if (avail.length === 0) { const next = procs.filter((p) => !p.completed).sort((a, b) => a.arrival - b.arrival)[0]; gantt.push({ pid: "idle", start: time, end: next.arrival }); time = next.arrival; continue; }
    const p = avail.sort((a, b) => a.priority - b.priority || a.arrival - b.arrival)[0];
    snapshots.push(snap(time, procs, p.id));
    p.startTime = p.startTime === -1 ? time : p.startTime; p.waitTime = time - p.arrival;
    gantt.push({ pid: p.id, name: p.name, start: time, end: time + p.burst, color: p.color });
    time += p.burst; p.remaining = 0; p.endTime = time; p.completed = true; done++;
    snapshots.push(snap(time, procs, null));
  }
  return { gantt, metrics: calcMetrics(procs, gantt), snapshots };
}

function runPriority_P(procs, gantt, snapshots, maxTime) {
  let time = 0, done = 0, prev = null;
  while (done < procs.length && time < maxTime) {
    const avail = procs.filter((p) => p.arrival <= time && !p.completed);
    if (avail.length === 0) { const next = procs.filter((p) => !p.completed).sort((a, b) => a.arrival - b.arrival)[0]; if (!next) break; if (prev) gantt.push(prev); prev = null; gantt.push({ pid: "idle", start: time, end: next.arrival }); time = next.arrival; continue; }
    const p = avail.sort((a, b) => a.priority - b.priority || a.arrival - b.arrival)[0];
    if (p.startTime === -1) p.startTime = time;
    if (prev && prev.pid === p.id) { prev.end = time + 1; } else { if (prev) gantt.push(prev); prev = { pid: p.id, name: p.name, start: time, end: time + 1, color: p.color }; }
    if (time % 2 === 0) snapshots.push(snap(time, procs, p.id));
    p.remaining--; time++;
    if (p.remaining === 0) { p.completed = true; p.endTime = time; p.waitTime = p.endTime - p.arrival - p.burst; done++; }
  }
  if (prev) gantt.push(prev);
  return { gantt, metrics: calcMetrics(procs, gantt), snapshots };
}

function runRR(procs, gantt, snapshots, quantum, maxTime) {
  let time = 0, done = 0;
  const queue = [], arrived = new Set();
  const sorted = [...procs].sort((a, b) => a.arrival - b.arrival);
  for (const p of sorted) { if (p.arrival <= time && !arrived.has(p.id)) { queue.push(p); arrived.add(p.id); } }
  while (done < procs.length && time < maxTime) {
    if (queue.length === 0) { const next = sorted.find((p) => !p.completed && !arrived.has(p.id)); if (!next) break; gantt.push({ pid: "idle", start: time, end: next.arrival }); time = next.arrival; for (const p of sorted) { if (p.arrival <= time && !arrived.has(p.id)) { queue.push(p); arrived.add(p.id); } } continue; }
    const p = queue.shift();
    if (p.startTime === -1) p.startTime = time;
    snapshots.push(snap(time, procs, p.id));
    const execTime = Math.min(quantum, p.remaining);
    gantt.push({ pid: p.id, name: p.name, start: time, end: time + execTime, color: p.color });
    p.remaining -= execTime; time += execTime;
    for (const pp of sorted) { if (pp.arrival <= time && !arrived.has(pp.id)) { queue.push(pp); arrived.add(pp.id); } }
    if (p.remaining === 0) { p.completed = true; p.endTime = time; p.waitTime = p.endTime - p.arrival - p.burst; done++; } else { queue.push(p); }
    snapshots.push(snap(time, procs, null));
  }
  return { gantt, metrics: calcMetrics(procs, gantt), snapshots };
}

function runMLFQ(procs, gantt, snapshots, queueConfigs, maxTime) {
  const levels = queueConfigs || [{ quantum: 4, name: "Q0 (RR q=4)" }, { quantum: 8, name: "Q1 (RR q=8)" }, { quantum: Infinity, name: "Q2 (FCFS)" }];
  const queues = levels.map(() => []);
  let time = 0, done = 0;
  const sorted = [...procs].sort((a, b) => a.arrival - b.arrival);
  const arrived = new Set(), procLevel = {};
  const enq = (t) => { for (const p of sorted) { if (p.arrival <= t && !arrived.has(p.id)) { queues[0].push(p); arrived.add(p.id); procLevel[p.id] = 0; } } };
  enq(time);
  while (done < procs.length && time < maxTime) {
    let qi = queues.findIndex((q) => q.length > 0);
    if (qi === -1) { const next = sorted.find((p) => !p.completed && !arrived.has(p.id)); if (!next) break; gantt.push({ pid: "idle", start: time, end: next.arrival }); time = next.arrival; enq(time); continue; }
    const p = queues[qi].shift();
    if (p.startTime === -1) p.startTime = time;
    snapshots.push(snap(time, procs, p.id));
    const quantum = levels[qi].quantum;
    const execTime = Math.min(quantum, p.remaining);
    gantt.push({ pid: p.id, name: p.name, start: time, end: time + execTime, color: p.color });
    p.remaining -= execTime; time += execTime; enq(time);
    if (p.remaining === 0) { p.completed = true; p.endTime = time; p.waitTime = p.endTime - p.arrival - p.burst; done++; }
    else { const nl = Math.min(qi + 1, levels.length - 1); queues[nl].push(p); procLevel[p.id] = nl; }
    snapshots.push(snap(time, procs, null));
  }
  return { gantt, metrics: calcMetrics(procs, gantt), snapshots };
}

function getAdaptiveFeedback(processes, metrics, algorithm) {
  const suggestions = [];
  if (!metrics || !metrics.avgWait) return suggestions;
  const avgBurst = processes.reduce((s, p) => s + p.burst, 0) / processes.length;
  const hasMixed = processes.some((p) => p.burst < avgBurst * 0.5) && processes.some((p) => p.burst > avgBurst * 1.5);
  const hasVarPri = new Set(processes.map((p) => p.priority)).size > 2;
  if (algorithm === "fcfs" && hasMixed) suggestions.push({ algo: "sjf_np", reason: "Varied burst times detected. SJF would reduce average waiting time." });
  if (algorithm === "fcfs" && hasVarPri) suggestions.push({ algo: "priority_np", reason: "Different priorities detected. Priority Scheduling would prioritize important tasks." });
  if ((algorithm === "sjf_np" || algorithm === "sjf_p") && hasVarPri) suggestions.push({ algo: "mlfq", reason: "Mixed priorities and bursts. MLFQ provides better fairness." });
  if (algorithm === "rr" && parseFloat(metrics.avgWait) > avgBurst * 2) suggestions.push({ algo: "sjf_p", reason: "High wait time. Preemptive SJF would optimize completion." });
  if (algorithm !== "mlfq" && hasMixed && hasVarPri) suggestions.push({ algo: "mlfq", reason: "Mixed workload detected. MLFQ adapts dynamically." });
  return suggestions.slice(0, 3);
}


// ════════════════════════════════════════════════════════════════
// ─── MEMORY MANAGEMENT ENGINE (Deliverable 2) ───
// ════════════════════════════════════════════════════════════════

const MEM_ALGO_NAMES = { first_fit: "First Fit", best_fit: "Best Fit", worst_fit: "Worst Fit" };

function runFixedPartition(partitions, processesMemory, allocAlgo) {
  const parts = partitions.map((p, i) => ({ id: i, size: p.size, process: null, internal_frag: 0 }));
  const log = [], states = [];
  for (const proc of processesMemory) {
    let candidates = parts.filter((p) => p.process === null && p.size >= proc.memSize);
    let chosen = null;
    if (candidates.length > 0) {
      if (allocAlgo === "first_fit") chosen = candidates[0];
      else if (allocAlgo === "best_fit") chosen = candidates.sort((a, b) => a.size - b.size)[0];
      else chosen = candidates.sort((a, b) => b.size - a.size)[0];
    }
    if (chosen) { chosen.process = proc.name; chosen.internal_frag = chosen.size - proc.memSize; log.push({ type: "alloc", process: proc.name, partition: chosen.id, size: proc.memSize, partSize: chosen.size, frag: chosen.internal_frag }); }
    else log.push({ type: "denied", process: proc.name, size: proc.memSize, reason: "No suitable partition" });
    states.push(parts.map((p) => ({ ...p })));
  }
  const totalMem = parts.reduce((s, p) => s + p.size, 0);
  const usedMem = parts.filter((p) => p.process).reduce((s, p) => s + (p.size - p.internal_frag), 0);
  const intFrag = parts.filter((p) => p.process).reduce((s, p) => s + p.internal_frag, 0);
  return { finalState: parts, log, states, metrics: { totalMemory: totalMem, usedMemory: usedMem, freeMemory: parts.filter((p) => !p.process).reduce((s, p) => s + p.size, 0), internalFrag: intFrag, utilization: ((usedMem / totalMem) * 100).toFixed(1) } };
}

function runVariablePartition(totalMemory, processesMemory, allocAlgo) {
  let freeList = [{ start: 0, size: totalMemory }];
  const allocated = [], log = [], states = [];
  for (const proc of processesMemory) {
    let candidates = freeList.filter((b) => b.size >= proc.memSize);
    let chosen = null, chosenIdx = -1;
    if (candidates.length > 0) {
      if (allocAlgo === "first_fit") chosen = candidates[0];
      else if (allocAlgo === "best_fit") chosen = candidates.sort((a, b) => a.size - b.size)[0];
      else chosen = candidates.sort((a, b) => b.size - a.size)[0];
      chosenIdx = freeList.indexOf(chosen);
    }
    if (chosen) {
      allocated.push({ process: proc.name, start: chosen.start, size: proc.memSize, color: proc.color });
      log.push({ type: "alloc", process: proc.name, start: chosen.start, size: proc.memSize });
      if (chosen.size === proc.memSize) freeList.splice(chosenIdx, 1);
      else freeList[chosenIdx] = { start: chosen.start + proc.memSize, size: chosen.size - proc.memSize };
    } else log.push({ type: "denied", process: proc.name, size: proc.memSize, reason: "Insufficient contiguous memory" });
    states.push({ freeList: freeList.map((b) => ({ ...b })), allocated: allocated.map((a) => ({ ...a })) });
  }
  const usedMem = allocated.reduce((s, a) => s + a.size, 0);
  return { finalFreeList: freeList, finalAllocated: allocated, log, states, metrics: { totalMemory, usedMemory: usedMem, freeMemory: totalMemory - usedMem, externalFrag: freeList.length > 1 ? freeList.reduce((s, b) => s + b.size, 0) : 0, largestFreeBlock: freeList.length > 0 ? Math.max(...freeList.map((b) => b.size)) : 0, fragments: freeList.length, utilization: ((usedMem / totalMemory) * 100).toFixed(1) } };
}

function runPaging(totalMemory, pageSize, processesMemory) {
  const totalFrames = Math.floor(totalMemory / pageSize);
  const frames = Array(totalFrames).fill(null);
  const pageTables = {}, log = [], states = [];
  for (const proc of processesMemory) {
    const pagesNeeded = Math.ceil(proc.memSize / pageSize);
    const freeFrames = [];
    for (let i = 0; i < frames.length; i++) { if (frames[i] === null) freeFrames.push(i); if (freeFrames.length === pagesNeeded) break; }
    if (freeFrames.length === pagesNeeded) {
      pageTables[proc.name] = { pages: [], color: proc.color };
      for (let j = 0; j < pagesNeeded; j++) { frames[freeFrames[j]] = { process: proc.name, page: j }; pageTables[proc.name].pages.push({ page: j, frame: freeFrames[j] }); }
      log.push({ type: "alloc", process: proc.name, pages: pagesNeeded, frames: freeFrames, internalFrag: (pagesNeeded * pageSize) - proc.memSize });
    } else log.push({ type: "denied", process: proc.name, pagesNeeded, freeFrames: freeFrames.length, reason: "Not enough frames" });
    states.push({ frames: [...frames.map((f) => f ? { ...f } : null)], pageTables: JSON.parse(JSON.stringify(pageTables)) });
  }
  const usedFrames = frames.filter((f) => f !== null).length;
  const totalInternalFrag = Object.keys(pageTables).reduce((s, name) => { const proc = processesMemory.find((p) => p.name === name); const pages = pageTables[name].pages.length; return s + (pages * pageSize - (proc ? proc.memSize : 0)); }, 0);
  return { frames, pageTables, log, states, metrics: { totalMemory, pageSize, totalFrames, usedFrames, freeFrames: totalFrames - usedFrames, internalFrag: totalInternalFrag, utilization: ((usedFrames / totalFrames) * 100).toFixed(1) } };
}


// ════════════════════════════════════════════════════════════════
// ─── RESOURCE-CONSTRAINED SCHEDULING (Deliverable 2) ───
// ════════════════════════════════════════════════════════════════

function runConstrainedScheduling(processes, algorithm, timeQuantum, cpuLimit, memoryLimit) {
  const fitting = processes.filter((p) => p.memSize <= memoryLimit);
  const rejected = processes.filter((p) => p.memSize > memoryLimit);
  const throttle = Math.max(1, 1 / cpuLimit);
  const throttled = fitting.map((p) => ({ ...p, burst: Math.ceil(p.burst * throttle), originalBurst: p.burst }));
  const result = runScheduler(throttled, algorithm, timeQuantum);
  const memUsage = [];
  for (const g of result.gantt) {
    const proc = g.pid !== "idle" ? fitting.find((p) => p.id === g.pid) : null;
    memUsage.push({ time: g.start, memory: proc ? proc.memSize : 0, end: g.end });
  }
  return { ...result, rejected, throttleFactor: throttle, memUsage, constrainedMetrics: { ...result.metrics, memoryLimit, cpuLimit, rejectedCount: rejected.length, acceptedCount: fitting.length } };
}


// ════════════════════════════════════════════════════════════════
// ─── DELIVERABLE 3: CONCURRENCY SIMULATION ENGINE ───
// ════════════════════════════════════════════════════════════════

function simulateConcurrency(processes, mode, algorithm, timeQuantum) {
  // mode: "threading" | "multiprocessing"
  const CONTEXT_SWITCH_THREAD = 0.5;  // ms equivalent
  const CONTEXT_SWITCH_PROCESS = 2.0; // ms equivalent (fork overhead)
  const FORK_OVERHEAD = 1.5;          // per-process creation overhead

  const procs = processes.map((p) => ({
    ...p,
    burst: mode === "multiprocessing" ? p.burst + FORK_OVERHEAD : p.burst,
    originalBurst: p.burst,
  }));

  const result = runScheduler(procs, algorithm, timeQuantum);

  // Count context switches from gantt
  let contextSwitches = 0;
  for (let i = 1; i < result.gantt.length; i++) {
    if (result.gantt[i].pid !== result.gantt[i - 1].pid) contextSwitches++;
  }

  const csOverhead = mode === "threading"
    ? contextSwitches * CONTEXT_SWITCH_THREAD
    : contextSwitches * CONTEXT_SWITCH_PROCESS;

  const totalExecTime = result.gantt.length > 0
    ? result.gantt[result.gantt.length - 1].end - result.gantt[0].start
    : 0;

  return {
    ...result,
    concurrency: {
      mode,
      contextSwitches,
      switchCost: mode === "threading" ? CONTEXT_SWITCH_THREAD : CONTEXT_SWITCH_PROCESS,
      totalOverhead: csOverhead.toFixed(2),
      effectiveExecTime: (totalExecTime + csOverhead).toFixed(2),
      totalExecTime,
      resourceSharing: mode === "threading" ? "Shared memory space" : "Independent address spaces (copy-on-write via fork)",
      isolation: mode === "threading" ? "No isolation (shared heap)" : "Full isolation (separate address spaces)",
      creationCost: mode === "threading" ? "Low (shared resources)" : `High (+${FORK_OVERHEAD} per process for fork())`,
    },
  };
}


// ════════════════════════════════════════════════════════════════
// ─── DELIVERABLE 3: IPC SIMULATION ENGINE ───
// ════════════════════════════════════════════════════════════════

function simulateIPC(processes, method, algorithm, timeQuantum) {
  // method: "pipe" | "shared_memory" | "message_queue"
  const result = runScheduler(processes, algorithm, timeQuantum);

  const IPC_LATENCY = { pipe: 0.8, shared_memory: 0.2, message_queue: 1.2 };
  const IPC_THROUGHPUT = { pipe: "Medium (stream-based)", shared_memory: "High (direct memory access)", message_queue: "Low (kernel-managed queue)" };
  const IPC_COMPLEXITY = { pipe: "Low", shared_memory: "High (needs synchronization)", message_queue: "Medium" };

  const messages = [];
  // Simulate scheduler→worker IPC messages
  for (const g of result.gantt) {
    if (g.pid !== "idle") {
      messages.push({
        from: "Scheduler", to: `Worker-${g.name}`, type: "DISPATCH",
        data: `{pid: ${g.pid}, burst: ${g.end - g.start}}`,
        time: g.start, latency: IPC_LATENCY[method],
      });
      messages.push({
        from: `Worker-${g.name}`, to: "Scheduler", type: "COMPLETE",
        data: `{pid: ${g.pid}, status: done}`,
        time: g.end, latency: IPC_LATENCY[method],
      });
    }
  }
  // Stats sharing messages
  if (result.metrics.avgWait) {
    messages.push({
      from: "Scheduler", to: "StatsCollector", type: "METRICS",
      data: `{avgWait: ${result.metrics.avgWait}, cpuUtil: ${result.metrics.cpuUtil}%}`,
      time: result.gantt[result.gantt.length - 1]?.end || 0, latency: IPC_LATENCY[method],
    });
    messages.push({
      from: "StatsCollector", to: "Visualizer", type: "UPDATE",
      data: `{ganttLen: ${result.gantt.length}, procs: ${processes.length}}`,
      time: (result.gantt[result.gantt.length - 1]?.end || 0) + 0.1, latency: IPC_LATENCY[method],
    });
  }

  const totalLatency = messages.length * IPC_LATENCY[method];

  return {
    ...result,
    ipc: {
      method,
      messages,
      totalMessages: messages.length,
      latencyPerMsg: IPC_LATENCY[method],
      totalLatency: totalLatency.toFixed(2),
      throughputClass: IPC_THROUGHPUT[method],
      complexity: IPC_COMPLEXITY[method],
      description: method === "pipe"
        ? "Unidirectional byte stream between scheduler and worker processes. Data flows sequentially through a kernel buffer. Suitable for parent-child communication after fork()."
        : method === "shared_memory"
        ? "Scheduler and workers access a shared memory region for scheduling data. Fastest IPC but requires mutex/semaphore synchronization to prevent race conditions."
        : "Kernel-managed message queue where scheduler posts dispatch messages and workers post completion messages. Messages are typed and preserved in order.",
    },
  };
}


// ════════════════════════════════════════════════════════════════
// ─── DELIVERABLE 3: WORKLOAD GENERATOR ───
// ════════════════════════════════════════════════════════════════

function generateWorkload(type, count) {
  const procs = [];
  for (let i = 0; i < count; i++) {
    const id = i + 1;
    let burst, memSize, priority;
    if (type === "cpu_bound") {
      burst = 8 + Math.floor(Math.random() * 15); // 8-22
      memSize = 32 + Math.floor(Math.random() * 64); // 32-96 (low mem)
      priority = 1 + Math.floor(Math.random() * 3);
    } else if (type === "io_bound") {
      burst = 1 + Math.floor(Math.random() * 4); // 1-4 (short bursts)
      memSize = 64 + Math.floor(Math.random() * 192); // 64-256 (higher mem for buffers)
      priority = 1 + Math.floor(Math.random() * 5);
    } else {
      // mixed
      const isCpu = Math.random() > 0.5;
      burst = isCpu ? 8 + Math.floor(Math.random() * 12) : 1 + Math.floor(Math.random() * 5);
      memSize = 32 + Math.floor(Math.random() * 224);
      priority = 1 + Math.floor(Math.random() * 5);
    }
    procs.push({
      id, name: `P${id}`, arrival: Math.floor(Math.random() * (count * 2)),
      burst, priority, memSize, color: COLORS[(id - 1) % COLORS.length],
    });
  }
  return procs.sort((a, b) => a.arrival - b.arrival);
}


// ════════════════════════════════════════════════════════════════
// ─── DELIVERABLE 3: PERFORMANCE EXPERIMENT ENGINE ───
// ════════════════════════════════════════════════════════════════

function runFullExperiment(processes, timeQuantum) {
  const algos = ["fcfs", "sjf_np", "sjf_p", "priority_np", "rr", "mlfq"];
  const algoResults = {};
  for (const a of algos) {
    const r = runScheduler(processes, a, timeQuantum);
    algoResults[a] = r.metrics;
  }

  // Threads vs Processes comparison
  const threadResult = simulateConcurrency(processes, "threading", "rr", timeQuantum);
  const processResult = simulateConcurrency(processes, "multiprocessing", "rr", timeQuantum);

  // Resource constraint comparison
  const unconstrained = runScheduler(processes, "rr", timeQuantum);
  const cpuLimited = runConstrainedScheduling(processes, "rr", timeQuantum, 0.5, 9999);
  const memLimited = runConstrainedScheduling(processes, "rr", timeQuantum, 1.0, 128);

  return {
    algoComparison: algoResults,
    concurrencyComparison: {
      threading: threadResult.concurrency,
      multiprocessing: processResult.concurrency,
      threadMetrics: threadResult.metrics,
      processMetrics: processResult.metrics,
    },
    resourceComparison: {
      unconstrained: unconstrained.metrics,
      cpuLimited: cpuLimited.constrainedMetrics,
      memLimited: memLimited.constrainedMetrics,
      memRejected: memLimited.rejected.length,
    },
  };
}


// ════════════════════════════════════════════════════════════════
// ─── SIMPLE BAR CHART COMPONENT ───
// ════════════════════════════════════════════════════════════════

function BarChart({ data, title, valueKey, labelKey, color, unit, height }) {
  const maxVal = Math.max(...data.map((d) => parseFloat(d[valueKey]) || 0), 0.001);
  return (
    <div style={{ marginBottom: "16px" }}>
      <div style={{ fontSize: "11px", color: "#5eead4", fontWeight: 600, marginBottom: "8px", textTransform: "uppercase", letterSpacing: "1px" }}>{title}</div>
      <div style={{ display: "flex", alignItems: "flex-end", gap: "4px", height: height || "120px", borderBottom: "1px solid #1e3a5f", paddingBottom: "4px" }}>
        {data.map((d, i) => {
          const val = parseFloat(d[valueKey]) || 0;
          const hPct = maxVal > 0 ? (val / maxVal) * 100 : 0;
          return (
            <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", height: "100%", justifyContent: "flex-end" }}>
              <div style={{ fontSize: "9px", color: "#c5cdd8", marginBottom: "2px", fontWeight: 600 }}>{val}{unit || ""}</div>
              <div style={{ width: "100%", maxWidth: "48px", height: `${hPct}%`, minHeight: "2px", background: color || COLORS[i % COLORS.length], borderRadius: "3px 3px 0 0", transition: "height 0.3s" }} />
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: "4px", marginTop: "4px" }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, textAlign: "center", fontSize: "8px", color: "#4a6a8a", fontWeight: 600 }}>{d[labelKey]}</div>
        ))}
      </div>
    </div>
  );
}


// ════════════════════════════════════════════════════════════════
// ─── MAIN COMPONENT ───
// ════════════════════════════════════════════════════════════════

export default function CPUSchedulingSimulator() {
  const [activeTab, setActiveTab] = useState("scheduler");

  // ─── Scheduler State (D1) ───
  const [processes, setProcesses] = useState([
    { id: 1, name: "P1", arrival: 0, burst: 6, priority: 3, memSize: 120, color: COLORS[0] },
    { id: 2, name: "P2", arrival: 1, burst: 4, priority: 1, memSize: 80, color: COLORS[1] },
    { id: 3, name: "P3", arrival: 2, burst: 8, priority: 4, memSize: 200, color: COLORS[2] },
    { id: 4, name: "P4", arrival: 3, burst: 3, priority: 2, memSize: 60, color: COLORS[3] },
    { id: 5, name: "P5", arrival: 5, burst: 5, priority: 5, memSize: 150, color: COLORS[4] },
  ]);
  const [algorithm, setAlgorithm] = useState("fcfs");
  const [timeQuantum, setTimeQuantum] = useState(3);
  const [results, setResults] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [animStep, setAnimStep] = useState(0);
  const [animComplete, setAnimComplete] = useState(false);
  const [newProc, setNewProc] = useState({ name: "", arrival: 0, burst: 1, priority: 1, memSize: 64 });
  const [nextId, setNextId] = useState(6);
  const [showLearning, setShowLearning] = useState(false);
  const [comparisonResults, setComparisonResults] = useState(null);
  const intervalRef = useRef(null);
  const ganttRef = useRef(null);

  // ─── Memory Management State (D2) ───
  const [memMode, setMemMode] = useState("fixed");
  const [memAllocAlgo, setMemAllocAlgo] = useState("first_fit");
  const [memResults, setMemResults] = useState(null);
  const [totalMemory, setTotalMemory] = useState(1024);
  const [pageSize, setPageSize] = useState(64);
  const [fixedPartitions, setFixedPartitions] = useState([{ size: 128 }, { size: 256 }, { size: 192 }, { size: 128 }, { size: 320 }]);
  const [newPartSize, setNewPartSize] = useState(128);

  // ─── Resource Constraints State (D2) ───
  const [cpuLimit, setCpuLimit] = useState(1.0);
  const [memoryLimit, setMemoryLimit] = useState(256);
  const [constrainedResults, setConstrainedResults] = useState(null);

  // ─── Concurrency & IPC State (D3) ───
  const [concurrencyMode, setConcurrencyMode] = useState("threading");
  const [concurrencyResults, setConcurrencyResults] = useState(null);
  const [ipcMethod, setIpcMethod] = useState("pipe");
  const [ipcResults, setIpcResults] = useState(null);

  // ─── Performance Analysis State (D3) ───
  const [workloadType, setWorkloadType] = useState("mixed");
  const [workloadSize, setWorkloadSize] = useState(8);
  const [experimentResults, setExperimentResults] = useState(null);
  const [workloadProcesses, setWorkloadProcesses] = useState(null);

  // ─── Scheduler Callbacks ───
  const runSimulation = useCallback(() => {
    if (processes.length === 0) return;
    const res = runScheduler(processes, algorithm, timeQuantum);
    setResults(res); setAnimStep(0); setAnimComplete(false); setIsRunning(true); setIsPaused(false);
  }, [processes, algorithm, timeQuantum]);

  useEffect(() => {
    if (isRunning && !isPaused && results && !animComplete) {
      intervalRef.current = setInterval(() => {
        setAnimStep((prev) => { if (prev >= results.gantt.length - 1) { setAnimComplete(true); setIsRunning(false); clearInterval(intervalRef.current); return prev; } return prev + 1; });
      }, 600);
    }
    return () => clearInterval(intervalRef.current);
  }, [isRunning, isPaused, results, animComplete]);

  useEffect(() => { if (ganttRef.current && results) ganttRef.current.scrollLeft = ganttRef.current.scrollWidth; }, [animStep]);

  const pause = () => { setIsPaused(true); clearInterval(intervalRef.current); };
  const resume = () => setIsPaused(false);
  const reset = () => { clearInterval(intervalRef.current); setResults(null); setIsRunning(false); setIsPaused(false); setAnimStep(0); setAnimComplete(false); setComparisonResults(null); };
  const addProcess = () => { if (!newProc.name.trim()) return; setProcesses((prev) => [...prev, { ...newProc, id: nextId, burst: Math.max(1, newProc.burst), color: COLORS[(nextId - 1) % COLORS.length] }]); setNextId((n) => n + 1); setNewProc({ name: "", arrival: 0, burst: 1, priority: 1, memSize: 64 }); };
  const removeProcess = (id) => setProcesses((prev) => prev.filter((p) => p.id !== id));
  const updateProcess = (id, field, value) => { setProcesses((prev) => prev.map((p) => (p.id === id ? { ...p, [field]: field === "name" ? value : Math.max(0, parseInt(value) || 0) } : p))); };
  const switchAlgorithm = (newAlgo) => { setAlgorithm(newAlgo); if (results) { const res = runScheduler(processes, newAlgo, timeQuantum); setResults(res); setAnimStep(res.gantt.length - 1); setAnimComplete(true); setIsRunning(false); setIsPaused(false); } };
  const runComparison = () => { const algos = ["fcfs", "sjf_np", "sjf_p", "priority_np", "rr", "mlfq"]; const cmp = {}; for (const a of algos) { cmp[a] = runScheduler(processes, a, timeQuantum).metrics; } setComparisonResults(cmp); };

  // ─── Memory Callbacks (D2) ───
  const runMemorySimulation = () => {
    const pm = processes.map((p) => ({ name: p.name, memSize: p.memSize, color: p.color }));
    if (memMode === "fixed") setMemResults(runFixedPartition(fixedPartitions, pm, memAllocAlgo));
    else if (memMode === "variable") setMemResults(runVariablePartition(totalMemory, pm, memAllocAlgo));
    else setMemResults(runPaging(totalMemory, pageSize, pm));
  };

  // ─── Concurrency & IPC Callbacks (D3) ───
  const runConcurrencySim = () => {
    const res = simulateConcurrency(processes, concurrencyMode, algorithm, timeQuantum);
    setConcurrencyResults(res);
  };

  const runBothConcurrency = () => {
    const t = simulateConcurrency(processes, "threading", algorithm, timeQuantum);
    const p = simulateConcurrency(processes, "multiprocessing", algorithm, timeQuantum);
    setConcurrencyResults({ threading: t, multiprocessing: p, comparison: true });
  };

  const runIpcSim = () => {
    const res = simulateIPC(processes, ipcMethod, algorithm, timeQuantum);
    setIpcResults(res);
  };

  const runAllIpc = () => {
    const pipe = simulateIPC(processes, "pipe", algorithm, timeQuantum);
    const shm = simulateIPC(processes, "shared_memory", algorithm, timeQuantum);
    const mq = simulateIPC(processes, "message_queue", algorithm, timeQuantum);
    setIpcResults({ pipe, shared_memory: shm, message_queue: mq, comparison: true });
  };

  // ─── Performance Experiment Callbacks (D3) ───
  const runExperiment = () => {
    const wp = generateWorkload(workloadType, workloadSize);
    setWorkloadProcesses(wp);
    const exp = runFullExperiment(wp, timeQuantum);
    setExperimentResults(exp);
  };

  const runAllWorkloads = () => {
    const results = {};
    for (const wt of ["cpu_bound", "io_bound", "mixed"]) {
      const wp = generateWorkload(wt, workloadSize);
      results[wt] = { processes: wp, experiment: runFullExperiment(wp, timeQuantum) };
    }
    setExperimentResults({ allWorkloads: results });
  };

  const visibleGantt = results ? results.gantt.slice(0, animStep + 1) : [];
  const feedback = results ? getAdaptiveFeedback(processes, results.metrics, algorithm) : [];
  const currentSnapshot = results && results.snapshots[Math.min(animStep, results.snapshots.length - 1)];

  // ─── Styles ───
  const sty = {
    app: { fontFamily: "'JetBrains Mono', 'Fira Code', 'Source Code Pro', monospace", background: "#0a0e17", color: "#c5cdd8", minHeight: "100vh", padding: 0 },
    header: { background: "linear-gradient(135deg, #0f1923 0%, #162436 100%)", borderBottom: "1px solid #1e3a5f", padding: "20px 28px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "12px" },
    title: { fontSize: "20px", fontWeight: 700, color: "#5eead4", letterSpacing: "2px", textTransform: "uppercase", margin: 0 },
    subtitle: { fontSize: "11px", color: "#4a6a8a", letterSpacing: "1px", marginTop: "4px" },
    main: { padding: "20px 28px", display: "flex", flexDirection: "column", gap: "20px" },
    panel: { background: "#111827", border: "1px solid #1e3a5f", borderRadius: "8px", overflow: "hidden" },
    panelHead: { background: "#0f1923", padding: "10px 16px", borderBottom: "1px solid #1e3a5f", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" },
    panelTitle: { fontSize: "12px", fontWeight: 600, color: "#5eead4", letterSpacing: "1.5px", textTransform: "uppercase" },
    panelBody: { padding: "16px" },
    grid2: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" },
    grid3: { display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px" },
    btn: { padding: "8px 16px", borderRadius: "6px", border: "1px solid #1e3a5f", background: "#0f1923", color: "#5eead4", cursor: "pointer", fontSize: "12px", fontWeight: 600, fontFamily: "inherit", letterSpacing: "0.5px" },
    btnPrimary: { padding: "8px 20px", borderRadius: "6px", border: "none", background: "linear-gradient(135deg, #0d9488, #14b8a6)", color: "#021a17", cursor: "pointer", fontSize: "12px", fontWeight: 700, fontFamily: "inherit", letterSpacing: "0.5px" },
    btnDanger: { padding: "6px 12px", borderRadius: "4px", border: "none", background: "#7f1d1d", color: "#fca5a5", cursor: "pointer", fontSize: "11px", fontFamily: "inherit" },
    input: { padding: "7px 10px", borderRadius: "5px", border: "1px solid #1e3a5f", background: "#0a0e17", color: "#c5cdd8", fontSize: "12px", fontFamily: "inherit", width: "100%" },
    select: { padding: "7px 10px", borderRadius: "5px", border: "1px solid #1e3a5f", background: "#0a0e17", color: "#c5cdd8", fontSize: "12px", fontFamily: "inherit", width: "100%" },
    label: { fontSize: "10px", color: "#4a6a8a", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "4px", display: "block" },
    mc: { background: "#0f1923", border: "1px solid #1e3a5f", borderRadius: "8px", padding: "14px 18px", textAlign: "center" },
    mv: { fontSize: "24px", fontWeight: 700, color: "#5eead4" },
    ml: { fontSize: "10px", color: "#4a6a8a", textTransform: "uppercase", letterSpacing: "1px", marginTop: "4px" },
    tag: (c) => ({ display: "inline-block", padding: "3px 10px", borderRadius: "4px", background: c + "22", color: c, fontSize: "11px", fontWeight: 600, margin: "2px" }),
    table: { width: "100%", borderCollapse: "collapse", fontSize: "12px" },
    th: { padding: "8px 12px", textAlign: "left", borderBottom: "1px solid #1e3a5f", color: "#5eead4", fontSize: "10px", textTransform: "uppercase", letterSpacing: "1px", fontWeight: 600 },
    td: { padding: "8px 12px", borderBottom: "1px solid #0f1923" },
    tab: (active) => ({ padding: "10px 20px", cursor: "pointer", fontSize: "11px", fontWeight: 700, fontFamily: "inherit", letterSpacing: "1px", textTransform: "uppercase", border: "none", borderBottom: active ? "2px solid #5eead4" : "2px solid transparent", background: "transparent", color: active ? "#5eead4" : "#4a6a8a" }),
    code: { background: "#0a0e17", padding: "12px", borderRadius: "6px", border: "1px solid #1e3a5f", fontSize: "12px", overflowX: "auto", color: "#c5cdd8", whiteSpace: "pre-wrap" },
  };

  // Helper: render a small gantt
  const MiniGantt = ({ gantt, height }) => (
    <div style={{ display: "flex", gap: "1px", height: height || "36px", borderRadius: "4px", overflow: "hidden" }}>
      {gantt.slice(0, 40).map((g, i) => {
        const w = Math.max(12, (g.end - g.start) * 12);
        return <div key={i} style={{ width: w, minWidth: "6px", background: g.pid === "idle" ? "#1a1a2e" : (g.color || "#3498db") + "cc", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "7px", color: "#fff", fontWeight: 700 }}>{g.pid !== "idle" ? g.name : ""}</div>;
      })}
    </div>
  );

  // ════════════════════════════════════════════════════════════════
  // ─── RENDER ───
  // ════════════════════════════════════════════════════════════════

  return (
    <div style={sty.app}>
      {/* Header */}
      <div style={sty.header}>
        <div>
          <h1 style={sty.title}>CPU Scheduling Simulator</h1>
          <div style={sty.subtitle}>Scheduling &bull; Memory &bull; Concurrency &bull; IPC &bull; Performance Analysis</div>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <select style={{ ...sty.select, width: "220px", borderColor: "#0d9488" }} value={algorithm} onChange={(e) => switchAlgorithm(e.target.value)}>
            {Object.entries(ALGO_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {algorithm === "rr" && (
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <label style={{ ...sty.label, marginBottom: 0 }}>Q:</label>
              <input type="number" min={1} max={20} value={timeQuantum} onChange={(e) => setTimeQuantum(Math.max(1, parseInt(e.target.value) || 1))} style={{ ...sty.input, width: "50px" }} />
            </div>
          )}
        </div>
      </div>

      {/* Tab Bar */}
      <div style={{ background: "#0f1923", borderBottom: "1px solid #1e3a5f", display: "flex", gap: 0, paddingLeft: "28px", overflowX: "auto" }}>
        {[
          ["scheduler", "CPU Scheduler"],
          ["memory", "Memory Mgmt"],
          ["constrained", "Resource Limits"],
          ["concurrency", "Concurrency & IPC"],
          ["performance", "Performance Analysis"],
          ["docker", "Docker & Monitoring"],
        ].map(([key, label]) => (
          <button key={key} style={sty.tab(activeTab === key)} onClick={() => setActiveTab(key)}>{label}</button>
        ))}
      </div>

      <div style={sty.main}>

        {/* ══════════ PROCESS TABLE ══════════ */}
        <div style={sty.panel}>
          <div style={sty.panelHead}>
            <span style={sty.panelTitle}>Process Table</span>
            <span style={{ fontSize: "11px", color: "#4a6a8a" }}>{processes.length} process(es)</span>
          </div>
          <div style={{ ...sty.panelBody, overflowX: "auto" }}>
            <table style={sty.table}>
              <thead><tr><th style={sty.th}></th><th style={sty.th}>Name</th><th style={sty.th}>Arrival</th><th style={sty.th}>Burst</th><th style={sty.th}>Priority</th><th style={sty.th}>Mem (KB)</th><th style={sty.th}></th></tr></thead>
              <tbody>
                {processes.map((p) => (
                  <tr key={p.id}>
                    <td style={sty.td}><div style={{ width: 12, height: 12, borderRadius: 3, background: p.color }} /></td>
                    <td style={sty.td}><input style={{ ...sty.input, width: "70px" }} value={p.name} onChange={(e) => updateProcess(p.id, "name", e.target.value)} /></td>
                    <td style={sty.td}><input type="number" style={{ ...sty.input, width: "55px" }} value={p.arrival} onChange={(e) => updateProcess(p.id, "arrival", e.target.value)} /></td>
                    <td style={sty.td}><input type="number" min={1} style={{ ...sty.input, width: "55px" }} value={p.burst} onChange={(e) => updateProcess(p.id, "burst", e.target.value)} /></td>
                    <td style={sty.td}><input type="number" min={1} style={{ ...sty.input, width: "55px" }} value={p.priority} onChange={(e) => updateProcess(p.id, "priority", e.target.value)} /></td>
                    <td style={sty.td}><input type="number" min={1} style={{ ...sty.input, width: "65px" }} value={p.memSize} onChange={(e) => updateProcess(p.id, "memSize", e.target.value)} /></td>
                    <td style={sty.td}><button style={sty.btnDanger} onClick={() => removeProcess(p.id)}>✕</button></td>
                  </tr>
                ))}
                <tr>
                  <td style={sty.td}><div style={{ width: 12, height: 12, borderRadius: 3, background: COLORS[(nextId - 1) % COLORS.length], opacity: 0.5 }} /></td>
                  <td style={sty.td}><input style={{ ...sty.input, width: "70px" }} placeholder={`P${nextId}`} value={newProc.name} onChange={(e) => setNewProc({ ...newProc, name: e.target.value })} /></td>
                  <td style={sty.td}><input type="number" style={{ ...sty.input, width: "55px" }} value={newProc.arrival} onChange={(e) => setNewProc({ ...newProc, arrival: parseInt(e.target.value) || 0 })} /></td>
                  <td style={sty.td}><input type="number" min={1} style={{ ...sty.input, width: "55px" }} value={newProc.burst} onChange={(e) => setNewProc({ ...newProc, burst: parseInt(e.target.value) || 1 })} /></td>
                  <td style={sty.td}><input type="number" min={1} style={{ ...sty.input, width: "55px" }} value={newProc.priority} onChange={(e) => setNewProc({ ...newProc, priority: parseInt(e.target.value) || 1 })} /></td>
                  <td style={sty.td}><input type="number" min={1} style={{ ...sty.input, width: "65px" }} value={newProc.memSize} onChange={(e) => setNewProc({ ...newProc, memSize: parseInt(e.target.value) || 64 })} /></td>
                  <td style={sty.td}><button style={sty.btnPrimary} onClick={addProcess}>+ Add</button></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>


        {/* ══════════ TAB 1: CPU SCHEDULER (D1) ══════════ */}
        {activeTab === "scheduler" && (<>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button style={sty.btnPrimary} onClick={runSimulation}>{isRunning ? "⟳ Re-run" : "▶ Run Simulation"}</button>
            {isRunning && !isPaused && <button style={sty.btn} onClick={pause}>⏸ Pause</button>}
            {isPaused && <button style={sty.btn} onClick={resume}>▶ Resume</button>}
            <button style={sty.btn} onClick={reset}>↺ Reset</button>
            <button style={sty.btn} onClick={runComparison}>⚖ Compare All</button>
            <button style={{ ...sty.btn, color: showLearning ? "#fbbf24" : "#5eead4" }} onClick={() => setShowLearning(!showLearning)}>📖 Learn</button>
          </div>
          {results && (<div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Gantt Chart — {ALGO_NAMES[algorithm]}</span><span style={{ fontSize: "11px", color: animComplete ? "#2ecc71" : "#f39c12" }}>{animComplete ? "✓ Complete" : `Step ${animStep + 1}/${results.gantt.length}`}</span></div>
            <div style={{ ...sty.panelBody, overflowX: "auto" }} ref={ganttRef}><div style={{ display: "flex", alignItems: "flex-end", gap: "1px", minWidth: "fit-content", paddingBottom: "20px" }}>
              {visibleGantt.map((g, i) => { const w = Math.max(36, (g.end - g.start) * 36); const idle = g.pid === "idle"; return (<div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center" }}><div style={{ width: w, height: idle ? 32 : 44, background: idle ? "repeating-linear-gradient(45deg, #1a1a2e, #1a1a2e 4px, #0f1923 4px, #0f1923 8px)" : g.color + "cc", borderRadius: "4px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px", fontWeight: 700, color: idle ? "#4a6a8a" : "#fff", border: i === animStep ? "2px solid #5eead4" : "1px solid transparent", boxShadow: i === animStep ? "0 0 12px #5eead455" : "none" }}>{idle ? "idle" : g.name}</div><div style={{ display: "flex", justifyContent: "space-between", width: "100%", fontSize: "9px", color: "#4a6a8a", marginTop: "4px" }}><span>{g.start}</span>{i === visibleGantt.length - 1 && <span>{g.end}</span>}</div></div>); })}
            </div></div></div>)}
          {results && (<div style={sty.grid2}>
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Process States</span></div><div style={sty.panelBody}>{currentSnapshot && (<div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div><div style={sty.label}>Running</div>{currentSnapshot.running ? <span style={sty.tag("#2ecc71")}>{currentSnapshot.running}</span> : <span style={{ fontSize: "11px", color: "#4a6a8a" }}>—</span>}</div>
              <div><div style={sty.label}>Ready Queue</div>{currentSnapshot.ready.length > 0 ? currentSnapshot.ready.map((n) => <span key={n} style={sty.tag("#3498db")}>{n}</span>) : <span style={{ fontSize: "11px", color: "#4a6a8a" }}>Empty</span>}</div>
              <div><div style={sty.label}>Completed</div>{currentSnapshot.completed.length > 0 ? currentSnapshot.completed.map((n) => <span key={n} style={sty.tag("#9b59b6")}>{n}</span>) : <span style={{ fontSize: "11px", color: "#4a6a8a" }}>—</span>}</div>
            </div>)}</div></div>
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Performance Metrics</span></div><div style={sty.panelBody}>{animComplete && results.metrics.avgWait ? (<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <div style={sty.mc}><div style={sty.mv}>{results.metrics.avgWait}</div><div style={sty.ml}>Avg Wait Time</div></div>
              <div style={sty.mc}><div style={sty.mv}>{results.metrics.avgTurnaround}</div><div style={sty.ml}>Avg Turnaround</div></div>
              <div style={sty.mc}><div style={{ ...sty.mv, color: parseFloat(results.metrics.cpuUtil) > 80 ? "#2ecc71" : "#f39c12" }}>{results.metrics.cpuUtil}%</div><div style={sty.ml}>CPU Utilization</div></div>
              <div style={sty.mc}><div style={sty.mv}>{results.metrics.throughput}</div><div style={sty.ml}>Throughput</div></div>
            </div>) : <div style={{ textAlign: "center", padding: "30px", color: "#4a6a8a" }}>{isRunning ? "Running..." : "Run simulation to see metrics"}</div>}</div></div>
          </div>)}
          {animComplete && feedback.length > 0 && (<div style={{ ...sty.panel, borderColor: "#0d9488" }}><div style={sty.panelHead}><span style={{ ...sty.panelTitle, color: "#fbbf24" }}>⚡ Suggestions</span></div><div style={sty.panelBody}>{feedback.map((f, i) => (<div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: "#0a0e17", borderRadius: "6px", border: "1px solid #1e3a5f", marginBottom: "6px" }}><div><div style={{ fontSize: "12px" }}>{f.reason}</div><div style={{ fontSize: "10px", color: "#4a6a8a", marginTop: "2px" }}>Try: {ALGO_NAMES[f.algo]}</div></div><button style={sty.btnPrimary} onClick={() => switchAlgorithm(f.algo)}>Switch →</button></div>))}</div></div>)}
          {comparisonResults && (<div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Algorithm Comparison</span><button style={sty.btn} onClick={() => setComparisonResults(null)}>✕</button></div><div style={{ ...sty.panelBody, overflowX: "auto" }}><table style={sty.table}><thead><tr><th style={sty.th}>Algorithm</th><th style={sty.th}>Avg Wait</th><th style={sty.th}>Avg Turnaround</th><th style={sty.th}>CPU %</th><th style={sty.th}>Throughput</th><th style={sty.th}></th></tr></thead><tbody>{Object.entries(comparisonResults).map(([algo, m]) => (<tr key={algo} style={{ background: algo === algorithm ? "#0d948811" : "transparent" }}><td style={{ ...sty.td, fontWeight: 600, color: algo === algorithm ? "#5eead4" : "#c5cdd8" }}>{ALGO_SHORT[algo]}</td><td style={sty.td}>{m.avgWait || "—"}</td><td style={sty.td}>{m.avgTurnaround || "—"}</td><td style={sty.td}>{m.cpuUtil || "—"}%</td><td style={sty.td}>{m.throughput || "—"}</td><td style={sty.td}><button style={sty.btn} onClick={() => switchAlgorithm(algo)}>Use</button></td></tr>))}</tbody></table></div></div>)}
          {showLearning && (<div style={sty.panel}><div style={sty.panelHead}><span style={{ ...sty.panelTitle, color: "#fbbf24" }}>📖 {ALGO_NAMES[algorithm]}</span></div><div style={{ ...sty.panelBody, lineHeight: 1.7, fontSize: "13px" }}>
            {algorithm === "fcfs" && <p>FCFS schedules in arrival order. Simple, no starvation, but suffers from convoy effect.</p>}
            {algorithm === "sjf_np" && <p>SJF picks the shortest burst. Optimal average wait but can starve long processes.</p>}
            {algorithm === "sjf_p" && <p>SRTF always runs the process with least remaining time. Optimal but high context switching.</p>}
            {(algorithm === "priority_np" || algorithm === "priority_p") && <p>Priority scheduling runs highest-priority first. Can cause starvation; mitigated with aging.</p>}
            {algorithm === "rr" && <p>Round Robin gives each process a time quantum. Fair, good response time, no starvation.</p>}
            {algorithm === "mlfq" && <p>MLFQ uses multiple queues with different priorities. Processes that use full quantum get demoted.</p>}
          </div></div>)}
        </>)}


        {/* ══════════ TAB 2: MEMORY MANAGEMENT (D2) ══════════ */}
        {activeTab === "memory" && (<>
          <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Memory Configuration</span></div><div style={sty.panelBody}><div style={{ display: "flex", gap: "16px", alignItems: "flex-end", flexWrap: "wrap" }}>
            <div><label style={sty.label}>Scheme</label><select style={{ ...sty.select, width: "180px" }} value={memMode} onChange={(e) => { setMemMode(e.target.value); setMemResults(null); }}><option value="fixed">Fixed Partition</option><option value="variable">Variable Partition</option><option value="paging">Paging</option></select></div>
            {memMode !== "paging" && <div><label style={sty.label}>Algorithm</label><select style={{ ...sty.select, width: "150px" }} value={memAllocAlgo} onChange={(e) => setMemAllocAlgo(e.target.value)}>{Object.entries(MEM_ALGO_NAMES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>}
            {memMode !== "fixed" && <div><label style={sty.label}>Total Memory (KB)</label><input type="number" min={128} style={{ ...sty.input, width: "90px" }} value={totalMemory} onChange={(e) => setTotalMemory(parseInt(e.target.value) || 1024)} /></div>}
            {memMode === "paging" && <div><label style={sty.label}>Page Size (KB)</label><input type="number" min={1} style={{ ...sty.input, width: "70px" }} value={pageSize} onChange={(e) => setPageSize(Math.max(1, parseInt(e.target.value) || 64))} /></div>}
            <button style={sty.btnPrimary} onClick={runMemorySimulation}>▶ Run Memory Sim</button>
          </div></div></div>
          {memMode === "fixed" && (<div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Partitions</span><span style={{ fontSize: "11px", color: "#4a6a8a" }}>Total: {fixedPartitions.reduce((s, p) => s + p.size, 0)} KB</span></div><div style={sty.panelBody}>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>{fixedPartitions.map((p, i) => (<div key={i} style={{ background: "#0f1923", border: "1px solid #1e3a5f", borderRadius: "6px", padding: "6px 12px", display: "flex", alignItems: "center", gap: "6px" }}><span style={{ color: "#5eead4", fontWeight: 700, fontSize: "12px" }}>P{i}</span><span style={{ color: "#c5cdd8", fontSize: "11px" }}>{p.size}KB</span><button style={{ ...sty.btnDanger, padding: "2px 6px", fontSize: "9px" }} onClick={() => setFixedPartitions((prev) => prev.filter((_, j) => j !== i))}>✕</button></div>))}</div>
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}><input type="number" min={1} style={{ ...sty.input, width: "80px" }} value={newPartSize} onChange={(e) => setNewPartSize(parseInt(e.target.value) || 128)} /><span style={{ fontSize: "11px", color: "#4a6a8a" }}>KB</span><button style={sty.btnPrimary} onClick={() => { if (newPartSize > 0) setFixedPartitions((p) => [...p, { size: newPartSize }]); }}>+ Add</button></div>
          </div></div>)}
          {memResults && (<>
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Memory Map</span></div><div style={sty.panelBody}>
              {memMode === "fixed" && (<div style={{ display: "flex", gap: "2px", height: "70px", borderRadius: "6px", overflow: "hidden", border: "1px solid #1e3a5f" }}>{memResults.finalState.map((part, i) => { const tot = memResults.metrics.totalMemory; const proc = processes.find((p) => p.name === part.process); return (<div key={i} style={{ width: `${(part.size / tot) * 100}%`, minWidth: "30px", background: part.process ? (proc?.color || "#3498db") + "aa" : "repeating-linear-gradient(45deg, #1a1a2e, #1a1a2e 4px, #0f1923 4px, #0f1923 8px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: "9px", borderRight: "1px solid #0a0e17" }}><div style={{ fontWeight: 700, color: part.process ? "#fff" : "#4a6a8a" }}>{part.process || "Free"}</div><div style={{ color: "#ffffff88", fontSize: "8px" }}>{part.size}KB</div></div>); })}</div>)}
              {memMode === "variable" && (<div style={{ display: "flex", height: "70px", borderRadius: "6px", overflow: "hidden", border: "1px solid #1e3a5f" }}>{[...memResults.finalAllocated.map((a) => ({ ...a, type: "alloc" })), ...memResults.finalFreeList.map((f) => ({ ...f, process: null, type: "free" }))].sort((a, b) => a.start - b.start).map((b, i) => (<div key={i} style={{ width: `${(b.size / totalMemory) * 100}%`, minWidth: "20px", background: b.type === "alloc" ? (b.color || "#3498db") + "aa" : "repeating-linear-gradient(45deg, #1a1a2e, #1a1a2e 4px, #0f1923 4px, #0f1923 8px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: "9px", borderRight: "1px solid #0a0e17" }}><div style={{ fontWeight: 700, color: b.process ? "#fff" : "#4a6a8a" }}>{b.process || "Free"}</div><div style={{ fontSize: "8px", color: "#ffffff88" }}>{b.size}KB</div></div>))}</div>)}
              {memMode === "paging" && (<div><div style={{ fontSize: "10px", color: "#4a6a8a", marginBottom: "6px" }}>Frames ({memResults.metrics.totalFrames} × {pageSize}KB)</div><div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(16, memResults.metrics.totalFrames)}, 1fr)`, gap: "2px" }}>{memResults.frames.map((f, i) => { const pc = f ? processes.find((p) => p.name === f.process) : null; return (<div key={i} style={{ height: "36px", borderRadius: "2px", background: f ? (pc?.color || "#3498db") + "aa" : "#0f1923", border: "1px solid #1e3a5f", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: "7px" }}><div style={{ fontWeight: 700, color: f ? "#fff" : "#4a6a8a" }}>{f ? f.process : ""}</div><div style={{ color: "#4a6a8a" }}>F{i}</div></div>); })}</div></div>)}
            </div></div>
            <div style={sty.grid2}>
              <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Metrics</span></div><div style={sty.panelBody}><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <div style={sty.mc}><div style={sty.mv}>{memResults.metrics.utilization}%</div><div style={sty.ml}>Utilization</div></div>
                <div style={sty.mc}><div style={{ ...sty.mv, color: "#e74c3c" }}>{memResults.metrics.internalFrag ?? memResults.metrics.externalFrag ?? 0}</div><div style={sty.ml}>{memMode === "variable" ? "Ext. Frag" : "Int. Frag"} (KB)</div></div>
              </div></div></div>
              <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Allocation Log</span></div><div style={{ ...sty.panelBody, maxHeight: "200px", overflowY: "auto" }}>{memResults.log.map((e, i) => (<div key={i} style={{ padding: "4px 8px", borderRadius: "3px", marginBottom: "3px", background: "#0a0e17", border: `1px solid ${e.type === "alloc" ? "#1e3a5f" : "#7f1d1d"}`, fontSize: "10px" }}>{e.type === "alloc" ? <span><span style={{ color: "#2ecc71" }}>✓</span> {e.process} → {e.frames ? `Frames [${e.frames.join(",")}]` : e.partition !== undefined ? `Part ${e.partition}` : `@${e.start}`}</span> : <span><span style={{ color: "#e74c3c" }}>✗</span> {e.process} — {e.reason}</span>}</div>))}</div></div>
            </div>
          </>)}
        </>)}


        {/* ══════════ TAB 3: RESOURCE CONSTRAINTS (D2) ══════════ */}
        {activeTab === "constrained" && (<>
          <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Resource Constraints</span></div><div style={sty.panelBody}><div style={{ display: "flex", gap: "20px", alignItems: "flex-end", flexWrap: "wrap" }}>
            <div><label style={sty.label}>CPU Limit (cores)</label><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><input type="range" min={0.1} max={2} step={0.1} value={cpuLimit} onChange={(e) => setCpuLimit(parseFloat(e.target.value))} style={{ width: "140px" }} /><span style={{ color: "#5eead4", fontWeight: 700 }}>{cpuLimit.toFixed(1)}</span></div></div>
            <div><label style={sty.label}>Memory Limit (KB)</label><div style={{ display: "flex", alignItems: "center", gap: "8px" }}><input type="range" min={32} max={512} step={16} value={memoryLimit} onChange={(e) => setMemoryLimit(parseInt(e.target.value))} style={{ width: "140px" }} /><span style={{ color: "#5eead4", fontWeight: 700 }}>{memoryLimit}KB</span></div></div>
            <button style={sty.btnPrimary} onClick={() => setConstrainedResults(runConstrainedScheduling(processes, algorithm, timeQuantum, cpuLimit, memoryLimit))}>▶ Run</button>
          </div></div></div>
          {constrainedResults && (<>
            {constrainedResults.rejected.length > 0 && <div style={{ ...sty.panel, borderColor: "#7f1d1d" }}><div style={{ ...sty.panelHead, background: "#1a0a0a" }}><span style={{ ...sty.panelTitle, color: "#fca5a5" }}>⚠ Rejected ({constrainedResults.rejected.length})</span></div><div style={sty.panelBody}><div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>{constrainedResults.rejected.map((p) => <span key={p.id} style={sty.tag("#e74c3c")}>{p.name} ({p.memSize}KB)</span>)}</div></div></div>}
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Constrained Gantt</span></div><div style={{ ...sty.panelBody, overflowX: "auto" }}><MiniGantt gantt={constrainedResults.gantt} height="44px" /></div></div>
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Comparison</span></div><div style={{ ...sty.panelBody, overflowX: "auto" }}>{(() => { const u = runScheduler(processes, algorithm, timeQuantum).metrics; const c = constrainedResults.constrainedMetrics; return (<table style={sty.table}><thead><tr><th style={sty.th}>Metric</th><th style={sty.th}>Unconstrained</th><th style={sty.th}>Constrained</th><th style={sty.th}>Impact</th></tr></thead><tbody>{[["Avg Wait", u.avgWait, c.avgWait], ["Avg Turnaround", u.avgTurnaround, c.avgTurnaround], ["CPU Util %", u.cpuUtil, c.cpuUtil], ["Throughput", u.throughput, c.throughput]].map(([l, uv, cv]) => { const d = uv && cv ? ((parseFloat(cv) - parseFloat(uv)) / parseFloat(uv) * 100).toFixed(1) : "—"; return (<tr key={l}><td style={{ ...sty.td, fontWeight: 600 }}>{l}</td><td style={sty.td}>{uv}</td><td style={sty.td}>{cv}</td><td style={{ ...sty.td, color: d === "—" ? "#4a6a8a" : parseFloat(d) > 0 ? "#e74c3c" : "#2ecc71", fontWeight: 600 }}>{d !== "—" ? `${d}%` : "—"}</td></tr>); })}</tbody></table>); })()}</div></div>
          </>)}
        </>)}


        {/* ══════════ TAB 4: CONCURRENCY & IPC (D3) ══════════ */}
        {activeTab === "concurrency" && (<>
          {/* Concurrency Section */}
          <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Concurrency Simulation</span></div><div style={sty.panelBody}>
            <div style={{ display: "flex", gap: "12px", alignItems: "flex-end", flexWrap: "wrap", marginBottom: "16px" }}>
              <div><label style={sty.label}>Execution Model</label><select style={{ ...sty.select, width: "200px" }} value={concurrencyMode} onChange={(e) => setConcurrencyMode(e.target.value)}><option value="threading">Multi-Threading</option><option value="multiprocessing">Multi-Processing (fork)</option></select></div>
              <button style={sty.btnPrimary} onClick={runConcurrencySim}>▶ Run Single</button>
              <button style={sty.btn} onClick={runBothConcurrency}>⚖ Compare Both</button>
            </div>

            {concurrencyResults && !concurrencyResults.comparison && (<div style={sty.grid2}>
              <div>
                <div style={{ fontSize: "12px", color: "#5eead4", fontWeight: 700, marginBottom: "8px" }}>{concurrencyResults.concurrency.mode === "threading" ? "🧵 Multi-Threading" : "🔀 Multi-Processing (fork)"}</div>
                <MiniGantt gantt={concurrencyResults.gantt} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "12px" }}>
                  <div style={sty.mc}><div style={sty.mv}>{concurrencyResults.concurrency.contextSwitches}</div><div style={sty.ml}>Context Switches</div></div>
                  <div style={sty.mc}><div style={sty.mv}>{concurrencyResults.concurrency.totalOverhead}</div><div style={sty.ml}>Overhead (ms)</div></div>
                  <div style={sty.mc}><div style={sty.mv}>{concurrencyResults.concurrency.effectiveExecTime}</div><div style={sty.ml}>Effective Time</div></div>
                  <div style={sty.mc}><div style={{ ...sty.mv, fontSize: "14px" }}>{concurrencyResults.concurrency.switchCost}</div><div style={sty.ml}>Cost/Switch (ms)</div></div>
                </div>
              </div>
              <div style={{ fontSize: "12px", lineHeight: 1.8 }}>
                <div style={{ marginBottom: "8px" }}><span style={{ color: "#5eead4", fontWeight: 600 }}>Resource Sharing:</span> {concurrencyResults.concurrency.resourceSharing}</div>
                <div style={{ marginBottom: "8px" }}><span style={{ color: "#5eead4", fontWeight: 600 }}>Isolation:</span> {concurrencyResults.concurrency.isolation}</div>
                <div><span style={{ color: "#5eead4", fontWeight: 600 }}>Creation Cost:</span> {concurrencyResults.concurrency.creationCost}</div>
              </div>
            </div>)}

            {concurrencyResults && concurrencyResults.comparison && (<div>
              <table style={sty.table}><thead><tr><th style={sty.th}>Property</th><th style={sty.th}>🧵 Threading</th><th style={sty.th}>🔀 Multi-Processing</th></tr></thead><tbody>
                {[
                  ["Context Switches", concurrencyResults.threading.concurrency.contextSwitches, concurrencyResults.multiprocessing.concurrency.contextSwitches],
                  ["Cost / Switch (ms)", concurrencyResults.threading.concurrency.switchCost, concurrencyResults.multiprocessing.concurrency.switchCost],
                  ["Total Overhead (ms)", concurrencyResults.threading.concurrency.totalOverhead, concurrencyResults.multiprocessing.concurrency.totalOverhead],
                  ["Effective Exec Time", concurrencyResults.threading.concurrency.effectiveExecTime, concurrencyResults.multiprocessing.concurrency.effectiveExecTime],
                  ["Avg Wait Time", concurrencyResults.threading.metrics.avgWait, concurrencyResults.multiprocessing.metrics.avgWait],
                  ["Avg Turnaround", concurrencyResults.threading.metrics.avgTurnaround, concurrencyResults.multiprocessing.metrics.avgTurnaround],
                  ["CPU Utilization", concurrencyResults.threading.metrics.cpuUtil + "%", concurrencyResults.multiprocessing.metrics.cpuUtil + "%"],
                  ["Resource Sharing", "Shared memory", "Independent (fork)"],
                  ["Isolation", "No isolation", "Full isolation"],
                  ["Creation Cost", "Low", "High (fork overhead)"],
                ].map(([l, t, p]) => (<tr key={l}><td style={{ ...sty.td, fontWeight: 600 }}>{l}</td><td style={sty.td}>{t}</td><td style={sty.td}>{p}</td></tr>))}
              </tbody></table>
            </div>)}
          </div></div>

          {/* IPC Section */}
          <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Inter-Process Communication (IPC)</span></div><div style={sty.panelBody}>
            <div style={{ display: "flex", gap: "12px", alignItems: "flex-end", flexWrap: "wrap", marginBottom: "16px" }}>
              <div><label style={sty.label}>IPC Mechanism</label><select style={{ ...sty.select, width: "200px" }} value={ipcMethod} onChange={(e) => setIpcMethod(e.target.value)}><option value="pipe">Pipes</option><option value="shared_memory">Shared Memory</option><option value="message_queue">Message Queues</option></select></div>
              <button style={sty.btnPrimary} onClick={runIpcSim}>▶ Run IPC Sim</button>
              <button style={sty.btn} onClick={runAllIpc}>⚖ Compare All IPC</button>
            </div>

            {ipcResults && !ipcResults.comparison && (<div>
              <div style={{ background: "#0a0e17", borderRadius: "6px", padding: "12px", border: "1px solid #1e3a5f", marginBottom: "12px", fontSize: "12px", lineHeight: 1.7 }}>{ipcResults.ipc.description}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "8px", marginBottom: "12px" }}>
                <div style={sty.mc}><div style={sty.mv}>{ipcResults.ipc.totalMessages}</div><div style={sty.ml}>Messages</div></div>
                <div style={sty.mc}><div style={sty.mv}>{ipcResults.ipc.latencyPerMsg}</div><div style={sty.ml}>Latency/Msg (ms)</div></div>
                <div style={sty.mc}><div style={sty.mv}>{ipcResults.ipc.totalLatency}</div><div style={sty.ml}>Total Latency</div></div>
                <div style={sty.mc}><div style={{ ...sty.mv, fontSize: "11px" }}>{ipcResults.ipc.complexity}</div><div style={sty.ml}>Complexity</div></div>
              </div>
              <div style={sty.label}>Message Log (Scheduler ↔ Workers)</div>
              <div style={{ maxHeight: "200px", overflowY: "auto" }}>
                {ipcResults.ipc.messages.slice(0, 20).map((m, i) => (
                  <div key={i} style={{ display: "flex", gap: "8px", padding: "4px 8px", fontSize: "10px", borderBottom: "1px solid #0f1923", alignItems: "center" }}>
                    <span style={{ color: "#4a6a8a", minWidth: "30px" }}>t={m.time}</span>
                    <span style={{ color: "#5eead4", minWidth: "80px" }}>{m.from}</span>
                    <span style={{ color: "#4a6a8a" }}>→</span>
                    <span style={{ color: "#f39c12", minWidth: "80px" }}>{m.to}</span>
                    <span style={sty.tag(m.type === "DISPATCH" ? "#3498db" : m.type === "COMPLETE" ? "#2ecc71" : "#9b59b6")}>{m.type}</span>
                    <span style={{ color: "#4a6a8a", fontSize: "9px" }}>{m.data}</span>
                  </div>
                ))}
              </div>
            </div>)}

            {ipcResults && ipcResults.comparison && (<table style={sty.table}><thead><tr><th style={sty.th}>Property</th><th style={sty.th}>Pipes</th><th style={sty.th}>Shared Memory</th><th style={sty.th}>Message Queues</th></tr></thead><tbody>
              {[
                ["Latency / Msg (ms)", ipcResults.pipe.ipc.latencyPerMsg, ipcResults.shared_memory.ipc.latencyPerMsg, ipcResults.message_queue.ipc.latencyPerMsg],
                ["Total Latency (ms)", ipcResults.pipe.ipc.totalLatency, ipcResults.shared_memory.ipc.totalLatency, ipcResults.message_queue.ipc.totalLatency],
                ["Messages", ipcResults.pipe.ipc.totalMessages, ipcResults.shared_memory.ipc.totalMessages, ipcResults.message_queue.ipc.totalMessages],
                ["Throughput", ipcResults.pipe.ipc.throughputClass, ipcResults.shared_memory.ipc.throughputClass, ipcResults.message_queue.ipc.throughputClass],
                ["Complexity", ipcResults.pipe.ipc.complexity, ipcResults.shared_memory.ipc.complexity, ipcResults.message_queue.ipc.complexity],
              ].map(([l, a, b, c]) => (<tr key={l}><td style={{ ...sty.td, fontWeight: 600 }}>{l}</td><td style={sty.td}>{a}</td><td style={{ ...sty.td, color: "#2ecc71" }}>{b}</td><td style={sty.td}>{c}</td></tr>))}
            </tbody></table>)}
          </div></div>
        </>)}


        {/* ══════════ TAB 5: PERFORMANCE ANALYSIS (D3) ══════════ */}
        {activeTab === "performance" && (<>
          <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Experiment Configuration</span></div><div style={sty.panelBody}>
            <div style={{ display: "flex", gap: "16px", alignItems: "flex-end", flexWrap: "wrap" }}>
              <div><label style={sty.label}>Workload Type</label><select style={{ ...sty.select, width: "180px" }} value={workloadType} onChange={(e) => setWorkloadType(e.target.value)}><option value="cpu_bound">CPU-Bound</option><option value="io_bound">I/O-Bound</option><option value="mixed">Mixed</option></select></div>
              <div><label style={sty.label}>Process Count</label><input type="number" min={3} max={20} style={{ ...sty.input, width: "70px" }} value={workloadSize} onChange={(e) => setWorkloadSize(Math.max(3, Math.min(20, parseInt(e.target.value) || 8)))} /></div>
              <button style={sty.btnPrimary} onClick={runExperiment}>▶ Run Experiment</button>
              <button style={sty.btn} onClick={runAllWorkloads}>⚖ All Workloads</button>
            </div>
          </div></div>

          {experimentResults && !experimentResults.allWorkloads && (<>
            {/* Algorithm Comparison Charts */}
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Algorithm Comparison — {workloadType.replace("_", "-")} workload ({workloadSize} processes)</span></div><div style={sty.panelBody}>
              <div style={sty.grid2}>
                <BarChart data={Object.entries(experimentResults.algoComparison).map(([a, m]) => ({ label: ALGO_SHORT[a], value: m.avgWait || 0 }))} title="Average Wait Time" valueKey="value" labelKey="label" color="#3498db" />
                <BarChart data={Object.entries(experimentResults.algoComparison).map(([a, m]) => ({ label: ALGO_SHORT[a], value: m.avgTurnaround || 0 }))} title="Average Turnaround Time" valueKey="value" labelKey="label" color="#e67e22" />
                <BarChart data={Object.entries(experimentResults.algoComparison).map(([a, m]) => ({ label: ALGO_SHORT[a], value: m.cpuUtil || 0 }))} title="CPU Utilization %" valueKey="value" labelKey="label" color="#2ecc71" unit="%" />
                <BarChart data={Object.entries(experimentResults.algoComparison).map(([a, m]) => ({ label: ALGO_SHORT[a], value: m.throughput || 0 }))} title="Throughput (proc/unit)" valueKey="value" labelKey="label" color="#9b59b6" />
              </div>
              <table style={{ ...sty.table, marginTop: "16px" }}><thead><tr><th style={sty.th}>Algorithm</th><th style={sty.th}>Avg Wait</th><th style={sty.th}>Avg Turnaround</th><th style={sty.th}>CPU %</th><th style={sty.th}>Throughput</th></tr></thead><tbody>
                {Object.entries(experimentResults.algoComparison).map(([a, m]) => (<tr key={a}><td style={{ ...sty.td, fontWeight: 600 }}>{ALGO_SHORT[a]}</td><td style={sty.td}>{m.avgWait || "—"}</td><td style={sty.td}>{m.avgTurnaround || "—"}</td><td style={sty.td}>{m.cpuUtil || "—"}%</td><td style={sty.td}>{m.throughput || "—"}</td></tr>))}
              </tbody></table>
            </div></div>

            {/* Threads vs Processes */}
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Threading vs Multi-Processing</span></div><div style={sty.panelBody}>
              <div style={sty.grid2}>
                <div><div style={{ fontSize: "12px", color: "#5eead4", fontWeight: 700, marginBottom: "6px" }}>🧵 Threading</div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                  <div style={sty.mc}><div style={sty.mv}>{experimentResults.concurrencyComparison.threading.contextSwitches}</div><div style={sty.ml}>Ctx Switches</div></div>
                  <div style={sty.mc}><div style={sty.mv}>{experimentResults.concurrencyComparison.threading.totalOverhead}</div><div style={sty.ml}>Overhead (ms)</div></div>
                  <div style={sty.mc}><div style={sty.mv}>{experimentResults.concurrencyComparison.threadMetrics.avgWait}</div><div style={sty.ml}>Avg Wait</div></div>
                  <div style={sty.mc}><div style={sty.mv}>{experimentResults.concurrencyComparison.threadMetrics.throughput}</div><div style={sty.ml}>Throughput</div></div>
                </div></div>
                <div><div style={{ fontSize: "12px", color: "#f39c12", fontWeight: 700, marginBottom: "6px" }}>🔀 Multi-Processing</div><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                  <div style={sty.mc}><div style={sty.mv}>{experimentResults.concurrencyComparison.multiprocessing.contextSwitches}</div><div style={sty.ml}>Ctx Switches</div></div>
                  <div style={sty.mc}><div style={sty.mv}>{experimentResults.concurrencyComparison.multiprocessing.totalOverhead}</div><div style={sty.ml}>Overhead (ms)</div></div>
                  <div style={sty.mc}><div style={sty.mv}>{experimentResults.concurrencyComparison.processMetrics.avgWait}</div><div style={sty.ml}>Avg Wait</div></div>
                  <div style={sty.mc}><div style={sty.mv}>{experimentResults.concurrencyComparison.processMetrics.throughput}</div><div style={sty.ml}>Throughput</div></div>
                </div></div>
              </div>
            </div></div>

            {/* Resource Comparison */}
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Resource Constraint Impact</span></div><div style={{ ...sty.panelBody, overflowX: "auto" }}>
              <table style={sty.table}><thead><tr><th style={sty.th}>Metric</th><th style={sty.th}>Unconstrained</th><th style={sty.th}>CPU Limited (0.5)</th><th style={sty.th}>Mem Limited (128KB)</th></tr></thead><tbody>
                {[["Avg Wait", "avgWait"], ["Avg Turnaround", "avgTurnaround"], ["CPU %", "cpuUtil"], ["Throughput", "throughput"]].map(([l, k]) => (<tr key={l}><td style={{ ...sty.td, fontWeight: 600 }}>{l}</td><td style={sty.td}>{experimentResults.resourceComparison.unconstrained[k]}</td><td style={sty.td}>{experimentResults.resourceComparison.cpuLimited[k]}</td><td style={sty.td}>{experimentResults.resourceComparison.memLimited[k]}</td></tr>))}
                <tr><td style={{ ...sty.td, fontWeight: 600 }}>Rejected</td><td style={sty.td}>0</td><td style={sty.td}>0</td><td style={{ ...sty.td, color: "#e74c3c" }}>{experimentResults.resourceComparison.memRejected}</td></tr>
              </tbody></table>
            </div></div>

            {/* Workload Processes Table */}
            {workloadProcesses && (<div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Generated Workload</span></div><div style={{ ...sty.panelBody, overflowX: "auto" }}><table style={sty.table}><thead><tr><th style={sty.th}>Name</th><th style={sty.th}>Arrival</th><th style={sty.th}>Burst</th><th style={sty.th}>Priority</th><th style={sty.th}>Mem (KB)</th><th style={sty.th}>Type</th></tr></thead><tbody>
              {workloadProcesses.map((p) => { const t = p.burst > 7 ? "CPU" : "I/O"; return (<tr key={p.id}><td style={sty.td}>{p.name}</td><td style={sty.td}>{p.arrival}</td><td style={sty.td}>{p.burst}</td><td style={sty.td}>{p.priority}</td><td style={sty.td}>{p.memSize}</td><td style={sty.td}><span style={sty.tag(t === "CPU" ? "#e74c3c" : "#3498db")}>{t}</span></td></tr>); })}
            </tbody></table></div></div>)}
          </>)}

          {/* All Workloads Comparison */}
          {experimentResults && experimentResults.allWorkloads && (<>
            {["cpu_bound", "io_bound", "mixed"].map((wt) => {
              const data = experimentResults.allWorkloads[wt];
              return (
                <div key={wt} style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>{wt.replace("_", "-").toUpperCase()} Workload</span></div><div style={sty.panelBody}>
                  <BarChart data={Object.entries(data.experiment.algoComparison).map(([a, m]) => ({ label: ALGO_SHORT[a], value: m.avgWait || 0 }))} title="Avg Wait Time" valueKey="value" labelKey="label" color={wt === "cpu_bound" ? "#e74c3c" : wt === "io_bound" ? "#3498db" : "#f39c12"} />
                  <table style={{ ...sty.table, marginTop: "8px" }}><thead><tr><th style={sty.th}>Algo</th><th style={sty.th}>Wait</th><th style={sty.th}>Turnaround</th><th style={sty.th}>CPU %</th><th style={sty.th}>Throughput</th></tr></thead><tbody>
                    {Object.entries(data.experiment.algoComparison).map(([a, m]) => (<tr key={a}><td style={{ ...sty.td, fontWeight: 600 }}>{ALGO_SHORT[a]}</td><td style={sty.td}>{m.avgWait}</td><td style={sty.td}>{m.avgTurnaround}</td><td style={sty.td}>{m.cpuUtil}%</td><td style={sty.td}>{m.throughput}</td></tr>))}
                  </tbody></table>
                </div></div>
              );
            })}
          </>)}
        </>)}


        {/* ══════════ TAB 6: DOCKER & MONITORING (D2) ══════════ */}
        {activeTab === "docker" && (<>
          <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Docker Deployment</span></div><div style={{ ...sty.panelBody, lineHeight: 1.8, fontSize: "13px" }}>
            <p style={{ color: "#5eead4", fontWeight: 700 }}>Build &amp; Run</p>
            <pre style={sty.code}>{`docker build -t scheduler-sim .
docker run -p 3000:3000 scheduler-sim
docker run --cpus="0.5" --memory="256m" -p 3000:3000 scheduler-sim`}</pre>
            <p style={{ color: "#5eead4", fontWeight: 700, marginTop: "16px" }}>Multiple Instances (docker-compose)</p>
            <pre style={sty.code}>{`docker-compose up -d
# Instance 1: http://localhost:3001 (unconstrained)
# Instance 2: http://localhost:3002 (CPU limited)
# Instance 3: http://localhost:3003 (memory limited)`}</pre>
            <p style={{ color: "#5eead4", fontWeight: 700, marginTop: "16px" }}>Linux Monitoring</p>
            <pre style={sty.code}>{`docker stats                       # Live container metrics
docker exec <id> ps aux            # PID namespace isolation
top -bn1 | head -20                # Host monitoring
htop                               # Interactive host monitoring`}</pre>
            <p style={{ color: "#5eead4", fontWeight: 700, marginTop: "16px" }}>Process Isolation (PID Namespaces)</p>
            <div style={{ ...sty.code, lineHeight: 1.6 }}>Each container has its own PID namespace — processes start from PID 1 and cannot see host or other container processes. Resource limits (--cpus, --memory) enforce cgroup restrictions. Each simulator instance runs independently and isolated.</div>
          </div></div>
          <div style={sty.grid2}>
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>Dockerfile</span></div><div style={sty.panelBody}><pre style={{ ...sty.code, fontSize: "11px" }}>{`FROM node:18-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build
FROM node:18-alpine
RUN npm install -g serve
WORKDIR /app
COPY --from=build /app/build ./build
EXPOSE 3000
CMD ["serve", "-s", "build", "-l", "3000"]`}</pre></div></div>
            <div style={sty.panel}><div style={sty.panelHead}><span style={sty.panelTitle}>docker-compose.yml</span></div><div style={sty.panelBody}><pre style={{ ...sty.code, fontSize: "11px" }}>{`version: '3.8'
services:
  sim-unconstrained:
    build: .
    ports: ["3001:3000"]
  sim-cpu-limited:
    build: .
    ports: ["3002:3000"]
    deploy:
      resources:
        limits:
          cpus: '0.5'
  sim-mem-limited:
    build: .
    ports: ["3003:3000"]
    deploy:
      resources:
        limits:
          memory: 256M`}</pre></div></div>
          </div>
        </>)}

        <div style={{ textAlign: "center", padding: "16px", color: "#1e3a5f", fontSize: "10px", letterSpacing: "1px" }}>
          CPU Scheduling Simulator — Deliverable 3: Concurrency, IPC &amp; Final Performance Evaluation
        </div>
      </div>
    </div>
  );
}