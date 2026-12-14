/**
 * 앱인토스 광고 어댑터 (전면형 / 보상형)
 * ------------------------------------------------------------------
 * - SDK: @apps-in-toss/web-framework 3.x 의 Ads.loadFullScreenAd / Ads.showFullScreenAd
 *   (전면형·보상형이 같은 API를 쓰고, 광고 그룹 ID로 종류가 정해집니다)
 * - 브라우저(개발 모드)나 광고가 지원되지 않는 토스 앱 버전에서는 조용히 비활성화되고,
 *   화면의 기본 기능(퀴즈·스탬프)은 광고 없이 그대로 동작합니다.
 * - 광고 그룹 ID는 토스 콘솔 > 인앱 광고에서 발급한 값을 .env 에 넣어 쓰세요.
 *   (.env 는 .gitignore 로 제외되어 저장소에 올라가지 않습니다)
 */

const env = (typeof import.meta !== 'undefined' && import.meta.env) || {};

export const AD_GROUP_IDS = {
  // 토스 콘솔 > 인앱 광고에서 발급받은 그룹 ID (2026-12-14 생성, 앱 `daily-brain-stamp`)
  // .env 의 VITE_* 값이 있으면 그 값이 우선합니다.
  interstitial:
    env.VITE_AIT_INTERSTITIAL_AD_GROUP_ID || 'ait.v2.live.3c75a801e47a45fa',
  rewarded:
    env.VITE_AIT_REWARDED_AD_GROUP_ID || 'ait.v2.live.ea2b2b4d972f42a3',
};

/** 광고 노출 정책: 같은 종류의 광고는 이 간격 안에서 다시 띄우지 않습니다. */
const MIN_GAP_MS = 3 * 60 * 1000;

let sdkPromise = null;

/** SDK를 필요할 때만 불러옵니다(초기 로딩 무게를 줄이고, 브라우저에서 실패해도 앱은 뜹니다). */
function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = import('@apps-in-toss/web-framework')
      .then((mod) => mod)
      .catch(() => null);
  }
  return sdkPromise;
}

function fullScreenApi(mod) {
  if (!mod) return null;
  const load = mod.Ads?.loadFullScreenAd || mod.loadFullScreenAd;
  const show = mod.Ads?.showFullScreenAd || mod.showFullScreenAd;
  return load && show ? { load, show } : null;
}

export function createAdManager({
  interstitialId = AD_GROUP_IDS.interstitial,
  rewardedId = AD_GROUP_IDS.rewarded,
} = {}) {
  const state = {
    ready: false,
    configured: Boolean(interstitialId || rewardedId),
    supported: { interstitial: false, rewarded: false },
    loaded: { interstitial: false, rewarded: false },
    lastShown: { interstitial: 0, rewarded: 0 },
  };

  const idOf = (kind) => (kind === 'rewarded' ? rewardedId : interstitialId);

  async function init() {
    if (!idOf('interstitial') && !idOf('rewarded')) return false;
    const api = fullScreenApi(await loadSdk());
    if (!api) return false;
    state.api = api;
    state.ready = true;
    // isSupported()는 "이 토스 앱에서 전체 화면 광고를 쓸 수 있는지"를 알려줍니다.
    // (전면/보상형 구분은 광고 그룹 ID가 담당)
    try {
      const supported = api.show.isSupported ? api.show.isSupported() : true;
      state.supported.interstitial = Boolean(supported && idOf('interstitial'));
      state.supported.rewarded = Boolean(supported && idOf('rewarded'));
    } catch {
      state.supported.interstitial = false;
      state.supported.rewarded = false;
    }
    return state.supported.interstitial || state.supported.rewarded;
  }

  function preload(kind = 'interstitial') {
    if (!state.ready || !state.supported[kind] || state.loaded[kind]) return;
    try {
      state.api.load({
        options: { adGroupId: idOf(kind) },
        onEvent: (event) => {
          if (event?.type === 'loaded') state.loaded[kind] = true;
        },
        onError: () => {
          state.loaded[kind] = false;
        },
      });
    } catch {
      state.loaded[kind] = false;
    }
  }

  /** @returns {Promise<{shown:boolean, rewarded:boolean, reason?:string}>} */
  function show(kind = 'interstitial') {
    return new Promise((resolve) => {
      if (!state.ready || !state.supported[kind]) {
        resolve({ shown: false, rewarded: false, reason: 'unsupported' });
        return;
      }
      if (!state.loaded[kind]) {
        resolve({ shown: false, rewarded: false, reason: 'not-loaded' });
        preload(kind);
        return;
      }

      let settled = false;
      const finish = (payload) => {
        if (settled) return;
        settled = true;
        state.loaded[kind] = false;
        setTimeout(() => preload(kind), 1000);
        resolve(payload);
      };

      try {
        state.api.show({
          options: { adGroupId: idOf(kind) },
          onEvent: (event) => {
            switch (event?.type) {
              case 'show':
                state.lastShown[kind] = Date.now();
                break;
              case 'userEarnedReward':
                finish({ shown: true, rewarded: true, reward: event.data });
                break;
              case 'dismissed':
                finish({ shown: true, rewarded: false });
                break;
              case 'failedToShow':
                finish({ shown: false, rewarded: false, reason: 'failed-to-show' });
                break;
              default:
                break;
            }
          },
          onError: () => finish({ shown: false, rewarded: false, reason: 'error' }),
        });
      } catch {
        finish({ shown: false, rewarded: false, reason: 'exception' });
      }
    });
  }

  /** 정책에 맞는 지점(문제 3단계 완료 → 결과)에서만, 3분 간격으로 전면 광고 */
  async function showInterstitialIfDue(minGapMs = MIN_GAP_MS) {
    if (Date.now() - state.lastShown.interstitial < minGapMs) return false;
    const result = await show('interstitial');
    return result.shown;
  }

  /**
   * 지금 showInterstitialIfDue() 를 부르면 광고가 실제로 열릴지 미리 확인합니다.
   * 화면에서 "잠시 후 광고가 표시됩니다" 안내를 먼저 보여 줄지 판단하는 데 씁니다.
   */
  function willShowInterstitial(minGapMs = MIN_GAP_MS) {
    return Boolean(
      state.ready &&
        state.supported.interstitial &&
        state.loaded.interstitial &&
        Date.now() - state.lastShown.interstitial >= minGapMs,
    );
  }

  /** 보상형 광고: 끝까지 본 경우(userEarnedReward)에만 true */
  async function showRewarded() {
    const result = await show('rewarded');
    return result.rewarded === true;
  }

  return { init, preload, show, showInterstitialIfDue, willShowInterstitial, showRewarded, state };
}
