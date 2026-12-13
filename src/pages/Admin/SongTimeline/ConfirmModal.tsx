import { AdminModalContent } from "@/components/Modal";
import { DefaultResponseData } from "@/lib/functions/fetch";
import useColor from "@/lib/hooks/useColor";
import { useServerMutation, useServerQuery } from "@/lib/hooks/useServerApi";
import {
	formatStart,
	SONGBOOK_REFRESH_NOTICE,
	TIMELINE_API,
	TimelineConfirmInput,
	TimelineConfirmResult,
	TimelineDetail,
	TimelineDiff,
	TimelineDiffField,
} from "@/lib/timeline";
import {
	Alert,
	AlertIcon,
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
	Skeleton,
	Text,
	useToast,
} from "@chakra-ui/react";
import { ReactNode, useState } from "react";

interface ConfirmModalProps {
	videoId: string;
	onClose: () => void;
	onConfirmed: (detail: TimelineDetail) => void;
}

const fieldLabels: Record<TimelineDiffField, string> = {
	hamkubbyId: "곡",
	sungOn: "방송 날짜",
	start: "시작",
	end: "종료",
	memo: "비고",
	is3dRendered: "3D",
	isActive: "활성 여부",
	youtubeVideoId: "영상 ID",
};
const heldReasons = {
	unknown: "미확인",
	no_song: "곡 미연결",
	song_deleted: "노래책에서 삭제된 곡",
	broken_link: "연결한 기록이 없어짐",
};

/** 확정 전에 가창 기록이 어떻게 바뀌는지 보여 주고, 고른 것만 반영한다. */
export default function ConfirmModal({ videoId, onClose, onConfirmed }: ConfirmModalProps) {
	const { mutedColor, borderColor } = useColor();
	const toast = useToast();
	const api = `${TIMELINE_API}/videos/${videoId}`;
	const [unchecked, setUnchecked] = useState<ReadonlySet<string>>(new Set());
	const [dropHeld, setDropHeld] = useState(false);
	const query = useServerQuery<DefaultResponseData<TimelineDiff>, "admin">({
		version: "admin",
		api: `${api}/diff`,
		queryOptions: { retry: false, gcTime: 0, staleTime: Infinity, refetchOnReconnect: false },
	});
	const confirmVideo = useServerMutation<
		DefaultResponseData<TimelineConfirmResult>,
		TimelineConfirmInput,
		"admin"
	>({
		version: "admin",
		api: `${api}/confirm`,
		mutationOptions: {
			onSuccess: ({ msg, data }) => {
				toast({ description: msg, status: data.marked ? "success" : "warning", duration: data.marked ? 4000 : 9000 });
				if (data.detail) onConfirmed(data.detail);
				else void query.refetch();
			},
			onError: (error) => {
				toast({ description: error.message, status: "error", duration: 6000 });
				void query.refetch();
			},
		},
	});

	const diff = query.data?.data;
	const songName = (id: number) => {
		const song = diff?.songs.find((item) => item.id === id);
		return song ? `${song.title} / ${song.artist}` : `곡 #${id}`;
	};
	const formatValue = (field: TimelineDiffField, value: string | number | boolean | null) => {
		if (value === null || value === "") return "없음";
		if (field === "hamkubbyId") return songName(Number(value));
		if (field === "start" || field === "end") return formatStart(Number(value));
		if (field === "youtubeVideoId") return "이 영상";
		if (field === "is3dRendered") return value ? "켜짐" : "꺼짐";
		if (field === "isActive") return value ? "활성" : "비활성";
		return String(value);
	};
	const isChecked = (key: string) => !unchecked.has(key);
	const toggle = (key: string) =>
		setUnchecked((previous) => {
			const next = new Set(previous);
			if (!next.delete(key)) next.add(key);
			return next;
		});

	const complete = diff ? !diff.held.length || dropHeld : false;
	const selection: TimelineConfirmInput["selection"] = {
		adds: diff?.adds.filter((item) => isChecked(`add-${item.rowId}`)).map((item) => item.rowId) ?? [],
		updates:
			diff?.updates.flatMap((item) => {
				const fields = item.changes
					.map((change) => change.field)
					.filter((field) => isChecked(`update-${item.recordId}-${field}`));
				return fields.length ? [{ recordId: item.recordId, fields }] : [];
			}) ?? [],
		deletes: diff?.deletes.filter((item) => isChecked(`delete-${item.recordId}`)).map((item) => item.recordId) ?? [],
	};
	const selectedCount = selection.adds.length + selection.updates.length + selection.deletes.length;

	const section = (title: string, count: number, color: string, children: ReactNode) =>
		count > 0 && (
			<Box as="section" aria-label={title} mb={6}>
				<Flex align="center" gap={2} mb={1}>
					<Text fontWeight="semibold">{title}</Text>
					<Badge colorScheme={color}>{count}</Badge>
				</Flex>
				{children}
			</Box>
		);

	return (
		<Modal isOpen onClose={onClose} size="2xl" scrollBehavior="inside">
			<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
			<AdminModalContent>
				<ModalHeader>
					가창 기록에 반영
					{diff && (
						<Text fontSize="sm" color={mutedColor} fontWeight="400">
							방송 날짜 {diff.broadcastDate} · 이미 같은 기록 {diff.unchangedCount}개
						</Text>
					)}
				</ModalHeader>
				<ModalCloseButton />
				<ModalBody>
					{query.isPending && <Skeleton h="160px" rounded="lg" />}
					{query.isError && (
						<Alert status="error" rounded="lg">
							<AlertIcon />
							{query.error.message}
						</Alert>
					)}
					{diff && (
						<>
							{section(
								"새로 추가",
								diff.adds.length,
								"green",
								diff.adds.map((item) => (
									<Checkbox
										key={item.rowId}
										display="flex"
										py={2}
										borderTop="1px solid"
										borderColor={borderColor}
										isChecked={isChecked(`add-${item.rowId}`)}
										onChange={() => toggle(`add-${item.rowId}`)}
									>
										<Text fontSize="sm">
											{formatStart(item.start)}
											{item.end !== null && ` ~ ${formatStart(item.end)}`} {songName(item.hamkubbyId)}
											{item.is3dRendered && <Badge ml={2}>3D</Badge>}
											{!item.isActive && <Badge ml={2} colorScheme="orange">비활성</Badge>}
											{item.memo && (
												<Text as="span" color={mutedColor}>
													{" "}
													· {item.memo}
												</Text>
											)}
										</Text>
									</Checkbox>
								)),
							)}
							{section(
								"기존 기록 수정",
								diff.updates.length,
								"blue",
								diff.updates.map((item) => {
									// 고른 변경만 반영했을 때의 시작·종료 시간
									const record = diff.records.find((entry) => entry.id === item.recordId);
									const resultOf = (field: "start" | "end") => {
										const change = item.changes.find((entry) => entry.field === field);
										return change && isChecked(`update-${item.recordId}-${field}`)
											? Number(change.after)
											: (record?.[field] ?? null);
									};
									const start = resultOf("start");
									const end = resultOf("end");
									return (
										<Box key={item.recordId} py={2} borderTop="1px solid" borderColor={borderColor}>
											<Text fontSize="sm" fontWeight="semibold">
												{formatStart(item.start)} {songName(item.hamkubbyId)}
											</Text>
											{item.changes.map(({ field, before, after }) => {
												const key = `update-${item.recordId}-${field}`;
												return (
													<Checkbox key={field} display="flex" mt={1} isChecked={isChecked(key)} onChange={() => toggle(key)}>
														<Text fontSize="sm">
															{fieldLabels[field]}: <s>{formatValue(field, before)}</s> → {formatValue(field, after)}
														</Text>
													</Checkbox>
												);
											})}
											{start !== null && end !== null && end <= start && (
												<Text mt={1} fontSize="sm" color="#edbc83">
													종료 시간({formatStart(end)})이 시작 시간({formatStart(start)})보다 늦지 않습니다.
												</Text>
											)}
										</Box>
									);
								}),
							)}
							{section(
								"삭제",
								diff.deletes.length,
								"red",
								<>
									<Text fontSize="xs" color={mutedColor} mb={1}>
										전에 이 화면에서 확정했지만 지금 초안에는 없는 기록입니다. 직접 입력한 기록은 지우지 않습니다.
									</Text>
									{diff.deletes.map((item) => (
										<Checkbox
											key={item.recordId}
											display="flex"
											py={2}
											borderTop="1px solid"
											borderColor={borderColor}
											isChecked={isChecked(`delete-${item.recordId}`)}
											onChange={() => toggle(`delete-${item.recordId}`)}
										>
											<Text fontSize="sm">
												{formatStart(item.start ?? 0)} {songName(item.hamkubbyId)}
											</Text>
										</Checkbox>
									))}
								</>,
							)}
							{section(
								"보류",
								diff.held.length,
								"yellow",
								<>
									{diff.held.map((item) => (
										<Text key={item.rowId} fontSize="sm" py={1} color={mutedColor}>
											{formatStart(item.start)} · {heldReasons[item.reason]}
										</Text>
									))}
									<Checkbox mt={3} isChecked={dropHeld} onChange={(event) => setDropHeld(event.target.checked)}>
										<Text fontSize="sm">보류한 행을 초안에서 지우고 확정됨으로 바꾸기</Text>
									</Checkbox>
									<Text fontSize="xs" color={mutedColor} mt={1}>
										체크하지 않으면 위의 변경만 반영하고, 영상은 미검수로 남겨 나중에 이어서 할 수 있습니다.
									</Text>
								</>,
							)}
							{!diff.adds.length && !diff.updates.length && !diff.deletes.length && (
								<Text fontSize="sm" color={mutedColor}>
									가창 기록에서 바뀌는 것이 없습니다.
								</Text>
							)}
							{complete && (
								<Text fontSize="xs" color={mutedColor} mt={4}>
									확정하면 저장된 댓글 원문과 노래가 아닌 행이 지워집니다. 곡과 시간은 확정한 뒤에도 고쳐서 다시 확정할 수
									있습니다.
								</Text>
							)}
							{selectedCount > 0 && (
								<Text fontSize="xs" color="#edbc83" mt={2}>
									{SONGBOOK_REFRESH_NOTICE}
								</Text>
							)}
						</>
					)}
				</ModalBody>
				<ModalFooter gap={2}>
					<Button size="sm" variant="ghost" onClick={onClose}>
						취소
					</Button>
					<Button
						size="sm"
						colorScheme="purple"
						isDisabled={!diff || query.isFetching || (!complete && !selectedCount)}
						isLoading={confirmVideo.isPending}
						onClick={() => diff && confirmVideo.mutate({ revision: diff.revision, complete, selection })}
					>
						{selectedCount ? `${selectedCount}건 반영` : "반영 없이"}
						{complete ? (selectedCount ? "하고 확정" : " 확정") : ""}
					</Button>
				</ModalFooter>
			</AdminModalContent>
		</Modal>
	);
}
