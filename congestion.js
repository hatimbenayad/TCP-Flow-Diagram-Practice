const CongestionModule = (() => {
  const state = {
    rounds: [],
    events: [],
    analysis: null,
    chart: null,
    showSolution: false
  };

  const el = {
    mode: () => document.querySelector("input[name='ccMode']:checked")?.value || "manual",
    mss: document.getElementById("ccMss"),
    cwnd: document.getElementById("ccCwnd"),
    ssthresh: document.getElementById("ccSsthresh"),
    rounds: document.getElementById("ccRounds"),
    events: document.getElementById("ccEvents"),
    timeline: document.getElementById("ccTimeline"),
    explanation: document.getElementById("ccExplanation"),
    questions: document.getElementById("ccQuestions"),
    chart: document.getElementById("ccChart"),
    generate: document.getElementById("generateExerciseBtn"),
    solve: document.getElementById("solveExerciseBtn"),
    showSolution: document.getElementById("showSolutionBtn"),
    learning: document.getElementById("learningModeToggle")
  };

  const parseRounds = (text) => {
    const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    return lines.map((line) => {
      const parts = line.split("|");
      const round = Number(parts[0].trim());
      const segmentPart = parts[1] ? parts[1].trim() : "";
      const segments = segmentPart ? segmentPart.split(/\s+/).map(Number).filter((n) => !Number.isNaN(n)) : [];
      return { round, segments };
    }).filter((entry) => Number.isFinite(entry.round) && entry.round > 0);
  };

  const parseEvents = (text) => {
    const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    return lines.map((line) => {
      const timeout = line.match(/timeout\s+after\s+round\s+(\d+)/i);
      if (timeout) return { type: "timeout", round: Number(timeout[1]) };
      const dupack = line.match(/(3|three)\s+duplicate\s+acks?\s+(in|at)\s+round\s+(\d+)/i);
      if (dupack) return { type: "dupack", round: Number(dupack[3]) };
      return null;
    }).filter(Boolean);
  };

  const buildAutoExercise = () => {
    const roundsCount = 8 + Math.floor(Math.random() * 5);
    const initialCwnd = 1 + Math.floor(Math.random() * 2);
    const initialSsthresh = 6 + Math.floor(Math.random() * 6);
    const mss = 100;
    let cwnd = initialCwnd;
    let ssthresh = initialSsthresh;
    let nextSeq = 1;
    const rounds = [];
    const events = [];

    for (let r = 1; r <= roundsCount; r += 1) {
      const packets = [];
      for (let i = 0; i < cwnd; i += 1) {
        packets.push({ id: nextSeq, retransmit: false });
        nextSeq += 1;
      }
      const eventRoll = Math.random();
      let event = null;
      if (r > 3 && eventRoll > 0.78) event = { type: "timeout", round: r };
      else if (r > 4 && eventRoll > 0.6) event = { type: "dupack", round: r };
      if (event) events.push(event);

      const phase = cwnd < ssthresh ? "slow" : "avoid";
      rounds.push({ round: r, packets, cwnd, ssthresh, phase, event });

      if (event?.type === "timeout") {
        ssthresh = Math.max(2, Math.floor(cwnd / 2));
        cwnd = 1;
      } else if (event?.type === "dupack") {
        ssthresh = Math.max(2, Math.floor(cwnd / 2));
        cwnd = ssthresh;
      } else if (cwnd < ssthresh) {
        cwnd *= 2;
      } else {
        cwnd += 1;
      }
    }

    events.forEach((event) => {
      const target = rounds.find((round) => round.round === event.round + 1);
      if (target && target.packets.length > 0) {
        target.packets[0].retransmit = true;
      }
    });

    return { mss, initialCwnd, initialSsthresh, rounds, events };
  };

  const analyzeRounds = (roundEntries, events, initialCwnd, initialSsthresh) => {
    const eventMap = new Map(events.map((ev) => [ev.round, ev]));
    const rounds = roundEntries.map((entry, index) => {
      const cwnd = entry.segments.length || (initialCwnd || 1);
      const event = eventMap.get(entry.round) || null;
      return {
        round: entry.round,
        packets: entry.segments.map((id) => ({ id, retransmit: false })),
        cwnd,
        ssthresh: initialSsthresh,
        phase: cwnd < initialSsthresh ? "slow" : "avoid",
        event
      };
    });

    let ssthresh = initialSsthresh;
    rounds.forEach((round) => {
      round.ssthresh = ssthresh;
      if (round.event?.type === "timeout") {
        ssthresh = Math.max(2, Math.floor(round.cwnd / 2));
      }
      if (round.event?.type === "dupack") {
        ssthresh = Math.max(2, Math.floor(round.cwnd / 2));
      }
    });

    events.forEach((event) => {
      const target = rounds.find((round) => round.round === event.round + 1);
      if (target && target.packets.length > 0) {
        target.packets[0].retransmit = true;
      }
    });

    return { rounds, events };
  };

  const buildExplanation = (analysis) => {
    const steps = [];
    const slowRounds = analysis.rounds.filter((r) => r.phase === "slow").map((r) => r.round);
    const avoidRounds = analysis.rounds.filter((r) => r.phase === "avoid").map((r) => r.round);
    if (slowRounds.length) {
      steps.push({
        title: "Step 1: Identify Slow Start",
        body: `Slow Start rounds: ${slowRounds.join(", ")}. cwnd grows rapidly while below ssthresh.`
      });
    }
    if (avoidRounds.length) {
      steps.push({
        title: "Step 2: Identify Congestion Avoidance",
        body: `Congestion Avoidance rounds: ${avoidRounds.join(", ")}. cwnd increases linearly.`
      });
    }
    analysis.events.forEach((event, index) => {
      const round = analysis.rounds.find((r) => r.round === event.round);
      if (!round) return;
      if (event.type === "timeout") {
        steps.push({
          title: `Step ${index + 3}: Timeout at round ${event.round}`,
          body: `Timeout detected after round ${event.round}. ssthresh = cwnd/2 = ${Math.max(2, Math.floor(round.cwnd / 2))} MSS, cwnd resets to 1 MSS.`
        });
      } else {
        steps.push({
          title: `Step ${index + 3}: Triple duplicate ACK at round ${event.round}`,
          body: `Fast retransmit at round ${event.round}. ssthresh = cwnd/2 = ${Math.max(2, Math.floor(round.cwnd / 2))} MSS, cwnd drops to ssthresh.`
        });
      }
    });
    return steps;
  };

  const buildQuestions = (analysis, mss) => {
    const slowRounds = analysis.rounds.filter((r) => r.phase === "slow").map((r) => r.round);
    const ssthreshChanges = analysis.events.map((ev) => {
      const round = analysis.rounds.find((r) => r.round === ev.round);
      return round ? `round ${ev.round}: ${Math.max(2, Math.floor(round.cwnd / 2))} MSS` : null;
    }).filter(Boolean);
    const dupRound = analysis.events.find((ev) => ev.type === "dupack")?.round || "none";
    const totalPackets = analysis.rounds.reduce((sum, round) => sum + round.packets.filter((p) => !p.retransmit).length, 0);
    const bytesSent = totalPackets * mss;
    const sampleRound = analysis.rounds[Math.floor(analysis.rounds.length / 2)];

    return [
      { question: "In which rounds is Slow Start executed?", answer: slowRounds.join(", ") || "none" },
      { question: "When does ssthresh change and what is its value?", answer: ssthreshChanges.join("; ") || "none" },
      { question: "In which round do 3 duplicate ACKs occur?", answer: String(duproundToText(dupRound)) },
      { question: "How many bytes are sent excluding retransmissions?", answer: String(bytesSent) },
      { question: `What are cwnd and ssthresh in round ${sampleRound.round}?`, answer: `cwnd ${sampleRound.cwnd} MSS, ssthresh ${sampleRound.ssthresh} MSS` }
    ];
  };

  const duproundToText = (dupRound) => (dupRound === "none" ? "none" : dupRound);

  const renderTimeline = (analysis) => {
    el.timeline.innerHTML = "";
    analysis.rounds.forEach((round) => {
      const row = document.createElement("div");
      row.className = "cc-round";
      const label = document.createElement("div");
      label.className = "cc-round-label";
      label.textContent = `RTT ${round.round}`;
      const packets = document.createElement("div");
      packets.className = "cc-packets";
      round.packets.forEach((packet) => {
        const node = document.createElement("div");
        node.className = "cc-packet";
        if (round.phase === "slow") node.classList.add("slow");
        if (round.phase === "avoid") node.classList.add("avoid");
        if (packet.retransmit) node.classList.add("rtx");
        node.textContent = packet.id;
        packets.appendChild(node);
      });
      if (round.event) {
        const eventTag = document.createElement("div");
        eventTag.className = "hint-text";
        eventTag.textContent = round.event.type === "timeout" ? "Timeout" : "3 duplicate ACKs";
        packets.appendChild(eventTag);
      }
      row.appendChild(label);
      row.appendChild(packets);
      el.timeline.appendChild(row);
    });
  };

  const renderChart = (analysis) => {
    const labels = analysis.rounds.map((r) => `RTT ${r.round}`);
    const data = analysis.rounds.map((r) => r.cwnd);
    if (state.chart) state.chart.destroy();
    state.chart = new Chart(el.chart, {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: "cwnd (MSS)",
          data,
          borderColor: "#2f6ea3",
          backgroundColor: "rgba(47, 110, 163, 0.2)",
          tension: 0.2,
          fill: true
        }]
      },
      options: {
        responsive: true,
        scales: {
          y: { title: { display: true, text: "cwnd (MSS)" } },
          x: { title: { display: true, text: "RTT" } }
        }
      }
    });
  };

  const renderExplanation = (analysis) => {
    const steps = buildExplanation(analysis);
    el.explanation.innerHTML = "";
    steps.forEach((step) => {
      const details = document.createElement("details");
      if (el.learning.checked || state.showSolution) details.open = true;
      const summary = document.createElement("summary");
      summary.textContent = step.title;
      const body = document.createElement("p");
      body.textContent = step.body;
      details.appendChild(summary);
      details.appendChild(body);
      el.explanation.appendChild(details);
    });
  };

  const renderQuestions = (analysis, mss) => {
    const questions = buildQuestions(analysis, mss);
    el.questions.innerHTML = "";
    questions.forEach((item, index) => {
      const card = document.createElement("div");
      card.className = "question-card";
      const prompt = document.createElement("div");
      prompt.textContent = item.question;
      const input = document.createElement("input");
      input.type = "text";
      input.placeholder = "Your answer";
      const hint = document.createElement("div");
      hint.className = "hint-text";
      const actions = document.createElement("div");
      actions.className = "question-actions";
      const checkBtn = document.createElement("button");
      checkBtn.textContent = "Check";
      const revealBtn = document.createElement("button");
      revealBtn.textContent = "Reveal";

      checkBtn.addEventListener("click", () => {
        const ok = input.value.trim().toLowerCase() === item.answer.toLowerCase();
        hint.textContent = ok ? "Correct." : `Not quite. Expected: ${item.answer}`;
      });
      revealBtn.addEventListener("click", () => {
        input.value = item.answer;
        hint.textContent = `Answer: ${item.answer}`;
      });

      if (el.learning.checked || state.showSolution) {
        input.value = item.answer;
        hint.textContent = `Answer: ${item.answer}`;
      }

      actions.appendChild(checkBtn);
      actions.appendChild(revealBtn);
      card.appendChild(prompt);
      card.appendChild(input);
      card.appendChild(actions);
      card.appendChild(hint);
      el.questions.appendChild(card);
    });
  };

  const solve = () => {
    const mss = Number(el.mss.value) || 100;
    const initialCwnd = Number(el.cwnd.value) || 1;
    const initialSsthresh = Number(el.ssthresh.value) || 8;
    const roundEntries = parseRounds(el.rounds.value);
    const events = parseEvents(el.events.value);

    if (!roundEntries.length) {
      el.rounds.value = "1 | 1\n2 | 2 3\n3 | 4 5 6\n4 | 7 8\n5 | 9";
    }

    const analysis = analyzeRounds(roundEntries.length ? roundEntries : parseRounds(el.rounds.value), events, initialCwnd, initialSsthresh);
    state.analysis = analysis;
    renderTimeline(analysis);
    renderChart(analysis);
    renderExplanation(analysis);
    renderQuestions(analysis, mss);
  };

  const generate = () => {
    const exercise = buildAutoExercise();
    el.mss.value = exercise.mss;
    el.cwnd.value = exercise.initialCwnd;
    el.ssthresh.value = exercise.initialSsthresh;
    el.rounds.value = exercise.rounds.map((round) => `${round.round} | ${round.packets.map((p) => p.id).join(" ")}`).join("\n");
    el.events.value = exercise.events.map((ev) => ev.type === "timeout" ? `Timeout after round ${ev.round}` : `3 duplicate ACKs in round ${ev.round}`).join("\n");
    state.showSolution = false;
  };

  const showSolution = () => {
    state.showSolution = true;
    if (state.analysis) {
      renderExplanation(state.analysis);
      renderQuestions(state.analysis, Number(el.mss.value) || 100);
    }
  };

  const bind = () => {
    el.generate.addEventListener("click", generate);
    el.solve.addEventListener("click", () => {
      state.showSolution = false;
      solve();
    });
    el.showSolution.addEventListener("click", showSolution);
  };

  const init = () => {
    bind();
  };

  return { init };
})();

document.addEventListener("DOMContentLoaded", () => {
  if (window.Chart) CongestionModule.init();
});
