import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { DefaultResponseData } from "../functions/fetch";
import { TIMELINE_API, TimelineJobStatus } from "../timeline";
import { useServerQuery } from "./useServerApi";

const isTimelineVideoQuery = ({ queryKey }: { queryKey: readonly unknown[] }) =>
	queryKey[0] === "admin" && typeof queryKey[1] === "string" && queryKey[1].startsWith(`${TIMELINE_API}/videos`);

/** 수집 작업 상태. 실행 중에만 5초마다 조회하고, 작업이 끝나면 영상 목록·상세를 다시 불러온다. */
export function useTimelineJob() {
	const queryClient = useQueryClient();
	const query = useServerQuery<DefaultResponseData<TimelineJobStatus>, "admin">({
		version: "admin",
		api: `${TIMELINE_API}/jobs/current`,
		queryOptions: {
			retry: false,
			meta: { silent: true },
			refetchInterval: ({ state }) => (state.status !== "error" && state.data?.data.running ? 5000 : false),
		},
	});
	const running = query.data?.data.running ?? false;
	const wasRunning = useRef(false);
	useEffect(() => {
		if (wasRunning.current && !running) void queryClient.invalidateQueries({ predicate: isTimelineVideoQuery });
		wasRunning.current = running;
	}, [running, queryClient]);

	return { status: query.data?.data, running, isPending: query.isPending, isFetching: query.isFetching, error: query.error, refetch: query.refetch };
}
