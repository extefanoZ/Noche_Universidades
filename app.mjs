import engineeringBank from './data/evento.json' with { type: 'json' };
import generalBank from './data/evento-general.json' with { type: 'json' };
import { createAdmin } from './admin.mjs';
import {
  AUDIENCES,
  QUESTION_COUNT,
  SECONDS_PER_QUESTION,
  instagramHandle,
  isValidEngineeringRound,
  pointsFor,
} from './js/evento-reglas.mjs';

const banks = new Map([
  ['/data/evento.json', engineeringBank],
  ['/data/evento-general.json', generalBank],
]);
const audienceQuestions = {
  general: new Map(generalBank.map((question) => [question.id, question])),
  ingenieria: new Map(engineeringBank.map((question) => [question.id, question])),
};

const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

async function readBody(request) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks).toString('utf8');
      length += value.byteLength;
      if (length > 4096) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

function scoreResult(audience, answers) {
  const bankQuestions = audienceQuestions[audience];
  if (!bankQuestions || !Array.isArray(answers) || answers.length !== QUESTION_COUNT) return null;
  let score = 0;
  let streak = 0;
  const seen = new Set();
  const selectedQuestions = [];
  for (const answer of answers) {
    const question = bankQuestions.get(answer?.questionId);
    if (!question || seen.has(question.id)) return null;
    const { choice, seconds } = answer;
    if (!Number.isInteger(seconds) || seconds < 0 || seconds > SECONDS_PER_QUESTION) return null;
    if (choice === null ? seconds !== 0 : (seconds === 0 || !Number.isInteger(choice) || choice < 0 || choice >= question.opciones.length)) {
      return null;
    }
    seen.add(question.id);
    selectedQuestions.push(question);
    streak = choice === question.respuesta ? streak + 1 : 0;
    if (streak) score += pointsFor(seconds, streak, question.complejidad);
  }
  if (audience === 'ingenieria' && !isValidEngineeringRound(selectedQuestions)) return null;
  return score;
}

async function receiveResult(request, store) {
  let result;
  try {
    const body = await readBody(request);
    if (body === null) return json({ error: 'Resultado demasiado grande' }, 413);
    result = JSON.parse(body);
  } catch {
    return json({ error: 'Resultado inválido' }, 400);
  }

  const id = result?.id;
  const name = typeof result?.name === 'string' ? result.name.trim() : '';
  const audience = result?.audience === undefined && typeof result?.phone === 'string' ? 'general' : result?.audience;
  const instagram = instagramHandle(result?.instagram === undefined ? '' : result.instagram);
  const score = AUDIENCES.includes(audience) ? scoreResult(audience, result?.answers) : null;
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) ||
      !name || name.length > 40 || !AUDIENCES.includes(audience) || !instagram || score === null) {
    return json({ error: 'Resultado inválido' }, 400);
  }
  await store.saveResult({ id, name, audience, instagram, score });
  return json({ ok: true });
}

function buildUniqueRanking(contacts) {
  const ranking = Object.fromEntries(AUDIENCES.map((audience) => [audience, []]));
  const seen = Object.fromEntries(AUDIENCES.map((audience) => [audience, new Set()]));
  for (const row of contacts) {
    if (!AUDIENCES.includes(row.audience)) continue;
    const list = ranking[row.audience];
    if (list.length >= 50) continue;
    const key = String(row.instagram ?? '').trim().toLowerCase();
    if (!key || seen[row.audience].has(key)) continue;
    seen[row.audience].add(key);
    list.push({ name: row.name, score: row.score });
  }
  return ranking;
}

export function createApp({ store, password, secureCookies = false }) {
  const handleAdmin = createAdmin({ password, readBody, store, secureCookies });
  return async (request, pathname = new URL(request.url).pathname) => {
    const { method } = request;
    try {
      if (pathname === '/admin' || pathname.startsWith('/admin/')) {
        return await handleAdmin(request, pathname);
      }
      if (pathname === '/api/resultados' && method === 'POST') return await receiveResult(request, store);
      if (pathname === '/api/ranking' && method === 'GET') {
        return json(buildUniqueRanking(await store.listContacts()));
      }
      if (banks.has(pathname) && method === 'GET') return json(banks.get(pathname));
      return null;
    } catch (error) {
      console.error('Error en la ruta del juego:', error.message);
      return json({ error: 'El servicio no está disponible en este momento' }, 503);
    }
  };
}
