import { defineConfig } from '@apps-in-toss/web-framework/config';

/**
 * 앱인토스(SDK 3.x) 프로젝트 설정
 * - appName 은 앱인토스 콘솔에 등록한 이름과 정확히 같아야 업로드됩니다.
 * - intoss://daily-brain-stamp (테스트: intoss-private://daily-brain-stamp) 로 실행됩니다.
 * - 콘솔 규칙상 appName 에 'toss' 를 넣을 수 없어 `daily-brain-stamp` 를 씁니다.
 *   (appName 은 전체 파트너 공용 유일값이라 이미 쓰는 이름이면 콘솔에서 거부됩니다.)
 */
export default defineConfig({
  appName: 'daily-brain-stamp',
  webView: {},
  // 공유 문구를 클립보드에 복사하는 기능만 권한을 씁니다(카메라·위치·연락처 접근 없음).
  permissions: [{ name: 'clipboard', access: 'write' }],
  webBundleDir: 'dist',
});
