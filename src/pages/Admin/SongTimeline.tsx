import { AdminPageHeader } from "@/components/AdminPageHeader";
import { AdminTableHeight, useAdminTableHeight } from "@/components/AdminTableHeight";
import { CustomLink } from "@/components/Link";
import { formatUtcToKst } from "@/lib/functions/date";
import { DefaultResponseData } from "@/lib/functions/fetch";
import useColor from "@/lib/hooks/useColor";
import { useServerMutation, useServerQuery } from "@/lib/hooks/useServerApi";
import { useTimelineJob } from "@/lib/hooks/useTimelineJob";
import { TIMELINE_API, timelineStatuses, TimelineVideoListItem, TimelineVideoStatus } from "@/lib/timeline";
import {
	Alert, AlertIcon, Badge, Box, Button, Checkbox, Flex, FormControl, FormLabel, Select, Table, TableContainer, Tbody, Td, Text, Th, Thead, Tr, useToast,
} from "@chakra-ui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FiCheck, FiCheckSquare, FiDownload, FiRefreshCw } from "react-icons/fi";
import { useSearchParams } from "react-router-dom";
import BulkConfirmModal from "./SongTimeline/BulkConfirmModal";
import JobPanel from "./SongTimeline/JobPanel";

// 한 번에 다시 수집할 수 있는 최대 개수와 같다.
const PAGE_SIZE = 50;
const NO_DATE = "no_date";
const statusKeys = Object.keys(timelineStatuses) as TimelineVideoStatus[];

export function SongTimeline() {
	const { bgCard, borderColor, headerBg, fieldHoverBgColor, mutedColor } = useColor();
	const toast = useToast();
	const [tableHeight, setTableHeight] = useAdminTableHeight("song-timeline");
	// 상세에서 돌아와도 보던 목록이 남도록 조건을 주소에 둔다.
	const [params, setParams] = useSearchParams();
	const filter = params.get("filter") ?? "drafted";
	const order = params.get("order") === "asc" ? "asc" : "desc";
	const page = Math.max(1, Number(params.get("page")) || 1);
	const [selected, setSelected] = useState<string[]>([]);
	const [confirming, setConfirming] = useState<TimelineVideoListItem[] | null>(null);
	const queryClient = useQueryClient();
	const job = useTimelineJob();

	const query = new URLSearchParams({ order, limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
	if (filter === NO_DATE) query.set("missingDate", "true");
	else if (filter !== "all") query.set("status", filter);
	const api = `${TIMELINE_API}/videos?${query}`;
	const videos = useServerQuery<DefaultResponseData<{ total: number; items: TimelineVideoListItem[] }>, "admin">({
		version: "admin",
		api,
		queryOptions: { retry: false },
	});
	const collect = useServerMutation<DefaultResponseData<{ targetCount: number }>, { kind: "backfill"; videoIds: string[]; recollect: true }, "admin">({
		version: "admin",
		api: `${TIMELINE_API}/jobs`,
	});
	const isExcludedList = filter === "excluded";
	const classify = useServerMutation<DefaultResponseData<{ changed: number }>, { videoIds: string[]; excluded: boolean }, "admin">({
		version: "admin",
		api: `${TIMELINE_API}/videos/classify`,
	});
	const items = videos.data?.data.items ?? [];
	const total = videos.data?.data.total;
	const pageCount = Math.max(1, Math.ceil((total ?? 0) / PAGE_SIZE));

	const update = (changes: Record<string, string>) => setParams((previous) => {
		const next = new URLSearchParams(previous);
		Object.entries(changes).forEach(([key, value]) => next.set(key, value));
		return next;
	}, { replace: true });

	useEffect(() => setSelected([]), [api]);
	useEffect(() => {
		if (total !== undefined && page > pageCount) setParams((previous) => {
			const next = new URLSearchParams(previous);
			next.set("page", String(pageCount));
			return next;
		}, { replace: true });
	}, [total, page, pageCount, setParams]);

	const handleCollect = () => {
		if (!confirm(`선택한 ${selected.length}개 영상의 댓글을 새로 받아 초안을 만듭니다.\n편집했거나 확정한 영상은 건너뜁니다.`)) return;
		collect.mutate({ kind: "backfill", videoIds: selected, recollect: true }, {
			onSuccess: ({ data }) => {
				toast({ description: data.targetCount ? `${data.targetCount}개 영상 수집을 시작했습니다.` : "수집할 영상이 없습니다. 편집했거나 확정한 영상입니다.", status: data.targetCount ? "success" : "info" });
				setSelected([]);
				void job.refetch();
			},
			onError: (error) => toast({ description: error.message, status: "error" }),
		});
	};

	const handleClassify = () => {
		const message = isExcludedList
			? `선택한 ${selected.length}개 영상을 다시 수집·검수 대상으로 되돌립니다.`
			: `선택한 ${selected.length}개 영상을 ‘직접 처리함’으로 분류합니다.\n수집과 검수에서 빠지며, 언제든 되돌릴 수 있습니다. 확정한 영상은 바뀌지 않습니다.`;
		if (!confirm(message)) return;
		classify.mutate({ videoIds: selected, excluded: !isExcludedList }, {
			onSuccess: ({ data }) => {
				toast({ description: `${data.changed}개 영상을 옮겼습니다.`, status: "success" });
				setSelected([]);
				void videos.refetch();
				void job.refetch();
			},
			onError: (error) => toast({ description: error.message, status: "error" }),
		});
	};

	const countLabel = (status: TimelineVideoStatus) => {
		const count = job.status?.videoCounts[status];
		return `${timelineStatuses[status].label}${job.status ? ` (${count ?? 0})` : ""}`;
	};

	return (
		<Box>
			<AdminPageHeader title="타임라인 검수" description="다시보기 댓글의 타임라인을 모아 가창 기록 초안을 만들고 고칩니다."
				actions={
					<>
						<Button size="sm" variant="outline" leftIcon={<FiCheckSquare />} onClick={handleClassify}
							isDisabled={!selected.length || filter === "confirmed"} isLoading={classify.isPending}>
							{isExcludedList ? "분류 되돌리기" : "직접 처리함으로 분류"}{selected.length ? ` (${selected.length})` : ""}
						</Button>
						<Button size="sm" leftIcon={<FiDownload />} colorScheme="purple" onClick={handleCollect}
							isDisabled={!selected.length || isExcludedList || filter === "confirmed" || job.running || job.status?.job?.status === "paused"} isLoading={collect.isPending}>
							선택 영상 수집{selected.length ? ` (${selected.length})` : ""}
						</Button>
						<Button size="sm" leftIcon={<FiCheck />} colorScheme="green" onClick={() => setConfirming(items.filter((item) => selected.includes(item.videoId)))}
							isDisabled={!items.some((item) => item.status === "drafted" && selected.includes(item.videoId)) || job.running}>
							선택 영상 확정{selected.length ? ` (${selected.length})` : ""}
						</Button>
						<Button size="sm" leftIcon={<FiRefreshCw />} isLoading={videos.isFetching} onClick={() => { void videos.refetch(); void job.refetch(); }}>
							새로고침
						</Button>
					</>
				}>
				<Flex gap={3} wrap="wrap" align="flex-end">
					<FormControl w={{ base: "full", sm: "200px" }}>
						<FormLabel htmlFor="timeline-filter" fontSize="sm">상태</FormLabel>
						<Select id="timeline-filter" size="sm" value={filter} onChange={(event) => update({ filter: event.target.value, page: "1" })}>
							<option value="all">전체</option>
							{statusKeys.map((status) => <option key={status} value={status}>{countLabel(status)}</option>)}
							<option value={NO_DATE}>날짜 확인 필요</option>
						</Select>
					</FormControl>
					<FormControl w={{ base: "full", sm: "160px" }}>
						<FormLabel htmlFor="timeline-order" fontSize="sm">방송 날짜</FormLabel>
						<Select id="timeline-order" size="sm" value={order} onChange={(event) => update({ order: event.target.value, page: "1" })}>
							<option value="desc">최신순</option>
							<option value="asc">오래된순</option>
						</Select>
					</FormControl>
					<AdminTableHeight value={tableHeight} onChange={setTableHeight} />
				</Flex>
			</AdminPageHeader>
			<JobPanel job={job} />
			{confirming && (
				<BulkConfirmModal videos={confirming} onClose={(changed) => {
					setConfirming(null);
					if (!changed) return;
					setSelected([]);
					void videos.refetch();
					void job.refetch();
					void queryClient.invalidateQueries({
						predicate: ({ queryKey }) => queryKey[1] === "/histories" || (typeof queryKey[1] === "string" && queryKey[1].startsWith(`${TIMELINE_API}/videos/`)),
					});
				}} />
			)}
			{videos.isError && (
				<Alert status="error" rounded="xl" mb={4}><AlertIcon />목록을 불러오지 못했습니다. {videos.error.message}</Alert>
			)}
			<TableContainer bg={bgCard} border="1px solid" borderColor={borderColor} rounded="xl" maxH={`${tableHeight}px`} overflowY="auto"
				sx={{ touchAction: "pan-x pan-y", WebkitOverflowScrolling: "touch" }}>
				<Table size="sm" minW="900px" aria-label="타임라인 영상 목록">
					<Thead bg={headerBg} position="sticky" top={0} zIndex={1}>
						<Tr>
							<Th w="44px" px={3}>
								<Checkbox aria-label="이 페이지 전체 선택" isChecked={items.length > 0 && selected.length === items.length}
									isIndeterminate={selected.length > 0 && selected.length < items.length}
									onChange={(event) => setSelected(event.target.checked ? items.map((item) => item.videoId) : [])} />
							</Th>
							<Th w="120px">방송 날짜</Th>
							<Th>영상</Th>
							<Th w="130px">상태</Th>
							<Th w="80px" isNumeric>노래</Th>
							<Th w="80px" isNumeric>미확인</Th>
							<Th w="100px" isNumeric>기존 기록</Th>
							<Th w="120px">원문 만료</Th>
						</Tr>
					</Thead>
					<Tbody>
						{items.map((item) => {
							const status = timelineStatuses[item.status];
							const hasRows = item.rowCount > 0;
							return (
								<Tr key={item.videoId} _hover={{ bg: fieldHoverBgColor }}>
									<Td px={3}>
										<Checkbox aria-label={`${item.title ?? item.videoId} 선택`} isChecked={selected.includes(item.videoId)}
											onChange={(event) => setSelected((previous) => event.target.checked ? [...previous, item.videoId] : previous.filter((id) => id !== item.videoId))} />
									</Td>
									<Td>{item.broadcastDate ?? <Badge colorScheme="orange">날짜 확인</Badge>}</Td>
									<Td maxW="420px">
										<CustomLink href={`/admin/song-timeline/${item.videoId}?${params}`} display="block" noOfLines={1} whiteSpace="normal" py={1}>
											{item.title ?? item.videoId}
										</CustomLink>
									</Td>
									<Td>
										<Flex gap={1} wrap="wrap">
											<Badge colorScheme={status.color}>{status.label}</Badge>
											{item.draftEditedAt && (item.status === "confirmed" ? <Badge colorScheme="orange">확정 후 수정</Badge> : <Badge colorScheme="blue">편집함</Badge>)}
											{item.commentChanged && <Badge colorScheme="yellow">댓글 변경됨</Badge>}
										</Flex>
									</Td>
									<Td isNumeric>{hasRows ? item.songCount : "—"}</Td>
									<Td isNumeric fontWeight={item.unknownCount ? "bold" : undefined} color={item.unknownCount ? "#edbc83" : undefined}>{hasRows ? item.unknownCount : "—"}</Td>
									<Td isNumeric>{hasRows ? `${item.linkedCount}개 연결` : "—"}</Td>
									<Td color={mutedColor}>{item.commentsExpireAt ? formatUtcToKst(item.commentsExpireAt, "date") : "—"}</Td>
								</Tr>
							);
						})}
					</Tbody>
				</Table>
				{!videos.isPending && !videos.isError && !items.length && (
					<Flex h="180px" align="center" justify="center" px={4}><Text color={mutedColor}>조건에 맞는 영상이 없습니다.</Text></Flex>
				)}
			</TableContainer>
			<Flex justify="space-between" align="center" mt={4} gap={3} wrap="wrap">
				<Text fontSize="sm" color={mutedColor}>총 {total?.toLocaleString("ko-KR") ?? "—"}개</Text>
				<Flex align="center" gap={3}>
					<Button size="sm" isDisabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>이전</Button>
					<Text fontSize="sm">{page} / {pageCount}</Text>
					<Button size="sm" isDisabled={page >= pageCount} onClick={() => update({ page: String(page + 1) })}>다음</Button>
				</Flex>
			</Flex>
		</Box>
	);
}
