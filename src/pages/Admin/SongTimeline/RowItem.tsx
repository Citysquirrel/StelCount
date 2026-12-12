import { CustomLink } from "@/components/Link";
import { normalizeKeyword } from "@/lib/functions/normalized";
import { youtube } from "@/lib/functions/platforms";
import useColor from "@/lib/hooks/useColor";
import { EditorRow, formatStart, parseStart, songStates, TimelineRecord, TimelineSongState } from "@/lib/timeline";
import { Badge, Box, Button, Flex, IconButton, Input, Select, Text } from "@chakra-ui/react";
import { memo } from "react";
import { MdDelete, MdOpenInNew } from "react-icons/md";
import { PickerSong } from "./SongPicker";

export type EditorSongMap = Map<number, PickerSong & { deleted?: boolean; synonyms?: string[] }>;
export type RowDialog = "pick" | "register" | "synonym";

interface RowItemProps {
	row: EditorRow;
	videoId: string;
	videoIs3d: boolean;
	songMap: EditorSongMap;
	records: TimelineRecord[];
	/** 직접 연결한 기록 id를 쉼표로 이은 값. memo 비교가 쉽도록 문자열로 받는다. */
	takenRecordIds: string;
	onChange: (key: string, changes: Partial<EditorRow>) => void;
	onRemove: (key: string) => void;
	onOpen: (key: string, dialog: RowDialog) => void;
}

const AUTO = "auto";
const NONE = "none";

function RowItem({ row, videoId, videoIs3d, songMap, records, takenRecordIds, onChange, onRemove, onOpen }: RowItemProps) {
	const { borderColor, greenColor, yellowColor, mutedColor } = useColor();
	const { original } = row;
	const start = parseStart(row.startText);
	const name = row.title || original?.rawLine || "새 행";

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
				onChange={(event) => onChange(row.key, { startText: event.target.value })}
			/>
			<IconButton
				as={CustomLink}
				href={youtube.videoUrl(videoId, start ?? 0)!}
				isExternal
				rel="noopener noreferrer"
				size="sm"
				variant="ghost"
				aria-label={`${name} 영상에서 보기`}
				icon={<MdOpenInNew />}
			/>
		</Flex>
	);
	const controls = (
		<Flex gap={1} flexShrink={0} ml="auto" order={{ base: 0, md: 2 }}>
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
			<Flex align="center" gap={2} px={3} py={1} borderBottom="1px solid" borderColor={borderColor}>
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

	const savedRecord = records.find((record) => record.id === original?.songHistoryId);
	// 곡·시간·노래 여부가 그대로이거나 시간을 그 기록에 맞췄을 때만 저장된 자동 연결을 보여 준다. 그 밖에는 저장할 때 서버가 다시 정한다.
	const isAutoCurrent =
		original !== null &&
		!original.historyLinkManual &&
		original.hamkubbyId === row.hamkubbyId &&
		(original.startSec === start || (savedRecord !== undefined && savedRecord.start === start)) &&
		original.songState === row.songState;
	const recordLabel = (record: TimelineRecord) => {
		const difference = start === null ? 0 : start - (record.start ?? 0);
		const suffix = difference ? ` (${difference > 0 ? "+" : "−"}${Math.abs(difference)}초)` : "";
		const title = songMap.get(record.hamkubbyId)?.title ?? `곡 #${record.hamkubbyId}`;
		return `${formatStart(record.start ?? 0)} ${title}${suffix}`;
	};
	const autoRecord = isAutoCurrent ? savedRecord : undefined;
	const autoLabel = autoRecord
		? `자동: ${recordLabel(autoRecord)}`
		: isAutoCurrent
			? "자동: 맞는 기록 없음"
			: "자동: 저장할 때 연결";
	const takenIds = takenRecordIds.split(",");
	const isBroken =
		row.historyLinkManual && row.songHistoryId !== null && !records.some((record) => record.id === row.songHistoryId);
	const linkedRecord = row.historyLinkManual ? records.find((record) => record.id === row.songHistoryId) : autoRecord;
	const recordStart = linkedRecord?.start ?? null;
	const is3d = row.is3dRendered ?? videoIs3d;
	// 직접 고른 곡인데 댓글에 쓰인 이름이 노래책과 다르면 별칭으로 넣을 수 있게 한다.
	const isPicked = original !== null && (original.hamkubbyId !== row.hamkubbyId || original.matchCandidates.length > 0);
	const songNames = song ? [song.title, ...(song.synonyms ?? [])].map(normalizeKeyword) : [];
	const writtenNames = [row.title, row.artist].filter(Boolean).map(normalizeKeyword);
	const canAddSynonym =
		isPicked && song !== undefined && writtenNames.length > 0 && !writtenNames.some((value) => songNames.includes(value));
	const needsReview = row.songState === "unknown" || row.hamkubbyId === null;

	return (
		<Box px={3} py={3} borderBottom="1px solid" borderColor={borderColor} bg={needsReview ? yellowColor : greenColor}>
			<Flex gap={2} wrap={{ base: "wrap", md: "nowrap" }}>
				{startField}
				{row.hamkubbyId === null ? (
					<>
						<Input
							size="sm"
							flex="1 1 140px"
							order={1}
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
							order={1}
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
						order={1}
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
				{controls}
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
							onClick={() => onChange(row.key, { startText: formatStart(recordStart) })}
						>
							기록 시간으로
						</Button>
					)}
					<Input
						size="sm"
						w="auto"
						flex="1 1 140px"
						minW={0}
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
