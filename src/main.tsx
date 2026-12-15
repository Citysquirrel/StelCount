/* eslint-disable react-refresh/only-export-components */
import React, { Suspense } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { RouterProvider } from "react-router-dom";
import { MainProvider } from "./lib/Provider";
import { router } from "./_router";
import { useHotkeys } from "react-hotkeys-hook";
import { useMessage } from "./lib/hooks/useMessage";
import { useVisitBeacon } from "./lib/hooks/useVisitBeacon";
import { LOGIN_KEY_STORAGE } from "./lib/functions/auth";

function GlobalAuthEvents() {
	useMessage();
	useVisitBeacon();
	useHotkeys("ctrl+shift+l", (event) => {
		if (event.repeat) return;
		// 비밀 링크로 한 번 로그인해 키가 저장된 기기에서만 동작한다
		const key = localStorage.getItem(LOGIN_KEY_STORAGE);
		if (!key) return;
		const width = 500;
		const height = 600;
		const left = window.innerWidth / 2 - width / 2;
		const top = window.innerHeight / 2 - height / 2;
		window.open(`/login#${encodeURIComponent(key)}`, "LoginPopup", `width=${width},height=${height},top=${top},left=${left},scrollbars=yes`)?.focus();
	}, { preventDefault: true, enableOnFormTags: true, enableOnContentEditable: true });
	return null;
}

const DevComponents = import.meta.env.DEV
	? React.lazy(() =>
			import("./lib/DevDock").then((module) => ({
				default: () => (
					<>
						<module.ConsoleDock />
						<module.NetworkDock />
					</>
				),
			})),
		)
	: null;

ReactDOM.createRoot(document.getElementById("root")!).render(
	<MainProvider>
		<GlobalAuthEvents />
		{DevComponents && (
			<Suspense fallback={null}>
				<DevComponents />
			</Suspense>
		)}
		{/* <MaintenanceComponent /> */}
		<RouterProvider router={router} future={{ v7_startTransition: true }} />
	</MainProvider>,
);

// function MaintenanceComponent({}) {
// 	useMaintenance();
// 	return <></>;
// }
