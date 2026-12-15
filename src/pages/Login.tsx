import { useEffect, useState } from "react";
import { fetchServer } from "../lib/functions/fetch";
import { LOGIN_KEY_STORAGE } from "../lib/functions/auth";
import { NotExist } from "./NotExist";

// 진입 주소: /login#<LOGIN_GATE_KEY>. 키가 맞을 때만 서버가 네이버 인증 URL을 내준다
export function Login() {
	const [isDenied, setIsDenied] = useState(false);
	useEffect(() => {
		let key = "";
		try {
			key = decodeURIComponent(window.location.hash.slice(1));
		} catch {
			key = "";
		}
		// 키가 주소창과 방문 기록에 남지 않도록 바로 지운다
		window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
		if (!key) {
			setIsDenied(true);
			return;
		}
		void fetchServer<{ url?: string }>("v1", "/auth/login", { method: "POST", body: { key } }).then((res) => {
			if (res.status === 200 && res.data?.url) {
				localStorage.setItem(LOGIN_KEY_STORAGE, key);
				window.location.href = res.data.url;
				return;
			}
			// 서버 키가 바뀌었으면 이 기기에 저장된 키도 버린다
			if (res.status === 404) localStorage.removeItem(LOGIN_KEY_STORAGE);
			setIsDenied(true);
		});
	}, []);
	return isDenied ? <NotExist /> : null;
}
