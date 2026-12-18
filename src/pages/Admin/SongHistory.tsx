import { AdminTableHeight, useAdminTableHeight } from "@/components/AdminTableHeight";
import { AdminPageHeader } from "@/components/AdminPageHeader";
import { AdminModalContent } from "@/components/Modal";
import { CustomLink } from "@/components/Link";
import { displayPriority } from "@/lib/functions/display";
import { formatUtcToKst } from "@/lib/functions/date";
import { createHistoryId, formatDateToYYYYMMDD, formatTime, parseTimeToSeconds } from "@/lib/functions/etc";
import { normalizeKeyword } from "@/lib/functions/normalized";
import { createSongSearch } from "@/lib/functions/search";
import { youtube } from "@/lib/functions/platforms";
import VALIDATION from "@/lib/functions/validation";
import { useServerMutation, useServerQuery } from "@/lib/hooks/useServerApi";
import { type SongHistory as SongHistoryType } from "@/lib/types";
import {
	Badge,
	Box,
	Button,
	Checkbox,
	CloseButton,
	Divider,
	Flex,
	FormControl,
	FormLabel,
	Grid,
	HStack,
	Icon,
	IconButton,
	Input,
	InputGroup,
	InputRightElement,
	List,
	ListItem,
	Modal,
	ModalBody,
	ModalCloseButton,
	ModalFooter,
	ModalHeader,
	ModalOverlay,
	NumberDecrementStepper,
	NumberIncrementStepper,
	NumberInput,
	NumberInputField,
	NumberInputStepper,
	Select,
	Spacer,
	Stack,
	Switch,
	Text,
	VStack,
	useOutsideClick,
	useToast,
} from "@chakra-ui/react";
import { Token } from "@chakra-ui/styled-system/dist/types/utils/types";
import { useVirtualizer } from "@tanstack/react-virtual";
import * as CSS from "csstype";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { FiEdit, FiPlus, FiRefreshCw, FiSettings } from "react-icons/fi";
import { MdDelete, MdKeyboardArrowDown, MdKeyboardArrowUp, MdOpenInNew } from "react-icons/md";
import { VscWarning } from "react-icons/vsc";
import { DefaultResponseData } from "../../lib/functions/fetch";
import useColor from "../../lib/hooks/useColor";
import { Genre } from "./Songbook";
import BulkActionBar from "./SongHistory/BulkActionBar";
import BulkUpdateModal from "./SongHistory/BulkModal";
import { findHistoryIssues, historyIssues, type HistoryIssue } from "./SongHistory/issues";

interface MinifiedSongData {
	i: number;
	tl: string;
	a: string;
	g: Genre;
	iof: boolean;
	ia: boolean;
}
interface SongHistory extends SongHistoryType {
	title?: string;
	artist?: string;
}

//? id, sungAt, youtubeVideoId, start, end, memo, hamkubby_id, historyId, priority, isActive

export function SongHistoryComponent() {
	const [historyData, setHistoryData] = useState<SongHistory[]>([]);
	const [tableHeight, setTableHeight] = useAdminTableHeight("song-history");

	// 필터 상태
	const [searchQuery, setSearchQuery] = useState("");
	const [sort, setSort] = useState<string>("sungAt_desc");
	const [issueFilter, setIssueFilter] = useState<HistoryIssue | "">("");

	// 모달 (에디터) 상태
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingHistory, setEditingHistory] = useState<SongHistory | null>(null);
	const [editingIndex, setEditingIndex] = useState<number | null>(null);

	const [isTimeFormat, setIsTimeFormat] = useState<boolean>(true);
	const [timeStrStart, setTimeStrStart] = useState<string>("");
	const [timeStrEnd, setTimeStrEnd] = useState<string>("");
	const [isEndLinked, setIsEndLinked] = useState(false);
	const linkedDurationRef = useRef<number | null>(null);

	const [songbookSelectorValue, setSongbookSelectorValue] = useState("");
	const selectorRef = useRef(null);
	const [isSelectorOpen, setIsSelectorOpen] = useState<boolean>(false);
	const [highlightedIndex, setHighlightedIndex] = useState(0);

	const [isEditingMode, setIsEditingMode] = useState(false);
	const [isBulkModalOn, setIsBulkModalOn] = useState(false);
	const [bulkEditingIndex, setBulkEditingIndex] = useState<number[]>([]);
	const [isDragging, setIsDragging] = useState(false);
	const [draggingType, setDraggingType] = useState<"check" | "uncheck">("check");
	const [isActionBarOpen, setIsActionBarOpen] = useState(false);

	// MARK: - Hooks
	const toast = useToast();
	const {
		bgCard,
		borderColor,
		headerBg,
		fieldHoverBgColor,
		alternateRowBg,
		selectedRowBg,
		selectedRowHoverBg,
		mutedColor,
	} = useColor();
	const getAllSongbookData = useServerQuery<DefaultResponseData<MinifiedSongData[]>>({
		version: "admin",
		api: "/songbook/minify",
	});

	const getAllHistories = useServerQuery<DefaultResponseData<SongHistory[]>>({
		version: "admin",
		api: "/histories",
	});

	const createHistory = useServerMutation<DefaultResponseData<SongHistory>, SongHistory, "admin">({
		version: "admin",
		api: "/history",
		method: "POST",
	});
	const editHistory = useServerMutation<void, { id: number }, "admin">({
		version: "admin",
		api: "/history/:id",
		method: "PATCH",
	});
	const deleteHistory = useServerMutation<void, { id: number }, "admin">({
		version: "admin",
		api: "/history/:id",
		method: "DELETE",
	});

	const songbookMap = useMemo(() => {
		const data = getAllSongbookData.data?.data || [];
		return new Map(data.map((item) => [item.i, item]));
	}, [getAllSongbookData]);

	const getSongbookDataWithHistory = useMemo<MinifiedSongData | undefined>(() => {
		if (!editingHistory) return undefined;
		return songbookMap.get(editingHistory.hamkubby_id || -1);
	}, [editingHistory, songbookMap]);

	const issuesByHistory = useMemo(
		() => findHistoryIssues(historyData, getAllSongbookData.data ? songbookMap : null),
		[historyData, getAllSongbookData.data, songbookMap],
	);
	const issueCounts = useMemo(() => {
		const counts = new Map<HistoryIssue, number>();
		issuesByHistory.forEach((issues) => issues.forEach((issue) => counts.set(issue, (counts.get(issue) ?? 0) + 1)));
		return counts;
	}, [issuesByHistory]);

	// MARK: - filteredData
	const filteredData = useMemo(() => {
		return historyData
			.filter((his) => {
				if (issueFilter && !issuesByHistory.get(his)?.has(issueFilter)) return false;
				const songbookData = songbookMap.get(his.hamkubby_id || -1);
				const normalizedQuery = normalizeKeyword(searchQuery);

				// const matchLyric = filterSungAt !== "" ? !!his.sungAt === (filterLyric === "true") : true;
				const matchSearch =
					normalizeKeyword(songbookData?.tl || "").includes(normalizedQuery) ||
					normalizeKeyword(songbookData?.a || "").includes(normalizedQuery);
				return matchSearch;
			})
			.sort((a, b) => {
				switch (sort) {
					case "sungAt_desc": {
						const dateCompare = (b.sungAt || "").localeCompare(a.sungAt || "");
						if (dateCompare !== 0) return dateCompare;
						return (b.start || 0) - (a.start || 0);
					}
					case "sungAt_asc": {
						const dateCompare = (a.sungAt || "").localeCompare(b.sungAt || "");
						if (dateCompare !== 0) return dateCompare;
						return (a.start || 0) - (b.start || 0);
					}
					case "id_desc":
						return (b.id || 0) - (a.id || 0);
					case "id_asc":
						return (a.id || 0) - (b.id || 0);
					default:
						return 0;
				}
			});
	}, [historyData, searchQuery, songbookMap, sort, issueFilter, issuesByHistory]);

	// sungAt과 youtubeId가 일치하지 않는 개체가 있는 경우를 위한 set
	const invalidSungAtSet = useMemo(() => {
		const videoIdGroupMap = new Map<string, Set<string | null>>();

		// 걸러진 목록이 아니라 전체 기록으로 판단해야 필터를 켜도 표시가 달라지지 않는다.
		historyData.forEach((his) => {
			const sungAt = his.sungAt;
			if (!sungAt) return;

			if (!videoIdGroupMap.has(sungAt)) {
				videoIdGroupMap.set(sungAt, new Set());
			}

			const videoId = his.youtubeVideoId || null;
			videoIdGroupMap.get(sungAt)!.add(videoId);
		});

		const invalidSet = new Set<string>();

		videoIdGroupMap.forEach((videoIds, sungAt) => {
			if (videoIds.size > 1) {
				invalidSet.add(sungAt);
			}
		});

		return invalidSet;
	}, [historyData]);

	const parentRef = useRef<HTMLDivElement>(null);

	const handleRefreshTable = () => {
		getAllSongbookData.refetch();
		getAllHistories.refetch();
	};

	const handleEditingMode = () => {
		if (isEditingMode) {
			setBulkEditingIndex([]);
		}
		setIsEditingMode((prev) => !prev);
	};

	// 편집 창에 기록을 채운다. 시간 칸은 따로 들고 있으므로 기록을 바꿀 때마다 함께 바꿔야 한다.
	const openEditor = (index: number) => {
		const history = filteredData[index];
		if (!history) return;
		setTimeStrStart(isTimeFormat ? formatTime(history.start) || "00:00" : String(history.start || 0));
		setTimeStrEnd(
			isTimeFormat
				? formatTime(history.end)
				: history.end !== undefined && history.end !== null
					? String(history.end)
					: "",
		);
		setEditingHistory({ ...history, sungAt: formatDateToYYYYMMDD(history.sungAt || "") });
		setEditingIndex(index);
		setSongbookSelectorValue("");
		setIsSelectorOpen(false);
	};

	// 행 클릭 시 상세 모달 열기
	const handleRowClick = (index: number, id: number | undefined) => {
		if (!id) {
			toast({ status: "error", description: "ID가 존재하지 않습니다! 코드 또는 데이터에 이상이 있는 경우입니다!" });
			return;
		}

		if (isEditingMode) {
			setBulkEditingIndex((prev) =>
				draggingType === "uncheck" ? prev.filter((p) => p !== id) : prev.includes(id) ? prev : [...prev, id],
			);
		} else {
			openEditor(index);
			setIsModalOpen(true);
		}
	};

	const handleRowDelete = (id?: number) => {
		if (!id) return;
		if (confirm(`${id}번 데이터를 정말로 삭제하시겠습니까?`))
			deleteHistory.mutate(
				{ id },
				{
					onSuccess: () => {
						setHistoryData((prev) => {
							const idx = prev.findIndex((p) => p.id === id);
							prev.splice(idx, 1);
							return prev;
						});
					},
					onError: () => {
						toast({ description: "데이터 삭제 중 서버 에러 발생" });
					},
				},
			);
	};

	// 페이지 업/다운 핸들러
	const isPageStart = editingIndex === 0;
	const isPageEnd = editingIndex === filteredData.length - 1;

	const handleModalPageUp = () => {
		if (editingIndex === null || isPageStart) return;
		openEditor(editingIndex - 1);
	};
	const handleModalPageDown = () => {
		if (editingIndex === null || isPageEnd) return;
		openEditor(editingIndex + 1);
	};

	// 버튼 핸들러
	const handleAddNewHistory = () => {
		// 방송일은 한국 시간 정오를 기준으로 전환한다.
		const broadcastDate = new Date(Date.now() - 12 * 60 * 60 * 1000);
		const newSong: SongHistory = {
			sungAt: formatUtcToKst(broadcastDate.toISOString(), "date"),
			historyId: createHistoryId(),
			youtubeVideoId: "",
			start: 0,
			end: null,
			memo: "",
			priority: 0,
			isActive: true,
			is3dRendered: false,
		};
		setEditingHistory(newSong);
		setEditingIndex(-1); // -1은 신규 추가를 의미
		setTimeStrStart("00:00");
		setTimeStrEnd("");
		setIsModalOpen(true);
		setSongbookSelectorValue("");
		setIsSelectorOpen(false);
	};

	// 모달 내 저장 버튼
	const handleSaveEdit = () => {
		if (!editingHistory) return toast({ description: "정상적인 접근이 아닙니다. 처음부터 다시 시도해주세요." });

		if (editingHistory.sungAt === "") return toast({ description: "날짜가 입력되지 않았습니다." });

		// 로컬 텍스트 상태(timeStr)를 파싱하여 modalData의 실제 start, end(숫자)로 변환
		let finalStart = 0;
		let finalEnd: number | null = null;

		if (isTimeFormat) {
			finalStart = parseTimeToSeconds(timeStrStart) ?? 0;
			finalEnd = parseTimeToSeconds(timeStrEnd);
		} else {
			finalStart = Number(timeStrStart) || 0;
			finalEnd = timeStrEnd.trim() !== "" ? Number(timeStrEnd) : null;
		}

		const historyToSave = {
			...editingHistory,
			start: finalStart,
			end: finalEnd,
		};

		if (editingIndex === -1) {
			// 신규 추가
			createHistory.mutate(historyToSave, {
				onSuccess: (data) => {
					setHistoryData((prev) => [...prev, data.data]);
					setIsModalOpen(false);
					getAllHistories.refetch();
				},
				onError: () => {
					toast({ description: "영상 추가 중 서버 에러 발생" });
				},
			});
		} else {
			// 기존 데이터 수정
			editHistory.mutate(historyToSave as Required<SongHistory>, {
				onSuccess: () => {
					const targetOriginalHistory = filteredData[editingIndex!];
					setHistoryData((prev) =>
						prev.map((s) => {
							if (s === targetOriginalHistory) {
								return { ...editingHistory };
							}
							return s;
						}),
					);
					setIsModalOpen(false);
					getAllHistories.refetch();
				},
				onError: () => {
					toast({ description: "영상 편집 중 서버 에러 발생" });
				},
			});
		}
	};

	// MARK: - time text handler
	const handleChangeTimeText =
		(setState: (value: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
			const rawValue = e.target.value;

			// 한글 입력에 의한 글자 씹힘 방지
			if ((e.nativeEvent as any).isComposing) {
				setState(rawValue);
				return;
			}

			// 조합이 끝난 문자열에서 순수 숫자만 추출
			const nums = rawValue.replace(/[^0-9]/g, "");
			let finalValue = "";

			if (!isTimeFormat) {
				finalValue = nums;
				// setIsError(finalValue !== "" && !SEC_REGEX.test(finalValue));
			} else {
				const limitedNums = nums.slice(0, 6);
				const len = limitedNums.length;

				// 00:00:00 포맷팅
				if (len <= 2) {
					finalValue = limitedNums; // 예: 12
				} else if (len <= 4) {
					// 예: 123 -> 1:23 / 1234 -> 12:34
					finalValue = `${limitedNums.slice(0, len - 2)}:${limitedNums.slice(len - 2)}`;
				} else {
					// 예: 12345 -> 1:23:45 / 123456 -> 12:34:56
					finalValue = `${limitedNums.slice(0, len - 4)}:${limitedNums.slice(len - 4, len - 2)}:${limitedNums.slice(len - 2)}`;
				}

				// 특정 자리에서만 콜론 입력을 제한
				if (rawValue.endsWith(":") && (len === 2 || len === 4)) {
					finalValue += ":";
				}

				// 에러 검증
				// if (finalValue === "" || finalValue.length < 8) {
				// 	setIsError(false);
				// } else {
				// 	setIsError(!TIME_REGEX.test(finalValue));
				// }
			}

			setState(finalValue);
		};

	const toSeconds = (text: string) => (isTimeFormat ? parseTimeToSeconds(text) : text.trim() ? Number(text) : null);

	// 입력 중간값에 종료가 틀어지지 않도록 시작 칸에 들어올 때의 길이를 기준으로 삼는다.
	const handleStartFocus = () => {
		const end = toSeconds(timeStrEnd);
		const duration = end === null ? 0 : end - (toSeconds(timeStrStart) ?? 0);
		linkedDurationRef.current = duration > 0 ? duration : null;
	};

	const handleStartChange = (value: string) => {
		setTimeStrStart(value);
		if (!isEndLinked || linkedDurationRef.current === null) return;
		const end = (toSeconds(value) ?? 0) + linkedDurationRef.current;
		setTimeStrEnd(isTimeFormat ? formatTime(end) : String(end));
	};

	const handleToggleFormat = (checked: boolean) => {
		setIsTimeFormat(checked);

		// 현재 입력되어 있는 값을 기반으로 즉시 포맷팅 스왑
		const currentStartSec = isTimeFormat ? parseTimeToSeconds(timeStrStart) : Number(timeStrStart);
		const currentEndSec = isTimeFormat ? parseTimeToSeconds(timeStrEnd) : timeStrEnd ? Number(timeStrEnd) : undefined;

		if (checked) {
			// 초 -> MM:SS 전환
			setTimeStrStart(formatTime(currentStartSec) || "00:00");
			setTimeStrEnd(formatTime(currentEndSec));
		} else {
			// MM:SS -> 초 전환
			setTimeStrStart(String(currentStartSec || 0));
			setTimeStrEnd(currentEndSec !== undefined ? String(currentEndSec) : "");
		}
	};

	// Mark: - 묶음 편집을 위한 다중 선택 이벤트
	const handleMouseUp = () => {
		setIsDragging(false);
	};

	useEffect(() => {
		setIsActionBarOpen(bulkEditingIndex.length !== 0);
	}, [bulkEditingIndex]);

	// TODO: 드래그앤드롭으로 row 선택
	useEffect(() => {
		document.addEventListener("mouseup", handleMouseUp);

		return () => {
			document.removeEventListener("mouseup", handleMouseUp);
		};
	}, []);

	// Mark: - custom selector handler
	const searchSongbook = useMemo(
		() =>
			createSongSearch(
				(getAllSongbookData.data?.data ?? []).filter((item) => item.ia),
				(item) => ({ title: item.tl, artist: item.a }),
			),
		[getAllSongbookData.data?.data],
	);
	const availableOptions = useMemo(
		() => searchSongbook(songbookSelectorValue),
		[searchSongbook, songbookSelectorValue],
	);

	useEffect(() => {
		setHighlightedIndex(0);
	}, [availableOptions]);

	const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		setSongbookSelectorValue(e.target.value);
		setIsSelectorOpen(true);
	};

	const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		// 일부 브라우저는 조합 확정 시 isComposing 대신 keyCode 229를 전달한다.
		if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;

		if (!isSelectorOpen && songbookSelectorValue) setIsSelectorOpen(true);

		switch (e.key) {
			case "ArrowDown":
				e.preventDefault();
				setHighlightedIndex((prev) => Math.max(0, Math.min(prev + 1, availableOptions.length - 1)));
				break;
			case "ArrowUp":
				e.preventDefault();
				setHighlightedIndex((prev) => (prev < 1 ? prev : prev - 1));
				break;
			case "Enter": {
				e.preventDefault();
				const available = availableOptions[highlightedIndex];
				if (isSelectorOpen && available) {
					setIsSelectorOpen(false);
					setSongbookSelectorValue("");
					setEditingHistory((prev) => (prev ? { ...prev, hamkubby_id: available.i } : prev));
				}
				break;
			}
			case "Escape":
				setIsSelectorOpen(false);
				break;
			default:
				break;
		}
	};

	useOutsideClick({
		ref: selectorRef,
		handler: () => setIsSelectorOpen(false),
	});

	useEffect(() => {
		if (getAllHistories.data?.data) setHistoryData(getAllHistories.data.data);
	}, [getAllHistories.data?.data]);
	// --- [가상화 스크롤 설정] ---
	const rowVirtualizer = useVirtualizer({
		count: filteredData.length,
		getScrollElement: () => parentRef.current,
		estimateSize: () => 64,
		overscan: 10,
	});
	const TABLE_WIDTHS: { [key: string]: Token<CSS.Property.Width | number, "sizes"> } = {
		id: "40px",
		sungAt: "80px",
		videoId: "140px",
		playbackRange: "180px",
		memo: "120px",
		priority: "60px",
		controlPanel: "80px",
	};

	return (
		<Box>
			<AdminPageHeader
				title="가창 기록 관리"
				description="햄쿠비 노래책의 기록을 관리합니다."
				actions={
					<>
						<Button size="sm" leftIcon={<FiPlus />} colorScheme="teal" onClick={handleAddNewHistory}>
							추가
						</Button>
						<Button
							size="sm"
							leftIcon={isEditingMode ? <FiEdit /> : <FiSettings />}
							colorScheme={isEditingMode ? "orange" : "blue"}
							onClick={handleEditingMode}
						>
							{isEditingMode ? "선택중.." : "다중 선택 모드"}
						</Button>
					</>
				}
			>
				<Flex gap={3} align="center" wrap="wrap">
					<InputGroup w={{ base: "full", sm: "240px" }} size="sm">
						<Input
							aria-label="가창 기록 제목 검색"
							placeholder="제목을 검색하세요.."
							value={searchQuery}
							onChange={(e) => {
								setSearchQuery(e.target.value);
							}}
							onKeyDown={(e) => {
								e.key === "Escape" && setSearchQuery("");
							}}
						/>
						{searchQuery.length !== 0 ? (
							<InputRightElement>
								<CloseButton onClick={() => setSearchQuery("")} />
							</InputRightElement>
						) : null}
					</InputGroup>
					<Flex gap={2} align="center" wrap="wrap">
						<IconButton
							size="sm"
							colorScheme="blue"
							aria-label="Refresh Table"
							onClick={handleRefreshTable}
							isLoading={getAllHistories.isFetching}
						>
							<FiRefreshCw />
						</IconButton>
						<AdminTableHeight value={tableHeight} onChange={setTableHeight} />
						<Select
							aria-label="가창 기록 정렬"
							w={{ base: "full", sm: "180px" }}
							placeholder="정렬"
							size="sm"
							value={sort}
							onChange={(e) => setSort(e.target.value)}
						>
							<option value="sungAt_desc">날짜 내림차순</option>
							<option value="sungAt_asc">날짜 오름차순</option>
							<option value="id_desc">ID 내림차순</option>
							<option value="id_asc">ID 오름차순</option>
						</Select>
						<Select
							aria-label="가창 기록 점검 항목"
							w={{ base: "full", sm: "240px" }}
							size="sm"
							value={issueFilter}
							onChange={(e) => {
								setIssueFilter(e.target.value as HistoryIssue | "");
								// 화면에서 사라진 기록이 선택된 채 일괄 편집되지 않게 한다.
								setBulkEditingIndex([]);
								parentRef.current?.scrollTo({ top: 0 });
							}}
						>
							<option value="">점검 항목: 전체 기록 ({historyData.length})</option>
							{(Object.keys(historyIssues) as HistoryIssue[]).map((issue) => (
								<option key={issue} value={issue}>
									{historyIssues[issue].label} ({issueCounts.get(issue) ?? 0})
								</option>
							))}
						</Select>
					</Flex>
				</Flex>
				{issueFilter && (
					<Text mt={2} fontSize="xs" color={mutedColor}>
						{historyIssues[issueFilter].description}
					</Text>
				)}
			</AdminPageHeader>
			<Stack>
				<Box
					bg={bgCard}
					rounded="xl"
					shadow="sm"
					border={`1px solid ${borderColor}`}
					overflowX="auto"
					sx={{ touchAction: "pan-x pan-y", WebkitOverflowScrolling: "touch" }}
				>
					<Box minW="1050px">
						{/* 테이블 헤더 */}
						<Flex
							bg={headerBg}
							borderBottom={`1px solid ${borderColor}`}
							px={4}
							py={3}
							pr={6}
							fontWeight="bold"
							fontSize="sm"
						>
							{/* id, sungAt, youtubeVideoId, start, end, memo, hamkubby_id, historyId, priority, isActive */}
							<Box flexShrink={0} w={TABLE_WIDTHS.id}>
								ID
							</Box>
							<Box flexShrink={0} w={TABLE_WIDTHS.sungAt} textAlign={"center"}>
								날짜
							</Box>
							<Box flexShrink={0} w={TABLE_WIDTHS.videoId} textAlign={"center"}>
								유튜브 ID
							</Box>
							<Box flex={1} minW={0} ml={2}>
								곡 정보 / 메모
							</Box>
							<Box flexShrink={0} w={TABLE_WIDTHS.playbackRange} textAlign={"center"}>
								재생 구간
							</Box>
							<Box flexShrink={0} w={TABLE_WIDTHS.priority} textAlign={"center"}>
								중요도
							</Box>
							<Box flexShrink={0} w={TABLE_WIDTHS.controlPanel} textAlign={"center"}>
								조작
							</Box>
						</Flex>
						{!getAllHistories.isPending && filteredData.length === 0 ? (
							<Flex height="240px" justify="center" align="center">
								<Text color="gray">데이터 없음</Text>
							</Flex>
						) : null}
						{/* 가상화 컨테이너 */}
						<Box ref={parentRef} h={`${tableHeight}px`} overflowY="scroll">
							<Box position="relative" h={`${rowVirtualizer.getTotalSize()}px`} w="100%">
								{/* 가상화된 행 렌더링 */}
								{rowVirtualizer.getVirtualItems().map((virtualRow) => {
									const his = filteredData[virtualRow.index];
									const isFaded = !his.isActive;
									const songbookData = songbookMap.get(his.hamkubby_id || -1);
									const isInvalid = his.sungAt ? invalidSungAtSet.has(his.sungAt) : false;

									return (
										<Flex
											key={virtualRow.key}
											position="absolute"
											top={0}
											left={0}
											w="100%"
											transform={`translateY(${virtualRow.start}px)`}
											h={`${virtualRow.size}px`}
											px={4}
											bg={
												bulkEditingIndex.includes(his.id || -1)
													? selectedRowBg
													: virtualRow.index % 2
														? alternateRowBg
														: bgCard
											}
											color={isFaded ? mutedColor : undefined}
											textDecoration={isFaded ? "line-through" : "none"}
											align="center"
											borderBottom={`1px solid ${borderColor}`}
											cursor="pointer"
											userSelect={"none"}
											_hover={{ bg: bulkEditingIndex.includes(his.id || -1) ? selectedRowHoverBg : fieldHoverBgColor }}
											onClick={() => {
												if (!isEditingMode) handleRowClick(virtualRow.index, his.id);
											}}
											onMouseDown={() => {
												if (!isEditingMode) return;

												const isChecked = bulkEditingIndex.includes(his.id || -1);
												setDraggingType(isChecked ? "uncheck" : "check");
												setIsDragging(true);
											}}
											onMouseMove={() => {
												if (isEditingMode && isDragging) handleRowClick(virtualRow.index, his.id);
											}}
											onMouseUp={() => {
												if (!isEditingMode || !isDragging) return;

												handleRowClick(virtualRow.index, his.id);
												setIsDragging(false);
											}}
											draggable="false"
										>
											{/* ID */}
											<Box flexShrink={0} w={TABLE_WIDTHS.id}>
												{his.id}
											</Box>
											{/* 날짜 */}
											<Box flexShrink={0} w={TABLE_WIDTHS.sungAt} textAlign="center" fontSize="sm">
												{formatDateToYYYYMMDD(his.sungAt).slice(2) || "날짜 미상"}
											</Box>
											{/* 비디오 ID */}
											<Box flexShrink={0} w={TABLE_WIDTHS.videoId} textAlign="center" fontSize="sm" position="relative">
												{isInvalid ? (
													<Icon
														as={VscWarning}
														color="orange.500"
														boxSize={5}
														position="absolute"
														top="calc(50% - 10px)"
														left="calc(50% - 10px)"
													/>
												) : null}
												{his.youtubeVideoId}
											</Box>
											{/* 곡 정보 / 메모 */}
											<HStack
												overflow="hidden"
												flex={1}
												minW={0}
												ml={2}
												align={"center"}
												justify={"flex-start"}
												gap={"2px"}
											>
												<VStack gap={"2px"}>
													<Text w="300px" noOfLines={1} fontWeight={"bold"}>
														{songbookData?.tl}
													</Text>
													<HStack w="300px" overflow="hidden">
														<Badge
															ml={1}
															flexShrink={0}
															colorScheme={
																songbookData?.g === "K-POP" ? "green" : songbookData?.g === "J-POP" ? "blue" : "yellow"
															}
														>
															{songbookData?.g}
														</Badge>
														{his.is3dRendered && (
															<Badge colorScheme="purple" flexShrink={0} title="3D 사용">
																3D
															</Badge>
														)}
														<Text flex={1} minW={0} color={mutedColor} fontSize="sm" isTruncated>
															{songbookData?.a}
														</Text>
													</HStack>
												</VStack>
												<HStack>
													<Text noOfLines={2} fontSize="sm">
														{his.memo ? `📝 ${his.memo}` : ""}
													</Text>
												</HStack>
											</HStack>
											{/* 재생 구간 */}
											<Box flexShrink={0} w={TABLE_WIDTHS.playbackRange} fontSize="sm" textAlign="center">
												{`${formatTime(his.start)}${his.end ? " ~ " + formatTime(his.end) : ""}`}
											</Box>
											{/* 중요도 */}
											<Flex flexShrink={0} w={TABLE_WIDTHS.priority} justify={"center"} fontSize="sm">
												{displayPriority(his.priority)}
											</Flex>
											{/* 조작 */}
											<Flex flexShrink={0} w={TABLE_WIDTHS.controlPanel} justify={"center"} gap={"2px"}>
												{his.youtubeVideoId ? (
													<IconButton
														as={CustomLink}
														aria-label="Open History"
														size="sm"
														variant={"outline"}
														colorScheme="purple"
														href={youtube.videoUrl(his.youtubeVideoId, his.start)}
														target="_blank"
														onClick={(e) => {
															e.stopPropagation();
														}}
													>
														<MdOpenInNew />
													</IconButton>
												) : null}

												<IconButton
													aria-label="Delete History"
													size="sm"
													variant={"outline"}
													colorScheme="red"
													onClick={(e) => {
														e.stopPropagation();
														handleRowDelete(his.id);
													}}
												>
													<MdDelete />
												</IconButton>
											</Flex>
										</Flex>
									);
								})}
							</Box>
						</Box>

						{/* 이력 편집 모달 */}
						<Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} size="2xl" closeOnEsc={false}>
							<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
							<AdminModalContent>
								<ModalHeader pb={1}>
									<HStack gap={1}>
										<Text as="span" mr={4}>
											{editingIndex === -1 ? "새 기록 추가" : "기록 상세 정보 수정"}
										</Text>
										<IconButton
											size="sm"
											variant={"outline"}
											aria-label="Prev Video"
											onClick={handleModalPageUp}
											isDisabled={isPageStart}
										>
											<MdKeyboardArrowUp />
										</IconButton>
										<IconButton
											size="sm"
											variant={"outline"}
											aria-label="Prev Video"
											onClick={handleModalPageDown}
											isDisabled={isPageEnd}
										>
											<MdKeyboardArrowDown />
										</IconButton>
									</HStack>
									<Text fontSize="xs" color={mutedColor} fontWeight="400">
										{editingHistory?.id || ""} - {editingHistory?.historyId || ""}
									</Text>
								</ModalHeader>

								<ModalCloseButton />

								{editingHistory && (
									<ModalBody>
										<HStack flexDirection={["column", "column", "row"]} align={"stretch"}>
											<VStack spacing={2} align="stretch" flex={1} minW={0} width={["100%", "100%", "auto"]}>
												{/* 상단: 노래 정보 */}
												{getSongbookDataWithHistory && (
													<>
														<VStack gap={1}>
															<HStack w="100%">
																<Text noOfLines={1} fontWeight={"bold"}>
																	{getSongbookDataWithHistory.tl}
																</Text>
															</HStack>
															<HStack w="100%">
																<Badge
																	ml={1}
																	colorScheme={
																		getSongbookDataWithHistory.g === "K-POP"
																			? "green"
																			: getSongbookDataWithHistory.g === "J-POP"
																				? "blue"
																				: "yellow"
																	}
																>
																	{getSongbookDataWithHistory.g}
																</Badge>
																<Text color={mutedColor} fontSize="sm">
																	{getSongbookDataWithHistory.a}
																</Text>
															</HStack>
														</VStack>
													</>
												)}

												<FormControl flex={1} minW={0} ref={selectorRef}>
													<FormLabel fontSize="sm">노래책 연결</FormLabel>
													<Input
														size={"sm"}
														variant="outline"
														placeholder={
															getAllSongbookData.data && getAllSongbookData.data.data.length === 0
																? "노래 검색하기..."
																: ""
														}
														value={songbookSelectorValue}
														onChange={handleInputChange}
														onKeyDown={handleKeyDown}
														onFocus={() => setIsSelectorOpen(true)}
														onMouseDown={() => setIsSelectorOpen(true)}
														onBlur={(e) => {
															if (!e.currentTarget.contains(e.relatedTarget)) {
																setIsSelectorOpen(false);
															}
														}}
														minW="120px"
														flex="1"
														autoComplete="off"
														spellCheck="false"
													/>
													{isSelectorOpen ? (
														<List
															tabIndex={-1}
															position="absolute"
															top="100%"
															left={0}
															right={0}
															mt={2}
															bg={bgCard}
															boxShadow="md"
															borderRadius="md"
															maxH="200px"
															overflowY="auto"
															zIndex={10}
															border="1px solid"
															borderColor={borderColor}
															onMouseDown={(e) => e.preventDefault()}
														>
															{availableOptions.length > 0 ? (
																availableOptions.map((sb, index) => (
																	<ListItem
																		key={sb.i}
																		display="flex"
																		p={2}
																		gap={2}
																		cursor="pointer"
																		onClick={(e) => {
																			e.preventDefault();
																			e.stopPropagation();
																			setSongbookSelectorValue("");
																			setEditingHistory((prev) => (prev ? { ...prev, hamkubby_id: sb.i } : prev));
																			setIsSelectorOpen(false);
																		}}
																		bg={index === highlightedIndex ? fieldHoverBgColor : "transparent"}
																		_hover={{ bg: fieldHoverBgColor }}
																	>
																		<Text color={mutedColor} fontSize="xs">
																			{sb.i}
																		</Text>
																		{`${sb.tl} - ${sb.a}`}
																	</ListItem>
																))
															) : (
																<ListItem p={2}>데이터 없음</ListItem>
															)}
														</List>
													) : null}
												</FormControl>
												<Box position="relative" padding={2}>
													<Divider />
												</Box>

												{/* 하단: 이외 수정 가능한 데이터 */}
												{editingHistory && (
													<Flex gap={3} flexDir={"column"}>
														<HStack flex={1} minW={0}>
															<FormControl flex={1} minW={0}>
																<FormLabel fontSize="sm">날짜</FormLabel>
																<Input
																	size="sm"
																	type="date"
																	value={editingHistory.sungAt || ""}
																	onChange={(e) => setEditingHistory({ ...editingHistory, sungAt: e.target.value })}
																/>
															</FormControl>
															<FormControl
																flex={1}
																minW={0}
																isInvalid={
																	editingHistory.youtubeVideoId.length > 0 &&
																	!VALIDATION.youtubeId(editingHistory.youtubeVideoId)
																}
															>
																<FormLabel fontSize="sm">유튜브 Video ID</FormLabel>
																<Input
																	size="sm"
																	value={editingHistory.youtubeVideoId || ""}
																	onChange={(e) =>
																		setEditingHistory({ ...editingHistory, youtubeVideoId: e.target.value })
																	}
																/>
															</FormControl>
														</HStack>

														<Box
															p={3}
															borderWidth="1px"
															borderColor={borderColor}
															borderRadius="md"
															bg={alternateRowBg}
														>
															<Flex alignItems="center" mb={3}>
																<Text fontSize="sm" fontWeight="bold">
																	재생 구간
																</Text>
																<Spacer />
																<Flex alignItems="center" gap={2}>
																	<Text fontSize="xs" color={mutedColor}>
																		{isTimeFormat ? "시간 포맷" : "초 단위"}
																	</Text>
																	<Switch
																		size="sm"
																		colorScheme="purple"
																		isChecked={isTimeFormat}
																		onChange={(e) => handleToggleFormat(e.target.checked)}
																	/>
																</Flex>
															</Flex>

															<Grid templateColumns="1fr 1fr" gap={2}>
																<FormControl>
																	<FormLabel fontSize="xs" mb={1}>
																		시작
																	</FormLabel>
																	<Input
																		size="sm"
																		type={isTimeFormat ? "text" : "number"}
																		placeholder={isTimeFormat ? "예) 01:25" : "예) 85"}
																		value={timeStrStart || ""}
																		onFocus={handleStartFocus}
																		onChange={handleChangeTimeText(handleStartChange)}
																	/>
																</FormControl>
																<FormControl>
																	<FormLabel fontSize="xs" mb={1}>
																		종료 (선택)
																	</FormLabel>
																	<Input
																		size="sm"
																		type={isTimeFormat ? "text" : "number"}
																		placeholder={isTimeFormat ? "예) 04:25" : "예) 265"}
																		value={timeStrEnd || ""}
																		onChange={handleChangeTimeText(setTimeStrEnd)}
																	/>
																</FormControl>
															</Grid>
															<Checkbox
																size="sm"
																mt={3}
																isChecked={isEndLinked}
																onChange={(e) => setIsEndLinked(e.target.checked)}
															>
																시작을 바꾸면 종료도 같은 만큼 이동
															</Checkbox>
														</Box>

														<HStack flex={1} minW={0}>
															<FormControl flex={1} minW={0}>
																<FormLabel fontSize="sm">메모</FormLabel>
																<Input
																	size="sm"
																	value={editingHistory.memo || ""}
																	onChange={(e) => setEditingHistory({ ...editingHistory, memo: e.target.value })}
																/>
															</FormControl>
														</HStack>

														<Flex>
															<FormControl>
																<FormLabel fontSize="sm" mb={1}>
																	중요도
																</FormLabel>
																<NumberInput
																	value={editingHistory.priority || 0}
																	defaultValue={0}
																	min={0}
																	max={255}
																	size="sm"
																	maxW={32}
																	onChange={(_, number) => setEditingHistory({ ...editingHistory, priority: number })}
																>
																	<NumberInputField />
																	<NumberInputStepper>
																		<NumberIncrementStepper />
																		<NumberDecrementStepper />
																	</NumberInputStepper>
																</NumberInput>
																<Text fontSize="xs" color={mutedColor}>
																	(높을수록 중요, 7로 설정시 ⭐표시)
																</Text>
															</FormControl>
															<Checkbox
																flexBasis={"152px"}
																alignSelf={"flex-end"}
																isChecked={editingHistory.is3dRendered}
																onChange={(e) => {
																	setEditingHistory({ ...editingHistory, is3dRendered: e.target.checked });
																}}
															>
																3D 사용함
															</Checkbox>
															<Checkbox
																flexBasis={"100px"}
																alignSelf={"flex-end"}
																isChecked={editingHistory.isActive}
																onChange={(e) => {
																	setEditingHistory({ ...editingHistory, isActive: e.target.checked });
																}}
															>
																활성화
															</Checkbox>
														</Flex>
													</Flex>
												)}
											</VStack>
										</HStack>
									</ModalBody>
								)}

								<ModalFooter>
									<Button variant="ghost" mr={3} onClick={() => setIsModalOpen(false)}>
										취소
									</Button>
									<Button
										colorScheme="purple"
										onClick={handleSaveEdit}
										disabled={editHistory.isPending || createHistory.isPending || !editingHistory?.hamkubby_id}
									>
										적용하기
									</Button>
								</ModalFooter>
							</AdminModalContent>
						</Modal>

						{/* 묶음 편집 모달 */}
						<BulkUpdateModal
							isModalOpen={isBulkModalOn}
							setIsModalOpen={setIsBulkModalOn}
							bulkIndex={bulkEditingIndex}
							data={
								(getAllHistories.data?.data &&
									getAllHistories.data?.data.filter((his) => bulkEditingIndex.includes(his.id || -1))) ||
								null
							}
							onSave={() => {
								getAllHistories.refetch();
							}}
						/>

						{/* 묶음 편집 액션 바 */}
						<BulkActionBar
							isOpen={isActionBarOpen}
							setIsOpen={setIsActionBarOpen}
							selectedIds={bulkEditingIndex}
							onCloseBar={() => {
								setBulkEditingIndex([]);
							}}
							onEdit={() => {
								setIsBulkModalOn(true);
								setBulkEditingIndex((prev) => prev.sort((a, b) => a - b));
							}}
						/>
					</Box>
				</Box>
			</Stack>
		</Box>
	);
}
