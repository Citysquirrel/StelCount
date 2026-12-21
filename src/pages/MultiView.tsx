import { getChosung, normalizeKeyword } from "@/lib/functions/search";
import {
	Avatar,
	AvatarBadge,
	Box,
	Button,
	ButtonGroup,
	Card,
	CardBody,
	CloseButton,
	DarkMode,
	FormControl,
	FormLabel,
	HStack,
	IconButton,
	IconButtonProps,
	Input,
	InputGroup,
	// eslint-disable-next-line no-restricted-imports
	Link,
	Menu,
	MenuButton,
	MenuItem,
	MenuList,
	NumberDecrementStepper,
	NumberIncrementStepper,
	NumberInput,
	NumberInputField,
	NumberInputStepper,
	Radio,
	RadioGroup,
	Slider,
	SliderFilledTrack,
	SliderThumb,
	SliderTrack,
	Stack,
	StackProps,
	Switch,
	Text,
	Tooltip,
	chakra,
	useDisclosure,
} from "@chakra-ui/react";
import Fuse from "fuse.js";
import Inko from "inko";
import {
	Dispatch,
	Fragment,
	SetStateAction,
	createRef,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { CiExport, CiImport, CiStreamOff } from "react-icons/ci";
import { IoHome, IoList, IoPeople, IoReload, IoSettings } from "react-icons/io5";
import {
	MdClear,
	MdArrowDownward,
	MdArrowUpward,
	MdKeyboardDoubleArrowRight,
	MdNotificationsActive,
	MdNotificationsNone,
	MdOpenInNew,
	MdRefresh,
	MdSearch,
	MdStar,
	MdStarOutline,
	MdSwapVert,
} from "react-icons/md";
import { TbForbid, TbResize } from "react-icons/tb";
import { useSearchParams } from "react-router-dom";
import { useRecoilState } from "recoil";
import { useLocalStorage } from "usehooks-ts";
import { v4 } from "uuid";
import { Image, ImageV2 } from "../components/Image";
import { LoadingCircle } from "../components/Loading";
import { CustomModal } from "../components/Modal";
import { Spacing } from "../components/Spacing";
import { nowState } from "../lib/Atom";
import {
	CHROME_EXTENSION_GITHUB_URL,
	CHROME_EXTENSION_ID,
	CHROME_EXTENSION_URL,
	COLOR_CHZZK,
	FIREFOX_EXTENSION_URL,
	PRIVACY_POLICY_URL,
	USER_SETTING_STORAGE,
} from "../lib/constant";
import { createComponentMap } from "../lib/functions/createComponent";
import { getBrowserInfo, lightenColor } from "../lib/functions/etc";
import { fetchServer } from "../lib/functions/fetch";
import { naver } from "../lib/functions/platforms";
import { useConfirmOnExit } from "../lib/hooks/useConfirmOnExit";
import { useExtensionCheck } from "../lib/hooks/useExtensionCheck";
import { useMultiView } from "../lib/hooks/useMultiView";
import { useNotification } from "../lib/hooks/useNotification";
import { useResponsive } from "../lib/hooks/useResponsive";
import { CustomStreamsForUS, LiteralUnion, MultiViewData, UserSettingStorage } from "../lib/types";
import { ExtensionDataModal } from "./MultiView/ExtensionData";
import { ExtensionSyncEditor } from "./MultiView/ExtensionSyncEditor";
import { multiViewModalProps } from "./MultiView/modalStyles";
import { OfflineDisplaySettings, OfflineDisplaySettingsProps, UserSettingModal } from "./MultiView/UserSetting";

const inko = new Inko();
const MULTIVIEW_TITLE = "StelCount - Multiview";
const AUTO_OPENED_SESSIONS_KEY = "multiview-auto-opened-sessions";

function readAutoOpenedSessions() {
	try {
		const saved = JSON.parse(sessionStorage.getItem(AUTO_OPENED_SESSIONS_KEY) || "{}");
		if (!saved || typeof saved !== "object" || Array.isArray(saved)) return new Map<string, string>();
		return new Map(Object.entries(saved).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
	} catch {
		return new Map<string, string>();
	}
}

function writeAutoOpenedSessions(sessions: Map<string, string>) {
	try {
		sessionStorage.setItem(AUTO_OPENED_SESSIONS_KEY, JSON.stringify(Object.fromEntries(sessions)));
	} catch {
		// 저장소를 쓸 수 없으면 현재 탭 메모리에서만 유지한다.
	}
}

export function MultiView() {
	const refs = useRef(Array.from({ length: 12 }, () => true).map(() => createRef<HTMLIFrameElement>()));
	const chatRef = useRef<HTMLIFrameElement>(null);
	const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	const [frameColumns, setFrameColumns] = useState(1);
	const [isInnerChatOpen, setIsInnerChatOpen] = useState(false);
	const [isMenuOpen, setIsMenuOpen] = useState(true);
	const [chatStream, setChatStream] = useState({ streamId: "", name: "" });
	const [streams, setStreams] = useState<Stream[]>([]);
	// 새로고침 뒤에도 수동으로 닫은 방송을 같은 회차에서 다시 열지 않도록 탭 단위로 보관한다.
	const autoOpenedSessions = useRef<Map<string, string>>(readAutoOpenedSessions());
	const unseenAutoOpenCount = useRef(0);
	// 페이지를 연 직후 첫 목록 응답으로 켜는 방송만 진입 기록을 덮어쓴다. 그 뒤의 자동 켜기는 직접 추가처럼 새 기록을 쌓는다.
	const isEntryAutoOpen = useRef(true);
	const { notify } = useNotification();
	const [configState, setConfigState] = useState<ConfigState>({
		chatToLeft: false,
		listOpenerWidth: "32",
		controllerPos: "right-bottom",
	});

	//! Mark: - useMultiview
	const {
		data,
		setData,
		customStreams,
		setCustomStreams,
		isLoading,
		isCustomLoading,
		statusCode,
		refetch,
		intervalRef,
		refetchCustom,
		customIntervalRef,
	} = useMultiView();
	const { enableConfirmOnExit, disableConfirmOnExit } = useConfirmOnExit(true);
	const { windowWidth, windowHeight } = useResponsive();
	const { isExtensionInstalled, isLatestVersion } = useExtensionCheck(CHROME_EXTENSION_ID, "1.1.0");
	const [searchParams, setSearchParams] = useSearchParams();
	const EXTENSION_DATA_PARAM_NAME = "data";
	const STREAMS_PARAM_NAME = "streams";
	const CHAT_PARAM_NAME = "chat";
	const PARAMS_DELIMITER = "--";
	const INNER_CHAT_WIDTH = 350;
	const dataParam = searchParams.get(EXTENSION_DATA_PARAM_NAME);
	const streamsParam = searchParams.get(STREAMS_PARAM_NAME);
	const chatParam = searchParams.get(CHAT_PARAM_NAME);
	const CHANNEL_DATA_FROM_EXTENSION = "stored-extension-channel-data";

	const {
		isOpen: isSettingOpen,
		onToggle: handleToggleSetting,
		onClose: handleCloseSetting,
		onOpen: handleOpenSetting,
	} = useDisclosure();
	const {
		isOpen: isExtensionSyncModalOpen,
		onClose: handleCloseExtensionSyncModal,
		onOpen: handleOpenExtensionSyncModal,
	} = useDisclosure();
	const len = streams.length;

	const [userSetting, setUserSetting] = useLocalStorage<UserSettingStorage>(USER_SETTING_STORAGE, {});
	const [channelDataFromExtension, setChannelDataFromExtension] = useLocalStorage<ChannelData[]>(
		CHANNEL_DATA_FROM_EXTENSION,
		[],
	);

	const handleFrameSize = useCallback(() => {
		// 프레임이 없을 경우
		if (len === 0) {
			setFrameSize({ width: 0, height: 0 });
			return;
		}

		const WIDTH_PADDING = 4;
		const HEIGHT_PADDING = 4;
		const GAP = 0; // iframe 간의 간격 (필요시 조절)

		// 컨테이너의 실제 가용 영역
		const containerWidth = windowWidth - WIDTH_PADDING - (isInnerChatOpen ? 350 : 0);
		const containerHeight = windowHeight - HEIGHT_PADDING;

		let bestWidth = 0;
		let bestHeight = 0;

		// cols: 배치할 열(Column)의 수
		for (let cols = 1; cols <= len; cols++) {
			const rows = Math.ceil(len / cols);

			// Gap을 고려한 최대 너비 및 높이 계산
			// ex) 열이 3개면 간격은 2개 생기므로: (cols - 1) * GAP
			let maxWidth = Math.floor((containerWidth - (cols - 1) * GAP) / cols);
			let maxHeight = Math.floor((containerHeight - (rows - 1) * GAP) / rows);

			// aspect-ratio: 16 / 9 비율 강제 적용
			if ((maxWidth * 9) / 16 < maxHeight) {
				maxHeight = Math.floor((maxWidth * 9) / 16);
			} else {
				maxWidth = Math.floor((maxHeight * 16) / 9);
			}

			// 가장 큰 화면 크기를 갱신
			if (maxWidth > bestWidth) {
				bestWidth = maxWidth;
				bestHeight = maxHeight;
			}
		}

		setFrameSize({ width: bestWidth, height: bestHeight });
	}, [windowWidth, windowHeight, isInnerChatOpen, len]); // 외부 의존성 명시

	const handleAddStream = (streamId: string | undefined, type: StreamType, uuid: string, name: string) => () => {
		if (!streamId) return;

		const newStream = { streamId, type, uuid, name };
		const result = [...streams, newStream];

		setStreams(result);

		const value = result.map((c) => c.streamId).join(PARAMS_DELIMITER);

		setSearchParams((prevParams) => {
			const newParams = new URLSearchParams(prevParams);
			newParams.set(STREAMS_PARAM_NAME, value);
			return newParams;
		});
	};

	const handleDeleteStream = (uuid: string) => () => {
		const newStreams = streams.filter((a) => a.uuid !== uuid);
		setStreams(newStreams);

		const value = newStreams.map((c) => c.streamId).join(PARAMS_DELIMITER);

		setSearchParams((prevParams) => {
			const newParams = new URLSearchParams(prevParams);
			if (value) {
				newParams.set(STREAMS_PARAM_NAME, value);
			} else {
				newParams.delete(STREAMS_PARAM_NAME);
			}
			return newParams;
		});
	};

	const handleOpenNewWindow = (uuid: string) => () => {
		const stream = streams.find((stream) => stream.uuid === uuid);
		if (!stream) return;
		window.open(naver.chzzk.liveUrl(stream.streamId), "_blank");
		handleDeleteStream(uuid)();
	};

	const handleOpenChat = (streamId: string, name: string, openInNewWindow?: boolean) => () => {
		if (openInNewWindow) {
			openChatInNewWindow(streamId);
		} else {
			setIsInnerChatOpen(true);
			setChatStream({ streamId, name });
			const newParams = new URLSearchParams(searchParams);
			newParams.set(CHAT_PARAM_NAME, streamId);
			setSearchParams(newParams);
		}
	};

	const handleOpenMenu = () => {
		setIsMenuOpen(true);
		clearInterval(intervalRef.current);
		clearInterval(customIntervalRef.current);
		refetch(true);
		refetchCustom(true);
		intervalRef.current = setInterval(() => {
			refetch(true);
		}, 30000);
		customIntervalRef.current = setInterval(() => {
			refetchCustom(true);
		}, 30000);
	};

	const handleCloseMenu = () => {
		setIsMenuOpen(false);
		// 자동 켜기 채널이 있으면 메뉴를 닫아도 방송 시작 확인을 계속한다.
		if (!userSetting.multiViewAutoOpen?.length) {
			clearInterval(intervalRef.current);
			clearInterval(customIntervalRef.current);
		}
		handleCloseSetting();
	};

	const handleOpenChatInNewWindow = (streamId: string | undefined) => () => {
		openChatInNewWindow(streamId);
		setIsInnerChatOpen(false);
		setChatStream({ streamId: "", name: "" });
		const newParams = new URLSearchParams(searchParams);
		newParams.delete(CHAT_PARAM_NAME);
		setSearchParams(newParams);
	};

	const handleChangeChatStream = (streamId: string, name: string) => () => {
		setChatStream({ streamId, name });
		const newParams = new URLSearchParams(searchParams);
		newParams.set(CHAT_PARAM_NAME, streamId);
		setSearchParams(newParams);
	};

	const handleChatRefresh = () => {
		if (chatRef.current) {
			// eslint-disable-next-line no-self-assign
			chatRef.current.src = chatRef.current.src;
		}
	};

	// const handleRemoteDragStart = (e: React.DragEvent<HTMLDivElement>) => {
	// 	const { offsetX, offsetY } = e.nativeEvent;
	// 	e.dataTransfer.setData("text/plain", JSON.stringify({ offsetX, offsetY }));
	// };
	// const handleRemoteDrop = (e: React.DragEvent<HTMLDivElement>) => {
	// 	e.preventDefault();
	// };
	// const handleRemoteDragOver = (e: React.DragEvent<HTMLDivElement>) => {
	// 	const { offsetX, offsetY } = JSON.parse(e.dataTransfer.getData("text/plain"));
	// 	const x = e.clientX - offsetX;
	// 	const y = e.clientY - offsetY;
	// 	setRemotePos({ x, y });
	// };

	useEffect(() => {
		handleFrameSize();
		const columnCount = calculateColumnCount(isInnerChatOpen, INNER_CHAT_WIDTH);
		setFrameColumns(columnCount);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [windowWidth, windowHeight, streams, isInnerChatOpen]);

	useEffect(() => {
		document.title = MULTIVIEW_TITLE;
		if (streamsParam) setIsMenuOpen(false);

		return () => {
			clearInterval(intervalRef.current);
			clearInterval(customIntervalRef.current);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (chatParam) {
			const channel = [...data, ...customStreams].find((stream) => stream.chzzkId === chatParam);
			setChatStream((previous) => ({
				streamId: chatParam,
				name: channel?.channelName || channel?.name || (previous.streamId === chatParam ? previous.name : ""),
			}));
			setIsInnerChatOpen(true);
		} else {
			setChatStream({ streamId: "", name: "" });
			setIsInnerChatOpen(false);
		}
	}, [chatParam, data, customStreams]);

	useEffect(() => {
		const streamIds = [...new Set((streamsParam || "").split(PARAMS_DELIMITER).filter(Boolean))];
		const mergedData = [...data, ...customStreams];
		setStreams((previous) =>
			streamIds.map((streamId) => {
				const channel = mergedData.find((stream) => stream.chzzkId === streamId);
				const existing = previous.find((stream) => stream.streamId === streamId);
				return {
					type: "chzzk",
					streamId,
					name: channel?.channelName || channel?.name || existing?.name || "",
					uuid: channel?.uuid || existing?.uuid || v4(),
				};
			}),
		);
	}, [data, customStreams, streamsParam]);

	useEffect(() => {
		const enabled = new Set(userSetting.multiViewAutoOpen ?? []);
		for (const id of autoOpenedSessions.current.keys()) {
			if (!enabled.has(id)) autoOpenedSessions.current.delete(id);
		}
		const sizeBefore = autoOpenedSessions.current.size;
		const additions: string[] = [];
		const channels = new Map([...customStreams, ...data].map((stream) => [stream.chzzkId, stream]));
		for (const stream of channels.values()) {
			const { chzzkId, liveState } = stream;
			if (!enabled.has(chzzkId) || !stream.openLive || !liveState?.openLive || !liveState.sessionId) continue;
			if (autoOpenedSessions.current.get(chzzkId) === liveState.sessionId) continue;
			// 수동으로 닫은 방송은 같은 회차에서 다시 열지 않는다.
			autoOpenedSessions.current.set(chzzkId, liveState.sessionId);
			additions.push(chzzkId);
		}
		if (additions.length || autoOpenedSessions.current.size !== sizeBefore) {
			writeAutoOpenedSessions(autoOpenedSessions.current);
		}
		if (!additions.length) return;
		const selected = [...new Set((streamsParam || "").split(PARAMS_DELIMITER).filter(Boolean))];
		const next = [...new Set([...selected, ...additions])];
		if (next.length === selected.length) return;
		if (document.hidden) {
			const names = next.slice(selected.length).map((id) => {
				const channel = channels.get(id);
				return channel?.channelName || channel?.name || "";
			});
			const message = `${names.join(", ")} 방송이 시작됐어요`;
			const isNotified = notify(message, {
				body: "멀티뷰에 추가했어요. 클릭하면 멀티뷰로 이동합니다.",
				icon: "/images/logo.png",
			});
			// 알림을 띄울 수 없으면 탭 제목으로 알린다.
			if (!isNotified) {
				unseenAutoOpenCount.current += names.length;
				document.title = `(${unseenAutoOpenCount.current}) ${names.join(", ")} 방송 시작`;
			}
		}
		setSearchParams(
			(previous) => {
				const params = new URLSearchParams(previous);
				params.set(STREAMS_PARAM_NAME, next.join(PARAMS_DELIMITER));
				return params;
			},
			{ replace: isEntryAutoOpen.current },
		);
	}, [data, customStreams, userSetting.multiViewAutoOpen, streamsParam, setSearchParams, notify]);

	useEffect(() => {
		if (!isLoading && !isCustomLoading) isEntryAutoOpen.current = false;
	}, [isLoading, isCustomLoading]);

	useEffect(() => {
		const restoreTitle = () => {
			if (document.hidden || unseenAutoOpenCount.current === 0) return;
			unseenAutoOpenCount.current = 0;
			document.title = MULTIVIEW_TITLE;
		};
		document.addEventListener("visibilitychange", restoreTitle);
		return () => document.removeEventListener("visibilitychange", restoreTitle);
	}, []);

	// #region 확장 프로그램에서 전달받은 데이터 처리

	//? 송신: 데이터 달라고 조르는 과정
	useEffect(() => {
		let requestInterval: number;

		if (dataParam === "ext") {
			requestInterval = window.setInterval(() => {
				window.postMessage({ action: "requestInitData" }, window.location.origin);
			}, 200);
		}

		return () => {
			if (requestInterval) clearInterval(requestInterval);
		};
	}, [dataParam]);

	//? 수신: content script가 전송한 데이터 받아먹기
	useEffect(() => {
		const handleMessage = (event: MessageEvent) => {
			if (event.data && event.data.action === "updateMultiView") {
				const receivedChannels = event.data.channels as ChannelData[];
				setChannelDataFromExtension(receivedChannels);
				handleOpenExtensionSyncModal();

				if (dataParam === "ext")
					setSearchParams(
						(prevParams) => {
							const newParams = new URLSearchParams(prevParams);
							newParams.delete(EXTENSION_DATA_PARAM_NAME);
							return newParams;
						},
						{ replace: true },
					);
			}
		};

		window.addEventListener("message", handleMessage);

		return () => {
			window.removeEventListener("message", handleMessage);
		};
	}, [dataParam, setSearchParams, setChannelDataFromExtension, handleOpenExtensionSyncModal]);
	// #endregion

	useEffect(() => {
		if (streams.length === 0) {
			disableConfirmOnExit();
		} else {
			enableConfirmOnExit();
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [streams]);

	const streamContainerWidth = isInnerChatOpen ? `calc(100vw - 350px)` : "100vw";
	const browser = getBrowserInfo();
	const isFirefox = browser === "Firefox";
	const extensionUrl = isFirefox ? FIREFOX_EXTENSION_URL : CHROME_EXTENSION_URL;

	configState.controllerPos; // top bottom left right

	return (
		<>
			<ExtensionDataModal
				isOpen={isExtensionSyncModalOpen}
				onClose={() => {
					setChannelDataFromExtension([]);
					handleCloseExtensionSyncModal();
				}}
				body={
					<>
						<Text color="gray.500" fontSize="sm">
							체크된 항목으로 리스트가 동기화됩니다.
						</Text>
						<ExtensionSyncEditor
							data={data}
							customStreams={customStreams}
							setCustomStreams={setCustomStreams}
							channelDataFromExtension={channelDataFromExtension}
							setChannelDataFromExtension={setChannelDataFromExtension}
							onClose={handleCloseExtensionSyncModal}
						/>
					</>
				}
			/>
			<HStack
				position="relative"
				width="100%"
				height="100dvh"
				backgroundColor="black"
				alignItems={"center"}
				justifyContent={"center"}
			>
				<SideMenu
					isOpen={isMenuOpen}
					data={data}
					setData={setData}
					handleAddStream={handleAddStream}
					handleDeleteStream={handleDeleteStream}
					handleOpen={handleOpenMenu}
					handleClose={handleCloseMenu}
					configState={configState}
					setConfigState={setConfigState}
					isSettingOpen={isSettingOpen}
					customStreams={customStreams}
					setCustomStreams={setCustomStreams}
					handleToggleSetting={handleToggleSetting}
					handleCloseSetting={handleCloseSetting}
					handleOpenSetting={handleOpenSetting}
					refetch={refetch}
					refetchCustom={refetchCustom}
					customIntervalRef={customIntervalRef}
					isLoading={isLoading}
					isCustomLoading={isCustomLoading}
					statusCode={statusCode}
					streams={streams}
					userSetting={userSetting}
					setUserSetting={setUserSetting}
				/>
				<HStack
					alignItems={"center"}
					justifyContent={"center"}
					gap={0}
					flexDirection={configState.chatToLeft ? "row-reverse" : "row"}
				>
					<HStack
						id="streams"
						sx={{
							flexGrow: 1,
							flexWrap: "wrap",
							justifyContent: "center",
							alignItems: "center",
							alignContent: "center",
							width: streamContainerWidth,
							height: "100vh",
							boxSizing: "border-box",
							gap: "0",
						}}
					>
						{streams.length > 0 ? (
							streams.map((stream, idx) => {
								// const [scrolling, setScrolling] = useState<"yes" | "no" | "auto" | (string & {})>("no"); 미친왜 여기들어가있어
								const { type, streamId, uuid, name } = stream;
								const ref = refs.current[idx];
								const src = createStreamSrc(type, streamId);
								const handleRefresh = (isAll?: boolean) => () => {
									const refreshIframe = (iframe: HTMLIFrameElement | null) => {
										if (!iframe) return;

										try {
											if (iframe.contentWindow) {
												iframe.contentWindow.location.replace(iframe.src);
											} else {
												// eslint-disable-next-line no-self-assign
												iframe.src = iframe.src;
											}
										} catch {
											// eslint-disable-next-line no-self-assign
											iframe.src = iframe.src;
										}
									};

									if (isAll) {
										refs.current.forEach((ref) => refreshIframe(ref.current));
										return;
									}

									refreshIframe(ref.current);
								};

								if (!src) return <Fragment key={`${idx}-${streamId}`}></Fragment>;
								return (
									<Box
										position="relative"
										key={`${streamId}`}
										// onDragOver={handleRemoteDragOver}
										// onDrop={handleRemoteDrop}
									>
										<Box
											as="iframe"
											ref={ref}
											src={src}
											width={`${frameSize.width}px`}
											height={`${frameSize.height}px`}
											aspectRatio={"16 / 9"}
											allow="autoplay"
											allowFullScreen
											scrolling={"no"}
											frameBorder={"0"}
										/>
										<Stack
											// draggable
											position="absolute"
											// top={remotePos.y}
											// left={remotePos.x}
											top={configState.controllerPos.includes("top") ? "48px" : undefined}
											left={configState.controllerPos.includes("left") ? "20px" : undefined}
											bottom={configState.controllerPos.includes("bottom") ? "48px" : undefined}
											right={configState.controllerPos.includes("right") ? "60px" : undefined}
											backgroundColor={"rgb(255,255,255,0.3)"}
											borderRadius={".5rem"}
											padding="8px 12px 8px 12px"
											gap="4px"
											// outline={"1px solid white"}
											transition="all .2s"
											backdropFilter="blur(1px)"
											opacity={isMenuOpen ? 1 : 0}
											_hover={{ opacity: 1 }}
										>
											{/* <RemoteControlClicker
											dotColor="gray.300"
											alignSelf={"center"}
											// onDragStart={handleRemoteDragStart}
										/> */}
											<ButtonGroup size="sm" isAttached colorScheme="green">
												<Button onClick={handleOpenChat(streamId, name)}>채팅</Button>
												<IconButton
													onClick={handleOpenChat(streamId, name, true)}
													icon={<MdOpenInNew />}
													aria-label="open-chat-in-new-tab"
												/>
											</ButtonGroup>
											<ButtonGroup size="sm" isAttached colorScheme="blue">
												<Button onClick={handleRefresh()}>갱신</Button>
												<IconButton
													onClick={handleRefresh(true)}
													icon={<RefreshAllIconSVG color="white" width="18px" height="18px" />}
													aria-label="refresh-all-streams"
												/>
											</ButtonGroup>

											<Button size="sm" colorScheme="red" onClick={handleDeleteStream(uuid)}>
												방송 끄기
											</Button>
											<Button size="sm" colorScheme="orange" onClick={handleOpenNewWindow(uuid)}>
												새탭으로
											</Button>
										</Stack>
									</Box>
								);
							})
						) : (
							<Stack color="white" justifyContent={"center"} alignItems="center" width="100%" transition="all .3s">
								<Stack>
									<Text>
										<Box as="span" fontWeight={"bold"}>
											좌측 메뉴
										</Box>
										에서 스텔라를 선택해주세요
									</Text>
									{isExtensionInstalled ? (
										isLatestVersion ? (
											<Text>확장 프로그램이 성공적으로 실행되었습니다</Text>
										) : (
											<Text>확장 프로그램을 최신버전으로 업데이트 해주세요</Text>
										)
									) : (
										<Text>
											네이버 계정으로 인증 및 채팅을 원하시면{" "}
											<Link href={extensionUrl} isExternal color="blue.500">
												{isFirefox ? "부가 기능" : "확장 프로그램"}
											</Link>
											을 이용해보세요
										</Text>
									)}

									<Spacing size={4} />
									<Text fontSize="sm">
										<Link href={CHROME_EXTENSION_GITHUB_URL} isExternal>
											Extension Github
										</Link>
										&nbsp;|&nbsp;
										<Link href={PRIVACY_POLICY_URL} isExternal>
											개인정보처리방침
										</Link>
									</Text>
								</Stack>
							</Stack>
						)}
					</HStack>
					{isInnerChatOpen ? (
						<Box
							display="flex"
							flexDirection="column"
							width="350px"
							height="100dvh"
							flexShrink={0}
							userSelect={"none"}
							overflow="hidden"
						>
							{/* 채팅 컨트롤러 */}
							<HStack
								flexDir={"row-reverse"}
								flexShrink={0}
								backgroundColor={"#141517"}
								padding="2px 6px"
								zIndex={1}
								gap="2px"
							>
								<CloseButton
									size="sm"
									sx={{ color: "white", borderRadius: "8px", ":hover": { backgroundColor: "rgba(255,255,255,0.1)" } }}
									onClick={() => {
										setIsInnerChatOpen(false);
										const newParams = new URLSearchParams(searchParams);
										newParams.delete(CHAT_PARAM_NAME);
										setSearchParams(newParams);
									}}
								/>
								<IconButton
									boxSize={"24px"}
									minWidth="auto"
									padding="0"
									fontSize={"0.825rem"}
									variant={"ghost"}
									borderRadius={"8px"}
									icon={<MdOpenInNew />}
									aria-label="chat-open-in-new"
									onClick={handleOpenChatInNewWindow(chatStream.streamId)}
									sx={{
										color: "white",
										_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
									}}
								/>
								{data.length > 0 ? (
									<Menu>
										<MenuButton
											as={IconButton}
											aria-label="chat-list-menu"
											icon={<IoList />}
											variant={"ghost"}
											boxSize={"24px"}
											minWidth="auto"
											padding="0"
											fontSize={"0.825rem"}
											borderRadius={"8px"}
											sx={{
												color: "white",
												_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
												_active: { backgroundColor: "rgba(255,255,255,0.5)" },
											}}
										/>
										<MenuList
											sx={{
												minWidth: "120px",
												padding: "4px 0",
												fontSize: "sm",
												color: "white",
												backgroundColor: "rgba(35,35,35,0.9)",
												borderColor: "rgba(0,0,0,0.9)",
											}}
										>
											{data
												.filter(
													(s) =>
														s.chzzkId &&
														s.chzzkId !== chatStream.streamId &&
														(s.graduation == null || new Date(s.graduation) >= new Date()),
												)
												.sort(sortByChannelName)
												.map((s) => (
													<MenuItem
														key={s.chzzkId}
														sx={{
															color: s.openLive ? `${lightenColor(s.colorCode || "", 60)}` : "rgba(70,70,70)",
															backgroundColor: "rgba(35,35,35,0.5)",
															_hover: { backgroundColor: "rgba(0,0,0,0.5)" },
														}}
														onClick={handleChangeChatStream(s.chzzkId || "", s.channelName || "")}
													>
														{s.channelName}
													</MenuItem>
												))}
										</MenuList>
									</Menu>
								) : null}
								<IconButton
									boxSize={"24px"}
									minWidth="auto"
									padding="0"
									fontSize={"0.825rem"}
									variant={"ghost"}
									borderRadius={"8px"}
									icon={<MdRefresh />}
									aria-label="chat-refresh"
									onClick={handleChatRefresh}
									sx={{
										color: "white",
										_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
									}}
								/>
								<Text ml={2} flex={1} minWidth={0} color={COLOR_CHZZK} fontSize="sm" fontWeight="bold" isTruncated>
									{chatStream.name}
								</Text>
							</HStack>
							{/* 채팅 IFRAME 시작 */}
							{/* 채널 변경 시 iframe을 재생성해 별도 이동 기록이 쌓이지 않도록 한다. */}
							<Box
								as="iframe"
								key={chatStream.streamId}
								ref={chatRef}
								src={`${naver.chzzk.liveChatUrl(chatStream.streamId)}`}
								width="100%"
								flex={1}
								minHeight={0}
								scrolling="no"
								frameBorder={"0"}
							/>
						</Box>
					) : null}
				</HStack>
			</HStack>
		</>
	);
}

function SideMenu({
	isOpen,
	data,
	handleAddStream,
	handleDeleteStream,
	handleOpen,
	handleClose,
	configState,
	setConfigState,
	isSettingOpen,
	customStreams,
	setCustomStreams,
	handleToggleSetting,
	handleCloseSetting,
	refetch,
	refetchCustom,
	customIntervalRef,
	isLoading,
	isCustomLoading,
	statusCode,
	streams,
	userSetting,
	setUserSetting,
}: SideMenuProps) {
	const { requestPermission } = useNotification();
	const WIDTH = 320;
	const OPENER_WIDTH = 32;
	const listRef = useRef<HTMLDivElement>(null);
	const searchInputRef = useRef<HTMLInputElement>(null);
	const failedLists = [
		statusCode.main !== 200 ? "스텔라 방송" : "",
		customStreams.length > 0 && statusCode.custom !== 200 ? "사용자 설정 방송" : "",
	].filter(Boolean);
	const hasRequestError = failedLists.length > 0;
	const isRefreshing = isLoading || isCustomLoading;

	const [currentMode, setCurrentMode] = useState(0);
	const [searchInputValue, setSearchInputValue] = useState<string>("");
	const [selectedStreamer, setSelectedStreamer] = useState<Streamer>({
		name: "",
		imageUrl: "",
		streamId: "",
		platform: "",
	});
	const [searchResult, setSearchResult] = useState<SearchData[]>([]);
	const [searchState, setSearchState] = useState<SearchState>({ status: "idle" });
	const searchRequestIdRef = useRef(0);
	const [isCardCompact, setIsCardCompact] = useState<boolean>(false);
	const { isOpen: isOrderOpen, onOpen: handleOpenOrder, onClose: handleCloseOrder } = useDisclosure();
	const streamOrder = userSetting.multiViewStreamOrder || [];
	const keepOfflinePinned = userSetting.multiViewKeepOfflinePinned ?? true;
	const compactOffline = userSetting.multiViewCompactOffline ?? false;

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const configDict: ConfigDict<any>[] = [
		{
			name: "chatToLeft",
			label: "채팅창 위치 좌측으로",
			type: "switch",
		},
		{
			name: "listOpenerWidth",
			label: "방송 리스트 버튼 너비",
			type: "slider",
			suffix: "px",
			defaultValue: 32,
			min: 24,
			max: 120,
		},
		{
			name: "controllerPos",
			label: "컨트롤러 위치",
			type: "radio",
			defaultValue: "right-bottom",
			radioList: [
				{ name: "우측 하단", value: "right-bottom" },
				{ name: "좌측 하단", value: "left-bottom" },
				{ name: "우측 상단", value: "right-top" },
				{ name: "좌측 상단", value: "left-top" },
			],
		},
	];

	const onSearch = () => {
		const keyword = searchInputValue.trim();
		if (!keyword) return;
		// 앞선 검색 응답이 늦게 도착해도 마지막 검색 결과만 반영한다
		const requestId = ++searchRequestIdRef.current;
		setSearchState({ status: "loading" });
		fetchServer<SearchData[]>("v1", "/search-streamer", { body: { keyword }, method: "POST" }).then((res) => {
			if (requestId !== searchRequestIdRef.current) return;
			// 204는 검색 결과 없음
			if (res.status === 200 || res.status === 204) {
				setSearchResult(Array.isArray(res.data) ? res.data : []);
				setSearchState({ status: "idle" });
				return;
			}
			setSearchResult([]);
			setSearchState({
				status: "error",
				message:
					res.status === 408
						? "검색 응답이 늦어 중단했어요. 잠시 후 다시 시도해 주세요."
						: "검색하지 못했어요. 잠시 후 다시 시도해 주세요.",
			});
		});
	};

	const normalizedSearchQuery = normalizeKeyword(searchInputValue);
	const filteredData = useMemo(
		() => filterMultiViewStreams(customStreams, normalizedSearchQuery),
		[customStreams, normalizedSearchQuery],
	);

	const handleOpenRedefine = () => {
		listRef.current?.scrollTo({ top: 0 });
		handleOpen();
	};

	const handleRefresh = () => {
		refetch(true);
		refetchCustom(true);
	};

	const handleResize = () => {
		setIsCardCompact((prev) => {
			setUserSetting((prevUS) => ({ ...prevUS, isCardCompact: !prev }));
			return !prev;
		});
	};

	const handleConfig = (name: keyof ConfigState, type: ConfigType) => (e: React.ChangeEvent<HTMLInputElement>) => {
		let value: string | boolean;
		if (type === "switch") {
			value = e.target.checked;
		} else if (type === "number") {
			value = e.target.value;
		}
		setConfigState((prev) => ({ ...prev, [name]: value }));
		setUserSetting((prev) => ({ ...prev, [name]: value }));
	};

	const handleCloseMenu = () => {
		handleClose();
		handleCloseOrder();
		setCurrentMode(0);
		setSearchInputValue("");

		setSelectedStreamer({ name: "", imageUrl: "", streamId: "", platform: "" });
		setSearchResult([]);
		searchRequestIdRef.current++;
		setSearchState({ status: "idle" });
	};

	const handleOpenHome = () => {
		window.open("/home", "_blank");
	};

	const handleCurrentMode = (mode: number) => () => {
		setCurrentMode(mode);
	};

	const handleClickSearchResult = (streamer: Streamer) => () => {
		setSelectedStreamer(streamer);
	};

	const handleAddCustomStream = () => {
		const { name, imageUrl, streamId, liveCategoryValue, liveTitle, liveImageUrl, openLive, openDate } =
			selectedStreamer;
		const uuid = v4();
		handleAddStream(streamId, "chzzk", uuid, name || "알 수 없음")();
		setCustomStreams((prev) => {
			return [
				...prev,
				{
					name,
					channelName: name,
					channelImageUrl: imageUrl,
					chzzkId: streamId,
					uuid,
					liveTitle,
					liveImageUrl,
					liveCategoryValue,
					openLive,
					openDate,
					isCustom: true,
					party: null,
				},
			].sort((a, b) => Number(!!b.openLive) - Number(!!a.openLive));
		});
		setSearchInputValue("");

		clearInterval(customIntervalRef.current);
		customIntervalRef.current = setInterval(() => {
			refetchCustom(true);
		}, 30000);
	};

	const handleDeleteCustomStream = (uuid: string) => (e: React.MouseEvent<HTMLButtonElement>) => {
		e.stopPropagation();
		setCustomStreams((prev) => prev.filter((s) => s.uuid !== uuid));

		clearInterval(customIntervalRef.current);
		customIntervalRef.current = setInterval(() => {
			refetchCustom(true);
		}, 30000);
	};

	// 커스텀 스트림의 로컬스토리지 동기화
	useEffect(() => {
		if (!customStreams || !Array.isArray(customStreams)) return;

		setUserSetting((prev) => ({
			...prev,
			customStreams: customStreams
				.map((s) =>
					s.chzzkId
						? {
								streamId: s.chzzkId,
								name: s.name,
								platform: "chzzk",
								isBookmarked: s.isBookmarked,
							}
						: null,
				)
				.filter((a) => a !== null) as CustomStreamsForUS[],
		}));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [customStreams]);

	useEffect(() => {
		if (userSetting.isCardCompact) {
			const { isCardCompact } = userSetting;
			setIsCardCompact(isCardCompact);
		}
		if (userSetting.chatToLeft) {
			const { chatToLeft } = userSetting;
			setConfigState((prev) => ({ ...prev, chatToLeft }));
		}
		if (userSetting.listOpenerWidth) {
			const { listOpenerWidth } = userSetting;
			setConfigState((prev) => ({ ...prev, listOpenerWidth }));
		}
		if (userSetting.controllerPos) {
			const { controllerPos } = userSetting;
			setConfigState((prev) => ({ ...prev, controllerPos }));
		}
		if (userSetting.customStreams) {
			const { customStreams } = userSetting;
			const next: MultiViewData[] = customStreams.map((s) => ({
				name: s.name,
				channelName: s.name,
				chzzkId: s.streamId,
				uuid: v4(),
				isCustom: true,
				isBookmarked: !!s.isBookmarked,
				party: null,
			}));
			setCustomStreams(next);

			refetchCustom(true, next);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const getCurrentStreams = (currentMode: number, includeAll = false): FilteredData[] => {
		switch (currentMode) {
			case 0:
				return data.filter((s) => s.graduation == null || new Date(s.graduation) >= new Date());
			case 1:
				return includeAll ? customStreams : filteredData;
			default:
				return [];
		}
	};

	useHotkeys("1", () => {
		setCurrentMode(0);
	});
	useHotkeys("2", () => {
		setCurrentMode(1);
	});
	useHotkeys("r", () => {
		handleRefresh();
	});
	useHotkeys("h", () => {
		handleOpenHome();
	});
	useHotkeys("c", () => {
		handleToggleSetting();
	});
	useHotkeys("s", () => {
		handleOpenOrder();
	});
	useHotkeys("v", () => {
		handleResize();
	});
	useHotkeys("Escape", () => {
		if (isOrderOpen) handleCloseOrder();
		else handleCloseMenu();
	});

	// useWebSocket();

	const currentStreams = getCurrentStreams(currentMode);

	const { streamsBookmarked, streamsOrdinary } = currentStreams.reduce<{
		streamsBookmarked: FilteredData[];
		streamsOrdinary: FilteredData[];
	}>(
		(acc, cur) => {
			if (cur.isBookmarked) {
				acc.streamsBookmarked.push(cur);
			} else {
				acc.streamsOrdinary.push(cur);
			}
			return acc;
		},
		{ streamsBookmarked: [], streamsOrdinary: [] },
	);

	const renderStreams = (streamsList: FilteredData[], streamType: number) =>
		streamsList.length > 0
			? streamsList.map((item, idx) => {
					const chzzkId = item.chzzkId;
					const uuid = item.uuid;
					const isBookmarked = !!item.isBookmarked;
					const handleBookmark = (uuid: string) => () => {
						// streamType - 1: ordinary, 2: bookmarked
						// streamType을 따로 지정할 필요가 없음. currentMode 상태를 사용할 것
					};
					const itemIdx = streams.findIndex((a) => a.uuid === uuid);
					if (!chzzkId) return <Fragment key={`${idx}`}></Fragment>;
					return (
						<MenuCard
							key={`${chzzkId}`}
							item={item}
							itemIdx={itemIdx}
							handleAddStream={handleAddStream}
							handleDeleteStream={handleDeleteStream}
							handleDeleteCustomStream={handleDeleteCustomStream}
							handleBookmark={handleBookmark}
							isCompact={isCardCompact}
							isOfflineCompact={compactOffline && !item.openLive}
							isBookmarked={isBookmarked}
							isAutoOpen={userSetting.multiViewAutoOpen?.includes(chzzkId) ?? false}
							handleAutoOpen={() => {
								if (!userSetting.multiViewAutoOpen?.includes(chzzkId)) requestPermission(true);
								setUserSetting((previous) => {
									const enabled = previous.multiViewAutoOpen ?? [];
									return {
										...previous,
										multiViewAutoOpen: enabled.includes(chzzkId)
											? enabled.filter((id) => id !== chzzkId)
											: [...enabled, chzzkId],
									};
								});
							}}
							searchInputValue={searchInputValue}
						/>
					);
				})
			: null;

	return (
		<>
			{isOrderOpen && (
				<StreamOrderModal
					isOpen={isOrderOpen}
					onClose={handleCloseOrder}
					initialMode={currentMode}
					streamsByMode={[getCurrentStreams(0, true), getCurrentStreams(1, true)]}
					order={streamOrder}
					keepOfflinePinned={keepOfflinePinned}
					compactOffline={compactOffline}
					setUserSetting={setUserSetting}
				/>
			)}
			<UserSettingModal
				isOpen={isSettingOpen}
				onClose={handleCloseSetting}
				body={
					<Stack spacing={3}>
						<Text fontSize="sm" fontWeight="bold">
							화면 설정
						</Text>
						<Stack spacing={3} p={3} bg="whiteAlpha.50" borderRadius="md" sx={{ label: { fontSize: "sm" } }}>
							{configDict.map((config) => {
								return createConfigComponent(config, configState, setConfigState, handleConfig, setUserSetting);
							})}
						</Stack>
						<Text fontSize="sm" fontWeight="bold">
							오프라인 방송 표시
						</Text>
						<OfflineDisplaySettings
							keepOfflinePinned={keepOfflinePinned}
							compactOffline={compactOffline}
							setUserSetting={setUserSetting}
						/>
					</Stack>
				}
			/>
			<Stack
				sx={{
					position: "absolute",
					top: 0,
					left: 0,
					alignItems: "center",
					justifyContent: "center",
					width: `${userSetting.listOpenerWidth || OPENER_WIDTH}px`,
					height: "100%",
					color: "white",
					transition: "all .25s",
					opacity: 0,
					cursor: "pointer",
					zIndex: 10,
					":hover": { backgroundColor: "rgba(127,127,127,.5)", opacity: 1 },
				}}
				onClick={handleOpenRedefine}
			>
				<MdKeyboardDoubleArrowRight />
			</Stack>
			<Stack
				sx={{
					position: "absolute",
					top: 0,
					left: 0,
					width: `${WIDTH}px`,
					height: "100%",
					color: "white",
					backgroundColor: "rgb(7,7,7)",
					transform: isOpen ? `translateX(0px)` : `translateX(-${WIDTH + 1}px)`,
					transition: "all .3s",
					gap: "0",
					zIndex: 11,
				}}
			>
				<HStack
					position="sticky"
					top={0}
					left={0}
					backgroundColor={"rgba(7,7,7,0.9)"}
					zIndex={1}
					padding="4px 12px"
					gap="2px"
				>
					<Stack flexGrow={1}>
						{isLoading ? (
							<LoadingCircle sx={{ boxSize: "24px", marginLeft: "12px" }} />
						) : (
							<Text fontSize="0.875rem" fontWeight={"bold"} userSelect={"none"}>
								멀티뷰
							</Text>
						)}
					</Stack>
					<HStack gap="2px" border="1px solid gray" padding="1px 2px" borderRadius={"4px"}>
						<Tooltip label="스텔라 방송(1)">
							<IconButton
								boxSize={"24px"}
								minWidth="auto"
								padding="0"
								fontSize={"0.825rem"}
								variant={"ghost"}
								icon={<MdStar color={"#8d97ef"} />}
								aria-label="home"
								onClick={handleCurrentMode(0)}
								isActive={currentMode === 0}
								sx={{
									color: "white",
									_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
									_active: { backgroundColor: "rgba(255,255,255,0.5)" },
								}}
							/>
						</Tooltip>
						<Tooltip label={"사용자 설정 방송(2)"}>
							<IconButton
								boxSize={"24px"}
								minWidth="auto"
								padding="0"
								fontSize={"0.825rem"}
								variant={"ghost"}
								icon={<IoPeople />}
								aria-label="home"
								onClick={handleCurrentMode(1)}
								isActive={currentMode === 1}
								sx={{
									color: "white",
									_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
									_active: { backgroundColor: "rgba(255,255,255,0.5)" },
								}}
							/>
						</Tooltip>
					</HStack>
					<Spacing size={1} direction="horizontal" />
					<Tooltip label="스텔카운트 홈(H)">
						<IconButton
							boxSize={"24px"}
							minWidth="auto"
							padding="0"
							fontSize={"0.825rem"}
							variant={"ghost"}
							icon={<IoHome />}
							aria-label="home"
							onClick={handleOpenHome}
							sx={{
								color: "white",
								_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
							}}
						/>
					</Tooltip>
					<Tooltip label="멀티뷰 설정(C)">
						<IconButton
							boxSize={"24px"}
							minWidth="auto"
							padding="0"
							fontSize={"0.825rem"}
							variant={"ghost"}
							icon={<IoSettings />}
							aria-label="setting"
							onClick={handleToggleSetting}
							isActive={isSettingOpen}
							sx={{
								color: "white",
								_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
								_active: { backgroundColor: "rgba(255,255,255,0.5)" },
							}}
						/>
					</Tooltip>
					<Tooltip label="방송 정렬(S)">
						<IconButton
							boxSize="24px"
							minWidth="auto"
							padding="0"
							fontSize="0.825rem"
							variant="ghost"
							icon={<MdSwapVert />}
							aria-label="방송 정렬"
							onClick={handleOpenOrder}
							isActive={isOrderOpen}
							sx={{
								color: "white",
								_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
								_active: { backgroundColor: "rgba(255,255,255,0.5)" },
							}}
						/>
					</Tooltip>
					<Tooltip label={"새로고침(R)"}>
						<IconButton
							boxSize={"24px"}
							minWidth="auto"
							padding="0"
							fontSize={"0.825rem"}
							variant={"ghost"}
							icon={<IoReload />}
							aria-label="reload"
							aria-describedby={hasRequestError ? "multiview-request-error" : undefined}
							aria-busy={isRefreshing}
							isDisabled={isRefreshing}
							onClick={handleRefresh}
							sx={{
								color: hasRequestError ? "orange.200" : "white",
								":hover": { backgroundColor: "rgba(255,255,255,0.1)" },
							}}
						/>
					</Tooltip>
					<Tooltip label={isCardCompact ? "카드 크게(V)" : "카드 작게(V)"}>
						<IconButton
							boxSize={"24px"}
							minWidth="auto"
							padding="0"
							fontSize={"0.825rem"}
							variant={"ghost"}
							icon={<TbResize />}
							aria-label="resize"
							onClick={handleResize}
							isActive={isCardCompact}
							sx={{
								color: "white",
								_hover: { backgroundColor: "rgba(255,255,255,0.1)" },
								_active: { backgroundColor: "rgba(255,255,255,0.5)" },
							}}
						/>
					</Tooltip>
					<Tooltip label="목록 닫기(ESC)">
						<CloseButton
							size="sm"
							sx={{ ":hover": { backgroundColor: "rgba(255,255,255,0.1)" } }}
							onClick={handleCloseMenu}
						/>
					</Tooltip>
				</HStack>
				{hasRequestError && (
					<Box
						id="multiview-request-error"
						role={isRefreshing ? "status" : "alert"}
						bg="orange.900"
						color="orange.100"
						px={3}
						py={1}
						fontSize="xs"
					>
						<Text>
							{isRefreshing
								? "방송 정보를 다시 불러오고 있어요."
								: `${failedLists.join(" · ")} 정보를 불러오지 못했어요.`}
						</Text>
						{!isRefreshing && <Text mt={1}>잠시 후 위 새로고침 버튼(R)으로 다시 시도해 주세요.</Text>}
					</Box>
				)}
				<Stack ref={listRef} gap="8px" padding="8px 12px 24px 12px" overflowY="auto" flex={1}>
					{currentMode === 1 ? (
						<Stack
							width="100%"
							height="fit-content"
							border="1px solid white"
							borderRadius={".25rem"}
							p="4px 8px 8px 8px"
							gap="2px"
						>
							<InputGroup gap="4px">
								<Input
									ref={searchInputRef}
									size="sm"
									value={searchInputValue}
									onChange={(e) => setSearchInputValue(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter") onSearch();
										if (e.key === "Escape") searchInputRef.current?.blur();
									}}
								/>
								{searchInputValue.length > 0 ? (
									<Stack
										sx={{
											position: "absolute",
											right: "39px",
											bottom: "3px",
											boxSize: "26px",
											borderRadius: "2px",
											alignItems: "center",
											justifyContent: "center",
											cursor: "pointer",
											zIndex: 1,
										}}
										onClick={() => {
											setSearchInputValue("");
										}}
									>
										<IconButton
											variant={"ghost"}
											icon={<MdClear />}
											colorScheme="white"
											sx={{
												boxSize: "16px",
												minW: 0,
												borderRadius: "full",
												backgroundColor: "gray.700",
											}}
											aria-label="delete-input"
										/>
									</Stack>
								) : null}

								<IconButton
									icon={<MdSearch />}
									aria-label="search-chzzk-stream"
									colorScheme="green"
									size="sm"
									onClick={() => {
										onSearch();
									}}
									isDisabled={searchInputValue.trim().length === 0}
									isLoading={searchState.status === "loading"}
								/>
							</InputGroup>
							<Spacing size={2} />
							<Stack
								border="1px solid gray"
								borderRadius={".5rem"}
								minHeight="24px"
								maxHeight="120px"
								p="4px 0"
								gap={0}
								overflow={"auto"}
							>
								{searchState.status === "error" ? (
									<Text role="alert" fontSize="sm" textAlign="center" color="orange.200" px={2} wordBreak="keep-all">
										{searchState.message}
									</Text>
								) : searchState.status === "loading" ? (
									<Text role="status" fontSize="sm" textAlign="center" color="gray.400" userSelect={"none"}>
										검색 중...
									</Text>
								) : (
									createComponentMap(
										// 검색 결과 창
										searchResult,
										(data, idx) => {
											const { channel, live } = data;
											const { channelId, channelImageUrl, channelName, channelDescription, openLive } = channel;
											return (
												<Tooltip label={channelDescription || ""} placement="right-start">
													<HStack
														padding="2px 8px"
														_hover={{ backgroundColor: "gray.700" }}
														cursor={"pointer"}
														onClick={handleClickSearchResult({
															name: channelName,
															imageUrl: channelImageUrl,
															streamId: channelId,
															platform: "chzzk",
															openLive,
															openDate: live ? live.openDate : "",
															liveTitle: live ? live.liveTitle : "",
															liveCategoryValue: live ? live.liveCategoryValue : "",
															liveImageUrl: live ? live.liveImageUrl : "",
														})}
													>
														<Avatar boxSize="24px" src={`${channelImageUrl}?type=f40_40_na`}>
															<AvatarBadge
																bg={openLive ? "green.500" : "red.500"}
																border="1px"
																boxSize="8px"
																right="1px"
																bottom="1px"
															/>
														</Avatar>
														<Text
															key={`${channelId}-${idx}`}
															fontSize="sm"
															textOverflow={"ellipsis"}
															overflow="hidden"
															whiteSpace={"nowrap"}
														>
															{channelName}
														</Text>
													</HStack>
												</Tooltip>
											);
										},

										<Text fontSize={"sm"} textAlign={"center"} color="gray.400" userSelect={"none"}>
											검색결과없음
										</Text>,
									)
								)}
							</Stack>
							{/* <Spacing size={2} />
							<Stack>
								<Text size="xs" color="gray.600">
									0명
								</Text>
							</Stack> */}
							<Spacing size={2} />
							<HStack justifyContent={"space-between"} gap="4px">
								<HStack paddingLeft="4px" gap={"4px"}>
									{selectedStreamer.platform === "chzzk" ? <Image boxSize="18px" src="/images/i_chzzk_1.png" /> : null}
									<Avatar boxSize="24px" src={`${selectedStreamer.imageUrl}?type=f40_40_na`} />
									<Box />
									<Text
										maxWidth="172px"
										fontSize="sm"
										color={selectedStreamer.name ? undefined : "gray"}
										textOverflow={"ellipsis"}
										overflow="hidden"
										whiteSpace={"nowrap"}
									>
										{selectedStreamer.name || "미선택"}
									</Text>
								</HStack>
								<Button
									minWidth="40px"
									colorScheme="blue"
									size="xs"
									isDisabled={
										!selectedStreamer.streamId ||
										customStreams.findIndex((s) => s.chzzkId === selectedStreamer.streamId) !== -1 ||
										data.findIndex((s) => s.chzzkId === selectedStreamer.streamId) !== -1
									}
									onClick={handleAddCustomStream}
								>
									추가
								</Button>
							</HStack>
						</Stack>
					) : null}
					{currentMode === 1 && normalizedSearchQuery && currentStreams.length === 0 ? (
						<Text fontSize="sm" textAlign="center" color="gray.400" mt={4}>
							검색어와 일치하는 등록된 방송이 없습니다.
						</Text>
					) : null}
					{renderStreams(
						sortStreamsByPriority([...streamsBookmarked, ...streamsOrdinary], streamOrder, keepOfflinePinned),
						currentMode,
					)}
				</Stack>
			</Stack>
		</>
	);
}

function filterMultiViewStreams(
	streams: MultiViewData[],
	normalizedSearchQuery: string,
	isOnlyName?: boolean,
): FilteredData[] {
	if (!normalizedSearchQuery) return streams;
	const fuse = isOnlyName
		? new Fuse(
				streams.map((stream) => {
					const normalizedName = normalizeKeyword(stream.channelName || "");
					return {
						...stream,
						searchName: normalizedName,
						searchNameCho: getChosung(normalizedName),
						searchNameEng: inko.ko2en(normalizedName),
					};
				}),
				{
					keys: ["searchName", "searchNameCho", "searchNameEng"],
					threshold: 0.4,
					ignoreLocation: true,
				},
			)
		: new Fuse(
				streams.map((stream) => {
					const normalizedTitle = normalizeKeyword(stream.liveTitle || "");
					const normalizedName = normalizeKeyword(stream.channelName || "");
					const normalizedCategory = normalizeKeyword(stream.liveCategoryValue || "");
					if (!stream.openLive) {
						return {
							...stream,
							searchName: normalizedName,
							searchNameCho: getChosung(normalizedName),
							searchNameEng: inko.ko2en(normalizedName),
						};
					}
					return {
						...stream,
						searchTitle: normalizedTitle,
						searchName: normalizedName,
						searchCategory: normalizedCategory,
						searchTitleCho: getChosung(normalizedTitle),
						searchNameCho: getChosung(normalizedName),
						searchCategoryCho: getChosung(normalizedCategory),
						searchTitleEng: inko.ko2en(normalizedTitle),
						searchNameEng: inko.ko2en(normalizedName),
						searchCategoryEng: inko.ko2en(normalizedCategory),
					};
				}),
				{
					keys: [
						"searchTitle",
						{ name: "searchName", weight: 2.0 },
						"searchCategory",
						"searchTitleCho",
						{ name: "searchNameCho", weight: 2.0 },
						"searchCategoryCho",
						"searchTitleEng",
						{ name: "searchNameEng", weight: 2.0 },
						"searchCategoryEng",
					],
					threshold: 0.4,
					ignoreLocation: true,
				},
			);
	return fuse.search(normalizedSearchQuery).map((result) => result.item);
}

function sortStreamsByPriority<T extends MultiViewData>(streams: T[], order: string[], keepOfflinePinned = true): T[] {
	const ranks = new Map(order.map((id, index) => [id, index]));
	return [...streams].sort((a, b) => {
		const liveOrder = keepOfflinePinned ? 0 : Number(!!b.openLive) - Number(!!a.openLive);
		return liveOrder || (ranks.get(a.chzzkId) ?? order.length) - (ranks.get(b.chzzkId) ?? order.length);
	});
}

function StreamOrderModal({
	isOpen,
	onClose,
	initialMode,
	streamsByMode,
	order,
	keepOfflinePinned,
	compactOffline,
	setUserSetting,
}: OfflineDisplaySettingsProps & {
	isOpen: boolean;
	onClose: () => void;
	initialMode: number;
	streamsByMode: [MultiViewData[], MultiViewData[]];
	order: string[];
}) {
	const [mode, setMode] = useState(initialMode);
	const [searchQuery, setSearchQuery] = useState("");
	const normalizedSearchQuery = normalizeKeyword(searchQuery);
	const streams = streamsByMode[mode];
	const matchingIds = useMemo(
		() => new Set(filterMultiViewStreams(streams, normalizedSearchQuery, true).map((stream) => stream.chzzkId)),
		[streams, normalizedSearchQuery],
	);
	const availableStreams = streams.filter((stream) => stream.chzzkId);
	const streamIds = new Set(availableStreams.map((stream) => stream.chzzkId));
	const orderedStreams = sortStreamsByPriority(availableStreams, order);
	const pinnedCount = availableStreams.filter((stream) => order.includes(stream.chzzkId)).length;
	const filteredStreams = orderedStreams.filter((stream) => matchingIds.has(stream.chzzkId));
	const filteredPinnedCount = filteredStreams.filter((stream) => order.includes(stream.chzzkId)).length;
	const updateOrder = (update: (previous: string[]) => string[]) => {
		setUserSetting((previous) => ({
			...previous,
			multiViewStreamOrder: update(previous.multiViewStreamOrder || []),
		}));
	};
	const moveStream = (id: string, direction: -1 | 1) => {
		updateOrder((previous) => {
			const visibleOrder = previous.filter((streamId) => streamIds.has(streamId));
			const targetId = visibleOrder[visibleOrder.indexOf(id) + direction];
			if (!targetId) return previous;
			const next = [...previous];
			const from = next.indexOf(id);
			const to = next.indexOf(targetId);
			if (from < 0 || to < 0) return previous;
			[next[from], next[to]] = [next[to], next[from]];
			return next;
		});
	};

	return (
		<DarkMode>
			<CustomModal
				isOpen={isOpen}
				onClose={onClose}
				customProps={{
					...multiViewModalProps,
					ModalContent: { ...multiViewModalProps.ModalContent, height: "min(720px, calc(100dvh - 32px))" },
					ModalBody: { display: "flex", flexDirection: "column", minH: 0, overflow: "hidden" },
				}}
				properties={{
					title: mode === 0 ? "스텔라 방송 정렬" : "사용자 설정 방송 정렬",
					body: (
						<Stack spacing={3} flex={1} minH={0}>
							<Box flexShrink={0}>
								<OfflineDisplaySettings
									keepOfflinePinned={keepOfflinePinned}
									compactOffline={compactOffline}
									setUserSetting={setUserSetting}
								/>
							</Box>
							<Stack flexShrink={0}>
								<ButtonGroup size="sm" isAttached width="100%" aria-label="정렬할 방송 목록">
									{["스텔라 방송", "사용자 설정 방송"].map((label, index) => (
										<Button
											key={label}
											flex={1}
											colorScheme={mode === index ? "blue" : "gray"}
											aria-pressed={mode === index}
											onClick={() => {
												if (mode === index) return;
												setMode(index);
												setSearchQuery("");
											}}
										>
											{label}
										</Button>
									))}
								</ButtonGroup>
								<HStack>
									<Input
										size="sm"
										aria-label="정렬할 방송 검색"
										placeholder="스트리머 검색"
										value={searchQuery}
										onChange={(event) => setSearchQuery(event.target.value)}
										onKeyDown={(event) => {
											event.stopPropagation();
											event.key === "Escape" && setSearchQuery("");
										}}
									/>
									{searchQuery && (
										<IconButton
											size="sm"
											aria-label="정렬 검색어 지우기"
											icon={<MdClear />}
											onClick={() => setSearchQuery("")}
										/>
									)}
								</HStack>
							</Stack>

							<Stack
								key={`${mode}:${normalizedSearchQuery}`}
								spacing={3}
								flex={1}
								minH={0}
								overflowY="auto"
								overscrollBehavior="contain"
								pr={2}
								role="region"
								aria-label="정렬할 스트리머 목록"
								tabIndex={0}
								sx={{ scrollbarGutter: "stable", "> *": { flexShrink: 0 } }}
							>
								{filteredStreams.length === 0 && (
									<Text color="gray.400">
										{normalizedSearchQuery ? "검색어와 일치하는 등록된 방송이 없습니다." : "정렬할 방송이 없습니다."}
									</Text>
								)}
								{filteredStreams.map((stream, index) => {
									const id = stream.chzzkId;
									const name = stream.channelName || stream.name;
									const isPinned = order.includes(id);
									const position = orderedStreams.findIndex((item) => item.chzzkId === id);
									return (
										<Fragment key={id}>
											{index === 0 && isPinned && (
												<Text fontSize="sm" fontWeight="bold">
													상단 표시
												</Text>
											)}
											{index === filteredPinnedCount && (
												<Text fontSize="sm" fontWeight="bold">
													기본 정렬
												</Text>
											)}
											<HStack spacing={2}>
												{isPinned && (
													<Text minW="20px" fontSize="sm" color="blue.200">
														{position + 1}
													</Text>
												)}
												<Avatar size="xs" name={name} src={`${stream.channelImageUrl}?type=f40_40_na` || undefined} />
												<Text flex={1} minW={0} fontSize="sm" isTruncated title={name}>
													{name}
												</Text>
												{isPinned ? (
													<HStack spacing={1}>
														<IconButton
															size="xs"
															aria-label={`${name} 위로`}
															icon={<MdArrowUpward />}
															isDisabled={position === 0}
															onClick={() => moveStream(id, -1)}
														/>
														<IconButton
															size="xs"
															aria-label={`${name} 아래로`}
															icon={<MdArrowDownward />}
															isDisabled={position === pinnedCount - 1}
															onClick={() => moveStream(id, 1)}
														/>
														<Button
															size="xs"
															aria-label={`${name} 순서 해제`}
															onClick={() => updateOrder((previous) => previous.filter((value) => value !== id))}
														>
															해제
														</Button>
													</HStack>
												) : (
													<Button
														size="xs"
														colorScheme="blue"
														aria-label={`${name} 상단에 추가`}
														onClick={() =>
															updateOrder((previous) => (previous.includes(id) ? previous : [...previous, id]))
														}
													>
														상단에 추가
													</Button>
												)}
											</HStack>
										</Fragment>
									);
								})}
							</Stack>
						</Stack>
					),
					footer: (
						<HStack justifyContent="space-between" width="100%">
							<Button
								size="sm"
								isDisabled={pinnedCount === 0}
								onClick={() => updateOrder((previous) => previous.filter((id) => !streamIds.has(id)))}
							>
								이 탭 순서 초기화
							</Button>
							<Button size="sm" colorScheme="blue" onClick={onClose}>
								완료
							</Button>
						</HStack>
					),
				}}
			/>
		</DarkMode>
	);
}

function MenuCard({
	item,
	itemIdx,
	handleAddStream,
	handleDeleteStream,
	handleDeleteCustomStream,
	handleBookmark,
	isCompact,
	isOfflineCompact,
	isBookmarked,
	isAutoOpen,
	handleAutoOpen,
	searchInputValue,
}: MenuCardProps) {
	const {
		chzzkId,
		uuid,
		colorCode,
		channelName,
		channelImageUrl,
		liveCategoryValue,
		liveTitle,
		liveImageUrl,
		openLive,
		openDate,
		closeDate,
		adult,
		isCustom,
	} = item;

	const isSelected = itemIdx !== -1;
	const compactLayout = isCompact || isOfflineCompact;

	return (
		<Card
			role="group"
			sx={{
				borderRadius: ".25rem",
				background: `linear-gradient(115deg, ${colorCode ? `#${colorCode}77` : "#aaaaaa77"}, rgba(18,18,18,.5) 45.71%)`,
				cursor: "pointer",
				transition: "all .3s",
				userSelect: "none",
				outline: isSelected ? "1px solid white" : undefined,
				":hover": {
					background: `linear-gradient(115deg, ${colorCode ? `#${colorCode}` : "#aaaaaa"}, rgba(18,18,18,1) 45.71%)`,
				},
			}}
			onClick={
				isSelected ? handleDeleteStream(uuid) : handleAddStream(chzzkId, "chzzk", uuid, channelName || "알 수 없음")
			}
		>
			<CardBody display={"flex"} padding="12px" color="white" fontSize="1rem" flexDir={"column"} gap="8px">
				{isBookmarked ? <MenuCardBookmark isBookmarked={isBookmarked} onClick={handleBookmark(uuid)} /> : null}
				{isSelected ? <MenuCardNumber number={itemIdx + 1} /> : null}
				{isCustom ? (
					<MenuCardCloseButton onClick={handleDeleteCustomStream(uuid)} aria-label="custom-stream-delete-button" />
				) : null}
				<HStack pr={isOfflineCompact && (isCustom || isSelected) ? "16px" : undefined}>
					{compactLayout ? null : <MenuCardImage liveImageUrl={liveImageUrl} openLive={openLive} adult={adult} />}

					<Stack
						flex="1 0 50%"
						minW={0}
						height="100%"
						direction={compactLayout ? "row" : "column"}
						justifyContent={compactLayout ? "space-between" : undefined}
						alignItems={isOfflineCompact ? "center" : undefined}
					>
						<HStack minW={0}>
							<Image
								src={`${channelImageUrl}?type=f40_40_na` || ""}
								objectFit={"cover"}
								boxSize="24px"
								flexShrink={0}
								borderRadius={"full"}
								filter={openLive ? undefined : "grayscale(1)"}
							/>
							<Text
								fontSize="0.75em"
								fontWeight={"bold"}
								color={openLive ? undefined : "gray.400"}
								isTruncated={isOfflineCompact}
								title={isOfflineCompact ? channelName : undefined}
							>
								{highlight(channelName || "", searchInputValue)}
							</Text>
							<MenuCardAutoOpen isAutoOpen={isAutoOpen} name={channelName || item.name} onClick={handleAutoOpen} />
						</HStack>

						<Text
							color={isOfflineCompact ? "gray.400" : COLOR_CHZZK}
							fontWeight={"bold"}
							fontSize={"0.75em"}
							flexShrink={isOfflineCompact ? 0 : undefined}
						>
							{isOfflineCompact ? "오프라인" : openLive ? highlight(liveCategoryValue || "", searchInputValue) : "　"}
						</Text>
						{compactLayout ? null : (
							<Text color="gray.500" fontSize="0.65em" paddingRight={isCompact ? "12px" : undefined}>
								{openLive ? modDateText(openDate) + " 시작" : modDateText(closeDate) + " 종료"}
							</Text>
						)}
					</Stack>
				</HStack>
				{!isOfflineCompact && (
					<Stack>
						<Text
							fontSize="0.825em"
							color={openLive ? undefined : "gray.500"}
							sx={
								isCompact
									? {
											overflow: "hidden",
											textOverflow: "ellipsis",
											whiteSpace: "nowrap",
										}
									: undefined
							}
						>
							{openLive ? highlight(liveTitle || "", searchInputValue) : "방송 종료됨"}
						</Text>
					</Stack>
				)}
			</CardBody>
		</Card>
	);
}

function MenuCardImage({ liveImageUrl, openLive, adult }: MenuCardImageProps) {
	const [now] = useRecoilState(nowState);

	return (
		<Stack flex="1 0 50%">
			{openLive ? (
				adult ? (
					<Stack
						height={"72px"}
						borderRadius={".5rem"}
						backgroundColor={"#333"}
						fontSize="1.25em"
						alignItems={"center"}
						justifyContent={"center"}
						sx={{
							"> svg": {
								boxSize: "32px",
							},
						}}
					>
						<AdultIcon />
					</Stack>
				) : liveImageUrl ? (
					<ImageV2
						src={modImageUrl(liveImageUrl + `?t=${now.getTime()}`, "160")}
						height="72px"
						objectFit={"cover"}
						borderRadius={".5rem"}
						transition="all .3s"
						isDarkMode
						_hover={{ transform: "scale(1.5) translate(20px,9px)" }}
					/>
				) : (
					<Stack
						height={"72px"}
						borderRadius={".5rem"}
						backgroundColor={"#333"}
						fontSize="1.25em"
						alignItems={"center"}
						justifyContent={"center"}
						sx={{
							"> svg": {
								boxSize: "32px",
							},
						}}
					>
						<TbForbid />
					</Stack>
				)
			) : (
				<Stack
					height={"72px"}
					borderRadius={".5rem"}
					backgroundColor={"black"}
					fontSize="1.25em"
					alignItems={"center"}
					justifyContent={"center"}
				>
					<CiStreamOff />
				</Stack>
			)}
		</Stack>
	);
}

function MenuCardAutoOpen({ isAutoOpen, name, onClick }: MenuCardAutoOpenProps) {
	const label = isAutoOpen ? "자동 켜기 해제" : "방송 시작시 자동 켜기";
	return (
		<Tooltip label={label} openDelay={300}>
			<IconButton
				variant="ghost"
				size="xs"
				minW="20px"
				height="20px"
				flexShrink={0}
				borderRadius="full"
				fontSize="14px"
				color={isAutoOpen ? "green.300" : "gray.400"}
				icon={isAutoOpen ? <MdNotificationsActive /> : <MdNotificationsNone />}
				aria-label={`${name} 자동 켜기`}
				aria-pressed={isAutoOpen}
				// 꺼진 상태는 카드에 마우스를 올리거나 키보드로 이동했을 때만 보인다.
				opacity={isAutoOpen ? 1 : 0}
				_groupHover={{ opacity: 1 }}
				_focusVisible={{ opacity: 1, boxShadow: "outline" }}
				_hover={{ color: isAutoOpen ? "green.200" : "white", background: "whiteAlpha.200" }}
				onClick={(event) => {
					event.stopPropagation();
					onClick();
				}}
			/>
		</Tooltip>
	);
}

interface MenuCardAutoOpenProps {
	isAutoOpen: boolean;
	name: string;
	onClick: () => void;
}

function MenuCardNumber({ number }: { number: number }) {
	return (
		<Stack
			position="absolute"
			top={"4px"}
			right="4px"
			boxSize="18px"
			borderRadius={"full"}
			color={"black"}
			backgroundColor={"white"}
			alignItems={"center"}
			justifyContent={"center"}
		>
			<Text fontSize="xs" fontWeight={"bold"}>
				{number}
			</Text>
		</Stack>
	);
}

function MenuCardCloseButton({ ...props }: MenuCardCloseButtonProps) {
	return (
		<IconButton
			variant={"ghost"}
			icon={<MdClear />}
			colorScheme="red"
			sx={{ position: "absolute", right: "4px", bottom: "4px", boxSize: "18px", minW: 0, borderRadius: "full" }}
			{...props}
		/>
	);
}

function MenuCardBookmark({ isBookmarked, ...props }: MenuCardBookmarkProps) {
	// 본 컴포넌트는 부모(카드) 컴포넌트에 mouseover 되었을 경우 나타나도록 할것
	return (
		<Stack position="absolute" {...props}>
			{isBookmarked ? <MdStar /> : <MdStarOutline />}
			{/* star svg image isBookmarked 상태에 따라 색이 채워짐짐*/}
		</Stack>
	);
}

function AdultIcon() {
	return (
		<svg width="200" height="200" viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg">
			<circle cx="100" cy="100" r="76" stroke="#707070" strokeWidth="8" />
			<path
				d="M79.344 59.312V142.128H61.936V59.312H79.344ZM114.901 109.36H108.501C97.9197 109.36 92.629 103.728 92.629 92.464V74.8C92.629 63.536 97.9197 57.904 108.501 57.904H123.605C134.186 57.904 139.477 63.536 139.477 74.8V126.384C139.477 137.648 134.186 143.28 123.605 143.28H109.781C99.1997 143.28 93.909 137.648 93.909 126.384V120.24H110.293V126.768C110.293 127.451 110.506 128.048 110.933 128.56C111.445 129.072 112.042 129.328 112.725 129.328H121.045C121.728 129.328 122.282 129.072 122.709 128.56C123.221 128.048 123.477 127.451 123.477 126.768V107.696C121.173 108.805 118.314 109.36 114.901 109.36ZM108.501 76.208V91.056C108.501 91.7387 108.714 92.336 109.141 92.848C109.653 93.36 110.25 93.616 110.933 93.616H121.045C121.728 93.616 122.282 93.36 122.709 92.848C123.221 92.336 123.477 91.7387 123.477 91.056V76.208C123.477 75.5253 123.221 74.928 122.709 74.416C122.282 73.904 121.728 73.648 121.045 73.648H110.933C110.25 73.648 109.653 73.904 109.141 74.416C108.714 74.928 108.501 75.5253 108.501 76.208Z"
				fill="#707070"
			/>
		</svg>
	);
}

function createConfigComponent(
	config: ConfigDict,
	configState: ConfigState,
	setConfigState: Dispatch<SetStateAction<ConfigState>>,
	handleConfig: (name: keyof ConfigState, type: ConfigType) => (e: React.ChangeEvent<HTMLInputElement>) => void,
	setUserSetting: Dispatch<SetStateAction<UserSettingStorage>>,
) {
	const { type, name, label, suffix } = config;
	if (type === "switch") {
		const isChecked = configState[name] as boolean;
		return (
			<FormControl key={name} display="flex" alignItems="center" justifyContent={"space-between"} gap={0}>
				<FormLabel htmlFor={name} mb="0" flexGrow={1} margin={0} paddingRight="8px" cursor={"pointer"}>
					{label}
				</FormLabel>
				<Switch id={name} isChecked={isChecked} onChange={handleConfig(name, type)} />
			</FormControl>
		);
	} else if (type === "number") {
		const value = configState[name] as string;
		const format = (val: string) => (suffix ? `${val}${suffix}` : `${val}`);
		const parse = (val: string) => (suffix ? val.replace(suffix, "") : val);
		const { defaultValue, min, max } = config as ConfigDict<"number">;
		return (
			<FormControl key={name} display="flex" alignItems="center" justifyContent={"space-between"} gap={0}>
				<FormLabel htmlFor={name} mb="0" flexGrow={1} margin={0} paddingRight="8px">
					{label}
				</FormLabel>
				<NumberInput
					size="xs"
					maxW={20}
					defaultValue={defaultValue}
					min={min}
					max={max}
					onChange={(val) => {
						setConfigState((prev) => ({ ...prev, [name]: parse(val) }));
						setUserSetting((prev) => ({ ...prev, [name]: val }));
					}}
					value={format(value)}
				>
					<NumberInputField />
					<NumberInputStepper>
						<NumberIncrementStepper />
						<NumberDecrementStepper />
					</NumberInputStepper>
				</NumberInput>
			</FormControl>
		);
	} else if (type === "slider") {
		const value = configState[name] as string;
		const numVal = parseInt(value);
		const { defaultValue, min, max } = config as ConfigDict<"slider">;
		return (
			<FormControl key={name}>
				<FormLabel htmlFor={name} mb="0" flexGrow={1} margin={0} paddingRight="8px">
					{label}
					<Text as="span" float={"right"} fontSize="sm">
						{numVal}px
					</Text>
				</FormLabel>
				<Box pt={0}>
					<Slider
						defaultValue={defaultValue}
						min={min}
						max={max}
						value={numVal}
						onChange={(val) => {
							setConfigState((prev) => ({ ...prev, [name]: val }));
							setUserSetting((prev) => ({ ...prev, [name]: val }));
						}}
					>
						<SliderTrack bg="blue.50">
							<SliderFilledTrack bg="blue.300" />
						</SliderTrack>
						<SliderThumb borderColor="blue.500" />
					</Slider>
				</Box>
			</FormControl>
		);
	} else if (type === "list") {
		// const value = configState[name] as number; // default: 1, 1 ~ 4

		return <Fragment key={name}></Fragment>;
	} else if (type === "radio") {
		const value = configState[name] as string;
		const { defaultValue, radioList } = config as ConfigDict<"radio">;
		if (!radioList) {
			return <Fragment key={name}></Fragment>;
		}
		return (
			<FormControl key={name}>
				<FormLabel htmlFor={name} mb="0" flexGrow={1} margin={0} paddingRight="8px">
					{label}
				</FormLabel>
				<RadioGroup
					onChange={(val) => {
						setConfigState((prev) => ({ ...prev, [name]: val }));
						setUserSetting((prev) => ({ ...prev, [name]: val }));
					}}
					value={value}
					defaultValue={defaultValue}
				>
					<HStack flexWrap="wrap" columnGap={3} rowGap={2}>
						{radioList.map((s, idx) => (
							<Radio key={idx} value={s.value} size="sm">
								{s.name}
							</Radio>
						))}
					</HStack>
				</RadioGroup>
			</FormControl>
		);
	} else return <Fragment key={name}></Fragment>;
}

//? Function

function createStreamSrc(type: StreamType, streamId: string) {
	switch (type) {
		case "chzzk":
			return naver.chzzk.liveUrl(streamId);

		default:
			return undefined;
	}
}

function modImageUrl(liveImageUrl: string | undefined, size?: ImageSize) {
	if (!liveImageUrl) return "";
	return liveImageUrl.replace("{type}", size || "160");
}

function modDateText(streamDate: string | undefined) {
	if (!streamDate) return "";
	const date = new Date(streamDate);
	const h = String(date.getHours()).padStart(2, "0");
	const m = String(date.getMinutes()).padStart(2, "0");
	const mon = String(date.getMonth() + 1).padStart(2, "0");
	const d = String(date.getDate()).padStart(2, "0");

	return `${mon}-${d} ${h}:${m}`;
}

function openChatInNewWindow(streamId: string | undefined) {
	if (!streamId) return;
	return window.open(naver.chzzk.liveChatUrl(streamId), "_blank", "width=400, height=580");
}

const sortOrderDict = [
	"아이리 칸나",
	"아야츠노 유니",
	"시라유키 히나",
	"네네코 마시로",
	"아카네 리제",
	"아라하시 타비",
	"텐코 시부키",
	"아오쿠모 린",
	"하나코 나나",
	"유즈하 리코",
	"강지",
	"이브",
];

function sortByChannelName(a: MultiViewData, b: MultiViewData): number {
	const A = sortOrderDict.findIndex((k) => k === a.channelName);
	const B = sortOrderDict.findIndex((k) => k === b.channelName);
	return A - B;
}

function RefreshAllIconSVG({ ...props }) {
	return (
		<svg width="200" height="200" viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
			<mask id="path-1-inside-1_20_2" fill="white">
				<path d="M142.186 162.011C143.739 164.294 146.86 164.898 149.042 163.205C159.472 155.113 167.759 144.547 173.131 132.432C179.181 118.79 181.295 103.728 179.233 88.9476C177.171 74.1676 171.016 60.2589 161.464 48.7933C151.912 37.3278 139.344 28.7626 125.179 24.0657C111.014 19.3688 95.8183 18.7275 81.3082 22.2143C66.7981 25.701 53.5525 33.1768 43.0685 43.7968C32.5844 54.4168 25.2797 67.7575 21.9801 82.3113C19.0497 95.2362 19.3818 108.66 22.9101 121.381C23.6482 124.042 26.5118 125.423 29.1214 124.52L38.9146 121.132C41.5243 120.229 42.8861 117.385 42.205 114.709C39.885 105.593 39.7484 96.0332 41.8387 86.8136C44.2985 75.9643 49.7439 66.0192 57.5594 58.1024C65.375 50.1855 75.2491 44.6126 86.0659 42.0133C96.8827 39.4141 108.211 39.8921 118.77 43.3935C129.329 46.8949 138.699 53.2799 145.82 61.8271C152.94 70.3743 157.529 80.7428 159.065 91.7608C160.602 102.779 159.027 114.007 154.517 124.177C150.685 132.819 144.863 140.403 137.556 146.327C135.411 148.066 134.804 151.16 136.357 153.443L142.186 162.011Z" />
			</mask>
			<path
				d="M142.186 162.011C143.739 164.294 146.86 164.898 149.042 163.205C159.472 155.113 167.759 144.547 173.131 132.432C179.181 118.79 181.295 103.728 179.233 88.9476C177.171 74.1676 171.016 60.2589 161.464 48.7933C151.912 37.3278 139.344 28.7626 125.179 24.0657C111.014 19.3688 95.8183 18.7275 81.3082 22.2143C66.7981 25.701 53.5525 33.1768 43.0685 43.7968C32.5844 54.4168 25.2797 67.7575 21.9801 82.3113C19.0497 95.2362 19.3818 108.66 22.9101 121.381C23.6482 124.042 26.5118 125.423 29.1214 124.52L38.9146 121.132C41.5243 120.229 42.8861 117.385 42.205 114.709C39.885 105.593 39.7484 96.0332 41.8387 86.8136C44.2985 75.9643 49.7439 66.0192 57.5594 58.1024C65.375 50.1855 75.2491 44.6126 86.0659 42.0133C96.8827 39.4141 108.211 39.8921 118.77 43.3935C129.329 46.8949 138.699 53.2799 145.82 61.8271C152.94 70.3743 157.529 80.7428 159.065 91.7608C160.602 102.779 159.027 114.007 154.517 124.177C150.685 132.819 144.863 140.403 137.556 146.327C135.411 148.066 134.804 151.16 136.357 153.443L142.186 162.011Z"
				stroke="currentColor"
				strokeWidth="48"
				mask="url(#path-1-inside-1_20_2)"
			/>
			<path
				d="M42.648 137.952C47.9387 137.952 50.584 140.768 50.584 146.4V180H41.624V166.112H35.16V180H26.2V146.4C26.2 140.768 28.8453 137.952 34.136 137.952H42.648ZM35.16 159.2H41.624V145.312C41.624 144.971 41.496 144.672 41.24 144.416C41.0267 144.16 40.7493 144.032 40.408 144.032H36.376C36.0347 144.032 35.736 144.16 35.48 144.416C35.2667 144.672 35.16 144.971 35.16 145.312V159.2ZM66.2225 172.448H76.0145V180H57.2625V138.592H66.2225V172.448ZM89.2225 172.448H99.0145V180H80.2625V138.592H89.2225V172.448Z"
				fill="currentColor"
			/>
			<path
				d="M126.653 137.651C128.569 134.278 133.431 134.278 135.347 137.651L153.602 169.78C155.496 173.113 153.089 177.25 149.255 177.25H112.745C108.911 177.25 106.504 173.113 108.398 169.78L126.653 137.651Z"
				fill="currentColor"
			/>
		</svg>
	);
}

const highlight = (text: string, keyword: string) => {
	if (!keyword) return text;

	const normalizedKeyword = keyword.replace(/\s+/g, "").toLowerCase();

	// 공백 제거 + 원본 index 매핑
	let normalizedText = "";
	const indexMap: number[] = [];

	for (let i = 0; i < text.length; i++) {
		const char = text[i];

		if (char !== " ") {
			normalizedText += char.toLowerCase();
			indexMap.push(i);
		}
	}

	const matchIndex = normalizedText.indexOf(normalizedKeyword);

	if (matchIndex === -1) {
		return text;
	}

	// 정규화 index → 원본 index 변환
	const start = indexMap[matchIndex];
	const end = indexMap[matchIndex + normalizedKeyword.length - 1] + 1;

	return (
		<>
			{text.slice(0, start)}
			<chakra.mark backgroundColor="yellow.600">{text.slice(start, end)}</chakra.mark>
			{text.slice(end)}
		</>
	);
};

function calculateColumnCount(isInnerChatOpen: boolean, chatWidth: number) {
	const viewportWidth = window.innerWidth;
	const viewportHeight = window.innerHeight;
	const ASPECT_RATIO = 16 / 9; // 스트리밍 화면 비율 지정

	const availableWidth = isInnerChatOpen ? viewportWidth - chatWidth : viewportWidth; // 채팅창 여부에 따른 가용 너비
	const maxColumn = Math.floor(availableWidth / (viewportHeight / ASPECT_RATIO)); // 칼럼수 계산
	const columns = Math.max(1, maxColumn); // 칼럼수를 최소 1개로 지정함

	return columns;
}

type StreamType = LiteralUnion<"chzzk">;
type ImageSize = LiteralUnion<"160" | "320" | "480" | "640" | "720" | "1280" | "1920">;

export interface ChannelData {
	name: string;
	streamId: string;
	channelImageUrl: string;
	liveTitle: string;
	liveCategoryValue: string;
	openLive: boolean;
}

interface Stream {
	name: string;
	streamId: string;
	type: StreamType;
	uuid: string;
}

interface SideMenuProps {
	isOpen: boolean;
	data: MultiViewData[];
	setData: Dispatch<SetStateAction<MultiViewData[]>>;
	handleAddStream: (streamId: string | undefined, type: StreamType, uuid: string, name: string) => () => void;
	handleDeleteStream: (uuid: string) => () => void;
	handleOpen: () => void;
	handleClose: () => void;
	configState: ConfigState;
	setConfigState: Dispatch<SetStateAction<ConfigState>>;
	isSettingOpen: boolean;
	customStreams: MultiViewData[];
	setCustomStreams: Dispatch<SetStateAction<MultiViewData[]>>;
	handleToggleSetting: () => void;
	handleCloseSetting: () => void;
	handleOpenSetting: () => void;
	refetch: (isTimer?: boolean) => void;
	refetchCustom: ReturnType<typeof useMultiView>["refetchCustom"];
	customIntervalRef: React.MutableRefObject<number | undefined>;
	isLoading: boolean;
	isCustomLoading: boolean;
	statusCode: ReturnType<typeof useMultiView>["statusCode"];
	streams: Stream[];
	userSetting: UserSettingStorage;
	setUserSetting: Dispatch<SetStateAction<UserSettingStorage>>;
}

interface MenuCardProps {
	item: FilteredData;
	itemIdx: number;
	handleAddStream: (streamId: string | undefined, type: StreamType, uuid: string, name: string) => () => void;
	handleDeleteStream: (uuid: string) => () => void;
	handleDeleteCustomStream: (uuid: string) => (e: React.MouseEvent<HTMLButtonElement>) => void;
	handleBookmark: (uuid: string) => () => void;
	isCompact: boolean;
	isOfflineCompact: boolean;
	isBookmarked: boolean;
	isAutoOpen: boolean;
	handleAutoOpen: () => void;
	searchInputValue: string;
}

interface MenuCardImageProps {
	liveImageUrl?: string | null;
	openLive: boolean | undefined;
	adult?: boolean;
}

interface MenuCardCloseButtonProps extends IconButtonProps {}

interface MenuCardBookmarkProps extends StackProps {
	isBookmarked: boolean;
}

interface ConfigState {
	chatToLeft: boolean;
	listOpenerWidth: string;
	controllerPos: ConfigStateControllerPos;
}

type ConfigStateControllerPos = LiteralUnion<"right-bottom" | "left-bottom" | "right-top" | "left-top">;

interface ConfigDict<T extends ConfigType = ConfigType> {
	name: keyof ConfigState;
	label: string;
	type: ConfigType;
	suffix?: string;
	defaultValue?: DefaultValueType<T>;
	min?: number;
	max?: number;
	radioList?: ConfigDictRadioList[];
	hoverComponent?: () => React.ReactNode;
}

interface ConfigDictRadioList {
	name: string;
	value: string;
}

type ConfigType = LiteralUnion<"switch" | "number" | "slider" | "list" | "radio">;
type DefaultValueType<T> = T extends "list" | "radio"
	? string
	: T extends "number" | "slider"
		? number
		: T extends "switch"
			? boolean
			: never;

interface Streamer {
	name: string;
	streamId: string;
	imageUrl: string;
	platform: LiteralUnion<"chzzk">;
	liveCategoryValue?: string;
	liveTitle?: string;
	liveImageUrl?: string;
	openLive?: boolean;
	openDate?: string;
}

interface SearchData {
	channel: SearchDataChannel;
	live?: SearchDataLive;
}

type SearchState = { status: "idle" | "loading" } | { status: "error"; message: string };

type FilteredData = MultiViewData & {
	liveTitleRange?: number[][];
	channelNameRange?: number[][];
	categoryRange?: number[][];
	searchTitle?: string;
	searchName?: string;
	searchCategory?: string;
	searchTitleCho?: string;
	searchNameCho?: string;
	searchCategoryCho?: string;
	searchTitleEng?: string;
	searchNameEng?: string;
	searchCategoryEng?: string;
};

interface SearchDataChannel {
	channelId: string;
	channelName: string;
	channelImageUrl: string;
	channelDescription: string;
	openLive: boolean;
}

interface SearchDataLive {
	liveTitle: string;
	liveImageUrl: string;
	defaultThumbnailImageUrl: string;
	openDate: string;
	liveCategoryValue: string;
	channelId: string;
	livePlaybackJson: string;
}

