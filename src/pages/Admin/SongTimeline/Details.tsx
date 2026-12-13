import { CustomLink } from "@/components/Link";
import { formatUtcToKst } from "@/lib/functions/date";
import { DefaultResponseData } from "@/lib/functions/fetch";
import { youtube } from "@/lib/functions/platforms";
import useColor from "@/lib/hooks/useColor";
import { useConfirmOnExit } from "@/lib/hooks/useConfirmOnExit";
import { useServerMutation, useServerQuery } from "@/lib/hooks/useServerApi";
import { useTimelineJob } from "@/lib/hooks/useTimelineJob";
import { formatStart, PayloadRow, TIMELINE_API, TimelineDetailResponse, timelineStatuses } from "@/lib/timeline";
import {
	Alert,
	AlertIcon,
	Badge,
	Box,
	Button,
	Flex,
	FormControl,
	FormLabel,
	Grid,
	Heading,
	HStack,
	Input,
	Switch,
	Text,
	useToast,
} from "@chakra-ui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { FiArrowLeft, FiDownload, FiRefreshCw } from "react-icons/fi";
import { MdOpenInNew } from "react-icons/md";
import { useBlocker, useLocation, useParams } from "react-router-dom";
import CommentPanel from "./CommentPanel";
import ConfirmModal from "./ConfirmModal";
import RowEditor, { CommonMemo } from "./RowEditor";
import { CreatedSong } from "./SongDialogs";
import { PickerSong } from "./SongPicker";
import { PlayerControl } from "./RowItem";
import VideoPlayer, { VideoPlayerHandle } from "./VideoPlayer";

interface MinifiedSong {
	i: number;
	tl: string;
	a: string;
	g: string;
	iof: boolean;
	ia: boolean;
}

const dateSources = { manual: "직접 수정함", title: "제목에서 읽음" };

export function SongTimelineDetails() {
	const { videoId = "" } = useParams();
	// 다른 영상으로 옮기면 편집 상태를 모두 새로 시작한다.
	return <DetailsContent key={videoId} videoId={videoId} />;
}

function DetailsContent({ videoId }: { videoId: string }) {
	const { bgCard, borderColor, mutedColor } = useColor();
	const { search } = useLocation();
	const toast = useToast();
	const queryClient = useQueryClient();
	const api = `${TIMELINE_API}/videos/${videoId}`;
	const [isDirty, setIsDirty] = useState(false);
	const [showAll, setShowAll] = useState(false);
	const [commonMemo, setCommonMemo] = useState<CommonMemo>({ text: "", applied: "", keys: [] });
	const [reloadCount, setReloadCount] = useState(0);
	const [isConfirming, setIsConfirming] = useState(false);
	const { enableConfirmOnExit, disableConfirmOnExit } = useConfirmOnExit(true);
	const job = useTimelineJob();
	const playerRef = useRef<VideoPlayerHandle>(null);
	// 행이 불필요하게 다시 그려지지 않도록 같은 객체를 넘긴다.
	const player = useMemo<PlayerControl>(
		() => ({
			seek: (seconds) => playerRef.current?.seek(seconds),
			getTime: () => {
				const time = playerRef.current?.getTime() ?? null;
				if (time === null) toast({ id: "player-idle", description: "영상을 먼저 재생해 주세요.", status: "info" });
				return time;
			},
		}),
		[toast],
	);

	// 편집 중에 저절로 다시 불러오지 않는다.
	const detailQuery = useServerQuery<TimelineDetailResponse, "admin">({
		version: "admin",
		api,
		queryOptions: { retry: false, gcTime: 0, staleTime: Infinity, refetchOnReconnect: false },
	});
	const songbook = useServerQuery<DefaultResponseData<MinifiedSong[]>, "admin">({
		version: "admin",
		api: "/songbook/minify",
	});
	const addSong = (song: CreatedSong) =>
		queryClient.setQueryData<DefaultResponseData<MinifiedSong[]>>(
			["admin", "/songbook/minify", undefined],
			(previous) =>
				previous && {
					...previous,
					data: [
						...previous.data,
						{ i: song.id, tl: song.title, a: song.artist, g: song.genre, iof: false, ia: true },
					],
				},
		);
	const songs = useMemo<PickerSong[]>(
		() =>
			(songbook.data?.data ?? []).map((song) => ({
				id: song.i,
				title: song.tl,
				artist: song.a,
				isActive: song.ia,
			})),
		[songbook.data?.data],
	);

	// 수정 API는 저장된 뒤의 상세를 돌려준다.
	const applyDetail = (response: TimelineDetailResponse) => {
		queryClient.setQueryData(["admin", api, undefined], response);
		void queryClient.invalidateQueries({
			predicate: ({ queryKey }) =>
				typeof queryKey[1] === "string" && queryKey[1].startsWith(`${TIMELINE_API}/videos?`),
		});
	};
	const onError = (error: Error) => {
		toast({ description: error.message, status: "error", duration: 6000 });
	};
	const editVideo = useServerMutation<
		TimelineDetailResponse,
		{ broadcastDate?: string | null; is3dRendered?: boolean },
		"admin"
	>({
		version: "admin",
		api,
		method: "PATCH",
		mutationOptions: { onSuccess: applyDetail, onError },
	});
	const saveRows = useServerMutation<TimelineDetailResponse, { revision: string; rows: PayloadRow[] }, "admin">({
		version: "admin",
		api: `${api}/rows`,
		method: "PUT",
		mutationOptions: {
			onSuccess: (response) => {
				applyDetail(response);
				toast({ description: "초안을 저장했습니다.", status: "success" });
			},
			onError,
		},
	});
	const rebuild = useServerMutation<TimelineDetailResponse, { revision: string; commentIds: string[] }, "admin">({
		version: "admin",
		api: `${api}/rebuild`,
		mutationOptions: {
			onSuccess: (response) => {
				applyDetail(response);
				toast({ description: "초안을 다시 만들었습니다.", status: "success" });
			},
			onError,
		},
	});
	const collect = useServerMutation<unknown, { kind: "backfill"; videoIds: string[]; recollect: true }, "admin">({
		version: "admin",
		api: `${TIMELINE_API}/jobs`,
		mutationOptions: {
			onSuccess: async () => {
				toast({ description: "수집을 시작했습니다. 끝나면 화면이 바뀝니다.", status: "success" });
				// 영상 하나는 상태 조회보다 먼저 끝날 수 있어 상세도 함께 다시 받는다.
				await job.refetch();
				void detailQuery.refetch();
			},
			onError,
		},
	});

	const classify = useServerMutation<unknown, { videoIds: string[]; excluded: boolean }, "admin">({
		version: "admin",
		api: `${TIMELINE_API}/videos/classify`,
		mutationOptions: {
			onSuccess: () => {
				void detailQuery.refetch();
				void job.refetch();
				void queryClient.invalidateQueries({
					predicate: ({ queryKey }) =>
						typeof queryKey[1] === "string" && queryKey[1].startsWith(`${TIMELINE_API}/videos?`),
				});
			},
			onError,
		},
	});

	useEffect(() => {
		if (isDirty) enableConfirmOnExit();
		else disableConfirmOnExit();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isDirty]);
	const blocker = useBlocker(
		({ currentLocation, nextLocation }) => isDirty && currentLocation.pathname !== nextLocation.pathname,
	);
	useEffect(() => {
		if (blocker.state !== "blocked") return;
		if (confirm("저장하지 않은 변경이 있습니다. 나갈까요?")) blocker.proceed();
		else blocker.reset();
	}, [blocker]);

	const reload = async () => {
		if (isDirty && !confirm("저장하지 않은 변경을 버리고 최신 내용을 불러올까요?")) return;
		const { isSuccess } = await detailQuery.refetch();
		if (isSuccess) setReloadCount((count) => count + 1);
	};

	const detail = detailQuery.data?.data;
	const savedDate = detail?.video.broadcastDate ?? "";
	const [dateDraft, setDateDraft] = useState("");
	useEffect(() => setDateDraft(savedDate), [savedDate]);

	const backLink = (
		<Button
			as={CustomLink}
			href={`/admin/song-timeline${search}`}
			size="sm"
			variant="ghost"
			leftIcon={<FiArrowLeft />}
			mb={3}
		>
			목록으로
		</Button>
	);
	if (!detail) {
		return (
			<Box>
				{backLink}
				{detailQuery.isError && (
					<Alert status="error" rounded="xl">
						<AlertIcon />
						<Text flex={1}>{detailQuery.error.message}</Text>
						<Button size="sm" onClick={() => void detailQuery.refetch()}>
							다시 시도
						</Button>
					</Alert>
				)}
			</Box>
		);
	}

	const { video } = detail;
	const status = timelineStatuses[video.status];
	const isEdited = isDirty || Boolean(video.draftEditedAt);
	const isBusy = saveRows.isPending || rebuild.isPending;
	const unlinked = detail.records.filter((record) => detail.unlinkedRecordIds.includes(record.id));
	const songName = (id: number) => {
		const song = detail.songs.find((item) => item.id === id);
		return song ? `${song.title} / ${song.artist}` : `곡 #${id}`;
	};

	return (
		<Box>
			{backLink}
			<Box
				as="section"
				aria-label="영상 정보"
				bg={bgCard}
				border="1px solid"
				borderColor={borderColor}
				rounded="xl"
				p={{ base: 4, md: 5 }}
				mb={5}
			>
				<Flex gap={2} wrap="wrap" mb={2}>
					<Badge colorScheme={status.color}>{status.label}</Badge>
					{video.draftEditedAt && (
						<Badge colorScheme={video.status === "confirmed" ? "orange" : "blue"}>
							{formatUtcToKst(video.draftEditedAt, "text")} {video.status === "confirmed" ? "확정 후 수정" : "편집"}
						</Badge>
					)}
					{video.status === "confirmed" && video.draftEditedAt && (
						<Text fontSize="xs" color="#edbc83">
							다시 확정해야 가창 기록에 반영됩니다.
						</Text>
					)}
				</Flex>
				<Heading as="h1" size="md" lineHeight="1.5" userSelect="text">
					{video.title ?? video.videoId}
				</Heading>
				<Flex gap={4} mt={4} wrap="wrap" align="flex-end">
					<FormControl w="auto">
						<FormLabel htmlFor="broadcast-date" fontSize="sm" mb={1}>
							방송 날짜{" "}
							<Text as="span" fontSize="xs" color={video.dateSource ? mutedColor : "#edbc83"}>
								{video.dateSource ? dateSources[video.dateSource] : "확인 필요"}
							</Text>
						</FormLabel>
						<HStack>
							<Input
								id="broadcast-date"
								type="date"
								size="sm"
								w="160px"
								min="2000-01-01"
								max="2099-12-31"
								value={dateDraft}
								onChange={(event) => setDateDraft(event.target.value)}
							/>
							{dateDraft && dateDraft !== savedDate && (
								<Button
									size="sm"
									colorScheme="purple"
									isLoading={editVideo.isPending}
									onClick={() => editVideo.mutate({ broadcastDate: dateDraft })}
								>
									날짜 저장
								</Button>
							)}
							{video.dateSource === "manual" && dateDraft === savedDate && (
								<Button
									size="sm"
									variant="ghost"
									isLoading={editVideo.isPending}
									onClick={() => editVideo.mutate({ broadcastDate: null })}
								>
									제목 날짜로
								</Button>
							)}
						</HStack>
					</FormControl>
					<FormControl w="auto" display="flex" alignItems="center" minH="32px">
						<Switch
							id="is-3d"
							colorScheme="purple"
							isChecked={video.is3dRendered}
							isDisabled={editVideo.isPending}
							onChange={(event) => editVideo.mutate({ is3dRendered: event.target.checked })}
						/>
						<FormLabel htmlFor="is-3d" fontSize="sm" mb={0} ml={2}>
							3D 방송{" "}
							<Text as="span" fontSize="xs" color={mutedColor}>
								전체 적용
							</Text>
						</FormLabel>
					</FormControl>
					<Flex gap={2} ml={{ md: "auto" }} wrap="wrap">
						<Button
							size="sm"
							variant="outline"
							leftIcon={<FiRefreshCw />}
							isLoading={detailQuery.isFetching}
							isDisabled={isBusy}
							onClick={() => void reload()}
						>
							새로고침
						</Button>
						{video.status !== "confirmed" && video.status !== "excluded" && (
							<Button
								size="sm"
								variant="outline"
								isDisabled={isDirty || isBusy || job.running}
								isLoading={classify.isPending}
								title="가창 기록을 이미 직접 입력해 더 볼 필요가 없는 영상으로 분류합니다."
								onClick={() => classify.mutate({ videoIds: [videoId], excluded: true })}
							>
								직접 처리함
							</Button>
						)}
						<Button
							as={CustomLink}
							href={youtube.videoUrl(video.videoId)!}
							isExternal
							rel="noopener noreferrer"
							size="sm"
							variant="outline"
							leftIcon={<MdOpenInNew />}
						>
							YouTube
						</Button>
						<Button
							size="sm"
							variant="outline"
							leftIcon={<FiDownload />}
							isLoading={collect.isPending || job.running}
							loadingText="수집 중"
							isDisabled={isEdited || video.status === "confirmed" || video.status === "excluded" || job.status?.job?.status === "paused"}
							title={isEdited ? "편집한 초안은 다시 수집하지 않습니다." : undefined}
							onClick={() => {
								if (confirm("댓글을 새로 받아 초안을 다시 만듭니다."))
									collect.mutate({ kind: "backfill", videoIds: [videoId], recollect: true });
							}}
						>
							댓글 수집
						</Button>
					</Flex>
				</Flex>
			</Box>
			<Grid
				display={{ base: "flex", xl: "grid" }}
				flexDirection="column"
				templateColumns="minmax(360px, 2fr) minmax(0, 3fr)"
				gap={5}
			>
				{/* 좁은 화면에서는 감싼 상자를 없애 영상이 행 목록까지 따라 내려오게 한다. */}
				<Flex
					display={{ base: "contents", xl: "flex" }}
					direction="column"
					gap={4}
					minW={0}
					alignSelf="start"
					position="sticky"
					top="-8px"
					maxH="calc(100dvh - 184px)"
				>
					<VideoPlayer ref={playerRef} videoId={videoId} />
					<CommentPanel
						key={`comments-${detail.revision}-${reloadCount}`}
						onSeek={player.seek}
						comments={detail.comments}
						canRebuild={video.status === "drafted" && !isBusy}
						isRebuilding={rebuild.isPending}
						onRebuild={(commentIds) => {
							const message = isEdited
								? "편집한 내용이 모두 사라지고 초안을 처음부터 다시 만듭니다. 계속할까요?"
								: "고른 댓글로 초안을 다시 만듭니다.";
							if (confirm(message)) rebuild.mutate({ revision: detail.revision, commentIds });
						}}
					/>
				</Flex>
				<Flex direction="column" gap={5} minW={0}>
					{video.status === "pending" || video.status === "excluded" ? (
						<Flex
							bg={bgCard}
							border="1px solid"
							borderColor={borderColor}
							rounded="xl"
							minH="200px"
							direction="column"
							gap={4}
							align="center"
							justify="center"
							p={4}
						>
							<Text color={mutedColor} textAlign="center">
								{video.status === "excluded"
									? "직접 처리함으로 분류한 영상입니다. 수집과 검수에서 빠집니다."
									: "아직 수집하지 않은 영상입니다."}
							</Text>
							{video.status === "excluded" && (
								<Button
									size="sm"
									variant="outline"
									isLoading={classify.isPending}
									onClick={() => classify.mutate({ videoIds: [videoId], excluded: false })}
								>
									분류 되돌리기
								</Button>
							)}
						</Flex>
					) : (
						<RowEditor
							key={`rows-${detail.revision}-${reloadCount}`}
							detail={detail}
							songbook={songs}
							player={player}
							showAll={showAll}
							onShowAllChange={setShowAll}
							commonMemo={commonMemo}
							onCommonMemoChange={setCommonMemo}
							onDirtyChange={setIsDirty}
							isSaving={saveRows.isPending}
							onConfirm={() => {
								if (video.broadcastDate) setIsConfirming(true);
								else toast({ description: "방송 날짜를 먼저 입력해 주세요.", status: "warning" });
							}}
							onSongCreated={addSong}
							onSave={(rows) => saveRows.mutate({ revision: detail.revision, rows })}
						/>
					)}
					{unlinked.length > 0 && (
						<Box
							as="section"
							aria-label="연결되지 않은 기존 기록"
							bg={bgCard}
							border="1px solid"
							borderColor={borderColor}
							rounded="xl"
							p={{ base: 4, md: 5 }}
						>
							<Text fontWeight="semibold">초안과 연결되지 않은 기존 기록 {unlinked.length}개</Text>
							<Text fontSize="sm" color={mutedColor} mb={3}>
								이미 입력된 가창 기록입니다. 맞는 행에서 곡을 고르고 저장하면 자동으로 연결됩니다. 자동으로 연결되지
								않으면 행의 기존 기록 목록에서 직접 고르세요.
							</Text>
							{unlinked.map((record) => (
								<Flex key={record.id} gap={3} py={2} borderTop="1px solid" borderColor={borderColor} fontSize="sm">
									<Button
										variant="link"
										fontSize="inherit"
										fontWeight="inherit"
										lineHeight="inherit"
										minW={0}
										color="var(--obs-accent)"
										aria-label={`${formatStart(record.start ?? 0)}부터 재생`}
										onClick={() => player.seek(record.start ?? 0)}
									>
										{formatStart(record.start ?? 0)}
									</Button>
									{record.end !== null && record.end > 0 && (
										<Text color={mutedColor}>~ {formatStart(record.end)}</Text>
									)}
									<Text flex={1} minW={0}>
										{songName(record.hamkubbyId)}
									</Text>
									<Text color={mutedColor}>{record.sungOn}</Text>
									{record.youtubeVideoId === null && <Badge colorScheme="yellow">영상 ID 없음</Badge>}
									{!record.isActive && <Badge>비활성</Badge>}
								</Flex>
							))}
						</Box>
					)}
				</Flex>
			</Grid>
			{isConfirming && (
				<ConfirmModal
					videoId={videoId}
					onClose={() => setIsConfirming(false)}
					onConfirmed={(data) => {
						applyDetail({ msg: "", data });
						setIsConfirming(false);
						void job.refetch();
						// 다른 관리자 화면이 확정 전 기록을 다시 쓰지 않게 새로 받도록 한다.
						void queryClient.invalidateQueries({
							predicate: ({ queryKey }) => queryKey[1] === "/histories",
						});
					}}
				/>
			)}
		</Box>
	);
}
