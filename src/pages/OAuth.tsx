import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { fetchServer } from "../lib/functions/fetch";
import { useToast } from "@chakra-ui/react";
import { Loading } from "../components/Loading";
import { useAuth } from "../lib/hooks/useAuth";
import { NotExist } from "./NotExist";

export function OAuth() {
	const toast = useToast();
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const { query, setIsLoading } = useAuth();
	const code = searchParams.get("code");
	const error = searchParams.get("error");
	// 네이버 인증 결과 없이 직접 들어온 경우는 없는 페이지로 취급한다
	const [isDirectVisit] = useState(!code && !error);

	useEffect(() => {
		if (isDirectVisit) return;
		const fail = (title: string, description: string) => {
			toast({ title, description, status: "error" });
			if (window.opener) {
				window.opener.postMessage({ type: "AUTH_FAILED" }, window.location.origin);
				window.close();
			} else {
				navigate("/", { replace: true });
			}
		};
		if (!code) {
			fail(`${error}`, `${searchParams.get("error_description")}`);
			return;
		}
		const state = searchParams.get("state") ?? "";
		void fetchServer("v1", `/auth/naver?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`).then(async (res) => {
			if (res.status !== 200) {
				fail("인증 실패", res.data?.msg ?? "서버 처리 중 오류가 발생했습니다.");
				return;
			}
			if (window.opener) {
				window.opener.postMessage({ type: "AUTH_COMPLETED" }, window.location.origin);
				window.close();
				return;
			}
			// 팝업 없이 로그인한 경우(모바일 등) 인증 상태를 갱신한 뒤 관리자 화면으로 이동
			setIsLoading(true);
			await query();
			navigate("/admin", { replace: true });
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	if (isDirectVisit) return <NotExist />;
	return <Loading options={{ mode: "fullscreen" }} />;
}
