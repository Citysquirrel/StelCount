import { CustomLink } from "@/components/Link";
import { AdminModalContent } from "@/components/Modal";
import { DefaultResponseData, fetchServer } from "@/lib/functions/fetch";
import useColor from "@/lib/hooks/useColor";
import {
	formatStart,
	SONGBOOK_REFRESH_NOTICE,
	TIMELINE_API,
	TimelineConfirmInput,
	TimelineConfirmResult,
	TimelineDiff,
	TimelineVideoListItem,
} from "@/lib/timeline";
import {
	Badge,
	Box,
	Button,
	Checkbox,
	Flex,
	Modal,
	ModalBody,
	ModalCloseButton,
	ModalFooter,
	ModalHeader,
	ModalOverlay,
	Progress,
	Text,
} from "@chakra-ui/react";
import { useEffect, useRef, useState } from "react";

interface BulkConfirmModalProps {
	videos: TimelineVideoListItem[];
	/** 하나라도 확정했거나 시도했으면 true */
	onClose: (changed: boolean) => void;
}

type Item = { video: TimelineVideoListItem } & (
	| { state: "loading" }
	| { state: "ready"; diff: TimelineDiff }
	| { state: "skipped" | "failed" | "done"; message: string }
);

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/** 일괄 확정은 새로 추가하거나 바뀌는 것이 없는 영상만 한다. 손댄 기록이 바뀌는 영상은 상세 화면에서 본다. */
const skipReason = (diff: TimelineDiff) => {
	if (diff.held.length) return `보류 ${diff.held.length}개(미확인·곡 미연결 등)`;
	if (diff.updates.length || diff.deletes.length) {
		const changes = [
			diff.updates.length && `수정 ${diff.updates.length}개`,
			diff.deletes.length && `삭제 ${diff.deletes.length}개`,
		].filter(Boolean);
		return `기존 기록 ${changes.join(", ")}`;
	}
	if (!diff.adds.length && !diff.unchangedCount) return "노래로 표시된 행 없음";
	return null;
};

export default function BulkConfirmModal({ videos, onClose }: BulkConfirmModalProps) {
	const { mutedColor, borderColor } = useColor();
	const [targets] = useState(videos);
	const [items, setItems] = useState<Item[]>(() => targets.map((video) => ({ video, state: "loading" })));
	const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
	const [isRunning, setIsRunning] = useState(false);
	const [hasRun, setHasRun] = useState(false);
	const isMounted = useRef(true);

	// hamkubby-server의 분당 100회 제한 안에서 처리한다. 확인은 1회, 확정은 2회를 쓴다.
	const isLarge = targets.length > 25;
	const diffInterval = isLarge ? 800 : 250;
	const confirmInterval = isLarge ? 1700 : 250;

	const update = (videoId: string, next: (item: Item) => Item) =>
		setItems((previous) => previous.map((item) => (item.video.videoId === videoId ? next(item) : item)));

	useEffect(() => {
		isMounted.current = true;
		let isCancelled = false;
		void (async () => {
			for (const video of targets) {
				if (isCancelled) return;
				if (video.status !== "drafted") {
					const message = video.status === "confirmed" ? "이미 확정함" : "검수할 초안 없음";
					update(video.videoId, () => ({ video, state: "skipped", message }));
					continue;
				}
				const [response] = await Promise.all([
					fetchServer<DefaultResponseData<TimelineDiff>, "admin">("admin", `${TIMELINE_API}/videos/${video.videoId}/diff`),
					wait(diffInterval),
				]);
				if (isCancelled) return;
				const diff = response.status === 200 ? response.data?.data : undefined;
				const message = diff ? skipReason(diff) : response.data?.msg || "변경 내용을 불러오지 못했습니다.";
				update(video.videoId, () =>
					diff && message === null
						? { video, state: "ready", diff }
						: { video, state: "skipped", message: message ?? "" },
				);
			}
		})();
		return () => {
			isCancelled = true;
			isMounted.current = false;
		};
		// 창을 열 때 한 번만 확인한다.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const loadingCount = items.filter((item) => item.state === "loading").length;
	const readyCount = items.filter((item) => item.state === "ready").length;
	const doneCount = items.filter((item) => item.state === "done").length;
	const selected = items.flatMap((item) =>
		item.state === "ready" && !unchecked.has(item.video.videoId) ? [item] : [],
	);

	const run = async () => {
		setIsRunning(true);
		setHasRun(true);
		for (const { video, diff } of selected) {
			if (!isMounted.current) return;
			const body: TimelineConfirmInput = {
				revision: diff.revision,
				complete: true,
				selection: { adds: diff.adds.map((item) => item.rowId), updates: [], deletes: [] },
			};
			const [response] = await Promise.all([
				fetchServer<DefaultResponseData<TimelineConfirmResult>, "admin">(
					"admin",
					`${TIMELINE_API}/videos/${video.videoId}/confirm`,
					// 서버가 확인과 반영을 이어서 하므로 기본 제한보다 길게 기다린다.
					{ method: "POST", body, timeout: 45000 },
				),
				wait(confirmInterval),
			]);
			const result = response.status === 200 ? response.data?.data : undefined;
			update(video.videoId, () =>
				result?.marked
					? { video, state: "done", message: `추가 ${result.added}개` }
					: {
							video,
							state: "failed",
							message:
								response.data?.msg || "결과를 확인하지 못했습니다. 상세 화면에서 다시 확정해 주세요. 중복되지 않습니다.",
						},
			);
			// 서버나 연결 문제면 나머지도 실패하므로 멈춘다. 남은 영상은 그대로 다시 시도할 수 있다.
			if (!result && (response.status >= 500 || response.status === 408 || response.status === 429)) break;
		}
		if (isMounted.current) setIsRunning(false);
	};

	const close = () => {
		if (!isRunning) onClose(hasRun);
	};
	const badge = (item: Item) => {
		if (item.state === "done") return <Badge colorScheme="green">확정함</Badge>;
		if (item.state === "failed") return <Badge colorScheme="red">실패</Badge>;
		if (item.state === "skipped") return <Badge colorScheme="yellow">건너뜀</Badge>;
		return null;
	};

	return (
		<Modal isOpen onClose={close} size="2xl" scrollBehavior="inside" closeOnOverlayClick={false}>
			<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
			<AdminModalContent>
				<ModalHeader>
					선택 영상 확정
					<Text fontSize="sm" color={mutedColor} fontWeight="400" role="status">
						{loadingCount
							? `변경 내용 확인 중 ${items.length - loadingCount} / ${items.length}`
							: `확정 가능 ${readyCount}개 · 확정함 ${doneCount}개 · 건너뜀·실패 ${items.length - readyCount - doneCount}개`}
					</Text>
					{(loadingCount > 0 || isRunning) && (
						<Progress mt={3} size="xs" rounded="full" colorScheme="purple" isIndeterminate aria-label="처리 중" />
					)}
				</ModalHeader>
				<ModalCloseButton isDisabled={isRunning} />
				<ModalBody>
					<Text fontSize="sm" color={mutedColor} mb={3}>
						자동으로 잘못 연결된 곡은 걸러지지 않습니다. 직접 확인한 영상만 확정해 주세요.
					</Text>
					{items.map((item) => {
						const { video } = item;
						const title = video.title ?? video.videoId;
						return (
							<Flex key={video.videoId} gap={3} py={3} borderTop="1px solid" borderColor={borderColor} align="flex-start">
								{item.state === "ready" && (
									<Checkbox
										mt="3px"
										aria-label={`${title} 확정`}
										isDisabled={isRunning}
										isChecked={!unchecked.has(video.videoId)}
										onChange={() =>
											setUnchecked((previous) => {
												const next = new Set(previous);
												if (!next.delete(video.videoId)) next.add(video.videoId);
												return next;
											})
										}
									/>
								)}
								<Box flex={1} minW={0}>
									<Flex gap={2} align="center">
										<CustomLink
											href={`/admin/song-timeline/${video.videoId}`}
											target="_blank"
											fontSize="sm"
											fontWeight="semibold"
											noOfLines={1}
										>
											{title}
										</CustomLink>
										{badge(item)}
									</Flex>
									{item.state === "loading" && (
										<Text fontSize="xs" color={mutedColor}>
											확인 중
										</Text>
									)}
									{item.state === "ready" && (
										<>
											<Text fontSize="xs" color={mutedColor}>
												{item.diff.broadcastDate} · 추가 {item.diff.adds.length}개 · 이미 같은 기록 {item.diff.unchangedCount}개
												{!video.draftEditedAt && " · 편집한 적 없음"}
											</Text>
											{item.diff.adds.length > 0 && (
												<Text fontSize="xs" mt={1}>
													{item.diff.adds
														.map(
															(add) =>
																`${formatStart(add.start)} ${item.diff.songs.find((song) => song.id === add.hamkubbyId)?.title ?? `곡 #${add.hamkubbyId}`}`,
														)
														.join(", ")}
												</Text>
											)}
										</>
									)}
									{"message" in item && (
										<Text fontSize="xs" color={item.state === "done" ? mutedColor : "#edbc83"}>
											{item.message}
										</Text>
									)}
								</Box>
							</Flex>
						);
					})}
					<Text fontSize="xs" color={mutedColor} mt={4}>
						확정하면 저장된 댓글 원문과 노래가 아닌 행이 지워집니다. 확정한 뒤에도 고쳐서 다시 확정할 수 있습니다.
					</Text>
					<Text fontSize="xs" color="#edbc83" mt={2}>
						{SONGBOOK_REFRESH_NOTICE}
					</Text>
				</ModalBody>
				<ModalFooter gap={2}>
					<Button size="sm" variant="ghost" onClick={close} isDisabled={isRunning}>
						{hasRun ? "닫기" : "취소"}
					</Button>
					<Button
						size="sm"
						colorScheme="purple"
						isDisabled={loadingCount > 0 || !selected.length}
						isLoading={isRunning}
						loadingText={`남은 영상 ${selected.length}개`}
						onClick={() => void run()}
					>
						{selected.length}개 영상 확정
					</Button>
				</ModalFooter>
			</AdminModalContent>
		</Modal>
	);
}
