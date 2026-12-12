import { SongHistory } from "@/lib/types";

export type HistoryIssue = "noEnd" | "zeroStart" | "badRange" | "inactive" | "noVideo" | "noSong";

export const historyIssues: Record<HistoryIssue, { label: string; description: string }> = {
	noEnd: { label: "종료 시간 없음", description: "종료 시간이 비어 있는 기록입니다." },
	zeroStart: {
		label: "긴 영상인데 시작 0초",
		description: "10분 이상인 영상 또는 길이를 모르지만 다른 곡 기록이 더 있는 영상에서 시작 시간이 0초인 기록입니다.",
	},
	badRange: {
		label: "재생 구간 이상",
		description: "종료가 시작보다 빠르거나 같은 기록, 또는 시작이나 종료가 영상 길이를 넘는 기록입니다.",
	},
	inactive: { label: "비활성화됨", description: "비활성화해서 공개 노래책에 보이지 않는 기록입니다." },
	noVideo: { label: "영상 ID 없음", description: "유튜브 영상 ID가 비어 있는 기록입니다." },
	noSong: { label: "곡 연결 없음", description: "곡이 연결되지 않았거나 연결된 곡이 노래책에 없는 기록입니다." },
};

const LONG_VIDEO_SECONDS = 600;

/** 기록마다 점검할 항목을 모은다. songIds가 null이면 노래책을 아직 받지 못한 상태라 곡 연결은 판단하지 않는다. */
export function findHistoryIssues<T extends SongHistory>(
	histories: T[],
	songIds: { has: (id: number) => boolean } | null,
): Map<T, Set<HistoryIssue>> {
	// 길이를 모르는 영상은 0초가 아닌 다른 기록이 있으면 여러 곡이 든 긴 영상으로 본다.
	const videosWithLaterStart = new Set(
		histories.filter((history) => history.start > 0).map((history) => history.youtubeVideoId),
	);

	return new Map(
		histories.map((history) => {
			const { youtubeVideoId: videoId, videoDuration: duration, end, hamkubby_id: songId } = history;
			const start = history.start || 0;
			const isLong = duration ? duration >= LONG_VIDEO_SECONDS : Boolean(videoId) && videosWithLaterStart.has(videoId);
			const checks: Record<HistoryIssue, boolean> = {
				noEnd: !end,
				zeroStart: start === 0 && isLong,
				badRange: Boolean((end && end <= start) || (duration && (start >= duration || (end && end > duration)))),
				inactive: !history.isActive,
				noVideo: !videoId,
				noSong: songIds !== null && (!songId || !songIds.has(songId)),
			};
			return [history, new Set((Object.keys(checks) as HistoryIssue[]).filter((issue) => checks[issue]))];
		}),
	);
}
