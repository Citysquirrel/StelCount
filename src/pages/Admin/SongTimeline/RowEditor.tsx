import { ObservatoryButton } from "@/components/layout/Observatory";
import useColor from "@/lib/hooks/useColor";
import { EditorRow, parseStart, PayloadRow, TimelineDetail, toEditorRow, toPayloadRow } from "@/lib/timeline";
import { Box, Button, ButtonGroup, Flex, Text } from "@chakra-ui/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FiPlus, FiSave } from "react-icons/fi";
import RowItem from "./RowItem";
import SongPicker, { PickerSong } from "./SongPicker";

interface RowEditorProps {
	detail: TimelineDetail;
	songbook: PickerSong[];
	showAll: boolean;
	onShowAllChange: (showAll: boolean) => void;
	onDirtyChange: (dirty: boolean) => void;
	onSave: (rows: PayloadRow[]) => void;
	isSaving: boolean;
}

let newRowCount = 0;

/** 초안 행 편집. 저장하면 revision이 바뀌므로 부모가 key로 새로 만든다. */
export default function RowEditor({
	detail,
	songbook,
	showAll,
	onShowAllChange,
	onDirtyChange,
	onSave,
	isSaving,
}: RowEditorProps) {
	const { bgCard, borderColor, headerBg, mutedColor } = useColor();
	const [rows, setRows] = useState<EditorRow[]>(() => detail.rows.map(toEditorRow));
	const [pickingKey, setPickingKey] = useState<string | null>(null);

	// 노래책 목록에 없는 곡(삭제된 곡 등)은 상세 응답의 정보로 채운다.
	const songMap = useMemo(() => {
		const map = new Map<number, PickerSong & { deleted?: boolean }>(songbook.map((song) => [song.id, song]));
		detail.songs.forEach((song) => {
			if (song.deleted || !map.has(song.id)) map.set(song.id, song);
		});
		return map;
	}, [songbook, detail.songs]);

	const baseline = useMemo(
		() => JSON.stringify(detail.rows.map((row) => toPayloadRow(toEditorRow(row)))),
		[detail.rows],
	);
	const payload = useMemo(() => rows.map(toPayloadRow), [rows]);
	const isDirty = useMemo(() => JSON.stringify(payload) !== baseline, [payload, baseline]);
	useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

	const isInvalid = (row: EditorRow) => parseStart(row.startText) === null;
	const invalidCount = rows.filter(isInvalid).length;
	const songCount = rows.filter((row) => row.songState === "song").length;
	const unknownCount = rows.filter((row) => row.songState === "unknown").length;
	const takenRecordIds = rows
		.flatMap((row) => (row.historyLinkManual && row.songHistoryId !== null ? [row.songHistoryId] : []))
		.join(",");
	// 방금 "노래 아님"으로 바꾼 행과 시간이 잘못된 행은 저장 전까지 계속 보여 준다.
	const visible = showAll
		? rows
		: rows.filter((row) => row.songState !== "not_song" || row.original?.songState !== "not_song" || isInvalid(row));

	const change = useCallback((key: string, changes: Partial<EditorRow>) => {
		setRows((previous) => previous.map((row) => (row.key === key ? { ...row, ...changes } : row)));
	}, []);
	const remove = useCallback((key: string) => {
		setRows((previous) => previous.filter((row) => row.key !== key));
	}, []);
	const add = () => {
		const row: EditorRow = {
			key: `new-${++newRowCount}`,
			id: null,
			startText: "",
			title: "",
			artist: "",
			songState: "song",
			hamkubbyId: null,
			memo: "",
			songHistoryId: null,
			historyLinkManual: false,
			original: null,
		};
		// 저장하면 시작 시간 순으로 정렬된다. 추가한 행은 바로 보이도록 맨 위에 둔다.
		setRows((previous) => [row, ...previous]);
	};
	const picking = rows.find((row) => row.key === pickingKey);

	return (
		<Box
			as="section"
			aria-label="초안 편집"
			bg={bgCard}
			border="1px solid"
			borderColor={borderColor}
			rounded="xl"
			minW={0}
			alignSelf="start"
		>
			<Flex
				position="sticky"
				// 관리자 본문의 안쪽 여백만큼 올려 스크롤 때 위쪽이 비지 않게 한다.
				top={{ base: "-16px", md: "-28px", xl: "-32px" }}
				zIndex={2}
				bg={headerBg}
				roundedTop="xl"
				p={3}
				gap={3}
				wrap="wrap"
				align="center"
				borderBottom="1px solid"
				borderColor={borderColor}
			>
				<ButtonGroup size="sm" isAttached>
					<Button
						aria-pressed={!showAll}
						variant={showAll ? "outline" : "solid"}
						colorScheme="purple"
						onClick={() => onShowAllChange(false)}
					>
						노래·미확인 {songCount + unknownCount}
					</Button>
					<Button
						aria-pressed={showAll}
						variant={showAll ? "solid" : "outline"}
						colorScheme="purple"
						onClick={() => onShowAllChange(true)}
					>
						전체 {rows.length}
					</Button>
				</ButtonGroup>
				{unknownCount > 0 && (
					<Text fontSize="sm" color={mutedColor}>
						미확인 {unknownCount}
					</Text>
				)}
				<Flex ml="auto" gap={2} align="center" wrap="wrap">
					{invalidCount > 0 && (
						<Text role="alert" fontSize="sm" color="#f4accc">
							시작 시간 확인 {invalidCount}행
						</Text>
					)}
					<Button size="sm" variant="outline" leftIcon={<FiPlus />} onClick={add}>
						행 추가
					</Button>
					<Button
						size="sm"
						variant="ghost"
						isDisabled={!isDirty || isSaving}
						onClick={() => {
							if (confirm("저장하지 않은 변경을 모두 되돌릴까요?")) setRows(detail.rows.map(toEditorRow));
						}}
					>
						되돌리기
					</Button>
					<ObservatoryButton
						primary
						leftIcon={<FiSave />}
						isDisabled={!isDirty || invalidCount > 0}
						isLoading={isSaving}
						onClick={() => onSave(payload)}
					>
						저장
					</ObservatoryButton>
				</Flex>
			</Flex>
			{visible.map((row) => (
				<RowItem
					key={row.key}
					row={row}
					videoId={detail.video.videoId}
					songMap={songMap}
					records={detail.records}
					takenRecordIds={takenRecordIds}
					onChange={change}
					onRemove={remove}
					onPick={setPickingKey}
				/>
			))}
			{!visible.length && (
				<Flex minH="160px" align="center" justify="center" p={4}>
					<Text color={mutedColor} fontSize="sm">
						{rows.length
							? "노래로 보이는 줄이 없습니다. ‘전체’에서 확인해 주세요."
							: "초안 행이 없습니다. 필요하면 행을 추가해 주세요."}
					</Text>
				</Flex>
			)}
			{picking && (
				<SongPicker
					onClose={() => setPickingKey(null)}
					songs={songbook}
					candidateIds={picking.original?.matchCandidates ?? []}
					initialQuery={picking.title}
					context={picking.original?.rawLine ?? picking.title}
					hasSong={picking.hamkubbyId !== null}
					onSelect={(songId) =>
						change(
							picking.key,
							songId === null
								? { hamkubbyId: null, songState: "unknown" }
								: { hamkubbyId: songId, songState: "song" },
						)
					}
				/>
			)}
		</Box>
	);
}
