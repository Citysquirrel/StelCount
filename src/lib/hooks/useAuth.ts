import { useRecoilState } from "recoil";
import { isAdminState, isLoginState } from "../Atom";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { fetchServer } from "../functions/fetch";
import { AUTH_EXPIRED_EVENT, hasAuthHint } from "../functions/auth";

export const AuthContext = createContext<ReturnType<typeof useAuthController> | null>(null);

export function useAuth() {
	const auth = useContext(AuthContext);
	if (!auth) throw new Error("useAuth must be used within AuthProvider");
	return auth;
}

export function useAuthController() {
	const [isLogin, setIsLogin] = useRecoilState(isLoginState);
	const [isAdmin, setIsAdmin] = useRecoilState(isAdminState);
	const [isLoading, setIsLoading] = useState(true);
	const requestId = useRef(0);
	const query = useCallback(async () => {
		const id = ++requestId.current;
		// 로그인 표식이 없는 방문자는 인증 요청을 보내지 않는다
		if (!hasAuthHint()) {
			setIsLogin(false);
			setIsAdmin(false);
			setIsLoading(false);
			return;
		}
		try {
			const res = await fetchServer<{ userToken?: { role?: string } }>("v1", "/auth/me", { cache: "no-store" });
			// 5xx·타임아웃 같은 일시 장애로는 로그인 상태를 바꾸지 않는다
			if (id === requestId.current && res.status < 500 && res.status !== 408) {
				const role = res.status === 200 ? res.data?.userToken?.role : undefined;
				setIsLogin(role === "ADMIN" || role === "USER");
				setIsAdmin(role === "ADMIN");
			}
			return res;
		} catch {
			if (id === requestId.current) {
				setIsLogin(false);
				setIsAdmin(false);
			}
		} finally {
			if (id === requestId.current) setIsLoading(false);
		}
	}, [setIsAdmin, setIsLogin]);

	useEffect(() => {
		if (import.meta.env.DEV) {
			setIsAdmin(true);
			setIsLogin(true);
			setIsLoading(false);
			return;
		}
		void query();
		const revalidate = () => { void query(); };
		const cancelPending = () => { requestId.current++; };
		window.addEventListener("focus", revalidate);
		window.addEventListener(AUTH_EXPIRED_EVENT, revalidate);
		return () => {
			cancelPending();
			window.removeEventListener("focus", revalidate);
			window.removeEventListener(AUTH_EXPIRED_EVENT, revalidate);
		};
	}, [query, setIsAdmin, setIsLogin]);
	return { isLoading, isLogin, isAdmin, setIsAdmin, setIsLogin, setIsLoading, query };
}
