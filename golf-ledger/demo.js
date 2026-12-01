/* Golf Ledger landing v2: hero demo. Vanilla JS, no dependencies.
   State machine and timings: MMD Design, Golf Ledger landing v2 SPEC §4 (Nov 30, 2026).

   SOUND IS OFF until Keven's recording ships. The demo runs muted; the on-screen transcript is the caption,
   and the Sound toggle is hidden. To turn sound on (VOICE-SCRIPT §6):
     1. Add golf-ledger/audio/hole-07.mp3 and hole-07.vtt (Keven's processed take).
     2. Update CLIP.words / stopAt / end below from that take's timings.
     3. In golf-ledger/index.html, change data-sound="off" to data-sound="on" on <figure id="demo">,
        and change the static #demo-cap text from "Press play to watch a hole." to "Press play to hear a hole."
   That's all: with data-sound="on" the toggle appears (default "Sound on") and step 1 plays the clip. */
(() => {
  const demo = document.getElementById('demo');
  if (!demo) return;
  const $ = (k) => demo.querySelector(`[data-k="${k}"]`);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const params = new URLSearchParams(location.search);

  // Sound gate: data-sound="on" on #demo enables the clip and shows the toggle. See the note at the top.
  const SOUND_READY = demo.dataset.sound === 'on';
  // The word timings below are the draft timings used to design the demo (no audio ships with them).
  // When Keven's take is processed, replace words/stopAt/end with its timings (VOICE-SCRIPT §6).
  const CLIP = { src: '/golf-ledger/audio/hole-07.mp3', stopAt: 5.6, end: 5.9,
    words: [['Par',.25],['four.',.52],['Driver',1.32],['down',1.77],['the',2.07],['middle,',2.29],['seven',3.16],['iron',3.68],['on,',4.10],['two',4.76],['putts.',4.99]] };
  const CAPTION = [SOUND_READY ? 'Press play to hear a hole.' : 'Press play to watch a hole.', 'Say how the hole went.', 'It fills in the card.', 'Change anything with a tap.', 'Save it. The round adds up.'];
  const LIVE = ['', 'You say: Par four. Driver down the middle, seven iron on, two putts.',
    'Golf Ledger fills in hole 7: score 4, 2 putts, fairway hit, green hit.',
    'You change the score to 5, a bogey.', 'Saved. Hole 7 goes on the scorecard as a 5. Through 7 holes, 3 over par.'];

  // ---- State -------------------------------------------------------------
  const base = () => ({ rec: false, words: 0, status: 'Tap to record', sheet: false,
    score: null, scap: '', putts: null, fw: false, gr: false, heard: false,
    c7: '', saved: false, thru: 'Thru 6\u00a0\u00a0+2', hole: '7', par: '4', cur: 7 });

  // Each step: events at ms offsets. fx = one-shot effects that never carry into later steps.
  const STEPS = [null,
    { dur: CLIP.end * 1000, ev: [
      [0, s => { s.rec = true; s.status = 'Listening'; }],
      ...CLIP.words.map(([, t], i) => [t * 1000, s => { s.words = i + 1; }]),
      [CLIP.stopAt * 1000, s => { s.rec = false; s.status = 'Reading…'; }] ] },
    { dur: 2200, ev: [
      [0, s => { s.sheet = true; s.status = 'Tap to record'; }],
      [300, s => { s.score = 4; s.scap = 'Par'; }],
      [420, s => { s.putts = 2; }],
      [540, s => { s.fw = true; }],
      [660, s => { s.gr = true; }],
      [780, s => { s.heard = true; }] ] },
    { dur: 1800, ev: [
      [250, null, 'tap-plus'],
      [420, s => { s.score = 5; s.scap = 'Bogey'; }, 'flash'] ] },
    { dur: 2000, ev: [
      [0, null, 'tap-save'],
      [180, s => { s.sheet = false; }],
      [600, s => { s.c7 = '5'; }, 'cell'],
      [700, s => { s.thru = 'Thru 7\u00a0\u00a0+3'; }, 'count'],
      [1300, s => { s.hole = '8'; s.par = '3'; s.cur = 8; s.words = 0; s.saved = true; }] ] } ];

  let S = base(), step = 0, timers = [], auto = false, playing = false, soundOn = SOUND_READY, audio = null;

  // ---- Render ------------------------------------------------------------
  const words = $('tx');
  words.innerHTML = CLIP.words.map(([w]) => `<span class="w">${w}</span>`).join(' ');
  const wordEls = [...words.children];
  const heardText = '“Par four. Driver down the middle, seven iron on, two putts.”';

  function render() {
    demo.classList.toggle('is-rec', S.rec);
    demo.classList.toggle('sheet-up', S.sheet);
    demo.classList.toggle('sheet-down', !S.sheet);
    $('status').textContent = S.status;
    demo.classList.toggle('saved', S.saved);
    wordEls.forEach((el, i) => el.classList.toggle('on', i < S.words));
    const sc = $('score'); sc.textContent = S.score ?? '–'; sc.classList.toggle('empty', S.score == null);
    $('scap').innerHTML = S.scap || '&nbsp;';
    const pu = $('putts'); pu.textContent = S.putts ?? '–'; pu.classList.toggle('empty', S.putts == null);
    $('fw').querySelector('[data-v]').classList.toggle('sel', S.fw);
    $('gr').querySelector('[data-v]').classList.toggle('sel', S.gr);
    $('heard').innerHTML = S.heard ? heardText : '&nbsp;';
    const c7 = $('c7'); c7.textContent = S.c7 || '–'; c7.classList.toggle('none', !S.c7);
    $('thru').textContent = S.thru;
    $('hole').textContent = S.hole; $('par').textContent = S.par;
    demo.querySelectorAll('.strip td[data-h]').forEach(td => td.classList.toggle('cur', +td.dataset.h === S.cur));
    // controls
    demo.dataset.step = step;
    demo.classList.toggle('playing', playing);
    demo.classList.toggle('ended', step === 4 && !playing && doneStep);
    $('playlabel').textContent = playing ? 'Pause' : (step === 4 && doneStep ? 'Replay' : (step === 0 ? 'Play a hole' : 'Play'));
    demo.querySelectorAll('[data-go]').forEach(b => { if (+b.dataset.go === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    demo.querySelector('[data-act="prev"]').disabled = step <= 1;
    demo.querySelector('[data-act="next"]').disabled = step >= 4;
    $('cap').textContent = CAPTION[step];
  }

  // ---- Effects -----------------------------------------------------------
  function tapAt(k) {
    if (reduce.matches) return;
    const t = $(k), tap = $('tap'), r = t.getBoundingClientRect(), d = demo.querySelector('.screen').getBoundingClientRect();
    tap.style.left = (r.left - d.left + r.width / 2) + 'px';
    tap.style.top = (r.top - d.top + r.height / 2) + 'px';
    tap.classList.remove('go'); void tap.offsetWidth; tap.classList.add('go');
  }
  // Edit flash: snap on, hold 150 ms, ease out 450 ms. Reduce Motion: on 600 ms, off instantly.
  function flash(el) {
    const cs = getComputedStyle(document.documentElement);
    const A = cs.getPropertyValue('--accent').trim(), I = cs.getPropertyValue('--ink').trim();
    el.getAnimations().forEach(a => a.cancel());
    if (reduce.matches) {
      el.style.color = A; timers.push(setTimeout(() => { el.style.color = ''; }, 600)); return;
    }
    el.animate([{ color: A }, { color: A, offset: 0.25, easing: 'ease-out' }, { color: I }], { duration: 600 });
  }
  // "Adds up": the Thru / to-par line rolls to the new value (fade + 4px rise, 240 ms).
  function count() {
    if (reduce.matches) return;
    $('thru').animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  const FX = { 'tap-plus': () => tapAt('plus'), 'tap-save': () => tapAt('save'), flash: () => flash($('score')),
    cell: () => { if (!reduce.matches) { const c = $('c7'); c.classList.remove('fade-in'); void c.offsetWidth; c.classList.add('fade-in'); } },
    count };

  // ---- Controller --------------------------------------------------------
  let doneStep = false;
  function clear() { timers.forEach(clearTimeout); timers = []; if (audio) { audio.pause(); }
    // A cleared reduced-motion flash timer must not leave the digit orange; also stop a running flash.
    const sc = $('score'); sc.style.color = ''; sc.getAnimations().forEach(a => a.cancel()); }
  function stateBefore(n) { const s = base(); for (let i = 1; i < n; i++) STEPS[i].ev.forEach(([, f]) => f && f(s)); return s; }

  function goto(n, opts = {}) {
    clear();
    step = Math.max(0, Math.min(4, n)); doneStep = false;
    auto = !!opts.auto; playing = auto;
    const f = document.activeElement;
    demo.classList.add('instant'); S = stateBefore(step); render();
    // Keep keyboard focus when ‹ or › disables itself at the ends.
    if (f && f.disabled) demo.querySelector('[data-go="' + step + '"]').focus();
    void demo.offsetWidth; if (!reduce.matches) demo.classList.remove('instant');
    const live = $('live'); live.textContent = '';
    if (step === 0) return;
    // Set on the next frame so a replayed step is announced again.
    requestAnimationFrame(() => { live.textContent = LIVE[step]; });
    if (opts.final) { S = stateBefore(step + 1); doneStep = true; playing = false; demo.classList.add('instant'); render(); return; }
    const st = STEPS[step];
    const run = () => {
      st.ev.forEach(([t, f, fx]) => timers.push(setTimeout(() => { if (f) { f(S); render(); } if (fx) FX[fx](); }, t)));
      timers.push(setTimeout(() => { doneStep = true;
        if (auto && step < 4) goto(step + 1, { auto: true }); else { playing = false; render(); } }, st.dur));
    };
    if (step === 1 && SOUND_READY && soundOn) startAudio(run); else run();
  }
  function startAudio(run) {
    if (!audio) { audio = new Audio(CLIP.src); audio.preload = 'auto'; }
    const token = timers; let started = false; const go = () => { if (!started && token === timers) { started = true; run(); } };
    audio.currentTime = 0;
    audio.addEventListener('playing', go, { once: true });
    audio.play().catch(go);           // blocked or missing file: run silently
    timers.push(setTimeout(go, 700)); // slow network: don't hang
  }
  function playPause() {
    if (playing) { clear(); playing = false; render(); return; }
    if (step === 0 || (step === 4 && doneStep)) goto(1, { auto: true }); else goto(step, { auto: true });
  }

  demo.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act],[data-go]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'play' || a === 'screen') playPause();
    else if (a === 'prev') goto(step - 1);
    else if (a === 'next') goto(step + 1);
    else if (a === 'sound') { soundOn = !soundOn; b.setAttribute('aria-pressed', soundOn); $('soundlabel').textContent = soundOn ? 'Sound on' : 'Sound off'; if (!soundOn && audio) audio.pause(); }
    else if (b.dataset.go) goto(+b.dataset.go);
  });
  demo.querySelector('.steps').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { goto(step + 1); e.preventDefault(); }
    if (e.key === 'ArrowLeft') { goto(step - 1); e.preventDefault(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) { clear(); playing = false; render(); } });
  reduce.addEventListener('change', () => demo.classList.toggle('instant', reduce.matches));
  if (reduce.matches) demo.classList.add('instant');

  const soundBtn = demo.querySelector('[data-act="sound"]');
  if (soundBtn) soundBtn.hidden = !SOUND_READY;

  render();
  // Review hooks for screenshots: ?step=0..4[&final=1][&flash=1][&at=ms][&sound=0]
  if (SOUND_READY && soundOn && params.get('sound') === '0') soundBtn.click();
  if (params.has('step')) {
    const n = +params.get('step');
    if (params.has('at')) { soundOn = false; goto(n); setTimeout(() => { clear(); playing = false; render(); }, +params.get('at')); }
    else goto(n, { final: params.get('final') !== '0' });
    if (params.get('flash') === '1') { const c = getComputedStyle(document.documentElement).getPropertyValue('--accent'); $('score').style.color = c; }
  }
  window.GLDemo = { goto, playPause };
})();
