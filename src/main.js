/**
 * 두뇌 스탬프 — 화면 로직
 * ------------------------------------------------------------------
 * 구조
 *   game.js     순수 로직 (날짜 시드 문제 생성 · 채점 · 스트릭 · 공유 문구)
 *   ads.js      앱인토스 전면형·보상형 광고 어댑터
 *   storage.js  localStorage 안전 래퍼
 *
 * 광고가 없거나 SDK를 못 불러와도 퀴즈·스탬프·공유는 모두 그대로 동작합니다.
 */
import {
  DAILY_TOTAL,
  POINTS,
  brainAgeLabel,
  buildDailyQuestions,
  computeStats,
  dateKey,
  mergeStamp,
  scoreRun,
  shareMessage,
} from './game.js';
import { store } from './storage.js';
import { createAdManager } from './ads.js';

const K = {
  stamps: 'dbs_stamps_v1',
  best: 'dbs_best_v1',
  bonus: 'dbs_bonus_v1',
};

const $ = (id) => document.getElementById(id);
const stageEl = $('stage');

const today = new Date();
const todayKey = dateKey(today);
const weekday = ['일', '월', '화', '수', '목', '금', '토'][today.getDay()];
const questions = buildDailyQuestions(todayKey);

const state = {
  stage: 'home', // 'home' | 1 | 2 | 3 | 'result'
  runId: 0,
  right: { memory: false, math: false, stroop: false },
  score: 0,
  bonusClaimed: false,
  memoryHelperUsed: false,
  choicesRemoved: false,
};

const ads = createAdManager();
const adState = { rewarded: false, interstitial: false };

/** 광고 지원이 확인된 순간, 이미 그려 둔 광고 버튼을 한꺼번에 보여 주기 위한 목록 */
const adButtons = new Set();

/* ------------------------------------------------------------------ */
/* 작은 도우미                                                        */
/* ------------------------------------------------------------------ */

let toastTimer = null;
function toast(message, ms = 2000) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('is-open');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-open'), ms);
}

function loadStamps() {
  return store.getJSON(K.stamps, {});
}

function loadBonus() {
  return store.getJSON(K.bonus, {});
}

function currentStreak() {
  return computeStats(loadStamps(), today).streak;
}

/* ------------------------------------------------------------------ */
/* 헤더 · 스탬프판 · 단계 표시                                        */
/* ------------------------------------------------------------------ */

function renderHeader() {
  const stats = computeStats(loadStamps(), today);
  $('today-line').textContent = `${todayKey} (${weekday}) · 오늘의 3문제`;
  $('streak-pill').textContent = `🔥 ${stats.streak}일 연속`;
  $('board-count').textContent = `${stats.doneCount} / 7`;
  return stats;
}

function renderBoard() {
  const stats = renderHeader();
  const colors = ['일', '월', '화', '수', '목', '금', '토'];
  $('board').innerHTML = stats.board
    .map((cell) => {
      const cls = ['cell'];
      if (cell.isToday) cls.push('is-today');
      if (cell.done) cls.push('is-done');
      return `<div class="${cls.join(' ')}">
        <span class="cell-weekday">${colors.includes(cell.weekday) ? cell.weekday : ''}</span>
        <span class="cell-day">${cell.day}</span>
        <span class="cell-mark">${cell.done ? '💮' : '·'}</span>
      </div>`;
    })
    .join('');
}

function renderSteps() {
  const order = ['1', '2', '3'];
  const current = String(state.stage);
  order.forEach((no) => {
    const el = $(`step-${no}`);
    el.classList.remove('is-active', 'is-done');
    if (state.stage === 'result') {
      const passed = state.right[no === '1' ? 'memory' : no === '2' ? 'math' : 'stroop'];
      if (passed) el.classList.add('is-done');
    } else if (current === no) {
      el.classList.add('is-active');
    } else if (Number(current) > Number(no)) {
      el.classList.add('is-done');
    }
  });
}

/* ------------------------------------------------------------------ */
/* 광고 버튼                                                          */
/* ------------------------------------------------------------------ */

/**
 * 보상형 광고 버튼을 만듭니다.
 * 광고를 쓸 수 없는 환경(브라우저 미리보기, 구버전 토스 앱, 미설정)에서는 그리지 않습니다.
 */
function rewardButton({ label, onReward, id }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'btn btn-ad';
  btn.id = id || '';
  btn.textContent = label;
  btn.hidden = !adState.rewarded;
  adButtons.add(btn);
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    const before = btn.textContent;
    btn.textContent = '광고 불러오는 중…';
    const ok = await ads.showRewarded();
    btn.textContent = before;
    btn.disabled = false;
    if (ok) {
      onReward();
    } else {
      toast('지금은 광고를 볼 수 없어요. 다음에 다시 시도해 주세요.');
    }
  });
  return btn;
}

/* ------------------------------------------------------------------ */
/* 0) 첫 화면                                                         */
/* ------------------------------------------------------------------ */

function renderHome() {
  state.stage = 'home';
  renderSteps();
  const stats = computeStats(loadStamps(), today);

  stageEl.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'qbox';
  box.innerHTML = stats.doneToday
    ? `<div class="q-label">오늘 스탬프 완료!</div>
       <div class="q-main">💮 ${stats.todayScore ?? 0}점</div>
       <div class="q-sub">다시 풀어 기록을 올릴 수 있어요</div>`
    : `<div class="q-label">오늘의 두뇌 챌린지</div>
       <div class="q-main">1분이면 끝나요</div>
       <div class="q-sub">숫자 기억 → 빠른 암산 → 색깔 함정</div>`;

  const start = document.createElement('button');
  start.type = 'button';
  start.className = 'btn btn-primary';
  start.textContent = stats.doneToday ? '오늘 문제 다시 풀기' : '오늘 챌린지 시작하기';
  start.addEventListener('click', startRun);

  stageEl.append(box, start);
}

function startRun() {
  state.runId += 1;
  state.right = { memory: false, math: false, stroop: false };
  state.score = 0;
  state.memoryHelperUsed = false;
  state.choicesRemoved = false;
  state.stage = 1;
  renderSteps();
  renderMemoryShow();
}

/* ------------------------------------------------------------------ */
/* 1) 순간 숫자 기억                                                  */
/* ------------------------------------------------------------------ */

function renderMemoryShow() {
  const runId = state.runId;
  state.stage = 1;
  renderSteps();

  stageEl.innerHTML = `
    <div class="qbox">
      <div class="q-label">잠깐! 이 숫자를 기억하세요</div>
      <div class="q-main mono">${questions.digits}</div>
      <div class="q-sub">3초 뒤에 사라져요</div>
      <div class="timer"><div class="timer-fill is-running"></div></div>
    </div>`;

  const delay = 3000;
  setTimeout(() => {
    if (state.runId !== runId || state.stage !== 1) return;
    renderMemoryInput();
  }, delay);
}

function renderMemoryInput(keepTyped = '') {
  const runId = state.runId;
  let typed = keepTyped;

  stageEl.innerHTML = `
    <div class="qbox">
      <div class="q-label">방금 본 5자리 숫자를 눌러 주세요</div>
      <div class="typed" id="typed"></div>
      <div class="feedback" id="mem-fb"></div>
    </div>
    <div class="pad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
        .map((n) => `<button type="button" class="pad-btn" data-n="${n}">${n}</button>`)
        .join('')}
      <button type="button" class="pad-btn sub" data-n="del">지우기</button>
      <button type="button" class="pad-btn" data-n="0">0</button>
      <button type="button" class="pad-btn sub" data-n="ok">확인</button>
    </div>`;

  const typedEl = $('typed');
  const fb = $('mem-fb');

  const paint = () => {
    typedEl.innerHTML = Array.from({ length: 5 })
      .map((_, i) => (typed[i] ? `<span>${typed[i]}</span>` : '<span class="blank">–</span>'))
      .join('');
  };
  paint();

  const peek = rewardButton({
    label: '📺 광고 보고 숫자 2초 더 보기',
    onReward: () => {
      state.memoryHelperUsed = true;
      fb.className = 'feedback ad';
      fb.textContent = `힌트: ${questions.digits.slice(0, 3)}…`;
      typedEl.classList.add('is-peek');
      const shown = document.createElement('div');
      shown.className = 'q-sub';
      shown.id = 'peek-num';
      shown.innerHTML = `잠깐! <b>${questions.digits}</b>`;
      typedEl.after(shown);
      setTimeout(() => {
        if (state.runId !== runId) return;
        shown.remove();
        typedEl.classList.remove('is-peek');
      }, 2200);
    },
  });
  stageEl.append(peek);

  const padBtns = stageEl.querySelectorAll('.pad-btn');
  padBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (fb.dataset.done === '1') return;
      const v = btn.dataset.n;
      if (v === 'del') {
        typed = typed.slice(0, -1);
      } else if (v === 'ok') {
        if (typed.length < 5) {
          fb.className = 'feedback err';
          fb.textContent = '5자리를 모두 눌러 주세요.';
          return;
        }
        submit();
        return;
      } else if (typed.length < 5) {
        typed += v;
      }
      paint();
    });
  });

  function submit() {
    fb.dataset.done = '1';
    padBtns.forEach((b) => {
      b.disabled = true;
    });
    const correct = typed === questions.digits;
    state.right.memory = correct;
    state.score += correct ? POINTS.memory : 0;
    fb.className = correct ? 'feedback ok' : 'feedback err';
    fb.textContent = correct
      ? `정답! +${POINTS.memory}점`
      : `아쉬워요. 정답은 ${questions.digits}`;
    setTimeout(() => {
      if (state.runId !== runId) return;
      renderMath();
    }, 1100);
  }
}

/* ------------------------------------------------------------------ */
/* 2) 빠른 암산                                                       */
/* ------------------------------------------------------------------ */

function renderMath() {
  const runId = state.runId;
  state.stage = 2;
  renderSteps();
  const q = questions.math;

  stageEl.innerHTML = `
    <div class="qbox">
      <div class="q-label">빠른 암산! 정답을 고르세요</div>
      <div class="q-main">${q.text} = ?</div>
      <div class="feedback" id="math-fb"></div>
    </div>
    <div class="choices" id="math-choices">
      ${q.choices
        .map((c) => `<button type="button" class="choice" data-c="${c}">${c}</button>`)
        .join('')}
    </div>`;

  const fb = $('math-fb');
  const buttons = Array.from(stageEl.querySelectorAll('.choice'));

  const hint = rewardButton({
    label: '📺 광고 보고 오답 2개 지우기',
    onReward: () => {
      if (state.choicesRemoved || fb.dataset.done === '1') return;
      state.choicesRemoved = true;
      const wrong = buttons.filter((b) => Number(b.dataset.c) !== q.answer);
      wrong.slice(0, 2).forEach((b) => {
        b.classList.add('is-dim');
        b.disabled = true;
      });
      fb.className = 'feedback ad';
      fb.textContent = '오답 2개를 지웠어요!';
    },
  });
  stageEl.append(hint);

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (fb.dataset.done === '1' || btn.disabled) return;
      fb.dataset.done = '1';
      const pick = Number(btn.dataset.c);
      const correct = pick === q.answer;
      state.right.math = correct;
      state.score += correct ? POINTS.math : 0;
      buttons.forEach((b) => {
        b.disabled = true;
        if (Number(b.dataset.c) === q.answer) b.classList.add('is-right');
      });
      if (!correct) btn.classList.add('is-wrong');
      fb.className = correct ? 'feedback ok' : 'feedback err';
      fb.textContent = correct ? `정답! +${POINTS.math}점` : `정답은 ${q.answer}예요`;
      setTimeout(() => {
        if (state.runId !== runId) return;
        renderStroop();
      }, 1000);
    });
  });
}

/* ------------------------------------------------------------------ */
/* 3) 색깔 함정 (스트룹)                                              */
/* ------------------------------------------------------------------ */

function renderStroop() {
  const runId = state.runId;
  state.stage = 3;
  renderSteps();
  const q = questions.stroop;

  stageEl.innerHTML = `
    <div class="qbox">
      <div class="q-label">글자 뜻이 아니라 <b>글자 색깔</b>을 고르세요</div>
      <div class="q-main" style="color:${q.inkHex}">${q.word}</div>
      <div class="feedback" id="stroop-fb"></div>
    </div>
    <div class="choices" id="stroop-choices">
      ${q.choices
        .map((c) => `<button type="button" class="choice" data-c="${c}">${c}</button>`)
        .join('')}
    </div>`;

  const fb = $('stroop-fb');
  const buttons = Array.from(stageEl.querySelectorAll('.choice'));

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (fb.dataset.done === '1') return;
      fb.dataset.done = '1';
      const pick = btn.dataset.c;
      const correct = pick === q.inkName;
      state.right.stroop = correct;
      state.score += correct ? POINTS.stroop : 0;
      buttons.forEach((b) => {
        b.disabled = true;
        if (b.dataset.c === q.inkName) b.classList.add('is-right');
      });
      if (!correct) btn.classList.add('is-wrong');
      fb.className = correct ? 'feedback ok' : 'feedback err';
      fb.textContent = correct ? `정답! +${POINTS.stroop}점` : `글자 색은 '${q.inkName}'이었어요`;
      setTimeout(() => {
        if (state.runId !== runId) return;
        finishRun();
      }, 1000);
    });
  });
}

/* ------------------------------------------------------------------ */
/* 결과                                                               */
/* ------------------------------------------------------------------ */

async function finishRun() {
  const runId = state.runId;
  state.score = scoreRun(state.right);

  // 3문제를 다 푼 뒤, 전면 광고를 띄우기 전에 반드시 안내 화면을 먼저 보여 줍니다.
  // (반려 사유: 유저가 예상하기 어려운 시점에 광고가 노출됨)
  // 광고가 실제로 열릴 상황일 때만 안내하고, 안내에서 건너뛰면 바로 결과로 갑니다.
  if (adState.interstitial && ads.willShowInterstitial()) {
    await showResultAdNotice();
    if (state.runId !== runId) return;
  }

  const stamps = mergeStamp(loadStamps(), todayKey, state.score);
  store.setJSON(K.stamps, stamps);

  const best = Number(store.get(K.best, 0)) || 0;
  if (state.score > best) store.set(K.best, state.score);

  const bonus = loadBonus();
  state.bonusClaimed = Boolean(bonus[todayKey]);

  renderResult();
  renderBoard();
}

/**
 * 결과 확인 전 광고 안내 화면.
 * - 광고가 어떤 버튼으로 열리는지 미리 보여 주고, 유저가 누를 때만 전면 광고를 열어요.
 * - '광고 없이 결과 보기'로 건너뛸 수 있어서, 광고를 원치 않으면 기다릴 필요가 없습니다.
 */
function showResultAdNotice() {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };

    stageEl.innerHTML = `
      <div class="qbox ad-notice-box">
        <div class="ad-notice-tag">광고 안내</div>
        <div class="q-label">3문제 완료!</div>
        <div class="q-main">결과 보기 전에 전면 광고 한 편이 나와요</div>
        <div class="q-sub">
          아래 <b>'광고 보고 결과 확인'</b>을 누르면 광고가 열리고, 광고를 닫으면 오늘 결과가 바로 나와요.
        </div>
      </div>`;

    const watch = document.createElement('button');
    watch.type = 'button';
    watch.className = 'btn btn-primary';
    watch.textContent = '📺 광고 보고 결과 확인';
    watch.addEventListener('click', async () => {
      watch.disabled = true;
      watch.textContent = '광고 여는 중…';
      await ads.showInterstitialIfDue();
      finish();
    });

    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'btn btn-ghost';
    skip.textContent = '광고 없이 결과 보기';
    skip.addEventListener('click', () => {
      if (watch.disabled) return;
      finish();
    });

    stageEl.append(watch, skip);
  });
}

function renderResult() {
  const runId = state.runId;
  state.stage = 'result';
  renderSteps();

  const score = state.score;
  const displayScore = state.bonusClaimed ? score * 2 : score;
  const streak = currentStreak();
  const best = Number(store.get(K.best, 0)) || 0;

  stageEl.innerHTML = `
    <div class="result">
      <div class="stamp-mark">💮 오늘 출석 완료</div>
      <div class="result-score">${displayScore}<small>점 / ${DAILY_TOTAL}</small></div>
      <div class="result-age">${brainAgeLabel(score)}</div>
      <div class="result-extra" id="result-extra">
        ${state.bonusClaimed ? `광고 보너스 2배 적립! (원점수 ${score}점)` : ''}
      </div>
      <div class="q-sub" style="margin-top:8px">
        🔥 ${streak}일 연속 · 내 최고 ${Math.max(best, displayScore)}점
      </div>
    </div>`;

  // 보상형 광고: 오늘 점수 2배 적립 (하루 1회, 이미 받았으면 감춤)
  if (!state.bonusClaimed) {
    const btn = rewardButton({
      label: '📺 광고 보고 오늘 점수 2배 받기',
      onReward: () => {
        if (state.runId !== runId || state.bonusClaimed) return;
        state.bonusClaimed = true;
        const bonus = loadBonus();
        bonus[todayKey] = true;
        store.setJSON(K.bonus, bonus);

        const stamps = mergeStamp(loadStamps(), todayKey, score * 2);
        store.setJSON(K.stamps, stamps);
        const prevBest = Number(store.get(K.best, 0)) || 0;
        if (score * 2 > prevBest) store.set(K.best, score * 2);

        renderResult();
        renderBoard();
        toast(`2배 적립 완료! 오늘 ${score * 2}점`);
      },
    });
    stageEl.append(btn);
  }

  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'btn btn-primary';
  share.textContent = '📤 지인에게 자랑하기';
  share.addEventListener('click', () => shareScore(displayScore, streak));

  const row = document.createElement('div');
  row.className = 'btn-row';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'btn btn-ghost';
  copy.textContent = '📋 문구 복사';
  copy.addEventListener('click', () => copyScore(displayScore, streak));

  const home = document.createElement('button');
  home.type = 'button';
  home.className = 'btn btn-ghost';
  home.textContent = '처음으로';
  home.addEventListener('click', () => {
    state.runId += 1;
    renderHome();
  });

  row.append(copy, home);
  stageEl.append(share, row);
}

/* ------------------------------------------------------------------ */
/* 공유                                                               */
/* ------------------------------------------------------------------ */

async function loadSdk() {
  try {
    return await import('@apps-in-toss/web-framework');
  } catch {
    return null;
  }
}

async function shareLink() {
  const mod = await loadSdk();
  try {
    if (mod?.Share?.createLink) {
      return await mod.Share.createLink({ path: 'intoss://daily-brain-stamp' });
    }
  } catch {
    /* 배포 전이거나 지원하지 않는 앱에서는 링크 없이 공유합니다 */
  }
  return '';
}

function messageFor(score, streak, link = '') {
  return shareMessage({ dateStr: todayKey, score, streak, link });
}

async function copyText(text) {
  const mod = await loadSdk();
  try {
    if (mod?.Clipboard?.setText) {
      await mod.Clipboard.setText(text);
      return true;
    }
  } catch {
    /* 권한 거부·미지원 → 아래 방법으로 */
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 아래 textarea 방식으로 */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyScore(score, streak) {
  const text = messageFor(score, streak, await shareLink());
  const ok = await copyText(text);
  if (ok) {
    toast('공유 문구를 복사했어요. 붙여넣기만 하면 돼요!');
  } else {
    showShareBox(text);
    toast('문구를 길게 눌러 복사해 주세요.');
  }
}

async function shareScore(score, streak) {
  const mod = await loadSdk();
  const link = await shareLink();
  const text = messageFor(score, streak, link);

  try {
    if (mod?.Share?.sendMessage) {
      await mod.Share.sendMessage({ message: text });
      return;
    }
  } catch {
    /* 공유 시트를 못 열면 복사로 대신합니다 */
  }

  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch {
      /* 사용자가 취소했거나 미지원 */
    }
  }

  await copyScore(score, streak);
}

function showShareBox(text) {
  let box = $('share-box');
  if (!box) {
    box = document.createElement('div');
    box.className = 'share-box';
    box.id = 'share-box';
    stageEl.append(box);
  }
  box.textContent = text;
  box.hidden = false;
}

/* ------------------------------------------------------------------ */
/* 기록 지우기 (두 번 눌러 확인 — WebView confirm 대신)                */
/* ------------------------------------------------------------------ */

let resetArmed = 0;
$('reset-btn').addEventListener('click', () => {
  const now = Date.now();
  if (now - resetArmed < 3000) {
    store.set(K.stamps, '{}');
    store.set(K.bonus, '{}');
    store.set(K.best, '0');
    resetArmed = 0;
    state.runId += 1;
    renderBoard();
    renderHome();
    toast('기록을 지웠어요.');
    return;
  }
  resetArmed = now;
  toast('한 번 더 누르면 기록이 지워져요.');
});

/* ------------------------------------------------------------------ */
/* 시작                                                               */
/* ------------------------------------------------------------------ */

renderBoard();
renderHome();

ads
  .init()
  .then((any) => {
    adState.rewarded = ads.state.supported.rewarded;
    adState.interstitial = ads.state.supported.interstitial;
    if (adState.interstitial) ads.preload('interstitial');
    if (adState.rewarded) ads.preload('rewarded');
    // 광고 지원이 확인된 뒤에 보상형 버튼을 보여 줍니다(지금 화면에 그려 둔 것까지).
    if (adState.rewarded) {
      adButtons.forEach((b) => {
        b.hidden = false;
      });
    }
    return any;
  })
  .catch(() => {
    /* 광고 없이 동작 */
  });
