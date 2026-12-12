import { ObservatoryButton } from "@/components/layout/Observatory";
import useColor from "@/lib/hooks/useColor";
import { normalizeKeyword } from "@/lib/functions/normalized";
import { EditorRow, isEndInvalid, parseStart, PayloadRow, TimelineDetail, toEditorRow, toPayloadRow } from "@/lib/timeline";
import { Box, Button, ButtonGroup, Flex, Text } from "@chakra-ui/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FiCheck, FiPlus, FiSave } from "react-icons/fi";
import RowItem, { EditorSongMap, PlayerControl, RowDialog } from "./RowItem";
import { CreatedSong, SongRegister, SynonymDialog } from "./SongDialogs";
import SongPicker, { PickerSong } from "./SongPicker";

interface RowEditorProps {
	detail: TimelineDetail;
	songbook: PickerSong[];
	player: PlayerControl;
	showAll: boolean;
	onShowAllChange: (showAll: boolean) => void;
	onDirtyChange: (dirty: boolean) => void;
	onSave: (rows: PayloadRow[]) => void;
	isSaving: boolean;
	onConfirm: () => void;
	onSongCreated: (song: CreatedSong) => void;
}

let newRowCount = 0;

/** 초안 행 편집. 저장하면 revision이 바뀌므로 부모가 key로 새로 만든다. */
export default function RowEditor({
	detail,
	songbook,
	player,
	showAll,
	onShowAllChange,
	onDirtyChange,
	onSave,
	isSaving,
	onConfirm,
	onSongCreated,
}: RowEditorProps) {
	const { bgCard, borderColor, headerBg, mutedColor } = useColor();
	const [rows, setRows] = useState<EditorRow[]>(() => detail.rows.map(toEditorRow));
	const [dialog, setDialog] = useState<{ key: string; kind: RowDialog } | null>(null);
	const [addedSynonyms, setAddedSynonyms] = useState<ReadonlyMap<number, string[]>>(new Map());

	// 노래책 목록에 없는 곡(삭제된 곡 등)은 상세 응답의 정보로 채운다.
	const songMap = useMemo(() => {
		const map: EditorSongMap = new Map(songbook.map((song) => [song.id, song]));
		detail.songs.forEach((song) => {
			const listed = map.get(song.id);
			map.set(song.id, song.deleted || !listed ? song : { ...listed, synonyms: song.synonyms });
		});
		addedSynonyms.forEach((synonyms, id) => {
			const song = map.get(id);
			if (song) map.set(id, { ...song, synonyms });
		});
		return map;
	}, [songbook, detail.songs, addedSynonyms]);

	const baseline = useMemo(
		() => JSON.stringify(detail.rows.map((row) => toPayloadRow(toEditorRow(row)))),
		[detail.rows],
	);
	const payload = useMemo(() => rows.map(toPayloadRow), [rows]);
	const isDirty = useMemo(() => JSON.stringify(payload) !== baseline, [payload, baseline]);
	useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);

	const isInvalid = (row: EditorRow) => parseStart(row.startText) === null || isEndInvalid(row);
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
			endText: "",
			title: "",
			artist: "",
			songState: "song",
			hamkubbyId: null,
			memo: "",
			songHistoryId: null,
			historyLinkManual: false,
			is3dRendered: null,
			original: null,
		};
		// 저장하면 시작 시간 순으로 정렬된다. 추가한 행은 바로 보이도록 맨 위에 둔다.
		setRows((previous) => [row, ...previous]);
	};
	const openDialog = useCallback((key: string, kind: RowDialog) => setDialog({ key, kind }), []);
	const closeDialog = () => setDialog(null);
	const target = rows.find((row) => row.key === dialog?.key);
	const targetSong = target?.hamkubbyId == null ? undefined : songMap.get(target.hamkubbyId);
	const selectSong = (songId: number | null) => {
		if (!target) return;
		change(
			target.key,
			songId === null ? { hamkubbyId: null, songState: "unknown" } : { hamkubbyId: songId, songState: "song" },
		);
	};
	// 댓글이 "가수 - 곡명" 순서일 수 있어, 고른 곡의 가수와 같은 이름은 별칭 후보에서 뺀다.
	const synonymCandidates = (row: EditorRow, artist: string) =>
		[row.title, row.artist].filter(
			(value) => value.trim() !== "" && !normalizeKeyword(artist).includes(normalizeKeyword(value)),
		);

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
				// 좁은 화면에서는 영상이 위에 고정되므로 겹치지 않게 넓은 화면에서만 고정한다.
				position={{ xl: "sticky" }}
				// 관리자 본문의 안쪽 여백만큼 올려 스크롤 때 위쪽이 비지 않게 한다.
				top={{ xl: "-32px" }}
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
							시간 확인 {invalidCount}행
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
						primary={isDirty}
						leftIcon={<FiSave />}
						isDisabled={!isDirty || invalidCount > 0}
						isLoading={isSaving}
						onClick={() => onSave(payload)}
					>
						저장
					</ObservatoryButton>
					<ObservatoryButton
						primary={!isDirty}
						leftIcon={<FiCheck />}
						isDisabled={isDirty || isSaving}
						title={isDirty ? "먼저 저장해 주세요." : undefined}
						onClick={onConfirm}
					>
						확정
					</ObservatoryButton>
				</Flex>
			</Flex>
			{visible.map((row) => (
				<RowItem
					key={row.key}
					row={row}
					player={player}
					videoIs3d={detail.video.is3dRendered}
					songMap={songMap}
					records={detail.records}
					takenRecordIds={takenRecordIds}
					onChange={change}
					onRemove={remove}
					onOpen={openDialog}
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
			{target && dialog?.kind === "pick" && (
				<SongPicker
					onClose={closeDialog}
					songs={songbook}
					candidateIds={target.original?.matchCandidates ?? []}
					initialQuery={target.title}
					context={target.original?.rawLine ?? target.title}
					hasSong={target.hamkubbyId !== null}
					onSelect={selectSong}
				/>
			)}
			{target && dialog?.kind === "register" && (
				<SongRegister
					onClose={closeDialog}
					title={target.title}
					artist={target.artist}
					context={target.original?.rawLine ?? ""}
					songs={songbook}
					onCreated={(song) => {
						onSongCreated(song);
						selectSong(song.id);
					}}
				/>
			)}
			{target && targetSong && dialog?.kind === "synonym" && (
				<SynonymDialog
					onClose={closeDialog}
					song={targetSong}
					candidates={synonymCandidates(target, targetSong.artist)}
					onAdded={(songId, synonyms) => setAddedSynonyms((previous) => new Map(previous).set(songId, synonyms))}
				/>
			)}
		</Box>
	);
}
