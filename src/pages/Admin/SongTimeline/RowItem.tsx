import { CustomLink } from "@/components/Link";
import { youtube } from "@/lib/functions/platforms";
import useColor from "@/lib/hooks/useColor";
import { EditorRow, formatStart, parseStart, songStates, TimelineRecord, TimelineSongState } from "@/lib/timeline";
import { Badge, Box, Button, Flex, IconButton, Input, Select, Text } from "@chakra-ui/react";
import { memo } from "react";
import { MdDelete, MdOpenInNew } from "react-icons/md";
import { PickerSong } from "./SongPicker";

interface RowItemProps {
	row: EditorRow;
	videoId: string;
	songMap: Map<number, PickerSong & { deleted?: boolean }>;
	records: TimelineRecord[];
	/** 직접 연결한 기록 id를 쉼표로 이은 값. memo 비교가 쉽도록 문자열로 받는다. */
	takenRecordIds: string;
	onChange: (key: string, changes: Partial<EditorRow>) => void;
	onRemove: (key: string) => void;
	onPick: (key: string) => void;
}

const AUTO = "auto";
const NONE = "none";

function RowItem({ row, videoId, songMap, records, takenRecordIds, onChange, onRemove, onPick }: RowItemProps) {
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

	// 곡·시간·노래 여부가 그대로일 때만 저장된 자동 연결을 보여 준다. 바뀌면 저장할 때 서버가 다시 정한다.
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
		return `${formatStart(record.start ?? 0)} ${title}${suffix}`;
	};
	const autoRecord = isAutoCurrent ? records.find((record) => record.id === original.songHistoryId) : undefined;
	const autoLabel = autoRecord
		? `자동: ${recordLabel(autoRecord)}`
		: isAutoCurrent
			? "자동: 맞는 기록 없음"
			: "자동: 저장할 때 연결";
	const takenIds = takenRecordIds.split(",");
	const isBroken =
		row.historyLinkManual && row.songHistoryId !== null && !records.some((record) => record.id === row.songHistoryId);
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
						onClick={() => onPick(row.key)}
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
					<Button size="sm" variant="outline" onClick={() => onPick(row.key)}>
						{candidates.length ? "다른 곡 찾기" : "곡 고르기"}
					</Button>
				)}
				<Flex gap={2} flex="1 1 300px" minW={0}>
					{records.length > 0 && (
						<Select
							size="sm"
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
					<Input
						size="sm"
						minW={0}
						aria-label={`${name} 비고`}
						placeholder="비고"
						maxLength={255}
						value={row.memo}
						onChange={(event) => onChange(row.key, { memo: event.target.value })}
					/>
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
