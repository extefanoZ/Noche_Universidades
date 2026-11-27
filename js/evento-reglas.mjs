export const QUESTION_COUNT = 10;
export const SECONDS_PER_QUESTION = 60;
export const AUDIENCES = ['general', 'ingenieria'];

export const BLOCK_LABELS = Object.freeze({
  institucional: 'Cultura institucional',
  fisica: 'Física',
  analisis: 'Análisis Matemático',
  algebra: 'Álgebra y Geometría Analítica',
  transversales: 'Conocimientos transversales de Ingeniería',
});

export const COMPLEXITY_LABELS = Object.freeze({
  baja: 'Baja',
  media: 'Media',
  'media-alta': 'Media/alta',
  alta: 'Alta',
});

export const COMPLEXITY_WEIGHTS = Object.freeze({
  baja: 1,
  media: 1.2,
  'media-alta': 1.4,
  alta: 1.6,
});

export const ENGINEERING_BLOCK_QUOTA = Object.freeze({
  institucional: 2,
  fisica: 2,
  analisis: 2,
  algebra: 2,
  transversales: 2,
});

export const ENGINEERING_COMPLEXITY_QUOTA = Object.freeze({
  baja: 3,
  media: 4,
  'media-alta': 2,
  alta: 1,
});

const COMPLEXITY_ORDER = ['alta', 'media-alta', 'baja', 'media'];
const BLOCK_KEYS = Object.keys(ENGINEERING_BLOCK_QUOTA);

export function shuffle(items, rng = Math.random) {
  const shuffled = [...items];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

export function complexityWeight(complexity) {
  return COMPLEXITY_WEIGHTS[complexity] ?? 1;
}

export function multiplier(streak) {
  return 1 + Math.max(0, streak - 2) / 4;
}

export function pointsFor(seconds, streak, complexity) {
  return Math.round(seconds * multiplier(streak) * complexityWeight(complexity) * 100);
}

export function isValidEngineeringRound(selectedQuestions) {
  if (!Array.isArray(selectedQuestions) || selectedQuestions.length !== QUESTION_COUNT) {
    return false;
  }
  const blockCounts = Object.fromEntries(BLOCK_KEYS.map((key) => [key, 0]));
  const complexityCounts = Object.fromEntries(Object.keys(ENGINEERING_COMPLEXITY_QUOTA).map((key) => [key, 0]));

  for (const question of selectedQuestions) {
    if (!question || !(question.bloque in blockCounts) || !(question.complejidad in complexityCounts)) {
      return false;
    }
    blockCounts[question.bloque]++;
    complexityCounts[question.complejidad]++;
  }

  for (const [block, expected] of Object.entries(ENGINEERING_BLOCK_QUOTA)) {
    if (blockCounts[block] !== expected) return false;
  }
  for (const [complexity, expected] of Object.entries(ENGINEERING_COMPLEXITY_QUOTA)) {
    if (complexityCounts[complexity] !== expected) return false;
  }
  return true;
}

export function selectRoundQuestions(audience, bank, rng = Math.random) {
  if (audience !== 'ingenieria') {
    return shuffle(bank, rng).slice(0, QUESTION_COUNT);
  }

  const pools = Object.fromEntries(
    BLOCK_KEYS.map((block) => [
      block,
      Object.fromEntries(COMPLEXITY_ORDER.map((complexity) => [complexity, []])),
    ]),
  );

  for (const question of bank) {
    if (pools[question.bloque]?.[question.complejidad]) {
      pools[question.bloque][question.complejidad].push(question);
    }
  }
  for (const block of BLOCK_KEYS) {
    for (const complexity of COMPLEXITY_ORDER) {
      pools[block][complexity] = shuffle(pools[block][complexity], rng);
    }
  }

  const slots = [];
  for (const complexity of COMPLEXITY_ORDER) {
    for (let count = 0; count < ENGINEERING_COMPLEXITY_QUOTA[complexity]; count++) {
      slots.push(complexity);
    }
  }

  const remainingBlock = { ...ENGINEERING_BLOCK_QUOTA };
  const cursor = Object.fromEntries(
    BLOCK_KEYS.map((block) => [
      block,
      Object.fromEntries(COMPLEXITY_ORDER.map((complexity) => [complexity, 0])),
    ]),
  );
  const picked = [];

  function assign(slotIndex) {
    if (slotIndex === slots.length) return true;
    const complexity = slots[slotIndex];
    const candidates = shuffle(
      BLOCK_KEYS.filter(
        (block) => remainingBlock[block] > 0 && cursor[block][complexity] < pools[block][complexity].length,
      ),
      rng,
    );

    for (const block of candidates) {
      const question = pools[block][complexity][cursor[block][complexity]];
      cursor[block][complexity]++;
      remainingBlock[block]--;
      picked.push(question);
      if (assign(slotIndex + 1)) return true;
      picked.pop();
      remainingBlock[block]++;
      cursor[block][complexity]--;
    }
    return false;
  }

  if (!assign(0)) {
    throw new Error('No se pudo armar una partida estratificada con el banco actual.');
  }
  return shuffle(picked, rng);
}

export function instagramHandle(value) {
  if (typeof value !== 'string') return null;
  const handle = value.trim().replace(/^@/, '');
  if (!value.trim()) return '';
  return /^[a-zA-Z0-9_.]{1,30}$/.test(handle) ? handle : null;
}
