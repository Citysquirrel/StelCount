import { AdminTableHeight, useAdminTableHeight } from "@/components/AdminTableHeight";
import { AdminPageHeader } from "@/components/AdminPageHeader";
import { useAdminLoading } from "@/components/AdminLoading";
import { AdminModalContent } from "@/components/Modal";
import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
	Box,
	Text,
	Button,
	Flex,
	useToast,
	Badge,
	HStack,
	IconButton,
	Icon,
	Input,
	Select,
	Modal,
	ModalOverlay,
	ModalHeader,
	ModalCloseButton,
	ModalBody,
	ModalFooter,
	FormControl,
	FormLabel,
	Textarea,
	Checkbox,
	VStack,
	Divider,
	Stack,
	Menu,
	MenuButton,
	MenuList,
	MenuItem,
	useDisclosure,
	Grid,
	Spacer,
	Switch,
	NumberInput,
	NumberInputField,
	NumberInputStepper,
	NumberIncrementStepper,
	NumberDecrementStepper,
	useMediaQuery,
	InputGroup,
	InputRightElement,
	CloseButton,
} from "@chakra-ui/react";
import { FiRefreshCw, FiSave, FiTrash2, FiEyeOff, FiCheckCircle, FiPlus, FiX } from "react-icons/fi";
import { useVirtualizer } from "@tanstack/react-virtual";
import { fetchServer } from "../../lib/functions/fetch";
import { normalizeKeyword } from "../../lib/functions/normalized";
import { SiGooglesheets } from "react-icons/si";
import { isEqual, omit } from "lodash";
import { MdAdd, MdClose, MdOpenInNew, MdSearch } from "react-icons/md";
import { IoIosArrowDown } from "react-icons/io";
import { LuClipboardPaste } from "react-icons/lu";
import { createHistoryId, formatDateToYYYYMMDD, formatTime, parseTimeToSeconds } from "../../lib/functions/etc";
import useColor from "../../lib/hooks/useColor";
import { LiteralUnion, SongHistory } from "@/lib/types";
import VALIDATION from "@/lib/functions/validation";
import SongFieldInput from "./Songbook/SongFieldInput";
import { displayPriority } from "@/lib/functions/display";
import { youtube } from "@/lib/functions/platforms";

// --- [타입 정의] ---
export type SyncStatus = "UNCHANGED" | "NEW" | "MODIFIED";
export type ActionStatus = "ACTIVE" | "DELETED" | "DISABLED";
export type Cheese = LiteralUnion<"잘몰라" | "일반곡" | "피토곡" | "우엑곡" | "숙제곡">;
export type Genre = LiteralUnion<"K-POP" | "J-POP" | "POP">;
type SearchMode = "default" | "copy";

export interface SongData {
	id?: number;
	columnData?: string;
	syncId: string;
	title: string;
	artist: string;
	genre: Genre;
	synonyms: string[];
	lyric: string;
	notes: string;
	cheese: Cheese;
	isOfficial: boolean;
	syncStatus: SyncStatus;
	actionStatus: ActionStatus;

	song_histories: SongHistory[];
}

interface SyncDataData {
	id: string;
	syncId: string;
	genre: "J-POP" | "K-POP" | "POP";
	artist: string;
	title: string;
	notes: string;
	cheese: "일반" | "잘몰라" | "피토" | "우엑";
}

interface SyncData {
	msg: string;
	data: SyncDataData[];
}

type RawSongData = Omit<SongData, "synonyms" | "actionStatus" | "syncStatus"> & {
	synonyms: string;
	isActive: boolean;
	searchBase: string;
	searchChosung: string;
	searchJamo: string;
	createdAt?: string | null;
	updatedAt?: string | null;
	deletedAt?: string | null;
};
//?: 백엔드에서의 버킷팅 순서
//?: 1. UNCHANGED일 경우는 무조건 건너뛴다
//?: 2. DELETED일 경우 삭제처리로 넘긴다
//?: 3. 나머지 데이터(ACTIVE, DISABLED) 수집한다
//?: 4. 한꺼번에 bulkCreate로 upsert 한다
//DONE: 그러므로 프론트엔드에서는 정보가 변하거나 actionStatus(중요)가 변하는 경우 무조건 MODIFIED 표시되어야 한다.
//!: 아래부터 이번 TODO에 대한 의사코드 작성
// # DB에서 불러온 첫 rawData로부터 비교 실행. 고유키인 syncId를 기준으로 비교할 것.
// 1. 기존에 없던 데이터를 NEW 처리
//		>> 수정되더라도 NEW를 유지해야함. DELETE시 테이블에서 DROP하고 휴지통에 넣는다. 휴지통은 계정과 관계없이 로컬에 저장된다.
// 2. actionStatus가 포함된 모든 데이터를 비교하여 하나라도 변경점이 있을 경우 MODIFIED 표시되어야 한다.
//		>> 기존 DB에서 불러온 데이터에 한정됨
// 2-a. 파생. 편집 모달로 들어가면 어디서 데이터가 변경된 것인지 표시되어야 함
// 3. 나머지는 UNCHANGED 표시한다.
//		>> 값을 바꾸었다가 원복했을 경우 다시 UNCHANGED로 표시되어야 함

// * 예외사항: 이미 있던 곡이 들어왔을 경우 actionStatus는 변하지 말아야함. (csv 기준이기 때문에 hiddenrows를 직접 따져야함)

// "UNCHANGED" | "NEW" | "MODIFIED";
// "ACTIVE" | "DELETED" | "DISABLED";

//DONE: 신규 데이터 직접 생성 시 NEW, syncId 할당
/////DONE: NEW 상태인 데이터를 삭제할 때의 최적화
/////DONE: 	>> 관리자가 직접 새곡 추가를 했다가 마음이 바뀌어 삭제버튼을 누르는 경우. 아예 그자리에서 DROP하는 형태로..
/////DONE:	>> 이건 대신 UNDO를 못하는 대신 확인창 한번 띄워주면 좋을듯
//DONE: DB에 저장 동기화 API 호출 성공 후 로컬 상태 초기화 해주기
//DONE:	>> DELETED 항목은 제거
//DONE:	>> NEW, MODIFIED 항목은 UNCHANGED로 리셋

export function Songbook() {
	const [tableHeight, setTableHeight] = useAdminTableHeight("songbook");
	// --- [상태 관리] ---
	const [songs, setSongs] = useState<SongData[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [isSyncing, setIsSyncing] = useState(false);
	const [isDBSaving, setIsDBSaving] = useState(false);
	useAdminLoading(
		isLoading || isSyncing || isDBSaving,
		isDBSaving ? "노래책 저장 중" : isSyncing ? "시트 동기화 중" : "노래책 로딩 중",
	);
	const [searchMode, setSearchMode] = useState<SearchMode>("default");

	// 검색 및 필터 상태
	const [searchQuery, setSearchQuery] = useState("");
	const [filterGenre, setFilterGenre] = useState<Genre[]>([]);
	const [filterOfficial, setFilterOfficial] = useState("");
	const [filterLyric, setFilterLyric] = useState("");
	const [filterStatus, setFilterStatus] = useState<(ActionStatus | SyncStatus)[]>([]);

	// 모달 (에디터) 상태
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [editingSong, setEditingSong] = useState<SongData | null>(null);
	const editingSyncId = editingSong?.syncId;
	const suggestedSongs = useMemo(
		() =>
			editingSyncId === undefined
				? []
				: songs.filter((song) => song.actionStatus !== "DELETED" && song.syncId !== editingSyncId),
		[songs, editingSyncId],
	);
	const [editingIndex, setEditingIndex] = useState<number | null>(null);

	// 모달 (시트 붙여넣기 에디터) 상태
	const { isOpen: isPasteOpen, onOpen: onPasteOpen, onClose: onPasteClose } = useDisclosure();

	// 훅
	const toast = useToast();
	const [isTablet] = useMediaQuery("(max-width: 768px)");
	const [isMobile] = useMediaQuery("(max-width: 580px)");

	// ref
	const parentRef = useRef<HTMLDivElement>(null);
	const rawSongRef = useRef<SongData[]>([]);
	const sheetUrlRef = useRef<string>("");

	const genres: Genre[] = ["K-POP", "J-POP", "POP"];
	const statuses: (ActionStatus | SyncStatus)[] = ["ACTIVE", "DELETED", "DISABLED", "MODIFIED", "NEW", "UNCHANGED"];

	// 테마 색상
	const { bgCard, borderColor, headerBg, greenColor, yellowColor, fieldHoverBgColor, mutedColor } = useColor();

	const parseRawData = (rawData: RawSongData[]): SongData[] => {
		return rawData.map((song) => {
			const { isActive, ...restSong } = song;
			const [syncType, rawSyncValue] = restSong.syncId.split("::");

			const columnData =
				song.columnData || (syncType === "SHEET" && rawSyncValue?.includes("-"))
					? String(Number(rawSyncValue.split("-")[1]) + 6)
					: "";

			return {
				...restSong,
				columnData,
				synonyms: restSong.synonyms ? JSON.parse(restSong.synonyms) : [],
				actionStatus: isActive ? "ACTIVE" : "DISABLED",
				syncStatus: "UNCHANGED",
			};
		});
	};

	useEffect(() => {
		setIsLoading(true);
		fetchServer("admin", "/songbook")
			.then((res) => {
				if (res.data) {
					const data: RawSongData[] = res.data.data;
					sheetUrlRef.current = res.data.sheetUrl;

					const parsed = parseRawData(data);

					//TODO: 스마트 검색
					setSongs(parsed);

					// 비교를 위한 원본 저장
					rawSongRef.current = structuredClone(parsed);
				} else {
					throw new Error("데이터 형식이 올바르지 않거나 비어있습니다.");
				}
			})
			.catch((error) => {
				console.error("대시보드 데이터 로드 실패:", error);

				toast({
					title: "데이터 불러오기 실패",
					description: error instanceof Error ? error.message : "서버와 통신하는 중 문제가 발생했습니다.",
					status: "error",
					duration: 3000,
					isClosable: true,
					position: "top-right",
				});
			})
			.finally(() => {
				setIsLoading(false);
			});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// --- [검색 및 필터링 적용 (파생 상태)] ---

	//TODO 필터를 드롭다운 + 체크박스 형태로 변경하기
	const filteredSongs = useMemo(() => {
		return songs.filter((song) => {
			const normalizedQuery = normalizeKeyword(searchQuery);
			const matchSearch =
				normalizeKeyword(song.title).includes(normalizedQuery) ||
				normalizeKeyword(song.artist).includes(normalizedQuery);
			const matchGenre = filterGenre.length > 0 ? filterGenre.includes(song.genre) : true;
			const matchOfficial = filterOfficial !== "" ? song.isOfficial === (filterOfficial === "true") : true;
			const matchLyric = filterLyric !== "" ? !!song.lyric === (filterLyric === "true") : true;
			const matchSyncStatus = filterStatus.length > 0 ? filterStatus.includes(song.syncStatus) : true;
			const matchActionStatus = filterStatus.length > 0 ? filterStatus.includes(song.actionStatus) : true;

			return matchSearch && matchGenre && matchOfficial && matchLyric && (matchSyncStatus || matchActionStatus);
		});
	}, [songs, searchQuery, filterGenre, filterOfficial, filterStatus, filterLyric]);

	// --- [가상화 스크롤 설정] ---
	const rowVirtualizer = useVirtualizer({
		count: filteredSongs.length,
		getScrollElement: () => parentRef.current,
		estimateSize: () => (isMobile ? 120 : 64),
		overscan: 10,
	});

	useEffect(() => {
		rowVirtualizer.measure();
	}, [rowVirtualizer, isMobile]);

	// --- [핸들러 함수] ---
	const toggleStatus = (e: React.MouseEvent, syncId: string, newStatus: ActionStatus) => {
		e.stopPropagation();

		// filteredSongs의 index를 통해 원본 songs 배열의 실제 index를 찾아 업데이트
		const r = rawSongRef.current.find((rs) => rs.syncId === syncId);
		if (!r) {
			toast({
				title: "데이터 변경 실패",
				description: "raw data에 해당 데이터가 없습니다. 코드에 문제가 있는 경우입니다.",
				status: "error",
				duration: 3000,
				isClosable: true,
				position: "top-right",
			});
			return;
		}
		const syncStatus: SyncStatus = r.actionStatus === newStatus ? "UNCHANGED" : "MODIFIED";
		setSongs((prev) => prev.map((s) => (s.syncId === syncId ? { ...s, syncStatus, actionStatus: newStatus } : s)));
	};

	const modifySyncId = (syncId: string) => {
		// 1. SHEET인지 MANUAL인지 검사
		if (!syncId.startsWith("SHEET")) return syncId; // MANUAL인 경우이므로 그대로 전달

		// 2. ::로 나눈 후 칼럼 정보를 빼고 재결합
		try {
			// eslint-disable-next-line @typescript-eslint/no-unused-vars
			const [type, _, title, artist] = syncId.split("::");
			const modified = [type, title, artist].join("::");
			return modified;
		} catch {
			return syncId;
		}
	};

	const parseSheetData = useCallback(
		function (syncData: SyncDataData[], existingSongs: SongData[]): SongData[] {
			const mapping = {
				cheese: {
					일반: "일반곡",
					잘몰라: "잘몰라",
					피토: "피토곡",
					우엑: "우엑곡",
				},
			} as const;

			// 기존 곡들을 Map으로 변환 (검색 속도 최적화)
			const updatedSongs: SongData[] = [];
			const oldSongsMap = new Map<string, SongData[]>();
			existingSongs.forEach((song) => {
				if (!song.syncId.startsWith("SHEET")) {
					// MANUAL 곡은 시트 동기화 대상이 아니므로 그대로 최종 배열에 푸시
					updatedSongs.push(song);
					return;
				}

				const key = modifySyncId(song.syncId); // 기존 곡도 꼬리표 뗀 키로 생성
				const existingGroup = oldSongsMap.get(key) || [];
				existingGroup.push(song);
				oldSongsMap.set(key, existingGroup);
			});

			// syncData를 순회하며 검증 및 병합
			syncData.forEach((syncItem) => {
				const key = modifySyncId(syncItem.syncId);
				const candidates = oldSongsMap.get(key); // 후보 배열을 가져옴

				let oldSong: SongData | undefined;

				//! 2개 이상의 중복 곡 대처 및 배열 소진(Consume) 로직
				if (candidates && candidates.length > 0) {
					// 우선순위 1: 완전히 동일한 syncId (행 이동 없이 제자리에 있는 곡)
					const exactMatchIdx = candidates.findIndex((c) => c.syncId === syncItem.syncId);

					if (exactMatchIdx !== -1) {
						oldSong = candidates[exactMatchIdx];
						candidates.splice(exactMatchIdx, 1); // 사용한 데이터는 배열에서 제거
					} else {
						// 우선순위 2: 일치하는게 없다면 (행이 밀린 중복 곡), 첫 번째 것을 가져옴
						oldSong = candidates.shift(); // 배열의 첫 요소 제거 및 반환
					}
				}

				const mappedCheese = mapping.cheese[syncItem.cheese as keyof typeof mapping.cheese] as Cheese;

				if (oldSong) {
					//? [기존에 존재하는 곡]
					//! syncId가 달라졌는지(행 이동 감지) 여부도 isModified에 포함해야함
					const isModified =
						// oldSong.syncId !== syncItem.syncId || // 행이 밀려서 ID가 바뀐 경우
						oldSong.genre !== syncItem.genre || oldSong.cheese !== mappedCheese || oldSong.notes !== syncItem.notes;

					if (isModified) {
						//? 변화가 생긴 경우
						updatedSongs.push({
							...oldSong,
							// syncId: syncItem.syncId, // 새로운 행 번호가 포함된 syncId로 업데이트
							genre: syncItem.genre,
							cheese: mappedCheese,
							notes: syncItem.notes,
							syncStatus: "MODIFIED",
						});
					} else {
						//? 변하지 않은 경우
						updatedSongs.push({
							...oldSong,
							syncStatus: "UNCHANGED",
						});
					}
				} else {
					//? [완전히 새로운 곡]
					const START_COLUMN = 6;
					const id = syncItem.id;
					const dashIndex = id.indexOf("-");
					const num = +id.substring(dashIndex + 1);
					const columnData = String(num + START_COLUMN);

					updatedSongs.unshift({
						columnData,
						syncId: syncItem.syncId,
						title: syncItem.title,
						artist: syncItem.artist,
						genre: syncItem.genre,
						notes: syncItem.notes,
						cheese: mappedCheese,
						synonyms: [],
						lyric: "",
						isOfficial: true,
						syncStatus: "NEW",
						actionStatus: "ACTIVE",
						song_histories: [],
					});
				}
			});

			// 삭제된 곡(DELETED) 판별 로직
			// 기존 processedKeys Set 대신, 배열에서 뽑혀나가지 못하고 Map에 남아있는 객체들을 찾습니다.
			Array.from(oldSongsMap.values())
				.flat() // 2차원 배열(Map의 value들)을 1차원 배열로 펼침
				.forEach((remainingSong) => {
					if (remainingSong.syncId.startsWith("SHEET")) {
						updatedSongs.push({
							...remainingSong,
							actionStatus: "DELETED",
						});
					}
				});

			// 테이블에 전송 전 정렬
			updatedSongs.sort((a, b) => {
				const getWeight = (song: SongData) => {
					if (song.syncStatus === "NEW") return 1;
					if (song.actionStatus === "DELETED") return 2;
					if (song.syncStatus === "MODIFIED") return 3;
					if (song.syncStatus === "UNCHANGED") return 4;
					return 5;
				};
				return getWeight(a) - getWeight(b);
			});

			return updatedSongs;
		},
		[songs], //TODO: 이부분은 고민해볼 필요가 있음
	);

	// 시트 붙여넣기 핸들러
	const handleSheetFilterModal = () => {};

	// 시트 동기화
	const handleSyncSheet = async () => {
		setIsSyncing(true);
		fetchServer("admin", "/songbook/import")
			.then((res) => {
				const syncData: SyncData = res.data;
				if (syncData) {
					const parsed = parseSheetData(syncData.data, songs);
					setSongs(parsed);
					toast({
						title: "데이터 불러오기 성공",
						description: syncData.msg,
						status: "success",
						duration: 3000,
						isClosable: true,
						position: "top-right",
					});
				} else {
					throw new Error("데이터 형식이 올바르지 않거나 비어있습니다.");
				}
			})
			.catch((error) => {
				console.error("대시보드 데이터 로드 실패:", error);

				toast({
					title: "데이터 불러오기 실패",
					description: error instanceof Error ? error.message : "서버와 통신하는 중 문제가 발생했습니다.",
					status: "error",
					duration: 3000,
					isClosable: true,
					position: "top-right",
				});
			})
			.finally(() => {
				setIsSyncing(false);
			});
	};

	// 수동 추가 버튼
	const handleAddNewSong = () => {
		const syncId = `MANUAL::${Date.now()}::${crypto.randomUUID()}`;
		const newSong: SongData = {
			syncId,
			title: "",
			artist: "",
			genre: "K-POP",
			synonyms: [],
			lyric: "",
			notes: "",
			cheese: "잘몰라",
			isOfficial: false,
			syncStatus: "NEW",
			actionStatus: "ACTIVE",
			song_histories: [],
		};
		setEditingSong(newSong);
		setEditingIndex(-1); // -1은 신규 추가를 의미
		setIsModalOpen(true);
	};

	// DB 최종 저장 핸들러
	const handleSaveDB = () => {
		setIsDBSaving(true);
		fetchServer("admin", "/songbook", { method: "POST", body: songs })
			.then((res) => {
				if (res.status >= 200 && res.status < 300) {
					if (res.data) {
						const upsertedMsg = res.data.stats ? `\n업로드 ${res.data.stats.upserted}건` : "";
						const deletedMsg = res.data.stats ? `\n삭제 ${res.data.stats.deleted}건` : "";
						toast({
							title: "데이터 동기화 성공",
							description: `${res.data.msg}${upsertedMsg}${deletedMsg}`,
							status: "success",
							duration: 3000,
							isClosable: true,
							position: "top-right",
						});

						const upsertedData = parseRawData(res.data.upsertedData);
						const deletedSyncIds: string[] = res.data.deletedSyncIds;

						const clone = structuredClone(songs);

						const parsed = clone
							.filter((song) => !deletedSyncIds.includes(song.syncId))
							.map((song) => {
								const upserted = upsertedData.find((up) => up.syncId === song.syncId);
								if (upserted) return upserted;
								return song;
							});

						setSongs(parsed);
						rawSongRef.current = parsed;
					} else {
						throw new Error("데이터 형식이 올바르지 않거나 비어있습니다.");
					}
				} else {
					toast({
						title: "데이터 동기화 실패",
						description: `${res.status}: ${res.statusText}`,
						status: "error",
						duration: 3000,
						isClosable: true,
						position: "top-right",
					});
				}
			})
			.catch((error) => {
				console.error("대시보드 데이터 로드 실패:", error);

				toast({
					title: "데이터 동기화 실패",
					description: error instanceof Error ? error.message : "서버와 통신하는 중 문제가 발생했습니다.",
					status: "error",
					duration: 3000,
					isClosable: true,
					position: "top-right",
				});
			})
			.finally(() => {
				setIsDBSaving(false);
			});
	};

	// 행 클릭 시 상세 모달 열기
	const handleRowClick = (index: number) => {
		setEditingSong({ ...filteredSongs[index] });
		setEditingIndex(index);
		setIsModalOpen(true);
	};

	// 모달 내 저장 버튼
	const handleSaveEdit = () => {
		if (!editingSong) return;

		if (editingIndex === -1) {
			// 신규 추가
			setSongs((prev) => [editingSong, ...prev]);
		} else {
			// 기존 데이터 수정
			const targetOriginalSong = filteredSongs[editingIndex!];
			setSongs((prev) =>
				prev.map((s) => {
					if (s === targetOriginalSong) {
						const raw = rawSongRef.current.find((rs) => rs.syncId === s.syncId);

						const newStatus: SyncStatus = !raw
							? "NEW"
							: isEqual(omit(raw, ["syncStatus"]), omit(editingSong, ["syncStatus"]))
								? "UNCHANGED"
								: "MODIFIED";

						return { ...editingSong, syncStatus: newStatus };
					}
					return s;
				}),
			);
		}
		setIsModalOpen(false);
	};

	// 별칭 입력 핸들러
	const handleAddSynonym = () => setEditingSong((p) => (p ? { ...p, synonyms: [...p.synonyms, ""] } : null));
	const handleRemoveSynonym = (idx: number) =>
		setEditingSong((p) => (p ? { ...p, synonyms: p.synonyms.filter((_, i) => i !== idx) } : null));
	const handleSynonymChange = (idx: number, val: string) =>
		setEditingSong((p) => {
			if (!p) return null;
			const newSynonyms = [...p.synonyms];
			newSynonyms[idx] = val;
			return { ...p, synonyms: newSynonyms };
		});

	const handleCheckboxChange = (value, type: "genre" | "status") => {
		if (type === "genre")
			setFilterGenre((prev) => (prev.includes(value) ? prev.filter((g) => g !== value) : [...prev, value]));
		else if (type === "status")
			setFilterStatus((prev) => (prev.includes(value) ? prev.filter((g) => g !== value) : [...prev, value]));
	};

	// 수정 여부 검사
	useEffect(() => {
		const hasModifiedSongs = songs.some((song) => song.syncStatus === "MODIFIED");

		const handleBeforeUnload = (event: BeforeUnloadEvent) => {
			if (hasModifiedSongs) {
				event.preventDefault();

				event.returnValue = "";
			}
		};

		window.addEventListener("beforeunload", handleBeforeUnload);

		return () => {
			window.removeEventListener("beforeunload", handleBeforeUnload);
		};
	}, [songs]);

	return (
		<Box>
			<AdminPageHeader
				title="노래책 관리 에디터"
				actions={
					<>
						{sheetUrlRef.current.length > 0 ? (
							<IconButton
								aria-label="구글 시트 열기"
								icon={<SiGooglesheets />}
								size="md"
								variant={"ghost"}
								onClick={() => {
									window.open(sheetUrlRef.current, "_blank");
								}}
							/>
						) : null}
						<Button
							size="sm"
							leftIcon={<FiRefreshCw />}
							colorScheme="teal"
							variant="outline"
							isDisabled={isLoading}
							onClick={handleSyncSheet}
							isLoading={isSyncing}
							loadingText="동기화 중"
						>
							시트 동기화
						</Button>
						<Button
							size="sm"
							leftIcon={<FiPlus />}
							colorScheme="teal"
							isDisabled={isLoading}
							onClick={handleAddNewSong}
						>
							직접 추가
						</Button>
						<Button
							size="sm"
							leftIcon={<FiSave />}
							colorScheme="blue"
							isDisabled={isLoading}
							onClick={handleSaveDB}
							isLoading={isDBSaving}
							loadingText="저장 중"
						>
							DB에 최종 저장
						</Button>
					</>
				}
			>
				<Flex gap={3} align="center" wrap="wrap">
					<InputGroup w={{ base: "full", sm: "260px" }} size="sm">
						<Input
							aria-label="노래책 제목 또는 가수 검색"
							placeholder="제목 또는 가수 부분 검색"
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
							onKeyDown={(e) => {
								e.key === "Escape" && setSearchQuery("");
							}}
						/>
						{searchQuery.length !== 0 ? (
							<InputRightElement>
								<CloseButton
									size="sm"
									onClick={() => {
										setSearchQuery("");
									}}
								/>
							</InputRightElement>
						) : null}
					</InputGroup>
					<Menu closeOnSelect={false}>
						<MenuButton as={Button} size="sm" rightIcon={<IoIosArrowDown />} w="120px">
							{filterGenre.length > 0 ? `${filterGenre.length}개 선택됨` : "모든 장르"}
						</MenuButton>
						<MenuList minW="120px">
							{genres.map((genre) => (
								<MenuItem key={genre} as="label">
									<Checkbox
										size="sm"
										isChecked={filterGenre.includes(genre)}
										onChange={() => handleCheckboxChange(genre, "genre")}
										w="100%"
									>
										{genre}
									</Checkbox>
								</MenuItem>
							))}
						</MenuList>
					</Menu>
					<Select
						size="sm"
						placeholder="공식 여부"
						value={filterOfficial}
						onChange={(e) => setFilterOfficial(e.target.value)}
						w="120px"
					>
						<option value="true">공식 곡만</option>
						<option value="false">수동 추가 곡만</option>
					</Select>
					<Select
						size="sm"
						placeholder="가사 여부"
						value={filterLyric}
						onChange={(e) => setFilterLyric(e.target.value)}
						w="120px"
					>
						<option value="true">가사 있음</option>
						<option value="false">가사 없음</option>
					</Select>
					<Menu closeOnSelect={false}>
						<MenuButton size="sm" as={Button} rightIcon={<IoIosArrowDown />} w="120px">
							{filterStatus.length > 0 ? `${filterStatus.length}개 선택됨` : "모든 상태"}
						</MenuButton>
						<MenuList minW="150px">
							{statuses.map((status) => (
								<MenuItem key={status} as="label">
									<Checkbox
										size="sm"
										isChecked={filterStatus.includes(status)}
										onChange={() => handleCheckboxChange(status, "status")}
										w="100%"
									>
										{status}
									</Checkbox>
								</MenuItem>
							))}
						</MenuList>
					</Menu>
					<Button
						size="sm"
						leftIcon={<LuClipboardPaste />}
						colorScheme="teal"
						isDisabled={isLoading}
						onClick={handleSheetFilterModal}
					>
						시트 붙여넣기
					</Button>
					<Button
						size="sm"
						colorScheme="orange"
						onClick={() => {
							setSearchQuery("");
							setFilterGenre([]);
							setFilterOfficial("");
							setFilterStatus([]);
							setFilterLyric("");
							setSearchMode("default");
						}}
					>
						필터 리셋
					</Button>
				</Flex>
				<Box mt={3}>
					<AdminTableHeight value={tableHeight} onChange={setTableHeight} />
				</Box>
			</AdminPageHeader>
			<Text mb={2} color="gray.500" fontSize="sm">
				검색 결과: {filteredSongs.length} 건
			</Text>

			{/* 가상화 테이블 영역 */}
			<Box
				bg={bgCard}
				rounded="xl"
				shadow="sm"
				border={`1px solid ${borderColor}`}
				overflowX="auto"
				sx={{ touchAction: "pan-x pan-y", WebkitOverflowScrolling: "touch" }}
			>
				<Box minW="850px">
					{/* 테이블 헤더 */}
					<Flex bg={headerBg} borderBottom={`1px solid ${borderColor}`} px={4} py={3} fontWeight="bold" fontSize="sm">
						{!isTablet && (
							<Box flexShrink={0} w="60px">
								행
							</Box>
						)}
						<Box flexShrink={0} w="100px">
							상태
						</Box>
						{!isTablet && (
							<>
								<Box flexShrink={0} w="60px" textAlign="center">
									공식
								</Box>
								<Box flexShrink={0} w="60px" textAlign="center">
									가사
								</Box>
							</>
						)}
						<Box flex={1} minW={0}>
							곡 제목 / 아티스트
						</Box>
						<Box flexShrink={0} w="100px" textAlign="center">
							조작
						</Box>
					</Flex>

					{/* 가상화 컨테이너 */}
					<Box ref={parentRef} h={`${tableHeight}px`} overflowY="auto">
						<Box position="relative" h={`${rowVirtualizer.getTotalSize()}px`} w="100%">
							{/* 가상화된 행 렌더링 */}
							{rowVirtualizer.getVirtualItems().map((virtualRow) => {
								const song = filteredSongs[virtualRow.index];
								const isFaded = song.actionStatus === "DELETED" || song.actionStatus === "DISABLED";
								const rowColorMap = {
									NEW: greenColor,
									MODIFIED: yellowColor,
									UNCHANGED: "transparent",
								};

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
										align="center"
										bg={rowColorMap[song.syncStatus]}
										borderBottom={`1px solid ${borderColor}`}
										cursor="pointer"
										_hover={{ bg: fieldHoverBgColor }}
										onClick={() => handleRowClick(virtualRow.index)}
									>
										{!isTablet && (
											<Box flexShrink={0} w="60px">
												{song.columnData}
											</Box>
										)}
										<Stack w="100px" alignItems={"flex-start"}>
											<Badge
												colorScheme={
													song.syncStatus === "NEW" ? "green" : song.syncStatus === "MODIFIED" ? "yellow" : "gray"
												}
											>
												{song.syncStatus}
											</Badge>
											<Badge
												colorScheme={
													song.actionStatus === "ACTIVE"
														? "blue"
														: song.actionStatus === "DELETED"
															? "red"
															: song.actionStatus === "DISABLED"
																? "orange"
																: "gray"
												}
											>
												{song.actionStatus}
											</Badge>
										</Stack>
										{!isTablet && (
											<>
												<Box flexShrink={0} w="60px" textAlign="center">
													{song.isOfficial && <Icon as={FiCheckCircle} color="blue.500" boxSize={5} />}
												</Box>
												<Box flexShrink={0} w="60px" textAlign="center">
													{!!song.lyric && <Icon as={FiCheckCircle} color="blue.500" boxSize={5} />}
												</Box>
											</>
										)}

										<Box
											flex={1}
											minW={0}
											opacity={isFaded ? 0.5 : 1}
											textDecoration={song.actionStatus === "DELETED" ? "line-through" : "none"}
										>
											<Text fontWeight="bold">
												{song.title}{" "}
												<Badge
													ml={1}
													colorScheme={song.genre === "K-POP" ? "green" : song.genre === "J-POP" ? "blue" : "yellow"}
												>
													{song.genre}
												</Badge>
											</Text>
											<Text fontSize="sm" color="gray.500">
												{song.artist}
											</Text>
										</Box>

										{/* 조작 버튼 구역 */}
										<Box flexShrink={0} w="100px" textAlign="center">
											<HStack spacing={1} justify="center" flexDirection={isMobile ? "column" : undefined}>
												{song.actionStatus === "ACTIVE" ? null : (
													<IconButton
														aria-label="Active"
														icon={<FiCheckCircle />}
														size="md"
														variant="ghost"
														colorScheme="green"
														onClick={(e) => toggleStatus(e, song.syncId, "ACTIVE")}
													/>
												)}
												<>
													{song.actionStatus === "DISABLED" ? null : (
														<IconButton
															aria-label="Disable"
															icon={<FiEyeOff />}
															size="md"
															variant="ghost"
															colorScheme="orange"
															onClick={(e) => toggleStatus(e, song.syncId, "DISABLED")}
														/>
													)}
													{song.actionStatus === "DELETED" ? null : (
														<IconButton
															aria-label="Delete"
															icon={<FiTrash2 />}
															size="md"
															variant="ghost"
															colorScheme="red"
															onClick={(e) => toggleStatus(e, song.syncId, "DELETED")}
														/>
													)}
												</>
											</HStack>
										</Box>
									</Flex>
								);
							})}
						</Box>
					</Box>
				</Box>
			</Box>

			{/* --- [수정/추가 다이얼로그 (모달)] --- */}
			<Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} size="4xl">
				<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
				<AdminModalContent>
					<ModalHeader>
						{editingIndex === -1 ? "새 곡 직접 추가" : "노래 상세 정보 수정"}
						<Text fontSize="xs" color={mutedColor} fontWeight="400">
							{editingSong?.syncId || ""}
						</Text>
					</ModalHeader>

					<ModalCloseButton />

					{editingSong && (
						<ModalBody>
							<HStack flexDirection={["column", "column", "row"]} align={"stretch"}>
								<VStack spacing={4} align="stretch" flex={1} width={["100%", "100%", "auto"]}>
									<Flex gap={4}>
										<FormControl flex={2}>
											<FormLabel>곡 제목</FormLabel>
											<SongFieldInput
												field="title"
												songs={suggestedSongs}
												value={editingSong.title}
												onChange={(value) => setEditingSong({ ...editingSong, title: value })}
											/>
										</FormControl>
										<FormControl flex={1}>
											<FormLabel>아티스트</FormLabel>
											<SongFieldInput
												field="artist"
												songs={suggestedSongs}
												value={editingSong.artist}
												onChange={(value) => setEditingSong({ ...editingSong, artist: value })}
											/>
										</FormControl>
									</Flex>

									<Flex gap={4}>
										<FormControl>
											<FormLabel>장르</FormLabel>
											<Select
												value={editingSong.genre}
												onChange={(e) => setEditingSong({ ...editingSong, genre: e.target.value as Genre })}
											>
												<option value="K-POP">K-POP</option>
												<option value="J-POP">J-POP</option>
												<option value="POP">POP</option>
											</Select>
										</FormControl>
										<FormControl>
											<FormLabel>치즈 (난이도/성향)</FormLabel>
											<Select
												value={editingSong.cheese}
												onChange={(e) => setEditingSong({ ...editingSong, cheese: e.target.value as Cheese })}
											>
												<option value="잘몰라">잘몰라</option>
												<option value="일반곡">일반곡</option>
												<option value="피토곡">피토곡</option>
												<option value="우엑곡">우엑곡</option>
												<option value="숙제곡">숙제곡</option>
											</Select>
										</FormControl>
									</Flex>

									<FormControl>
										<FormLabel>
											가사{" "}
											<IconButton
												size="sm"
												aria-label="open-lyric-search"
												onClick={() => {
													const query = `${editingSong.artist} ${editingSong.title} 가사`;
													window.open(
														`https://www.google.com/search?q=${encodeURIComponent(query)}&udm=14`,
														"lyrics",
														"noopener,width=540,height=600",
													);
												}}
											>
												<MdSearch />
											</IconButton>
										</FormLabel>
										{/* 여러 줄 입력 가능한 Textarea */}
										<Textarea
											className="textarea-resizing"
											rows={12}
											value={editingSong.lyric}
											onChange={(e) => setEditingSong({ ...editingSong, lyric: e.target.value })}
										/>
									</FormControl>

									<Divider />

									<FormControl>
										<Flex justify="space-between" align="center" mb={2}>
											<FormLabel m={0}>별칭 (검색어)</FormLabel>
											<Button size="xs" leftIcon={<FiPlus />} onClick={handleAddSynonym}>
												별칭 추가
											</Button>
										</Flex>
										<VStack spacing={2}>
											{editingSong.synonyms.map((syn, idx) => (
												<Flex key={idx} w="100%" gap={2}>
													<Input size="sm" value={syn} onChange={(e) => handleSynonymChange(idx, e.target.value)} />
													<IconButton
														aria-label="remove"
														icon={<FiX />}
														size="sm"
														colorScheme="red"
														onClick={() => handleRemoveSynonym(idx)}
													/>
												</Flex>
											))}
											{editingSong.synonyms.length === 0 && (
												<Text fontSize="sm" color={mutedColor}>
													등록된 별칭이 없습니다.
												</Text>
											)}
										</VStack>
									</FormControl>

									<FormControl>
										<FormLabel>메모 (Notes)</FormLabel>
										<Input
											value={editingSong.notes}
											onChange={(e) => setEditingSong({ ...editingSong, notes: e.target.value })}
										/>
									</FormControl>

									<FormControl display="flex" alignItems="center" mt={2}>
										<FormLabel mb="0">공식 등록 곡</FormLabel>
										<Checkbox
											isChecked={editingSong.isOfficial}
											onChange={(e) => setEditingSong({ ...editingSong, isOfficial: e.target.checked })}
										/>
									</FormControl>
									<Flex gap={4}>
										<FormControl flex={1}>
											<FormLabel>활성 상태</FormLabel>
											<Select
												value={editingSong.actionStatus}
												onChange={(e) =>
													setEditingSong({ ...editingSong, actionStatus: e.target.value as ActionStatus })
												}
											>
												<option value="ACTIVE">활성</option>
												<option value="DISABLED">비활성</option>
												<option value="DELETED">삭제 대기</option>
											</Select>
										</FormControl>
										<Box flex={2}></Box>
									</Flex>
								</VStack>
								<VStack width={["100%", "100%", "280px"]} align="stretch" p={"12px 4px"}>
									<VStack
										border="1px solid"
										borderColor={borderColor}
										borderRadius={"12px"}
										p={2}
										height="100%"
										maxHeight="540px"
										overflow="auto"
									>
										<FormControl>
											{/* 가창 기록 구역 */}
											<Flex justify="space-between" align="center" mb={2}>
												<FormLabel m={0}>가창 기록</FormLabel>
											</Flex>
											<VStack spacing={2}>
												<SongHistoryEditor editingSong={editingSong} setEditingSong={setEditingSong} />
											</VStack>
										</FormControl>
									</VStack>
								</VStack>
							</HStack>
						</ModalBody>
					)}

					<ModalFooter>
						<Button variant="ghost" mr={3} onClick={() => setIsModalOpen(false)}>
							취소
						</Button>
						<Button colorScheme="purple" onClick={handleSaveEdit}>
							적용하기
						</Button>
					</ModalFooter>
				</AdminModalContent>
			</Modal>
		</Box>
	);
}

interface SongHistoryEditorProps {
	editingSong: SongData | null;
	setEditingSong: React.Dispatch<React.SetStateAction<SongData | null>>;
}

export default function SongHistoryEditor({ editingSong, setEditingSong }: SongHistoryEditorProps) {
	const { isOpen, onOpen, onClose } = useDisclosure();
	const { bgCard, borderColor, alternateRowBg, redColor, fieldHoverBgColor, mutedColor } = useColor();

	// 상태 관리
	const [editIndex, setEditIndex] = useState<number | null>(null);
	const [modalData, setModalData] = useState<SongHistory | null>(null);

	// 시간 포맷(MM:SS)과 초(Seconds) 단위 토글
	const [isTimeFormat, setIsTimeFormat] = useState<boolean>(true);
	// const TIME_REGEX = /^\d{2}:[0-5]\d:[0-5]\d$/;
	// const SEC_REGEX = /^\d+$/;

	// 타이핑 중 커서가 튀는 현상을 막기 위해, 시간 입력값은 모달 내 로컬 string 상태로 관리
	const [timeStrStart, setTimeStrStart] = useState<string>("");
	const [timeStrEnd, setTimeStrEnd] = useState<string>("");

	// editingSong이 null일 경우 렌더링 방어 (Early Return)
	if (!editingSong) {
		return (
			<Flex
				w="280px"
				p={4}
				justify="center"
				align="center"
				borderWidth="1px"
				borderColor={borderColor}
				borderRadius="md"
				bg={alternateRowBg}
			>
				<Text fontSize="sm" color={mutedColor}>
					선택된 곡이 없습니다.
				</Text>
			</Flex>
		);
	}

	// --- 핸들러: 기록 추가 ---
	const handleAddHistory = () => {
		const newHistory: SongHistory = {
			sungAt: formatDateToYYYYMMDD(new Date().toDateString()),
			historyId: createHistoryId(),
			youtubeVideoId: "",
			start: 0,
			end: null,
			memo: "",
			priority: 0,
			isActive: true,
			is3dRendered: false,
		};
		setModalData(newHistory);
		setTimeStrStart("00:00");
		setTimeStrEnd("");
		setEditIndex(-1); // -1은 '새로 추가'를 의미
		onOpen();
	};

	// --- 핸들러: 카드 클릭 (수정) ---
	const handleClickCard = (history: SongHistory, index: number) => {
		setModalData({ ...history, sungAt: formatDateToYYYYMMDD(history.sungAt) });
		setTimeStrStart(isTimeFormat ? formatTime(history.start) || "00:00" : String(history.start || 0));
		setTimeStrEnd(
			isTimeFormat
				? formatTime(history.end)
				: history.end !== undefined && history.end !== null
					? String(history.end)
					: "",
		);
		setEditIndex(index);
		onOpen();
	};

	// --- 핸들러: 기록 삭제 ---
	const handleRemoveHistory = (e: React.MouseEvent, indexToRemove: number) => {
		e.stopPropagation();
		setEditingSong((prev) => {
			if (!prev) return prev;
			return {
				...prev,
				song_histories: prev.song_histories.filter((_, idx) => idx !== indexToRemove),
			};
		});
	};

	// ---

	const handleChangeTimeText =
		(setState: React.Dispatch<React.SetStateAction<string>>) => (e: React.ChangeEvent<HTMLInputElement>) => {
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

	// --- 핸들러: 모달 저장 ---
	const handleSaveHistory = () => {
		if (!modalData) return;
		const { sungAt } = modalData;
		if (sungAt === "") return;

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
			...modalData,
			start: finalStart,
			end: finalEnd,
		};

		setEditingSong((prev) => {
			if (!prev) return prev;
			const newHistories = [...prev.song_histories];

			if (editIndex === -1) {
				newHistories.push(historyToSave);
			} else if (editIndex !== null) {
				newHistories[editIndex] = historyToSave;
			}

			return { ...prev, song_histories: newHistories };
		});

		onClose();
	};

	// 포맷 토글 시 로컬 스트링 상태도 맞춰서 변환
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

	const youtubeLink = youtube.videoUrl;

	return (
		<>
			{/* 가창 기록 리스트 */}
			{editingSong.song_histories.map((his, idx) => (
				<Box
					key={idx}
					w="100%"
					p={2}
					borderWidth="1px"
					borderRadius="md"
					cursor="pointer"
					bg={his.isActive ? bgCard : redColor}
					borderColor={borderColor}
					textDecoration={his.isActive ? undefined : "line-through"}
					_hover={{ bg: fieldHoverBgColor }}
					onClick={() => handleClickCard(his, idx)}
				>
					<Flex direction="column" gap={1} overflow="hidden">
						{/* 1행 */}
						<Grid templateColumns="auto 1fr auto" gap={2} alignItems="center">
							<Text fontSize="xs" fontWeight="bold" whiteSpace="nowrap">
								{formatDateToYYYYMMDD(his.sungAt) || "날짜 미상"}
							</Text>
							<Text fontSize="xs" color={mutedColor} isTruncated>
								{his.youtubeVideoId || "ID 없음"}
							</Text>
							<HStack gap={0}>
								<IconButton
									aria-label="Open youtube link"
									icon={<MdOpenInNew />}
									size="xs"
									variant="ghost"
									colorScheme="purple"
									onClick={(e) => {
										e.stopPropagation();
										window.open(youtubeLink(his.youtubeVideoId, his.start), "_blank");
									}}
								/>
								<IconButton
									aria-label="Remove history"
									icon={<MdClose />}
									size="xs"
									variant="ghost"
									colorScheme="red"
									onClick={(e) => handleRemoveHistory(e, idx)}
								/>
							</HStack>
						</Grid>

						{/* 2행 */}
						<Grid templateColumns="auto 1fr auto" gap={2} alignItems="center">
							<Text fontSize="xs" color="blue.500" whiteSpace="nowrap">
								{formatTime(his.start) || "00:00"}
								{his.end !== null ? ` ~ ${formatTime(his.end)}` : ""}
							</Text>
							<Text fontSize="xs" isTruncated>
								{his.memo || "메모 없음"}
							</Text>
							<Text fontSize="xs" isTruncated>
								중요도 {displayPriority(his.priority)}
							</Text>
						</Grid>
					</Flex>
				</Box>
			))}

			{/* ➕ 추가 버튼 */}
			<Button leftIcon={<MdAdd />} size="sm" w="100%" colorScheme="purple" variant="outline" onClick={handleAddHistory}>
				새 가창 기록 추가
			</Button>

			{/* 🛠️ 수정/추가 모달 */}
			<Modal isOpen={isOpen} onClose={onClose} isCentered size="sm">
				<ModalOverlay bg="#090612b3" backdropFilter="blur(4px)" />
				<AdminModalContent mx={4}>
					<ModalHeader fontSize="md">{editIndex === -1 ? "가창 기록 추가" : "가창 기록 수정"}</ModalHeader>
					<ModalCloseButton />

					<ModalBody>
						{modalData && (
							<Flex direction="column" gap={3}>
								<FormControl isInvalid={modalData.sungAt === ""}>
									<FormLabel fontSize="sm" mb={1} color={modalData.sungAt === "" ? "red.500" : undefined}>
										날짜 (sungAt)
									</FormLabel>
									<Input
										size="sm"
										type="date"
										value={modalData.sungAt || ""}
										onChange={(e) => setModalData({ ...modalData, sungAt: e.target.value })}
									/>
								</FormControl>

								<FormControl
									isInvalid={modalData.youtubeVideoId.length > 0 && !VALIDATION.youtubeId(modalData.youtubeVideoId)}
								>
									<FormLabel fontSize="sm" mb={1}>
										유튜브 Video ID
										<IconButton
											aria-label="Open youtube link"
											icon={<MdOpenInNew />}
											size="xs"
											variant="ghost"
											colorScheme="purple"
											onClick={(e) => {
												e.stopPropagation();
												window.open(youtubeLink(modalData.youtubeVideoId, modalData.start), "_blank");
											}}
										/>
									</FormLabel>
									<Input
										size="sm"
										value={modalData.youtubeVideoId || ""}
										onChange={(e) => setModalData({ ...modalData, youtubeVideoId: e.target.value })}
										_invalid={{ color: "#E53E3E", borderColor: "#E53E3E", boxShadow: "0 0 0 1px #E53E3E" }}
									/>
								</FormControl>

								{/* ⏱️ 시간 입력 영역 */}
								<Box p={3} borderWidth="1px" borderColor={borderColor} borderRadius="md" bg={alternateRowBg}>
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
												onChange={handleChangeTimeText(setTimeStrStart)}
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
								</Box>

								<FormControl>
									<FormLabel fontSize="sm" mb={1}>
										메모
									</FormLabel>
									<Input
										size="sm"
										value={modalData.memo || ""}
										onChange={(e) => setModalData({ ...modalData, memo: e.target.value })}
									/>
								</FormControl>
								<Flex>
									<FormControl>
										<FormLabel fontSize="sm" mb={1}>
											중요도
										</FormLabel>
										<NumberInput
											value={modalData.priority || 0}
											defaultValue={0}
											min={0}
											max={255}
											size="sm"
											maxW={32}
											onChange={(_, number) => setModalData({ ...modalData, priority: number })}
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
									<VStack align="flex-end" justify="flex-end" ml={"auto"} minW="100px">
										<Checkbox
											isChecked={modalData.is3dRendered}
											onChange={(e) => {
												setModalData({ ...modalData, is3dRendered: e.target.checked });
											}}
										>
											3D
										</Checkbox>
										<Checkbox
											isChecked={modalData.isActive}
											onChange={(e) => {
												setModalData({ ...modalData, isActive: e.target.checked });
											}}
										>
											활성화
										</Checkbox>
									</VStack>
								</Flex>
							</Flex>
						)}
					</ModalBody>

					<ModalFooter>
						<Button variant="ghost" mr={2} onClick={onClose} size="sm">
							취소
						</Button>
						<Button colorScheme="purple" onClick={handleSaveHistory} size="sm" isDisabled={modalData?.sungAt === ""}>
							저장
						</Button>
					</ModalFooter>
				</AdminModalContent>
			</Modal>
		</>
	);
}
