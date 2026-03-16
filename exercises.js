const ExerciseLibrary = (() => {
  const TYPES = ["basic", "flow", "loss", "congestion", "simul", "teardown", "combined"];
  const DIFFICULTY_PROFILES = {
    beginner: {
      lossChance: 0,
      enableCwnd: false,
      bytesRange: [200, 400],
      segmentSize: 100,
      rtx: 5
    },
    intermediate: {
      lossChance: 0.6,
      enableCwnd: false,
      bytesRange: [300, 600],
      segmentSize: 100,
      rtx: 4
    },
    advanced: {
      lossChance: 0.8,
      enableCwnd: true,
      bytesRange: [400, 800],
      segmentSize: 100,
      rtx: 3
    }
  };

  const baseExercise = {
    type: "basic",
    bytesA: 300,
    bytesB: 200,
    segmentSize: 100,
    winA: 300,
    winB: 300,
    rtxTimeout: 4,
    lossTick: 5,
    randomLoss: true,
    enableCwnd: false,
    cwndInit: 1,
    firstSender: "A"
  };

  const randBetween = (min, max) => {
    const span = max - min;
    return min + Math.floor(Math.random() * (span + 1));
  };

  const pick = (items) => items[Math.floor(Math.random() * items.length)];

  const makeRandom = (type, difficulty) => {
    const profile = DIFFICULTY_PROFILES[difficulty] || DIFFICULTY_PROFILES.beginner;
    const bytesA = randBetween(profile.bytesRange[0], profile.bytesRange[1]);
    const bytesB = randBetween(profile.bytesRange[0] / 2, profile.bytesRange[1]);
    const lossActive = Math.random() < profile.lossChance;
    return {
      ...baseExercise,
      type: type === "any" ? pick(TYPES) : type,
      bytesA: Math.round(bytesA / profile.segmentSize) * profile.segmentSize,
      bytesB: Math.round(bytesB / profile.segmentSize) * profile.segmentSize,
      segmentSize: profile.segmentSize,
      winA: profile.segmentSize * 3,
      winB: profile.segmentSize * 3,
      rtxTimeout: profile.rtx,
      lossTick: randBetween(4, 9),
      randomLoss: lossActive,
      enableCwnd: profile.enableCwnd,
      cwndInit: profile.enableCwnd ? 1 : 0,
      firstSender: pick(["A", "B", "simul"])
    };
  };

  return {
    baseExercise,
    makeRandom
  };
})();
