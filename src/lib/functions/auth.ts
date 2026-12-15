// 서버(squirrel-server src/lib/auth/session.ts AUTH_COOKIE.hint)가 로그인 동안 유지하는 값 없는 표식 쿠키
const AUTH_HINT_COOKIE = "sq_auth";

// 비밀 로그인 링크로 한 번 로그인한 기기에서 단축키 로그인에 재사용하는 키
export const LOGIN_KEY_STORAGE = "sq_login_key";

// refresh가 최종 실패(세션 만료·폐기)했을 때 useAuth가 상태를 다시 확인하도록 알린다
export const AUTH_EXPIRED_EVENT = "auth-expired";

export function hasAuthHint() {
	return document.cookie.split("; ").some((cookie) => cookie.startsWith(`${AUTH_HINT_COOKIE}=`));
}
