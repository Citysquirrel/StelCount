import { DefaultResponseData } from "./functions/fetch";

// hamkubby-server 타임라인 관리자 API(squirrel-server 중계)의 응답 타입과 편집 도우미
export const TIMELINE_API = "/hamkubby/timeline";

export type TimelineVideoStatus = "pending" | "no_timeline" | "comments_disabled" | "unavailable" | "drafted" | "confirmed" | "excluded";
export type TimelineSongState = "song" | "not_song" | "unknown";

export interface TimelineJobStatus {
	running: boolean;
	job: {
		id: number;
		kind: string;
		status: "running" | "paused" | "completed" | "failed";
		pauseReason: "quota" | "restart" | "manual" | null;
		pauseRequested: boolean;
		resumeAfter: string | null;
		processedCount: number;
		unitsUsed: number;
		lastErrorCode: string | null;
		startedAt: string;
		finishedAt: string | null;
	} | null;
	videoCounts: Partial<Record<TimelineVideoStatus, number>>;
	quota: { collector: number; other: number; estimate: number; stopAt: number; wouldPause: boolean; resetAt: string };
	settings: { commentRetentionDays: number };
}

export interface TimelineVideoListItem {
	videoId: string;
	title: string | null;
	publishedAt: string | null;
	isAvailable: boolean;
	broadcastDate: string | null;
	dateSource: "title" | "manual" | null;
	status: TimelineVideoStatus;
	rowCount: number;
	songCount: number;
	unknownCount: number;
	linkedCount: number;
	commentCount: number;
	commentsExpireAt: string | null;
	commentChanged: boolean;
	draftEditedAt: string | null;
}

export interface TimelineRow {
	id: number;
	commentId: string | null;
	startSec: number;
	/** 검수에서 정한 종료 시간. null이면 정하지 않음 */
	endSec: number | null;
	rawLine: string | null;
	section: string | null;
	parsedTitle: string | null;
	parsedArtist: string | null;
	songState: TimelineSongState;
	hamkubbyId: number | null;
	matchCandidates: number[];
	memo: string | null;
	songHistoryId: number | null;
	historyLinkManual: boolean;
	/** null이면 영상의 3D 여부를 따른다. */
	is3dRendered: boolean | null;
	/** 확정했을 때 가창 기록의 활성 여부 */
	isActive: boolean;
	brokenLink: boolean;
}

export interface TimelineRecord {
	id: number;
	/** null이면 다시보기가 올라오기 전에 등록해 영상 ID가 비어 있는 같은 날짜의 기록 */
	youtubeVideoId: string | null;
	hamkubbyId: number;
	start: number | null;
	end: number | null;
	sungOn: string;
	memo: string | null;
	isActive: boolean;
}

export interface TimelineSong {
	id: number;
	title: string;
	artist: string;
	synonyms: string[];
	isActive: boolean;
	deleted: boolean;
}

export interface TimelineComment {
	commentId: string;
	text: string;
	timestampCount: number;
	isSelected: boolean;
	expiresAt: string;
}

export interface TimelineDetail {
	revision: string;
	video: {
		videoId: string;
		title: string | null;
		publishedAt: string | null;
		broadcastDate: string | null;
		dateSource: "title" | "manual" | null;
		status: TimelineVideoStatus;
		is3dRendered: boolean;
		draftEditedAt: string | null;
		confirmedAt: string | null;
	};
	comments: TimelineComment[];
	rows: TimelineRow[];
	records: TimelineRecord[];
	unlinkedRecordIds: number[];
	songs: TimelineSong[];
}

// 노래책 관리의 저장은 화면에 불러온 곡과 가창 기록을 통째로 다시 쓴다.
export const SONGBOOK_REFRESH_NOTICE =
	"노래책 관리 화면을 열어 두었다면 새로고침한 뒤에 저장해 주세요. 그대로 저장하면 여기서 바꾼 내용이 되돌아갑니다.";

export type TimelineDiffField = "hamkubbyId" | "sungOn" | "start" | "end" | "memo" | "is3dRendered" | "isActive" | "youtubeVideoId";

/** 확정하면 가창 기록에 생길 변화 */
export interface TimelineDiff {
	revision: string;
	broadcastDate: string;
	adds: {
		rowId: number;
		hamkubbyId: number;
		start: number;
		end: number | null;
		memo: string | null;
		is3dRendered: boolean;
		isActive: boolean;
	}[];
	updates: {
		rowId: number;
		recordId: number;
		hamkubbyId: number;
		start: number;
		changes: {
			field: TimelineDiffField;
			before: string | number | boolean | null;
			after: string | number | boolean;
		}[];
	}[];
	deletes: { recordId: number; hamkubbyId: number; start: number | null }[];
	held: { rowId: number; start: number; reason: "unknown" | "no_song" | "song_deleted" | "broken_link" }[];
	unchangedCount: number;
	songs: TimelineSong[];
	records: TimelineRecord[];
}

export interface TimelineConfirmInput {
	revision: string;
	complete: boolean;
	selection: {
		adds: number[];
		updates: { recordId: number; fields: TimelineDiffField[] }[];
		deletes: number[];
	};
}

/** marked가 false면 가창 기록에는 반영됐지만 영상 상태를 저장하지 못한 것이다. */
export interface TimelineConfirmResult {
	added: number;
	updated: number;
	deleted: number;
	marked: boolean;
	detail: TimelineDetail | null;
}

export type TimelineDetailResponse = DefaultResponseData<TimelineDetail>;

export const timelineStatuses: Record<TimelineVideoStatus, { label: string; color: string }> = {
	drafted: { label: "미검수", color: "purple" },
	pending: { label: "수집 대기", color: "gray" },
	no_timeline: { label: "타임라인 없음", color: "orange" },
	comments_disabled: { label: "댓글 꺼짐", color: "orange" },
	unavailable: { label: "영상 없음·비공개", color: "red" },
	confirmed: { label: "확정됨", color: "green" },
	excluded: { label: "직접 처리함", color: "teal" },
};

export const songStates: Record<TimelineSongState, string> = { song: "노래", unknown: "미확인", not_song: "노래 아님" };

/** 검수 화면의 행. 시간은 입력 중인 글자를 그대로 들고 있다가 저장할 때 초로 바꾼다. */
export interface EditorRow {
	key: string;
	id: number | null;
	startText: string;
	/** 비워 두면 정하지 않은 것이라 기존 기록의 종료 시간을 그대로 둔다. */
	endText: string;
	title: string;
	artist: string;
	songState: TimelineSongState;
	hamkubbyId: number | null;
	memo: string;
	songHistoryId: number | null;
	historyLinkManual: boolean;
	is3dRendered: boolean | null;
	isActive: boolean;
	/** 불러온 행. 새로 추가한 행은 null */
	original: TimelineRow | null;
}

export const formatStart = (seconds: number) => {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${Math.floor(seconds / 3600)}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
};

/** `1:02:03`, `62:03`만 받는다. 잘못된 값은 null */
export const parseStart = (text: string): number | null => {
	const match = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(text.trim());
	if (!match) return null;
	const [, hours, minutes, seconds] = match;
	if (hours !== undefined && Number(minutes) > 59) return null;
	return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
};

export const toEditorRow = (row: TimelineRow): EditorRow => ({
	key: String(row.id),
	id: row.id,
	startText: formatStart(row.startSec),
	endText: row.endSec === null ? "" : formatStart(row.endSec),
	title: row.parsedTitle ?? "",
	artist: row.parsedArtist ?? "",
	songState: row.songState,
	hamkubbyId: row.hamkubbyId,
	memo: row.memo ?? "",
	songHistoryId: row.songHistoryId,
	historyLinkManual: row.historyLinkManual,
	is3dRendered: row.is3dRendered,
	isActive: row.isActive,
	original: row,
});

/** 종료 시간은 비워 둘 수 있고, 넣었으면 시작보다 늦어야 한다. */
export const isEndInvalid = (row: EditorRow) => {
	if (!row.endText.trim()) return false;
	const end = parseStart(row.endText);
	return end === null || end <= (parseStart(row.startText) ?? -1);
};

/** 화면에서 이 행과 이어진 기존 기록. 자동 연결은 아직 저장된 결과가 유효할 때만 준다. */
export const linkedRecordOf = (row: EditorRow, records: readonly TimelineRecord[]) => {
	if (row.historyLinkManual) return records.find((record) => record.id === row.songHistoryId);
	const { original } = row;
	if (!original || original.historyLinkManual) return undefined;
	if (original.hamkubbyId !== row.hamkubbyId || original.songState !== row.songState) return undefined;
	const saved = records.find((record) => record.id === original.songHistoryId);
	// 영상 ID가 빈 기록은 시간으로 고르지 않으므로 시작을 바꿔도 연결이 그대로다.
	const start = parseStart(row.startText);
	return original.startSec === start || (saved && (saved.youtubeVideoId === null || saved.start === start)) ? saved : undefined;
};

/** 시작과 종료가 모두 올바르게 입력된 기록의 곡 길이(초) */
export const recordLength = (record: TimelineRecord | undefined) =>
	record?.start && record.end && record.end > record.start ? record.end - record.start : null;

/** 종료를 비워 두고 확정했을 때 기록에 남는 종료 시간. 영상 ID가 빈 기록은 시간 기준이 달라 곡 길이만큼 옮긴다. */
export const keptEndOf = (record: TimelineRecord | undefined, start: number | null) => {
	const length = recordLength(record);
	if (record?.youtubeVideoId === null && length !== null && start !== null) return start + length;
	return record?.end || null;
};

/** 저장 본문의 행. 변경 여부도 이 값으로 비교한다. */
export const toPayloadRow = (row: EditorRow) => ({
	id: row.id,
	startSec: parseStart(row.startText) ?? -1,
	endSec: row.endText.trim() ? (parseStart(row.endText) ?? -1) : null,
	title: row.title.trim() || null,
	artist: row.artist.trim() || null,
	songState: row.songState,
	hamkubbyId: row.hamkubbyId,
	memo: row.memo.trim() || null,
	// 자동 연결은 저장할 때 서버가 다시 정한다.
	songHistoryId: row.historyLinkManual ? row.songHistoryId : null,
	historyLinkManual: row.historyLinkManual,
	is3dRendered: row.is3dRendered,
	isActive: row.isActive,
});
export type PayloadRow = ReturnType<typeof toPayloadRow>;
