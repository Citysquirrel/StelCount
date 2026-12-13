import { normalizeKeyword } from "@/lib/functions/normalized";
import useColor from "@/lib/hooks/useColor";
import {
	EditorRow,
	formatStart,
	isEndInvalid,
	keptEndOf,
	linkedRecordOf,
	parseStart,
	recordLength,
	songStates,
	TimelineRecord,
	TimelineSongState,
} from "@/lib/timeline";
import { Badge, Box, Button, Flex, IconButton, Input, Select, Text } from "@chakra-ui/react";
import { memo, useRef } from "react";
import { MdDelete, MdPlayArrow } from "react-icons/md";
import { PickerSong } from "./SongPicker";

export type EditorSongMap = Map<number, PickerSong & { deleted?: boolean; synonyms?: string[] }>;
export type RowDialog = "pick" | "register" | "synonym";

export interface PlayerControl {
	seek: (seconds: number) => void;
	/** 재생한 적이 없으면 안내를 띄우고 null */
	getTime: () => number | null;
}

interface RowItemProps {
	row: EditorRow;
	player: PlayerControl;
	videoIs3d: boolean;
	songMap: EditorSongMap;
	records: TimelineRecord[];
	/** 직접 연결한 기록 id를 쉼표로 이은 값. memo 비교가 쉽도록 문자열로 받는다. */
	takenRecordIds: string;
	/** 시작을 바꾸면 종료도 같은 만큼 옮긴다. */
	isEndLinked: boolean;
	onChange: (key: string, changes: Partial<EditorRow>) => void;
	onRemove: (key: string) => void;
	onOpen: (key: string, dialog: RowDialog) => void;
}

const AUTO = "auto";
const NONE = "none";
// 종료 시간은 끝나는 순간을 들을 수 있게 조금 앞에서 재생한다.
const END_PREVIEW_SECONDS = 5;
// 초록·노랑 배경색을 유지한 채 밝기만 올린다.
const rowHover = { backgroundImage: "linear-gradient(#ffffff12, #ffffff12)" };
const emptyMemoStyle = { bg: "#edbc8326", borderColor: "#edbc83", _hover: { borderColor: "#edbc83" } };

function RowItem({
	row,
	player,
	videoIs3d,
	songMap,
	records,
	takenRecordIds,
	isEndLinked,
	onChange,
	onRemove,
	onOpen,
}: RowItemProps) {
	const { borderColor, greenColor, yellowColor, mutedColor } = useColor();
	const { original } = row;
	const start = parseStart(row.startText);
	const end = row.endText.trim() ? parseStart(row.endText) : null;
	const name = row.title || original?.rawLine || "새 행";
	const duration = start !== null && end !== null && end > start ? end - start : null;
	// 입력 중간값에 종료가 틀어지지 않도록 시작 칸에 들어올 때의 길이를 기준으로 삼는다.
	const focusedDurationRef = useRef<number | null>(null);
	const changeStart = (startText: string, length: number | null) => {
		const next = parseStart(startText);
		const moves = isEndLinked && length !== null && next !== null;
		onChange(row.key, moves ? { startText, endText: formatStart(next + length) } : { startText });
	};
	const setCurrentTime = (field: "start" | "end") => {
		const time = player.getTime();
		if (time === null) return;
		const text = formatStart(Math.floor(time));
		if (field === "start") changeStart(text, duration);
		else onChange(row.key, { endText: text });
	};

	const startField = (
		<Flex align="center" gap={1} flexShrink={0}>
			<Input
				size="sm"
				w="86px"
				px={2}
				textAlign="center"
				aria-label={`${name} 시작 시간`}
				placeholder="0:00:00"
				value={row.startText}
				isInvalid={start === null}
				onFocus={() => {
					focusedDurationRef.current = duration;
				}}
				onChange={(event) => changeStart(event.target.value, focusedDurationRef.current)}
			/>
			<IconButton
				size="sm"
				variant="ghost"
				aria-label={`${name} 시작부터 재생`}
				title="시작 시간부터 재생합니다."
				icon={<MdPlayArrow size={18} />}
				isDisabled={start === null}
				onClick={() => start !== null && player.seek(start)}
			/>
		</Flex>
	);
	const controls = (
		<Flex gap={1} flexShrink={0} ml="auto">
			<Select
				size="sm"
				w="112px"
				aria-label={`${name} 노래 여부`}
				value={row.songState}
				onChange={(event) => onChange(row.key, { songState: event.target.value as TimelineSongState })}
			>
				{Object.entries(songStates).map(([value, label]) => (
					<option key={value} value={value}>
						{label}
					</option>
				))}
			</Select>
			<IconButton
				size="sm"
				variant="ghost"
				aria-label={`${name} 행 삭제`}
				icon={<MdDelete />}
				onClick={() => onRemove(row.key)}
			/>
		</Flex>
	);

	if (row.songState === "not_song") {
		return (
			<Flex align="center" gap={2} px={3} py={1} borderBottom="1px solid" borderColor={borderColor} _hover={rowHover}>
				{startField}
				<Text flex={1} minW={0} fontSize="sm" color={mutedColor} noOfLines={1} title={original?.rawLine ?? undefined}>
					{[row.title, row.artist].filter(Boolean).join(" - ") || original?.rawLine || "내용 없음"}
				</Text>
				{controls}
			</Flex>
		);
	}

	const song = row.hamkubbyId === null ? undefined : songMap.get(row.hamkubbyId);
	const candidates =
		row.hamkubbyId === null
			? (original?.matchCandidates ?? []).flatMap((id) => songMap.get(id) ?? []).filter((item) => !item.deleted)
			: [];

	const linkedRecord = linkedRecordOf(row, records);
	const autoRecord = row.historyLinkManual ? undefined : linkedRecord;
	// 곡·시간·노래 여부가 그대로일 때만 저장된 자동 연결 결과를 보여 준다. 그 밖에는 저장할 때 서버가 다시 정한다.
	const isAutoCurrent =
		original !== null &&
		!original.historyLinkManual &&
		original.hamkubbyId === row.hamkubbyId &&
		original.startSec === start &&
		original.songState === row.songState;
	const recordLabel = (record: TimelineRecord) => {
		const difference = start === null ? 0 : start - (record.start ?? 0);
		const suffix = difference ? ` (${difference > 0 ? "+" : "−"}${Math.abs(difference)}초)` : "";
		const title = songMap.get(record.hamkubbyId)?.title ?? `곡 #${record.hamkubbyId}`;
		const range = `${formatStart(record.start ?? 0)}${record.end ? ` ~ ${formatStart(record.end)}` : ""}`;
		const early = record.youtubeVideoId === null ? "[영상 ID 없음] " : "";
		const inactive = record.isActive ? "" : "[비활성] ";
		return `${early}${inactive}${range} ${title}${suffix}`;
	};
	const autoLabel = autoRecord
		? `자동: ${recordLabel(autoRecord)}`
		: isAutoCurrent
			? "자동: 맞는 기록 없음"
			: "자동: 저장할 때 연결";
	const takenIds = takenRecordIds.split(",");
	const isBroken =
		row.historyLinkManual && row.songHistoryId !== null && !records.some((record) => record.id === row.songHistoryId);
	const recordStart = linkedRecord?.start ?? null;
	const recordEnd = linkedRecord?.end ?? null;
	const recordDuration = recordLength(linkedRecord);
	const keptEnd = keptEndOf(linkedRecord, start);
	const playableEnd = end ?? keptEnd;
	const is3d = row.is3dRendered ?? videoIs3d;
	// 직접 고른 곡인데 댓글에 쓰인 이름이 노래책과 다르면 별칭으로 넣을 수 있게 한다.
	const isPicked = original !== null && (original.hamkubbyId !== row.hamkubbyId || original.matchCandidates.length > 0);
	const songNames = song ? [song.title, ...(song.synonyms ?? [])].map(normalizeKeyword) : [];
	const writtenNames = [row.title, row.artist].filter(Boolean).map(normalizeKeyword);
	const canAddSynonym =
		isPicked && song !== undefined && writtenNames.length > 0 && !writtenNames.some((value) => songNames.includes(value));
	const needsReview = row.songState === "unknown" || row.hamkubbyId === null;
	const isMemoEmpty = row.songState === "song" && !row.memo.trim() && !linkedRecord?.memo;

	return (
		<Box
			px={3}
			py={3}
			borderBottom="1px solid"
			borderColor={borderColor}
			bg={needsReview ? yellowColor : greenColor}
			_hover={rowHover}
		>
			<Flex gap={2} wrap="wrap" align="center">
				{/* 줄이 바뀌어도 시간과 "현재" 버튼이 떨어지지 않게 묶는다. */}
				<Flex gap={2} align="center">
					{startField}
					<Button
						size="xs"
						variant="outline"
						aria-label={`${name} 시작을 현재 재생 시간으로`}
						title="영상의 현재 시간을 시작 시간으로 넣습니다."
						onClick={() => setCurrentTime("start")}
					>
						현재
					</Button>
				</Flex>
				<Flex gap={2} align="center">
					<Text color={mutedColor}>~</Text>
					<Flex align="center" gap={1} flexShrink={0}>
						<Input
							size="sm"
							w="86px"
							px={2}
							textAlign="center"
							aria-label={`${name} 종료 시간`}
							placeholder={keptEnd ? formatStart(keptEnd) : "종료"}
							title={
								!keptEnd
									? undefined
									: keptEnd === recordEnd
										? "비워 두면 기존 종료 시간을 그대로 둡니다."
										: "비워 두면 기존 기록의 곡 길이에 맞춰 이 시간으로 넣습니다."
							}
							value={row.endText}
							isInvalid={isEndInvalid(row)}
							onChange={(event) => onChange(row.key, { endText: event.target.value })}
						/>
						<IconButton
							size="sm"
							variant="ghost"
							aria-label={`${name} 종료 직전부터 재생`}
							title={`종료 ${END_PREVIEW_SECONDS}초 전부터 재생합니다.`}
							icon={<MdPlayArrow size={18} />}
							isDisabled={!playableEnd}
							onClick={() => playableEnd && player.seek(playableEnd - END_PREVIEW_SECONDS)}
						/>
					</Flex>
					<Button
						size="xs"
						variant="outline"
						aria-label={`${name} 종료를 현재 재생 시간으로`}
						title="영상의 현재 시간을 종료 시간으로 넣습니다."
						onClick={() => setCurrentTime("end")}
					>
						현재
					</Button>
				</Flex>
				{controls}
			</Flex>
			<Flex gap={2} mt={2} wrap={{ base: "wrap", md: "nowrap" }}>
				{row.hamkubbyId === null ? (
					<>
						<Input
							size="sm"
							flex="1 1 140px"
							minW={0}
							aria-label={`${name} 곡명`}
							placeholder="곡명"
							maxLength={255}
							value={row.title}
							onChange={(event) => onChange(row.key, { title: event.target.value })}
						/>
						<Input
							size="sm"
							flex="1 1 110px"
							minW={0}
							aria-label={`${name} 가수`}
							placeholder="가수"
							maxLength={255}
							value={row.artist}
							onChange={(event) => onChange(row.key, { artist: event.target.value })}
						/>
					</>
				) : (
					<Button
						size="sm"
						variant="ghost"
						flex={{ base: "1 1 100%", md: "1 1 200px" }}
						minW={0}
						px={2}
						justifyContent="flex-start"
						title="다른 곡으로 바꾸기"
						onClick={() => onOpen(row.key, "pick")}
					>
						<Text as="span" overflow="hidden" textOverflow="ellipsis">
							{song ? `${song.title} / ${song.artist}` : `곡 #${row.hamkubbyId}`}
						</Text>
						{song?.deleted && (
							<Badge ml={2} colorScheme="red">
								노래책에서 삭제됨
							</Badge>
						)}
					</Button>
				)}
			</Flex>
			<Flex gap={2} mt={2} wrap="wrap" align="center">
				{candidates.slice(0, 2).map((candidate) => (
					<Button
						key={candidate.id}
						size="sm"
						colorScheme="purple"
						variant="outline"
						maxW="280px"
						title={`${candidate.title} / ${candidate.artist}`}
						onClick={() => onChange(row.key, { hamkubbyId: candidate.id, songState: "song" })}
					>
						<Text as="span" display="block" overflow="hidden" textOverflow="ellipsis">
							{candidate.title} / {candidate.artist}
						</Text>
					</Button>
				))}
				{row.hamkubbyId === null && (
					<>
						<Button size="sm" variant="outline" onClick={() => onOpen(row.key, "pick")}>
							{candidates.length ? "다른 곡 찾기" : "곡 고르기"}
						</Button>
						<Button size="sm" variant="outline" onClick={() => onOpen(row.key, "register")}>
							곡 등록
						</Button>
					</>
				)}
				{canAddSynonym && (
					<Button size="sm" variant="outline" onClick={() => onOpen(row.key, "synonym")}>
						별칭 추가
					</Button>
				)}
				<Flex gap={2} flex="1 1 300px" minW={0} wrap="wrap">
					{records.length > 0 && (
						<Select
							size="sm"
							w="auto"
							flex="1 1 200px"
							minW={0}
							aria-label={`${name} 기존 기록 연결`}
							isInvalid={isBroken}
							value={row.historyLinkManual ? (row.songHistoryId ?? NONE) : AUTO}
							onChange={({ target: { value } }) =>
								onChange(
									row.key,
									value === AUTO
										? { historyLinkManual: false, songHistoryId: null }
										: { historyLinkManual: true, songHistoryId: value === NONE ? null : Number(value) },
								)
							}
						>
							<option value={AUTO}>{autoLabel}</option>
							<option value={NONE}>연결 안 함 (새 기록)</option>
							{isBroken && <option value={row.songHistoryId!}>없어진 기록 #{row.songHistoryId}</option>}
							{records.map((record) => (
								<option
									key={record.id}
									value={record.id}
									disabled={takenIds.includes(String(record.id)) && row.songHistoryId !== record.id}
								>
									{recordLabel(record)}
								</option>
							))}
						</Select>
					)}
					{recordStart !== null && recordStart !== start && (
						<Button
							size="sm"
							variant="outline"
							flexShrink={0}
							aria-label={`${name} 시작 시간을 기존 기록(${formatStart(recordStart)})에 맞추기`}
							title={`시작 시간을 기존 기록(${formatStart(recordStart)})에 맞춥니다.`}
							onClick={() => changeStart(formatStart(recordStart), duration)}
						>
							시작 {formatStart(recordStart)} 가져오기
						</Button>
					)}
					{recordEnd !== null && recordEnd > 0 && recordEnd !== end && (
						<Button
							size="sm"
							variant="outline"
							flexShrink={0}
							aria-label={`${name} 종료 시간을 기존 기록(${formatStart(recordEnd)})에서 가져오기`}
							title="기존 기록의 종료 시간을 그대로 넣습니다."
							onClick={() => onChange(row.key, { endText: formatStart(recordEnd) })}
						>
							종료 {formatStart(recordEnd)} 가져오기
						</Button>
					)}
					{recordDuration !== null && start !== null && start !== recordStart && start + recordDuration !== end && (
						<Button
							size="sm"
							variant="outline"
							flexShrink={0}
							aria-label={`${name} 종료 시간을 기존 기록의 곡 길이에 맞추기`}
							title={`기존 기록의 곡 길이만큼 지난 ${formatStart(start + recordDuration)}을 종료 시간으로 넣습니다.`}
							onClick={() => onChange(row.key, { endText: formatStart(start + recordDuration) })}
						>
							길이 {formatStart(recordDuration)}로 맞추기
						</Button>
					)}
					{linkedRecord?.memo && linkedRecord.memo !== row.memo && (
						<Button
							size="sm"
							variant="outline"
							flexShrink={0}
							aria-label={`${name} 비고를 기존 기록에서 가져오기`}
							title={`기존 비고 “${linkedRecord.memo}”를 넣습니다.`}
							onClick={() => onChange(row.key, { memo: linkedRecord.memo ?? "" })}
						>
							비고 가져오기
						</Button>
					)}
					<Input
						size="sm"
						w="auto"
						flex="1 1 140px"
						minW={0}
						{...(isMemoEmpty && emptyMemoStyle)}
						aria-label={`${name} 비고`}
						placeholder={linkedRecord?.memo ? `기존: ${linkedRecord.memo}` : "비고"}
						title={linkedRecord?.memo ? "비워 두면 기존 비고를 그대로 둡니다." : undefined}
						maxLength={255}
						value={row.memo}
						onChange={(event) => onChange(row.key, { memo: event.target.value })}
					/>
					<Button
						size="sm"
						flexShrink={0}
						colorScheme="purple"
						variant={is3d ? "solid" : "outline"}
						opacity={is3d ? 1 : 0.6}
						aria-pressed={is3d}
						aria-label={`${name} 3D`}
						title={is3d ? "이 곡은 3D입니다. 누르면 끕니다." : "이 곡만 3D로 표시합니다."}
						// 영상 값과 같아지면 다시 영상 값을 따르게 한다.
						onClick={() => onChange(row.key, { is3dRendered: !is3d === videoIs3d ? null : !is3d })}
					>
						3D
					</Button>
					<Button
						size="sm"
						flexShrink={0}
						colorScheme={row.isActive ? "green" : "orange"}
						variant={row.isActive ? "outline" : "solid"}
						aria-label={`${name} 활성 여부: ${row.isActive ? "활성" : "비활성"}`}
						title={
							!row.isActive
								? "확정하면 비활성으로 저장합니다. 누르면 활성으로 바꿉니다."
								: linkedRecord && !linkedRecord.isActive
									? "기존 기록은 비활성입니다. 확정하면 활성으로 바뀝니다."
									: "확정하면 활성으로 저장합니다. 누르면 비활성으로 바꿉니다."
						}
						onClick={() => onChange(row.key, { isActive: !row.isActive })}
					>
						{row.isActive ? "활성" : "비활성"}
					</Button>
				</Flex>
			</Flex>
			{original?.rawLine && (
				<Text mt={2} fontSize="xs" color={mutedColor} noOfLines={1} title={original.rawLine}>
					원문: {original.rawLine}
				</Text>
			)}
		</Box>
	);
}

export default memo(RowItem);
