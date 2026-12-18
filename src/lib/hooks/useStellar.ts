import { useToast } from "@chakra-ui/react";
import { useEffect, useRef } from "react";
import { useRecoilState } from "recoil";
import {
	fetchInfoState,
	isLiveFetchingState,
	isLiveLoadingState,
	isLoadingState,
	isStellarLoadingState,
	liveStatusState,
	stellarV2State,
} from "../Atom";
import { getLocale } from "../functions/etc";
import { fetchServer } from "../functions/fetch";
import { MultiViewDataData, StellarV2State } from "../types";
import { useImprovedInterval } from "./useInterval";

const FETCH_ERROR_TOAST_ID = "stellar-fetch-error";

export function useStellar() {
	const fbImages = [
		{
			name: "아이리 칸나",
			profileImage: "images/fb/airi_kanna.png",
		},
	];
	const toast = useToast();
	const [, setDataV2] = useRecoilState(stellarV2State);
	const [, setLiveStatus] = useRecoilState(liveStatusState);
	const [, setIsLoading] = useRecoilState(isLoadingState);
	const [, setIsStellarLoading] = useRecoilState(isStellarLoadingState);
	const [, setIsLiveLoading] = useRecoilState(isLiveLoadingState);
	const [, setIsLiveFetching] = useRecoilState(isLiveFetchingState);
	const [, setFetchInfo] = useRecoilState(fetchInfoState);
	// 실패가 이어지는 동안 알림은 한 번만 띄운다.
	const failedRef = useRef(false);
	// 화면을 떠난 뒤 끝난 요청은 알림을 띄우지 않는다.
	const activeRef = useRef(false);

	const notifyFailure = (status: number) => {
		if (!activeRef.current || failedRef.current) return;
		failedRef.current = true;
		const reason = status === 429 ? "요청이 많아 " : status === 408 ? "서버 응답이 늦어 " : "";
		toast({
			id: FETCH_ERROR_TOAST_ID,
			description: `${reason}영상 정보를 불러오지 못했어요. 잠시 후 자동으로 다시 시도해요.`,
			status: "warning",
			duration: null,
			isClosable: true,
		});
	};

	const getLiveStatus = () => {
		setIsLiveFetching(true);

		fetchServer("v1", "/multiview")
			.then((res) => {
				if (res.status === 200) {
					const { data } = res.data as MultiViewDataData; //? 우선 upcoming은 본 기능에서 사용되지 않음
					setLiveStatus(data);
					setFetchInfo((prev) => {
						const obj = { ...prev };
						obj["liveStatus"] = { date: getLocale() };
						return obj;
					});
				}
			})
			.finally(() => {
				setIsLiveLoading(false);
				setIsLiveFetching(false);
			});
	};

	const f = (isTimer?: boolean) => {
		if (isTimer) {
			setIsStellarLoading(true);
		}
		fetchServer("v2", "/current")
			.then((res) => {
				if (res) {
					if (res.status === 200) {
						const data: StellarV2State[] = res.data.data;

						const fbImageMap = fbImages.reduce(
							(acc, cur) => {
								acc[cur.name] = cur.profileImage;
								return acc;
							},
							{} as Record<string, string>,
						);

						const mod = data.map((s) => ({
							...s,
							profileImage: (!s.pi || s.pi.trim() === "") && fbImageMap[s.n] ? fbImageMap[s.n] : s.pi,
						}));

						setDataV2(mod || []);
						// setData(mod || []);
						// isTimer &&
						// 	toast({
						// 		description: "데이터를 새로 불러왔습니다.",
						// 		status: "info",
						// 		duration: isMobile() ? 1500 : 3000,
						// 		isClosable: true,
						// 	});
						setFetchInfo((prev) => {
							const obj = { ...prev };
							obj["stellar"] = { date: getLocale() };
							return obj;
						});
						getLiveStatus();
						failedRef.current = false;
						toast.close(FETCH_ERROR_TOAST_ID);
					} else notifyFailure(res.status);
				}
			})
			.finally(() => {
				setIsLoading(false);
				setIsStellarLoading(false);
			});
	};

	useEffect(() => {
		f();
		// intervalRef.current = setInterval(() => {
		// 	let second = new Date().getSeconds();
		// 	if (second === 0 && import.meta.env.PROD) f(true);
		// }, 1000);
		// return () => {
		// 	clearInterval(intervalRef.current);
		// };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// 화면을 떠나면 다시 시도하지 않으므로 실패 알림도 닫는다.
	useEffect(() => {
		activeRef.current = true;
		return () => {
			activeRef.current = false;
			toast.close(FETCH_ERROR_TOAST_ID);
		};
	}, [toast]);

	const { intervalId } = useImprovedInterval(
		() => {
			f(true);
		},
		60000,
		{ executeCallbackWhenWindowFocused: true },
	);

	return { refetch: f, intervalRef: intervalId };
}
