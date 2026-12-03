import { useCallback, useEffect, useState } from "react";

const getPermission = (): NotificationPermission => ("Notification" in window ? Notification.permission : "denied");

export function useNotification() {
	const [permission, setPermission] = useState<NotificationPermission>(getPermission);

	// 알림 권한 요청 (silent: 브라우저 권한 창 외의 안내를 띄우지 않음)
	const requestPermission = useCallback((silent = false) => {
		if (silent && getPermission() !== "default") return;
		if (!("Notification" in window)) {
			alert("이 브라우저는 알림을 지원하지 않습니다.");
			return;
		}

		if (Notification.permission === "default") {
			Notification.requestPermission().then((result) => {
				setPermission(result);
				if (silent) return;
				if (result === "granted") {
					notify("알림 권한이 허용되었습니다.");
				} else if (result === "denied") {
					alert("브라우저 설정에서 알림 권한을 허용해 주세요.");
				}
			});
		} else if (Notification.permission === "denied") {
			alert("브라우저 설정에서 알림 권한을 허용해 주세요.");
		} else {
			notify("이미 알림 권한이 허용되어 있습니다.");
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// 알림 표시 함수. 표시하지 못하면 false를 반환한다.
	const notify = useCallback((title: string, options?: NotificationOptions): boolean => {
		if (!("Notification" in window)) {
			console.warn("Notification API is not supported.");
			return false;
		}
		if (Notification.permission !== "granted") return false;

		try {
			const notification = new Notification(title, options);

			// 예시 클릭 핸들러
			notification.onclick = (e) => {
				e.preventDefault();
				window.focus();
				notification.close();
			};
			return true;
		} catch {
			// 모바일 Chrome은 권한이 있어도 생성자 호출을 허용하지 않는다.
			return false;
		}
	}, []);

	// 권한 상태 초기화
	useEffect(() => {
		setPermission(getPermission());
	}, []);

	return {
		permission,
		requestPermission,
		notify,
	};
}
