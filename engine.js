const TcpEngine = (() => {
  const FLAG_LABELS = ["SYN", "ACK", "FIN", "RST"];

  const makeSegment = (params) => ({
    id: params.id,
    from: params.from,
    to: params.to,
    tick: params.tick,
    seq: params.seq ?? null,
    ack: params.ack ?? null,
    window: params.window ?? null,
    data: params.data ?? 0,
    flags: params.flags || [],
    lost: params.lost || false,
    given: params.given || false,
    expected: params.expected || null,
    hint: params.hint || ""
  });

  const computeAck = (receivedSeq, dataSize, flags) => {
    let ack = receivedSeq + dataSize;
    if (flags.includes("SYN")) ack += 1;
    if (flags.includes("FIN")) ack += 1;
    return ack;
  };

  const defaultHint = (segment) => {
    if (!segment) return "Check the TCP rules for seq/ack/window.";
    if (segment.flags.includes("FIN")) return "FIN consumes 1 sequence number.";
    if (segment.flags.includes("SYN")) return "SYN consumes 1 sequence number.";
    if (segment.data > 0) return "ack should be seq_received + data_size.";
    return "Verify seq/ack against the latest received data.";
  };

  const buildScenario = (config) => {
    const segments = [];
    let tick = 1;
    let seqA = 1000;
    let seqB = 2000;
    let nextAckA = 0;
    let nextAckB = 0;
    let winA = config.winA;
    let winB = config.winB;
    let remainingA = config.bytesA;
    let remainingB = config.bytesB;
    let cwndA = config.enableCwnd ? Math.max(1, config.cwndInit || 1) : Infinity;
    let cwndB = config.enableCwnd ? Math.max(1, config.cwndInit || 1) : Infinity;
    let ssthreshA = 8;
    let ssthreshB = 8;
    const outstanding = { A: [], B: [] };

    const record = (segment) => {
      segment.expected = {
        seq: segment.seq,
        ack: segment.ack,
        window: segment.window,
        data: segment.data,
        flags: [...segment.flags]
      };
      segment.hint = defaultHint(segment);
      segments.push(segment);
    };

    const sendData = (from, bytes, flags = ["ACK"]) => {
      const to = from === "A" ? "B" : "A";
      const seq = from === "A" ? seqA : seqB;
      const ack = from === "A" ? nextAckA : nextAckB;
      const window = from === "A" ? winA : winB;
      const lost = config.randomLoss && config.lossTick === tick;
      const data = bytes;
      const segment = makeSegment({
        id: `seg-${segments.length + 1}`,
        from,
        to,
        tick,
        seq,
        ack,
        window,
        data,
        flags,
        lost,
        given: segments.length % 3 === 0
      });
      record(segment);
      if (from === "A") {
        seqA += data + (flags.includes("SYN") ? 1 : 0) + (flags.includes("FIN") ? 1 : 0);
        outstanding.A.push({ tick, bytes: data, seq: segment.seq, flags: segment.flags });
      } else {
        seqB += data + (flags.includes("SYN") ? 1 : 0) + (flags.includes("FIN") ? 1 : 0);
        outstanding.B.push({ tick, bytes: data, seq: segment.seq, flags: segment.flags });
      }
      return segment;
    };

    const ackData = (from, received) => {
      const to = from === "A" ? "B" : "A";
      const seq = from === "A" ? seqA : seqB;
      const ackValue = computeAck(received.seq, received.data, received.flags);
      if (from === "A") nextAckA = ackValue;
      else nextAckB = ackValue;
      const window = from === "A" ? winA : winB;
      record(makeSegment({
        id: `seg-${segments.length + 1}`,
        from,
        to,
        tick,
        seq,
        ack: ackValue,
        window,
        data: 0,
        flags: ["ACK"],
        given: segments.length % 2 === 0
      }));
    };

    const maybeRtx = (from) => {
      const queue = outstanding[from];
      if (queue.length === 0) return null;
      const oldest = queue[0];
      if (tick - oldest.tick < config.rtxTimeout) return null;
      const to = from === "A" ? "B" : "A";
      const seq = oldest.seq;
      const ack = from === "A" ? nextAckA : nextAckB;
      const window = from === "A" ? winA : winB;
      const segment = makeSegment({
        id: `seg-${segments.length + 1}`,
        from,
        to,
        tick,
        seq,
        ack,
        window,
        data: oldest.bytes,
        flags: oldest.flags,
        lost: false,
        given: segments.length % 3 === 1
      });
      segment.hint = `RTX fires at tick ${tick} (sent at tick ${oldest.tick} + timeout ${config.rtxTimeout}).`;
      record(segment);
      return segment;
    };

    const congestionAdjust = (from, event) => {
      if (!config.enableCwnd) return;
      if (from === "A") {
        if (event === "ack") cwndA = cwndA < ssthreshA ? cwndA * 2 : cwndA + 1;
        if (event === "triple") { ssthreshA = Math.max(2, Math.floor(cwndA / 2)); cwndA = ssthreshA; }
        if (event === "timeout") { ssthreshA = Math.max(2, Math.floor(cwndA / 2)); cwndA = 1; }
      } else {
        if (event === "ack") cwndB = cwndB < ssthreshB ? cwndB * 2 : cwndB + 1;
        if (event === "triple") { ssthreshB = Math.max(2, Math.floor(cwndB / 2)); cwndB = ssthreshB; }
        if (event === "timeout") { ssthreshB = Math.max(2, Math.floor(cwndB / 2)); cwndB = 1; }
      }
    };

    const sendWindowedData = (from) => {
      const remaining = from === "A" ? remainingA : remainingB;
      if (remaining <= 0) return 0;
      const windowLimit = from === "A" ? winA : winB;
      const cwndLimit = from === "A" ? cwndA : cwndB;
      const bytesToSend = Math.min(remaining, windowLimit, cwndLimit * config.segmentSize);
      const segmentsCount = Math.ceil(bytesToSend / config.segmentSize);
      for (let i = 0; i < segmentsCount; i += 1) {
        const chunk = Math.min(config.segmentSize, remaining - i * config.segmentSize);
        if (chunk <= 0) break;
        sendData(from, chunk, ["ACK"]);
      }
      return bytesToSend;
    };

    const handleLossEffect = (segment) => {
      if (!segment.lost) return;
      segment.hint = "Segment lost in transit. Receiver does not advance ack.";
      segment.window = segment.window;
    };

    // Handshake
    const syn = sendData("A", 0, ["SYN"]);
    tick += 1;
    const synAck = sendData("B", 0, ["SYN", "ACK"]);
    nextAckB = computeAck(syn.seq, syn.data, syn.flags);
    tick += 1;
    const ack = sendData("A", 0, ["ACK"]);
    nextAckA = computeAck(synAck.seq, synAck.data, synAck.flags);
    tick += 1;

    const maxTicks = 18;
    while (tick <= maxTicks && (remainingA > 0 || remainingB > 0)) {
      if (config.firstSender === "simul") {
        const sentA = sendWindowedData("A");
        const sentB = sendWindowedData("B");
        remainingA -= sentA;
        remainingB -= sentB;
      } else if (config.firstSender === "A") {
        const sentA = sendWindowedData("A");
        remainingA -= sentA;
        if (remainingB > 0) {
          const sentB = sendWindowedData("B");
          remainingB -= sentB;
        }
      } else {
        const sentB = sendWindowedData("B");
        remainingB -= sentB;
        if (remainingA > 0) {
          const sentA = sendWindowedData("A");
          remainingA -= sentA;
        }
      }
      const lastSegments = segments.slice(-2);
      lastSegments.forEach((seg) => {
        handleLossEffect(seg);
        if (!seg.lost) {
          ackData(seg.to, seg);
          congestionAdjust(seg.from, "ack");
          outstanding[seg.from] = outstanding[seg.from].filter((out) => out.seq + out.bytes <= seg.seq);
        }
      });
      maybeRtx("A");
      maybeRtx("B");
      tick += 1;
    }

    if (config.type === "teardown" || config.type === "combined") {
      const finA = sendData("A", 0, ["FIN", "ACK"]);
      tick += 1;
      ackData("B", finA);
      tick += 1;
      const finB = sendData("B", 0, ["FIN", "ACK"]);
      tick += 1;
      ackData("A", finB);
    }

    return {
      segments,
      ticks: Math.max(tick, 10)
    };
  };

  return {
    FLAG_LABELS,
    buildScenario
  };
})();
