// Plays a finished story: title card, scenes one after another, then the
// finale button that opens the surprise. No imports, so the same file can be
// inlined into a downloaded standalone page. All text goes in with
// textContent, never as HTML.

export function sceneDurationMs(scene) {
  const len = ((scene && scene.heading) || '').length + ((scene && scene.text) || '').length;
  return Math.max(3500, Math.min(8000, 2400 + len * 45));
}

export function buildTimeline(story) {
  const steps = [{ type: 'title', ms: 2800 }];
  (story.scenes || []).forEach((scene, index) => steps.push({ type: 'scene', index, ms: sceneDurationMs(scene) }));
  steps.push({ type: 'finale', ms: 0 });
  return steps;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

const CONFETTI = ['🎉', '🎊', '⭐', '🎈', '✨', '💛'];

export function createPlayer(root, story, opts = {}) {
  const reduced = opts.reducedMotion !== undefined
    ? opts.reducedMotion
    : !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const timeline = buildTimeline(story);
  let pos = -1;
  let timer = null;
  let playing = false;

  root.textContent = '';
  root.classList.add('gog-player');
  if (reduced) root.classList.add('gog-reduced');
  const stage = el('div', 'gog-stage');
  const props = el('div', 'gog-props');
  props.setAttribute('aria-hidden', 'true');
  const caption = el('div', 'gog-caption');
  caption.setAttribute('aria-live', 'polite');
  const heading = el('h2', 'gog-heading');
  const text = el('p', 'gog-text');
  caption.append(heading, text);
  const finale = el('div', 'gog-finale');
  finale.hidden = true;
  const finaleBtn = el('button', 'gog-finale-btn', story.finale.buttonLabel);
  finaleBtn.type = 'button';
  const message = el('p', 'gog-message', story.finale.message);
  message.hidden = true;
  const confetti = el('div', 'gog-confetti');
  confetti.setAttribute('aria-hidden', 'true');
  finale.append(finaleBtn, message);
  stage.append(props, caption, finale, confetti);

  const controls = el('div', 'gog-controls');
  const playBtn = el('button', 'gog-ctl', 'Pause');
  const nextBtn = el('button', 'gog-ctl', 'Next');
  const replayBtn = el('button', 'gog-ctl', 'Replay');
  [playBtn, nextBtn, replayBtn].forEach((b) => { b.type = 'button'; });
  const progress = el('span', 'gog-progress');
  controls.append(playBtn, nextBtn, replayBtn, progress);
  root.append(stage, controls);

  function setScenery(name) {
    stage.className = 'gog-stage scenery-' + (name || 'party');
  }

  function show(i) {
    pos = i;
    const step = timeline[i];
    clearTimeout(timer);
    finale.hidden = true;
    message.hidden = true;
    confetti.textContent = '';
    caption.hidden = false;
    props.textContent = '';
    if (step.type === 'title') {
      setScenery('stage');
      heading.textContent = story.title;
      text.textContent = '';
    } else if (step.type === 'scene') {
      const s = story.scenes[step.index];
      setScenery(s.scenery);
      heading.textContent = s.heading || '';
      text.textContent = s.text;
      (s.props || []).forEach((p, k) => {
        const span = el('span', 'gog-prop', p);
        span.style.animationDelay = (k * 0.25) + 's';
        props.append(span);
      });
    } else {
      setScenery('party');
      caption.hidden = true;
      finale.hidden = false;
      finaleBtn.hidden = false;
      playing = false;
      finaleBtn.focus({ preventScroll: true });
    }
    stage.classList.remove('gog-enter');
    void stage.offsetWidth;
    stage.classList.add('gog-enter');
    const sceneCount = story.scenes.length;
    progress.textContent = step.type === 'scene' ? `Scene ${step.index + 1} of ${sceneCount}` : step.type === 'title' ? 'Title' : 'Finale';
    playBtn.textContent = playing ? 'Pause' : 'Play';
    playBtn.disabled = step.type === 'finale';
    nextBtn.disabled = step.type === 'finale';
    if (playing && step.ms) timer = setTimeout(() => show(i + 1), step.ms);
  }

  function burst() {
    message.hidden = false;
    finaleBtn.hidden = true;
    if (reduced) return;
    for (let k = 0; k < 36; k += 1) {
      const c = el('span', 'gog-bit', CONFETTI[k % CONFETTI.length]);
      c.style.left = Math.round(Math.random() * 100) + '%';
      c.style.animationDelay = (Math.random() * 0.8).toFixed(2) + 's';
      c.style.animationDuration = (2 + Math.random() * 1.5).toFixed(2) + 's';
      confetti.append(c);
    }
    if (opts.onFinale) opts.onFinale();
  }

  playBtn.addEventListener('click', () => {
    playing = !playing;
    if (playing) show(pos < 0 ? 0 : pos + 1 >= timeline.length ? 0 : pos);
    else { clearTimeout(timer); playBtn.textContent = 'Play'; }
  });
  nextBtn.addEventListener('click', () => show(Math.min(pos + 1, timeline.length - 1)));
  replayBtn.addEventListener('click', () => { playing = true; show(0); });
  finaleBtn.addEventListener('click', burst);

  return {
    play() { playing = true; show(0); },
    pause() { playing = false; clearTimeout(timer); playBtn.textContent = 'Play'; },
    next() { show(Math.min(pos + 1, timeline.length - 1)); },
    openFinale() { show(timeline.length - 1); burst(); },
    destroy() { clearTimeout(timer); root.textContent = ''; },
    state() { return { pos, playing, step: timeline[pos] || null, length: timeline.length }; }
  };
}
