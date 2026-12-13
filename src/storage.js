/**
 * localStorage 안전 래퍼
 * 토스 WebView · 사생활 보호 모드 · 저장공간 차단 등으로 localStorage 접근이 막혀도
 * 앱이 멈추지 않도록 메모리 저장소로 대체합니다.
 */
const memory = new Map();
let usable = null;

function canUseStorage() {
  if (usable !== null) return usable;
  try {
    const probe = '__dbs_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    usable = true;
  } catch {
    usable = false;
  }
  return usable;
}

export const store = {
  get(key, fallback = null) {
    if (!canUseStorage()) return memory.has(key) ? memory.get(key) : fallback;
    try {
      const value = window.localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    const text = String(value);
    memory.set(key, text);
    if (!canUseStorage()) return;
    try {
      window.localStorage.setItem(key, text);
    } catch {
      /* 저장 실패는 무시: 이번 실행 동안만 기억합니다 */
    }
  },
  getJSON(key, fallback) {
    const raw = store.get(key, null);
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  },
  setJSON(key, value) {
    try {
      store.set(key, JSON.stringify(value));
    } catch {
      /* 순환 참조 등은 무시 */
    }
  },
};
