import { ObservatoryButton } from "@/components/layout/Observatory";
import { formatUtcToKst } from "@/lib/functions/date";
import useColor from "@/lib/hooks/useColor";
import { useServerMutation } from "@/lib/hooks/useServerApi";
import { useTimelineJob } from "@/lib/hooks/useTimelineJob";
import { TIMELINE_API } from "@/lib/timeline";
import { Alert, AlertIcon, Badge, Box, Flex, FormControl, FormLabel, Input, Progress, Text, useToast } from "@chakra-ui/react";
import { useState } from "react";
import { FiPause, FiPlay } from "react-icons/fi";

const pauseReasons = {
	quota: "오늘 YouTube 사용량이 기준에 가까워 멈췄습니다.",
	restart: "서버가 다시 시작되어 멈췄습니다.",
	manual: "관리자가 멈췄습니다.",
};
const jobLabels = {
	running: { label: "수집 중", color: "blue" },
	paused: { label: "일시 중지", color: "orange" },
	completed: { label: "완료", color: "green" },
	failed: { label: "실패", color: "red" },
};
const number = new Intl.NumberFormat("ko-KR");

export default function JobPanel({ job: query }: { job: ReturnType<typeof useTimelineJob> }) {
	const { bgCard, borderColor, mutedColor } = useColor();
	const toast = useToast();
	const [limit, setLimit] = useState("");
	const mutationOptions = {
		onSuccess: () => void query.refetch(),
		onError: (error: Error) => {
			toast({ description: error.message, status: "error" });
			void query.refetch();
		},
	};
	const startJob = useServerMutation<unknown, { kind: "backfill"; limit?: number }, "admin">({
		version: "admin",
		api: `${TIMELINE_API}/jobs`,
		mutationOptions,
	});
	const controlJob = useServerMutation<
		unknown,
		{ id: number; action: "pause" | "resume"; limit?: number; force?: boolean },
		"admin"
	>({
		version: "admin",
		api: `${TIMELINE_API}/jobs/:id/:action`,
		mutationOptions,
	});
	const isMutating = startJob.isPending || controlJob.isPending;
	const { status } = query;
	if (query.error && !status) {
		return (
			<Alert status="error" rounded="xl">
				<AlertIcon />
				수집 상태를 불러오지 못했습니다. {query.error.message}
			</Alert>
		);
	}
	if (!status) return null;

	const { job, quota, videoCounts } = status;
	const pending = videoCounts.pending ?? 0;
	const isPaused = job?.status === "paused";
	const limitValue = limit ? Number(limit) : undefined;
	const isLimitInvalid = limitValue !== undefined && !(Number.isInteger(limitValue) && limitValue >= 1 && limitValue <= 5000);

	const limitBody = limitValue ? { limit: limitValue } : {};
	const scope = limitValue ? `최대 ${number.format(limitValue)}개` : "대기 중인 영상 전체";
	const start = () => {
		if (confirm(`${scope}를 수집합니다. 최신 방송부터 처리하며, 이미 초안이 있는 영상은 건너뜁니다.`)) startJob.mutate({ kind: "backfill", ...limitBody });
	};
	const resume = () => {
		const beforeReset = job?.pauseReason === "quota" && job.resumeAfter && Date.parse(job.resumeAfter) > Date.now();
		const message = beforeReset
			? `사용량 초기화(${formatUtcToKst(job.resumeAfter, "text")}) 전입니다. 그래도 ${scope}를 이어서 수집할까요?`
			: `${scope}를 이어서 수집합니다(현재 대기 ${number.format(pending)}개).`;
		if (confirm(message)) controlJob.mutate({ id: job!.id, action: "resume", ...limitBody, ...(beforeReset ? { force: true } : {}) });
	};

	return (
		<Box as="section" aria-label="수집 작업" bg={bgCard} borderWidth="1px" borderColor={borderColor} rounded="xl" p={{ base: 4, md: 5 }} mb={6}>
			<Flex gap={5} wrap="wrap" justify="space-between" align="flex-end">
				<Box flex="1 1 300px" minW={0}>
					<Flex align="center" gap={2} wrap="wrap" mb={2}>
						<Text fontWeight="semibold">수집 작업</Text>
						{job ? <Badge colorScheme={jobLabels[job.status].color}>{jobLabels[job.status].label}</Badge> : <Badge>기록 없음</Badge>}
						<Text fontSize="sm" color={mutedColor}>대기 {number.format(pending)}개</Text>
					</Flex>
					{job && (
						<Text fontSize="sm" color={mutedColor}>
							{formatUtcToKst(job.startedAt, "text")} 시작 · {number.format(job.processedCount)}개 처리 · {number.format(job.unitsUsed)} units
							{job.lastErrorCode ? ` · 최근 오류 ${job.lastErrorCode}` : ""}
						</Text>
					)}
					{isPaused && job.pauseReason && (
						<Text fontSize="sm" mt={1}>
							{pauseReasons[job.pauseReason]}
							{job.pauseReason === "quota" && job.resumeAfter ? ` ${formatUtcToKst(job.resumeAfter, "text")}부터 재개할 수 있습니다.` : ""}
						</Text>
					)}
				</Box>
				<Box flex="1 1 240px" maxW={{ lg: "340px" }}>
					<Flex justify="space-between" fontSize="sm" mb={2} gap={2}>
						<Text color={mutedColor}>오늘 예상 사용량</Text>
						<Text>{number.format(quota.estimate)} / {number.format(quota.stopAt)} units</Text>
					</Flex>
					<Progress value={Math.min(100, (quota.estimate / quota.stopAt) * 100)} size="sm" rounded="full" bg="#302641"
						colorScheme={quota.wouldPause ? "orange" : "purple"} aria-label="오늘 예상 YouTube 사용량" />
					<Text fontSize="xs" color={mutedColor} mt={2}>다른 서버 예약분 포함 · {formatUtcToKst(quota.resetAt, "text")} 초기화</Text>
				</Box>
				<Flex gap={2} align="flex-end">
					{!query.running && (
						<FormControl w="150px" isInvalid={isLimitInvalid}>
							<FormLabel htmlFor="timeline-limit" fontSize="xs" mb={1}>이번에 수집할 영상 수</FormLabel>
							<Input id="timeline-limit" size="sm" inputMode="numeric" placeholder="비우면 전체"
								title="수집 대기 영상 중 최신 방송부터 이 개수만 수집하고 멈춥니다." value={limit}
								onChange={(event) => setLimit(event.target.value.replace(/\D/g, ""))} />
						</FormControl>
					)}
					{query.running ? (
						<ObservatoryButton leftIcon={<FiPause />} isLoading={isMutating} isDisabled={job?.pauseRequested}
							onClick={() => controlJob.mutate({ id: job!.id, action: "pause" })}>
							{job?.pauseRequested ? "멈추는 중" : "일시 중지"}
						</ObservatoryButton>
					) : (
						<ObservatoryButton primary leftIcon={<FiPlay />} isLoading={isMutating} isDisabled={isLimitInvalid} onClick={isPaused ? resume : start}>
							{isPaused ? "재개" : "수집 시작"}
						</ObservatoryButton>
					)}
				</Flex>
			</Flex>
		</Box>
	);
}
