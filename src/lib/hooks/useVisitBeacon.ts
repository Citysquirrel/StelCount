import { useEffect } from "react";
import { fetchServer } from "../functions/fetch";

// 서버 방문자 집계(visit_counter). 인증 확인과 분리돼 비로그인 방문자도 집계된다
export function useVisitBeacon() {
	useEffect(() => {
		if (import.meta.env.DEV) return;
		void fetchServer("v1", "/visit", { cache: "no-store" });
	}, []);
}
