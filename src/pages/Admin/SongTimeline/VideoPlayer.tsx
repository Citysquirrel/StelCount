import { CustomLink } from "@/components/Link";
import { youtube } from "@/lib/functions/platforms";
import useColor from "@/lib/hooks/useColor";
import { formatStart } from "@/lib/timeline";
import { Box, Button, ButtonGroup, Flex, Text } from "@chakra-ui/react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { MdExpandLess, MdExpandMore } from "react-icons/md";
import { useScript } from "usehooks-ts";

interface YoutubePlayer {
	playVideo: () => void;
	seekTo: (seconds: number, allowSeekAhead: boolean) => void;
	getCurrentTime: () => number;
	getPlayerState: () => number;
	destroy: () => void;
}
interface YoutubeApi {
	Player: new (
		element: HTMLElement,
		options: {
			videoId: string;
			host: string;
			width: string;
			height: string;
			playerVars: Record<string, string | number>;
			events: { onReady: () => void; onError: (event: { data: number }) => void };
		},
	) => YoutubePlayer;
}

export interface VideoPlayerHandle {
	/** 그 시점부터 재생한다. 아직 준비 중이면 준비된 뒤에 옮긴다. */
	seek: (seconds: number) => void;
	/** 현재 재생 위치(초). 한 번도 재생하지 않았으면 null */
	getTime: () => number | null;
}

const steps = [-10, -1, 1, 10];
// 재생 전(-1)과 첫 화면만 띄운 상태(5)
const idleStates = [-1, 5];
// 잘못된 id, 삭제·비공개, 다른 사이트에서 재생 금지
const blockedErrors = [2, 100, 101, 150];

/** 검수 화면의 영상. 원문과 행의 시간을 누르면 이 안에서 재생한다. */
const VideoPlayer = forwardRef<VideoPlayerHandle, { videoId: string }>(function VideoPlayer({ videoId }, ref) {
	const { bgCard, borderColor, mutedColor } = useColor();
	const hostRef = useRef<HTMLDivElement>(null);
	const playerRef = useRef<YoutubePlayer | null>(null);
	const pendingRef = useRef<number | null>(null);
	const [time, setTime] = useState<number | null>(null);
	const [isFailed, setIsFailed] = useState(false);
	const [isOpen, setIsOpen] = useState(true);
	const scriptStatus = useScript("https://www.youtube.com/iframe_api", { removeOnUnmount: false });
	const isUnavailable = isFailed || scriptStatus === "error";

	const getTime = () => {
		const player = playerRef.current;
		return player && !idleStates.includes(player.getPlayerState()) ? player.getCurrentTime() : null;
	};
	const seek = (seconds: number) => {
		const target = Math.max(0, seconds);
		if (isUnavailable) {
			window.open(youtube.videoUrl(videoId, Math.floor(target)), "_blank", "noopener");
			return;
		}
		setIsOpen(true);
		if (!playerRef.current) {
			pendingRef.current = target;
			return;
		}
		playerRef.current.seekTo(target, true);
		playerRef.current.playVideo();
	};
	useImperativeHandle(ref, () => ({ seek, getTime }));

	useEffect(() => {
		const host = hostRef.current;
		if (!host || scriptStatus !== "ready") return;
		let player: YoutubePlayer | undefined;
		const poll = window.setInterval(() => {
			if (player) {
				setTime(getTime());
				return;
			}
			// 스크립트가 로드된 뒤에도 실제 Player 모듈은 조금 늦게 준비된다.
			const api = (window as Window & { YT?: Partial<YoutubeApi> }).YT;
			if (!api?.Player) return;
			const mount = document.createElement("div");
			host.appendChild(mount);
			const created = new api.Player(mount, {
				videoId,
				host: "https://www.youtube-nocookie.com",
				width: "100%",
				height: "100%",
				playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
				events: {
					onReady: () => {
						playerRef.current = created;
						if (pendingRef.current !== null) {
							created.seekTo(pendingRef.current, true);
							created.playVideo();
							pendingRef.current = null;
						}
					},
					// 일시적인 재생 오류(5)는 플레이어를 남겨 두어 시간을 다시 누르면 이어 볼 수 있게 한다.
					onError: ({ data }) => {
						if (blockedErrors.includes(data)) setIsFailed(true);
					},
				},
			});
			player = created;
		}, 250);
		return () => {
			window.clearInterval(poll);
			playerRef.current = null;
			player?.destroy();
			host.replaceChildren();
		};
	}, [videoId, scriptStatus]);

	return (
		<Box
			as="section"
			aria-label="영상 미리보기"
			bg={bgCard}
			border="1px solid"
			borderColor={borderColor}
			rounded="xl"
			overflow="hidden"
			flexShrink={0}
			// 한 줄로 쌓이는 좁은 화면에서는 행을 고치는 동안 영상이 위에 남는다.
			position={{ base: "sticky", xl: "static" }}
			top={{ base: "-16px", md: "-28px" }}
			zIndex={3}
		>
			{isUnavailable && (
				<Text fontSize="sm" p={4} color={mutedColor}>
					이 화면에서 재생할 수 없는 영상입니다. 시간을 누르면{" "}
					<CustomLink
						href={youtube.videoUrl(videoId)!}
						isExternal
						rel="noopener noreferrer"
						color="var(--obs-accent)"
					>
						YouTube
					</CustomLink>
					에서 열립니다.
				</Text>
			)}
			<Box
				ref={hostRef}
				display={isOpen && !isUnavailable ? "block" : "none"}
				w="full"
				h={{ base: "200px", md: "260px", xl: "auto" }}
				sx={{ aspectRatio: { xl: "16 / 9" }, "& iframe": { width: "100%", height: "100%", border: 0, display: "block" } }}
				bg="black"
			/>
			{!isUnavailable && (
				<Flex px={3} py={2} gap={2} align="center">
					<Text fontSize="sm" fontWeight="semibold" minW="60px" sx={{ fontVariantNumeric: "tabular-nums" }}>
						{time === null ? "—" : formatStart(Math.floor(time))}
					</Text>
					<ButtonGroup size="xs" variant="outline" spacing={1}>
						{steps.map((step) => (
							<Button
								key={step}
								isDisabled={time === null}
								aria-label={`${Math.abs(step)}초 ${step < 0 ? "뒤로" : "앞으로"}`}
								onClick={() => {
									const current = getTime();
									if (current !== null) seek(current + step);
								}}
							>
								{step > 0 ? `+${step}` : `−${-step}`}초
							</Button>
						))}
					</ButtonGroup>
					<Button
						size="xs"
						variant="ghost"
						ml="auto"
						aria-expanded={isOpen}
						rightIcon={isOpen ? <MdExpandLess /> : <MdExpandMore />}
						onClick={() => setIsOpen(!isOpen)}
					>
						{isOpen ? "접기" : "영상"}
					</Button>
				</Flex>
			)}
		</Box>
	);
});

export default VideoPlayer;
