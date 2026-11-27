import {
  AUDIENCES,
  BLOCK_LABELS,
  QUESTION_COUNT,
  SECONDS_PER_QUESTION,
  instagramHandle,
  multiplier,
  pointsFor,
  selectRoundQuestions,
  shuffle,
} from './evento-reglas.mjs';

const $ = (id) => document.getElementById(id);
const format = new Intl.NumberFormat('es-AR');
const queuePrefix = 'giesin-resultado-pendiente:';
const pending = new Map();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const fxColors = ['#d2f47e', '#ffd66e', '#86e5f3', '#ffa578', '#102a26', '#edbaff'];
const seenRanking = Object.fromEntries(AUDIENCES.map((audience) => [audience, new Map()]));
let rankingLoaded = false;
let banks, round, timer, deadline, answered, lastResultId;
let sending = false;
const savedLocally = new Set();

function renderMathText(element, text) {
  element.replaceChildren();
  const source = String(text ?? '');
  if (!source.includes('$') || typeof window.katex?.render !== 'function') {
    element.textContent = source;
    return;
  }
  const mathPattern = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g;
  let lastIndex = 0;
  let match;
  while ((match = mathPattern.exec(source)) !== null) {
    if (match.index > lastIndex) {
      element.append(document.createTextNode(source.slice(lastIndex, match.index)));
    }
    const displayMode = match[1] !== undefined;
    const expression = (displayMode ? match[1] : match[2]).trim();
    const container = document.createElement('span');
    try {
      window.katex.render(expression, container, { displayMode, throwOnError: false });
    } catch {
      container.textContent = expression;
    }
    element.append(container);
    lastIndex = mathPattern.lastIndex;
  }
  if (lastIndex < source.length) {
    element.append(document.createTextNode(source.slice(lastIndex)));
  }
}

function animateEntrance(element, { y = 14, scale = 0.99, duration = 360, delay = 0 } = {}) {
  if (!element || reducedMotion.matches) return;
  element.getAnimations().forEach((animation) => animation.cancel());
  element.animate([
    { opacity: 0, transform: `translateY(${y}px) scale(${scale})` },
    { opacity: 1, transform: 'none' },
  ], { duration, delay, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
}

function animateWelcome() {
  if (reducedMotion.matches) return;
  const welcome = $('welcome');
  const introItems = welcome.querySelectorAll('.intro .eyebrow, .intro h1, .intro p:last-of-type');
  introItems.forEach((item, index) => {
    animateEntrance(item, { y: 18, scale: 1, duration: 460, delay: index * 70 });
  });
  animateEntrance($('signup'), { y: 20, scale: 0.985, duration: 480, delay: 110 });
}

function animateNumber(element, from, to, duration = 520, onDone) {
  if (!element) return;
  if (element._countFrame) cancelAnimationFrame(element._countFrame);
  if (reducedMotion.matches || from === to) {
    element.textContent = format.format(to);
    onDone?.();
    return;
  }
  const start = performance.now();
  const delta = to - from;
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    element.textContent = format.format(Math.round(from + delta * eased));
    if (progress < 1) {
      element._countFrame = requestAnimationFrame(step);
    } else {
      element._countFrame = null;
      element.textContent = format.format(to);
      onDone?.();
    }
  };
  element._countFrame = requestAnimationFrame(step);
}

function spawnScorePop(earned) {
  const layer = $('fx-layer');
  const scoreEl = $('score');
  if (!layer || !scoreEl || !earned || reducedMotion.matches) return;

  scoreEl.getAnimations().forEach((animation) => animation.cancel());
  scoreEl.animate([
    { transform: 'scale(1)' },
    { transform: 'scale(1.24)', offset: .4 },
    { transform: 'scale(1)' },
  ], { duration: 360, easing: 'cubic-bezier(.2, 1.35, .4, 1)' });

  const rect = scoreEl.getBoundingClientRect();
  const pop = document.createElement('span');
  pop.className = 'fx-score-pop';
  pop.textContent = '+' + format.format(earned) + ' pts';
  layer.append(pop);

  const popWidth = pop.offsetWidth || 72;
  const left = Math.min(window.innerWidth - popWidth - 12, Math.max(12, rect.left + rect.width / 2 - popWidth / 2));
  const top = Math.max(16, rect.top - 10);
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';

  const anim = pop.animate([
    { opacity: 0, transform: 'translate3d(0, 10px, 0) scale(.84)' },
    { opacity: 1, transform: 'translate3d(0, -14px, 0) scale(1.06)', offset: .24 },
    { opacity: 1, transform: 'translate3d(0, -28px, 0) scale(1)', offset: .7 },
    { opacity: 0, transform: 'translate3d(0, -46px, 0) scale(.94)' },
  ], { duration: 960, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' });
  anim.onfinish = () => pop.remove();
}

function spawnBurstParticles(anchor) {
  const layer = $('fx-layer');
  if (!layer || !anchor || reducedMotion.matches) return;
  const rect = anchor.getBoundingClientRect();
  const originX = rect.left + rect.width * 0.5;
  const originY = rect.top + rect.height * 0.5;

  for (let i = 0; i < 14; i++) {
    const piece = document.createElement('span');
    const size = 6 + Math.random() * 6;
    const isDiamond = i % 2 === 0;
    piece.className = 'fx-particle';
    piece.style.width = size + 'px';
    piece.style.height = (isDiamond ? size : size * 0.65) + 'px';
    piece.style.background = fxColors[i % fxColors.length];
    piece.style.borderRadius = isDiamond ? '2px' : '999px';
    piece.style.left = originX + 'px';
    piece.style.top = originY + 'px';
    layer.append(piece);

    const angle = (Math.PI * 2 * i) / 14 + (Math.random() - 0.5) * 0.35;
    const distance = 42 + Math.random() * 88;
    const dx = Math.cos(angle) * distance + (Math.random() - 0.5) * rect.width * 0.45;
    const dy = Math.sin(angle) * distance - 14;
    const spin = (Math.random() - 0.5) * 360;
    const duration = 560 + Math.random() * 280;

    const anim = piece.animate([
      { opacity: 1, transform: 'translate3d(-50%, -50%, 0) scale(.5) rotate(0deg)' },
      { opacity: 1, transform: `translate3d(${dx * 0.65}px, ${dy * 0.7}px, 0) scale(1.1) rotate(${spin * 0.6}deg)`, offset: .45 },
      { opacity: 0, transform: `translate3d(${dx}px, ${dy + 26}px, 0) scale(.25) rotate(${spin}deg)` },
    ], { duration, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'forwards' });
    anim.onfinish = () => piece.remove();
  }
}

function spawnFinishConfetti(correctCount) {
  const layer = $('fx-layer');
  if (!layer || reducedMotion.matches) return;
  const count = correctCount >= 7 ? 52 : 34;
  const width = window.innerWidth;
  const height = window.innerHeight;

  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    const w = 7 + Math.random() * 7;
    const h = 5 + Math.random() * 10;
    const startX = width * (0.12 + Math.random() * 0.76);
    const drift = (Math.random() - 0.5) * 220;
    const rot = (Math.random() > 0.5 ? 1 : -1) * (320 + Math.random() * 440);
    const duration = 1750 + Math.random() * 1150;
    const delay = Math.random() * 380;

    piece.className = 'fx-particle';
    piece.style.width = w + 'px';
    piece.style.height = h + 'px';
    piece.style.background = fxColors[i % fxColors.length];
    piece.style.borderRadius = i % 3 === 0 ? '999px' : '2px';
    piece.style.left = startX + 'px';
    piece.style.top = '-18px';
    layer.append(piece);

    const anim = piece.animate([
      { opacity: 0, transform: 'translate3d(0, 0, 0) rotate(0deg)' },
      { opacity: 1, transform: `translate3d(${drift * 0.25}px, ${height * 0.18}px, 0) rotate(${rot * 0.25}deg)`, offset: .14 },
      { opacity: 1, transform: `translate3d(${drift * 0.75}px, ${height * 0.74}px, 0) rotate(${rot * 0.78}deg)`, offset: .82 },
      { opacity: 0, transform: `translate3d(${drift}px, ${height + 30}px, 0) rotate(${rot}deg)` },
    ], { duration, delay, easing: 'cubic-bezier(.22, .61, .36, 1)', fill: 'forwards' });
    anim.onfinish = () => piece.remove();
  }
}

function animateRanking() {
  if (reducedMotion.matches) return;
  const board = document.querySelector('#ranking .ranking');
  const leftPanel = document.querySelector('#ranking .stand-trivia');
  const rightPanel = document.querySelector('#ranking .stand-instagram');
  animateEntrance(board, { y: 14, scale: 0.99, duration: 380, delay: 0 });
  if (leftPanel && getComputedStyle(leftPanel).display !== 'none') {
    animateEntrance(leftPanel, { y: 20, scale: 0.98, duration: 460, delay: 90 });
  }
  if (rightPanel && getComputedStyle(rightPanel).display !== 'none') {
    animateEntrance(rightPanel, { y: 20, scale: 0.98, duration: 460, delay: 160 });
  }
}

function showScreen(screen) {
  for (const id of ['welcome', 'game', 'finish', 'ranking']) $(id).hidden = id !== screen;
  document.body.classList.toggle('ranking-view', screen === 'ranking');
  $('ranking-link').hidden = screen === 'ranking' || screen === 'game';
  window.scrollTo(0, 0);
  if (screen === 'welcome') {
    animateWelcome();
  } else if (screen === 'ranking') {
    animateRanking();
  } else {
    animateEntrance($(screen), { y: 14, scale: 0.99, duration: 360 });
  }
}

async function loadBanks() {
  try {
    const sources = { general: '/data/evento-general.json', ingenieria: '/data/evento.json' };
    const entries = await Promise.all(AUDIENCES.map(async (audience) => {
      const response = await fetch(sources[audience]);
      if (!response.ok) throw new Error('Banco no disponible');
      const questions = await response.json();
      if (questions.length < QUESTION_COUNT) throw new Error('Banco incompleto');
      return [audience, questions];
    }));
    banks = Object.fromEntries(entries);
    $('start').disabled = false;
  } catch {
    $('load-status').hidden = false;
    $('load-status').textContent = 'No pudimos cargar las preguntas. Revisá la conexión y recargá la página.';
  }
}

function revealAudience() {
  const start = $('start');
  const picker = $('audience-picker');
  const title = $('audience-title');
  const origin = reducedMotion.matches ? null : start.getBoundingClientRect();
  start.hidden = true;
  start.disabled = true;
  picker.hidden = false;

  if (origin) {
    const timing = { duration: 420, easing: 'cubic-bezier(.2, .75, .25, 1)' };
    const textFrames = [{ opacity: 0 }, { opacity: 0, offset: .25 }, { opacity: 1 }];
    title.animate(textFrames, timing);
    for (const button of picker.querySelectorAll('button')) {
      const target = button.getBoundingClientRect();
      const x = origin.left - target.left;
      const y = origin.top - target.top;
      const scaleX = origin.width / target.width;
      const scaleY = origin.height / target.height;
      button.animate([
        { transformOrigin: 'top left', transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` },
        { transformOrigin: 'top left', transform: 'none' },
      ], timing);
      button.firstElementChild.animate(textFrames, timing);
    }
  }
  title.focus();
}

let announcer, announceTimer;
let instagramEdited = false;

function linkFieldError(input, shown) {
  const errorId = input?.dataset?.error;
  if (!errorId) return;
  const ids = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
  else input.removeAttribute('aria-describedby');
}

function announceFieldError(message) {
  if (!announcer) {
    announcer = document.createElement('div');
    announcer.setAttribute('aria-live', 'polite');
    announcer.className = 'visually-hidden';
    document.body.append(announcer);
  }
  clearTimeout(announceTimer);
  announcer.textContent = '';
  announceTimer = setTimeout(() => { announcer.textContent = message; }, 500);
}

function showInstagramCallout(reason, { announce = false, shake = true } = {}) {
  const input = $('instagram');
  const callout = $('instagram-error');
  const card = callout?.firstElementChild;
  if (!input || !callout || !card) return;

  const isInvalid = reason === 'invalid';
  const title = isInvalid ? 'Usuario de Instagram inválido' : '¡Falta tu Instagram!';
  const text = isInvalid
    ? 'Ingresá tu usuario sin espacios (con o sin @). Es necesario para otorgar los premios.'
    : 'Es necesario para poder contactarte y otorgar los premios.';

  $('instagram-error-title').textContent = title;
  $('instagram-error-text').textContent = text;
  input.setAttribute('aria-invalid', 'true');
  linkFieldError(input, true);

  // Cancel active card entrance transforms so fixed anchor positioning stays viewport-relative.
  $('signup')?.getAnimations().forEach((animation) => animation.cancel());

  const wasHidden = callout.hidden;
  callout.hidden = false;

  if (!reducedMotion.matches) {
    card.getAnimations().forEach((animation) => animation.cancel());
    if (wasHidden) {
      card.animate([
        { opacity: 0, transform: 'scale(.86) translateY(4px)' },
        { opacity: 1, transform: 'scale(1.03) translateY(-1px)', offset: .68 },
        { opacity: 1, transform: 'none' },
      ], { duration: 340, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    } else if (shake) {
      card.animate([
        { transform: 'translateX(0) scale(1)' },
        { transform: 'translateX(-6px) scale(1.02)', offset: .2 },
        { transform: 'translateX(6px) scale(1.02)', offset: .45 },
        { transform: 'translateX(-4px) scale(1.01)', offset: .7 },
        { transform: 'translateX(2px) scale(1)', offset: .85 },
        { transform: 'translateX(0) scale(1)' },
      ], { duration: 400, easing: 'ease-out' });
    }
    if (shake) {
      input.getAnimations().forEach((animation) => animation.cancel());
      input.animate([
        { transform: 'translateX(0)' },
        { transform: 'translateX(-5px)', offset: .22 },
        { transform: 'translateX(5px)', offset: .48 },
        { transform: 'translateX(-3px)', offset: .74 },
        { transform: 'translateX(0)' },
      ], { duration: 340, easing: 'ease-out' });
    }
  }

  if (announce) announceFieldError('Instagram: ' + title + ' ' + text);
}

function hideInstagramCallout({ immediate = false } = {}) {
  const input = $('instagram');
  const callout = $('instagram-error');
  const card = callout?.firstElementChild;
  if (input) {
    input.setAttribute('aria-invalid', 'false');
    linkFieldError(input, false);
  }
  clearTimeout(announceTimer);
  if (announcer) announcer.textContent = '';
  if (!callout || callout.hidden) return;
  if (immediate || reducedMotion.matches || !card) {
    card?.getAnimations().forEach((animation) => animation.cancel());
    callout.hidden = true;
    return;
  }
  card.getAnimations().forEach((animation) => animation.cancel());
  const anim = card.animate([
    { opacity: 1, transform: 'scale(1)' },
    { opacity: 0, transform: 'scale(.92) translateY(2px)' },
  ], { duration: 170, easing: 'ease-in' });
  anim.onfinish = () => {
    if (input?.getAttribute('aria-invalid') === 'false') callout.hidden = true;
  };
}

function begin(event) {
  event.preventDefault();
  if (!banks) return;
  const nameInput = $('name');
  const instagramInput = $('instagram');
  const name = nameInput.value.trim();
  const instagram = instagramHandle(instagramInput.value);

  nameInput.setCustomValidity(name ? '' : 'Ingresá tu nombre.');
  nameInput.setAttribute('aria-invalid', name ? 'false' : 'true');

  if (!instagram) {
    const reason = instagram === null ? 'invalid' : 'missing';
    instagramInput.setCustomValidity(
      reason === 'invalid'
        ? 'Ingresá tu usuario de Instagram sin espacios (con o sin @).'
        : 'Ingresá tu Instagram: es obligatorio para otorgar los premios.',
    );
    showInstagramCallout(reason, { announce: false, shake: true });
  } else {
    instagramInput.setCustomValidity('');
    hideInstagramCallout();
  }

  if (!name) {
    nameInput.reportValidity();
    nameInput.focus();
    return;
  }
  if (!instagram) {
    instagramInput.focus();
    return;
  }

  if (event.submitter === $('start')) {
    revealAudience();
    return;
  }

  const audience = event.submitter?.value;
  if ($('audience-picker').hidden || !AUDIENCES.includes(audience)) return;

  round = {
    name, audience, instagram, questions: selectRoundQuestions(audience, banks[audience]),
    answers: [], index: 0, score: 0, streak: 0, usedHalf: false,
  };
  showScreen('game');
  showQuestion();
}

function paintClock(now) {
  const remaining = Math.max(0, (deadline - now) / 1000);
  const seconds = Math.ceil(remaining);
  const urgent = seconds <= 8 && !answered;
  $('time-bar').value = remaining;
  $('seconds').textContent = seconds + ' s';
  $('time-bar').classList.toggle('urgent', seconds <= 8);
  $('time-bar').parentElement.classList.toggle('urgent', urgent);
}

function tick(now) {
  if (now >= deadline) {
    answer(null);
    return;
  }
  paintClock(now);
  timer = requestAnimationFrame(tick);
}

function showQuestion() {
  const question = round.questions[round.index];
  answered = false;
  const blockBadge = $('question-block');
  const blockLabel = round.audience === 'ingenieria' ? BLOCK_LABELS[question.bloque] : null;
  blockBadge.hidden = !blockLabel;
  blockBadge.textContent = blockLabel ?? '';
  renderMathText($('question'), question.pregunta);
  $('progress').textContent = 'Pregunta ' + (round.index + 1) + ' de ' + QUESTION_COUNT;
  $('score').textContent = format.format(round.score);
  $('feedback').textContent = '';
  $('feedback').className = '';
  $('next').hidden = true;
  $('half').hidden = round.usedHalf;
  $('half').disabled = false;
  $('options').replaceChildren();

  if (blockLabel) animateEntrance(blockBadge, { y: 8, scale: 1, duration: 240 });
  animateEntrance($('question'), { y: 12, scale: 1, duration: 300 });

  shuffle(question.opciones.map((_, index) => index)).forEach((index, position) => {
    const button = document.createElement('button');
    const letter = document.createElement('span');
    const label = document.createElement('span');
    button.type = 'button';
    button.dataset.index = index;
    letter.className = 'option-letter';
    letter.textContent = 'ABCD'[position];
    renderMathText(label, question.opciones[index]);
    button.append(letter, label);
    button.addEventListener('click', () => answer(index));
    $('options').append(button);
    animateEntrance(button, { y: 12, scale: 0.985, duration: 310, delay: 45 + position * 45 });
  });

  const now = performance.now();
  deadline = now + SECONDS_PER_QUESTION * 1000;
  paintClock(now);
  timer = requestAnimationFrame(tick);
  $('question').focus({ preventScroll: true });
}

function showStreak() {
  const badge = $('streak');
  badge.hidden = round.streak < 3;
  if (badge.hidden) return;
  $('multiplier').textContent = '×' + format.format(multiplier(round.streak));
  badge.style.setProperty('--burst-color', ['#c9f16d', '#ffd66e', '#ffa578', '#edbaff', '#86e5f3', '#a8baff'][round.streak - 3]);
  if (!reducedMotion.matches) {
    badge.getAnimations().forEach((animation) => animation.cancel());
    badge.animate([
      { transform: 'scale(.6) rotate(-12deg)' },
      { transform: 'scale(1.16) rotate(6deg)', offset: .65 },
      { transform: 'scale(1) rotate(0)' },
    ], { duration: 420, easing: 'ease-out' });
  }
}

function answer(choice) {
  if (answered) return;
  answered = true;
  cancelAnimationFrame(timer);
  const now = performance.now();
  const seconds = Math.max(0, Math.min(SECONDS_PER_QUESTION, Math.ceil((deadline - now) / 1000)));
  if (!seconds) choice = null;
  const question = round.questions[round.index];
  const correct = choice === question.respuesta;
  round.streak = correct ? round.streak + 1 : 0;
  const previousScore = round.score;
  const earned = correct ? pointsFor(seconds, round.streak, question.complejidad) : 0;
  round.score += earned;
  round.answers.push({ questionId: question.id, choice, seconds: choice === null ? 0 : seconds });
  paintClock(now);
  showStreak();
  animateNumber($('score'), previousScore, round.score, 520);

  let correctButton = null;
  for (const button of $('options').children) {
    button.disabled = true;
    const index = Number(button.dataset.index);
    if (index === question.respuesta) {
      button.classList.add('correct');
      correctButton = button;
    }
    if (index === choice && !correct) button.classList.add('incorrect');
  }
  if (correct) {
    spawnBurstParticles(correctButton);
    spawnScorePop(earned);
  }

  const rightAnswer = question.opciones[question.respuesta];
  const feedbackEl = $('feedback');
  feedbackEl.className = correct ? 'feedback-ok' : 'feedback-bad';
  if (correct) {
    feedbackEl.textContent = '¡Correcto! +' + format.format(earned) + ' pts';
  } else {
    renderMathText(
      feedbackEl,
      (choice === null ? 'Se terminó el tiempo. ' : 'Respuesta incorrecta. ') + 'La respuesta era ' + rightAnswer + '.',
    );
  }
  animateEntrance(feedbackEl, { y: 6, scale: 1, duration: 220 });

  $('half').disabled = true;
  $('next').hidden = false;
  $('next').textContent = round.index + 1 === QUESTION_COUNT ? 'Ver resultado →' : 'Siguiente pregunta →';
  animateEntrance($('next'), { y: 8, scale: 0.96, duration: 240 });
  $('next').focus({ preventScroll: true });
}

function useHalf() {
  if (answered || round.usedHalf) return;
  if (performance.now() >= deadline) {
    answer(null);
    return;
  }
  round.usedHalf = true;
  const correct = round.questions[round.index].respuesta;
  const wrong = [...$('options').children].filter((button) => Number(button.dataset.index) !== correct);
  for (const button of shuffle(wrong).slice(0, 2)) {
    button.disabled = true;
    button.classList.add('eliminated');
  }
  $('half').disabled = true;
  $('feedback').className = 'feedback-info';
  $('feedback').textContent = 'Eliminaste dos opciones.';
  animateEntrance($('feedback'), { y: 6, scale: 1, duration: 220 });
}

function savePending(result) {
  pending.set(result.id, result);
  try {
    localStorage.setItem(queuePrefix + result.id, JSON.stringify(result));
    savedLocally.add(result.id);
  } catch { /* El resultado sigue disponible en esta pestaña. */ }
}

function restoreQueue() {
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(queuePrefix)) continue;
      const result = JSON.parse(localStorage.getItem(key));
      if (!result || key !== queuePrefix + result.id) continue;
      pending.set(result.id, result);
      savedLocally.add(result.id);
    }
  } catch { /* La partida puede empezar aunque el almacenamiento esté restringido. */ }
}

function sendStatus(message, retry = false) {
  $('send-status').textContent = message;
  $('retry').hidden = !retry;
}

async function flushQueue() {
  if (sending || !pending.size) return;
  sending = true;
  try {
    for (const result of pending.values()) {
      try {
        const response = await fetch('/api/resultados', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(result),
          signal: AbortSignal.timeout(6000),
        });
        if (!response.ok && response.status !== 400 && response.status !== 413) throw new Error('Envío pendiente');
        pending.delete(result.id);
        savedLocally.delete(result.id);
        try { localStorage.removeItem(queuePrefix + result.id); } catch { /* El servidor deduplica los reintentos. */ }
        if (result.id === lastResultId) {
          sendStatus(response.ok ? 'Tu puntaje ya está en el ranking.' : 'El ranking no pudo aceptar esta partida.');
        }
      } catch {
        if (pending.has(lastResultId)) {
          sendStatus(savedLocally.has(lastResultId)
            ? 'Puntaje guardado en este dispositivo. Se enviará cuando vuelva la conexión.'
            : 'El envío está pendiente. Mantené esta pestaña abierta hasta recuperar la conexión.', true);
        }
        break;
      }
    }
  } finally {
    sending = false;
  }
}

function finish() {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const correct = round.answers.filter((entry, index) => entry.choice === round.questions[index].respuesta).length;
  const finalScore = round.score;
  savePending({ id, name: round.name, audience: round.audience, instagram: round.instagram, answers: round.answers });
  lastResultId = id;
  $('final-score').textContent = '0';
  $('summary').textContent = correct + ' de ' + QUESTION_COUNT + ' respuestas correctas.';
  sendStatus('Enviando tu puntaje…');
  $('signup').reset();
  instagramEdited = false;
  $('name').setAttribute('aria-invalid', 'false');
  hideInstagramCallout({ immediate: true });
  $('audience-picker').hidden = true;
  $('start').hidden = false;
  $('start').disabled = false;
  showScreen('finish');

  const finalScoreEl = $('final-score');
  animateNumber(finalScoreEl, 0, finalScore, 900, () => {
    if (!reducedMotion.matches && finalScore > 0) {
      finalScoreEl.animate([
        { transform: 'scale(1)' },
        { transform: 'scale(1.1)', offset: .45 },
        { transform: 'scale(1)' },
      ], { duration: 360, easing: 'cubic-bezier(.2, 1.35, .4, 1)' });
    }
  });
  spawnFinishConfetti(correct);
  if (!reducedMotion.matches) {
    [$('finish-title'), $('summary'), $('send-status')].forEach((el, idx) => {
      animateEntrance(el, { y: 12, scale: 1, duration: 360, delay: idx * 70 });
    });
  }

  $('finish-title').focus();
  void flushQueue();
}

async function refreshRanking() {
  try {
    const response = await fetch('/api/ranking', { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error('Ranking no disponible');
    const results = await response.json();
    for (const audience of AUDIENCES) {
      const previous = seenRanking[audience];
      const nextSeen = new Map();
      const entries = results[audience].map(({ name, score }, index) => {
        const key = `${name}::${score}`;
        const count = (nextSeen.get(key) ?? 0) + 1;
        nextSeen.set(key, count);
        const isNew = rankingLoaded && count > (previous.get(key) ?? 0);

        const row = document.createElement('li');
        if (isNew) row.className = 'ranking-row-new';
        const entry = document.createElement('div');
        const player = document.createElement('span');
        const points = document.createElement('strong');
        entry.className = 'ranking-entry';
        player.textContent = name;
        points.textContent = format.format(score) + ' pts';
        entry.append(player, points);
        row.append(entry);

        if (!rankingLoaded && index < 15) {
          animateEntrance(row, { y: 10, scale: 1, duration: 280, delay: index * 32 });
        }
        return row;
      });
      seenRanking[audience] = nextSeen;
      $('ranking-' + audience).replaceChildren(...entries);
      $('empty-' + audience).hidden = entries.length > 0;
    }
    rankingLoaded = true;
    $('ranking-status').textContent = '';
  } catch {
    $('ranking-status').textContent = 'Sin conexión con el ranking. Se actualizará al reconectar.';
  }
}

if (location.pathname === '/ranking') {
  document.title = 'Ranking del stand | Desafío GIESIN';
  showScreen('ranking');
  void refreshRanking();
  setInterval(refreshRanking, 10000);
} else {
  $('question-count').textContent = QUESTION_COUNT;
  $('signup').addEventListener('submit', begin);
  $('name').addEventListener('input', () => {
    $('name').setCustomValidity('');
    $('name').setAttribute('aria-invalid', 'false');
  });
  $('instagram').addEventListener('input', () => {
    instagramEdited = true;
    $('instagram').setCustomValidity('');
    hideInstagramCallout();
  });
  $('instagram').addEventListener('blur', (event) => {
    if (!instagramEdited || event.relatedTarget === $('start')) return;
    const handle = instagramHandle($('instagram').value);
    if (!handle) {
      showInstagramCallout(handle === null ? 'invalid' : 'missing', { announce: true, shake: false });
    }
  });
  $('half').addEventListener('click', useHalf);
  $('next').addEventListener('click', () => {
    round.index++;
    if (round.index === QUESTION_COUNT) finish();
    else showQuestion();
  });
  $('retry').addEventListener('click', flushQueue);
  $('restart').addEventListener('click', () => {
    lastResultId = null;
    $('streak').hidden = true;
    showScreen('welcome');
    $('name').focus();
  });
  restoreQueue();
  window.addEventListener('online', flushQueue);
  setInterval(flushQueue, 12000);
  void flushQueue();
  void loadBanks();
  animateWelcome();
}
