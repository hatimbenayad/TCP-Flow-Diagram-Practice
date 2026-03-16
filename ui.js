const TcpUI = (() => {
  const state = {
    config: null,
    exercise: null,
    selectedSegmentId: null
  };

  const el = {
    canvas: document.getElementById("diagramCanvas"),
    summary: document.getElementById("summaryPanel"),
    score: document.getElementById("scoreValue"),
    checkAll: document.getElementById("checkAllBtn"),
    reset: document.getElementById("resetAnswersBtn"),
    check: document.getElementById("checkBtn"),
    reveal: document.getElementById("revealBtn"),
    showAnswers: document.getElementById("showAnswersBtn"),
    editor: document.getElementById("segmentEditor"),
    editSeq: document.getElementById("editSeq"),
    editAck: document.getElementById("editAck"),
    editWin: document.getElementById("editWin"),
    editData: document.getElementById("editData"),
    flagSyn: document.getElementById("flagSyn"),
    flagAck: document.getElementById("flagAck"),
    flagFin: document.getElementById("flagFin"),
    flagRst: document.getElementById("flagRst"),
    saveSegment: document.getElementById("saveSegmentBtn"),
    newExercise: document.getElementById("newExerciseBtn"),
    startExercise: document.getElementById("startExerciseBtn"),
    type: document.getElementById("exerciseType"),
    difficulty: document.getElementById("difficulty"),
    segmentSize: document.getElementById("segmentSize"),
    bytesA: document.getElementById("bytesA"),
    bytesB: document.getElementById("bytesB"),
    winA: document.getElementById("winA"),
    winB: document.getElementById("winB"),
    rtx: document.getElementById("rtx"),
    lossTick: document.getElementById("lossTick"),
    randomLoss: document.getElementById("randomLoss"),
    enableCwnd: document.getElementById("enableCwnd"),
    cwnd: document.getElementById("cwnd"),
    firstSender: document.getElementById("firstSender"),
    theoryPanel: document.getElementById("theoryPanel"),
    toggleTheory: document.getElementById("toggleTheoryBtn"),
    closeTheory: document.getElementById("closeTheoryBtn")
  };

  const readConfig = () => ({
    type: el.type.value,
    bytesA: Number(el.bytesA.value),
    bytesB: Number(el.bytesB.value),
    segmentSize: Number(el.segmentSize.value),
    winA: Number(el.winA.value),
    winB: Number(el.winB.value),
    rtxTimeout: Number(el.rtx.value),
    lossTick: Number(el.lossTick.value),
    randomLoss: el.randomLoss.checked,
    enableCwnd: el.enableCwnd.checked,
    cwndInit: Number(el.cwnd.value),
    firstSender: el.firstSender.value
  });

  const updateSummary = (config) => {
    el.summary.innerHTML = `
      <p><strong>Type:</strong> ${config.type}</p>
      <p><strong>Bytes A:</strong> ${config.bytesA} B</p>
      <p><strong>Bytes B:</strong> ${config.bytesB} B</p>
      <p><strong>Segment size:</strong> ${config.segmentSize} B</p>
      <p><strong>Windows:</strong> A ${config.winA} B, B ${config.winB} B</p>
      <p><strong>RTX:</strong> ${config.rtxTimeout} ticks</p>
      <p><strong>Loss:</strong> ${config.randomLoss ? "random" : `tick ${config.lossTick}`}</p>
      <p><strong>Congestion control:</strong> ${config.enableCwnd ? `on (cwnd ${config.cwndInit})` : "off"}</p>
      <p><strong>First sender:</strong> ${config.firstSender}</p>
    `;
  };

  const render = () => {
    const { segments, ticks } = state.exercise;
    el.canvas.innerHTML = "";
    const timeline = document.createElement("div");
    timeline.className = "timeline";
    el.canvas.appendChild(timeline);

    for (let t = 1; t <= ticks; t += 1) {
      const row = document.createElement("div");
      row.className = "segment-row";
      const cellA = document.createElement("div");
      cellA.className = "segment-cell";
      const cellTick = document.createElement("div");
      cellTick.className = "segment-cell tick";
      cellTick.textContent = t;
      const cellB = document.createElement("div");
      cellB.className = "segment-cell";

      const rowSegments = segments.filter((seg) => seg.tick === t);
      rowSegments.forEach((seg) => {
        const targetCell = seg.from === "A" ? cellA : cellB;
        if (seg.lost) {
          const loss = document.createElement("div");
          loss.className = "loss-marker";
          loss.textContent = "■";
          targetCell.appendChild(loss);
          return;
        }
        const box = buildSegmentBox(seg);
        targetCell.appendChild(box);
        const arrow = document.createElement("div");
        arrow.className = `arrow ${seg.from === "A" ? "" : "left"}`;
        targetCell.appendChild(arrow);
      });

      row.appendChild(cellA);
      row.appendChild(cellTick);
      row.appendChild(cellB);
      el.canvas.appendChild(row);
    }
    updateScore();
  };

  const buildSegmentBox = (segment) => {
    const box = document.createElement("div");
    const statusClass = segment.status ? ` ${segment.status}` : "";
    box.className = `segment-box ${segment.given ? "given" : "empty"}${statusClass}`;
    box.dataset.segmentId = segment.id;
    if (!segment.given) {
      box.addEventListener("click", () => openEditor(segment.id));
    }

    const fields = {
      seq: segment.given ? segment.seq : segment.user?.seq,
      ack: segment.given ? segment.ack : segment.user?.ack,
      window: segment.given ? segment.window : segment.user?.window,
      data: segment.given ? segment.data : segment.user?.data,
      flags: segment.given ? segment.flags : segment.user?.flags
    };

    box.appendChild(makeField("Seq", fields.seq));
    box.appendChild(makeField("Ack", fields.ack));
    box.appendChild(makeField("Win", fields.window));
    box.appendChild(makeField("Data", fields.data));
    box.appendChild(makeField("Flags", (fields.flags || []).join("|")));
    return box;
  };

  const makeField = (label, value) => {
    const line = document.createElement("div");
    line.className = "field";
    const labelEl = document.createElement("span");
    labelEl.className = "label";
    labelEl.textContent = label;
    const valueEl = document.createElement("span");
    valueEl.className = "value";
    valueEl.textContent = value ?? "";
    line.appendChild(labelEl);
    line.appendChild(valueEl);
    return line;
  };

  const openEditor = (segmentId) => {
    const segment = state.exercise.segments.find((seg) => seg.id === segmentId);
    if (!segment || segment.given) return;
    state.selectedSegmentId = segmentId;
    el.editSeq.value = segment.user?.seq ?? "";
    el.editAck.value = segment.user?.ack ?? "";
    el.editWin.value = segment.user?.window ?? "";
    el.editData.value = segment.user?.data ?? "";
    el.flagSyn.checked = segment.user?.flags?.includes("SYN") || false;
    el.flagAck.checked = segment.user?.flags?.includes("ACK") || false;
    el.flagFin.checked = segment.user?.flags?.includes("FIN") || false;
    el.flagRst.checked = segment.user?.flags?.includes("RST") || false;
    el.editor.showModal();
  };

  const saveSegment = () => {
    const segment = state.exercise.segments.find((seg) => seg.id === state.selectedSegmentId);
    if (!segment) return;
    segment.user = {
      seq: Number(el.editSeq.value),
      ack: Number(el.editAck.value),
      window: Number(el.editWin.value),
      data: Number(el.editData.value),
      flags: collectFlags()
    };
    segment.status = null;
    render();
  };

  const collectFlags = () => {
    const flags = [];
    if (el.flagSyn.checked) flags.push("SYN");
    if (el.flagAck.checked) flags.push("ACK");
    if (el.flagFin.checked) flags.push("FIN");
    if (el.flagRst.checked) flags.push("RST");
    return flags;
  };

  const validateSegment = (segment) => {
    if (!segment.user) return { ok: false, hint: "Fill in all fields." };
    const expected = segment.expected;
    const fields = ["seq", "ack", "window", "data"];
    for (const field of fields) {
      if (Number(segment.user[field]) !== Number(expected[field])) {
        return { ok: false, hint: segment.hint || `Check ${field}.` };
      }
    }
    const expectedFlags = expected.flags.sort().join(",");
    const userFlags = (segment.user.flags || []).sort().join(",");
    if (expectedFlags !== userFlags) {
      return { ok: false, hint: "Flags mismatch." };
    }
    return { ok: true };
  };

  const checkSelected = () => {
    if (!state.selectedSegmentId) return;
    const segment = state.exercise.segments.find((seg) => seg.id === state.selectedSegmentId);
    if (!segment || segment.given) return;
    const result = validateSegment(segment);
    segment.status = result.ok ? "correct" : "wrong";
    segment.hintMessage = result.hint;
    render();
    if (!result.ok) alert(result.hint);
  };

  const checkAll = () => {
    state.exercise.segments.forEach((segment) => {
      if (segment.given || segment.lost) return;
      const result = validateSegment(segment);
      segment.status = result.ok ? "correct" : "wrong";
      segment.hintMessage = result.hint;
    });
    render();
  };

  const revealSelected = () => {
    if (!state.selectedSegmentId) return;
    const segment = state.exercise.segments.find((seg) => seg.id === state.selectedSegmentId);
    if (!segment || segment.given) return;
    segment.user = { ...segment.expected };
    segment.status = "correct";
    render();
  };

  const showAllAnswers = () => {
    state.exercise.segments.forEach((segment) => {
      if (segment.given || segment.lost) return;
      segment.user = { ...segment.expected };
      segment.status = "correct";
    });
    render();
  };

  const updateScore = () => {
    const targets = state.exercise.segments.filter((seg) => !seg.given && !seg.lost);
    const correct = targets.filter((seg) => seg.status === "correct").length;
    el.score.textContent = `${correct}/${targets.length}`;
  };

  const resetAnswers = () => {
    state.exercise.segments.forEach((seg) => {
      if (!seg.given) {
        seg.user = null;
        seg.status = null;
      }
    });
    render();
  };

  const loadExercise = (config) => {
    state.config = config;
    state.exercise = TcpEngine.buildScenario(config);
    updateSummary(config);
    render();
  };

  const wireEvents = () => {
    el.saveSegment.addEventListener("click", (event) => {
      event.preventDefault();
      saveSegment();
      el.editor.close();
    });
    el.check.addEventListener("click", checkSelected);
    el.reveal.addEventListener("click", revealSelected);
    el.checkAll.addEventListener("click", checkAll);
    el.reset.addEventListener("click", resetAnswers);
    el.showAnswers.addEventListener("click", showAllAnswers);
    el.newExercise.addEventListener("click", () => {
      const config = ExerciseLibrary.makeRandom(el.type.value, el.difficulty.value);
      loadExercise(config);
    });
    el.startExercise.addEventListener("click", () => {
      const config = readConfig();
      loadExercise(config);
    });
    el.toggleTheory.addEventListener("click", () => {
      el.theoryPanel.classList.toggle("hidden");
    });
    el.closeTheory.addEventListener("click", () => {
      el.theoryPanel.classList.add("hidden");
    });
  };

  const init = () => {
    wireEvents();
    loadExercise(ExerciseLibrary.baseExercise);
  };

  return { init };
})();

document.addEventListener("DOMContentLoaded", () => {
  TcpUI.init();
});
