import { CustomLink } from "@/components/Link";
import { formatUtcToKst } from "@/lib/functions/date";
import { youtube } from "@/lib/functions/platforms";
import useColor from "@/lib/hooks/useColor";
import { parseStart, TimelineComment } from "@/lib/timeline";
import { Box, Button, Checkbox, Flex, Text } from "@chakra-ui/react";
import { useMemo, useState } from "react";

interface CommentPanelProps {
	videoId: string;
	comments: TimelineComment[];
	canRebuild: boolean;
	isRebuilding: boolean;
	onRebuild: (commentIds: string[]) => void;
}

const TIMESTAMP = /((?:\d{1,2}:)?\d{1,3}:[0-5]\d)/;

/** 후보 댓글 원문. 작성자 정보는 표시하지 않는다. */
export default function CommentPanel({
	videoId,
	comments,
	canRebuild,
	isRebuilding,
	onRebuild,
}: CommentPanelProps) {
	const { bgCard, borderColor, headerBg, mutedColor } = useColor();
	const [index, setIndex] = useState(0);
	const [selected, setSelected] = useState(() =>
		comments.filter((comment) => comment.isSelected).map((comment) => comment.commentId),
	);
	const comment = comments[index];
	// 원문의 시간을 누르면 영상의 그 시점이 열린다.
	const content = useMemo(
		() =>
			comment?.text.split(TIMESTAMP).map((part, position) => {
				const start = position % 2 ? parseStart(part) : null;
				if (start === null) return part;
				return (
					<CustomLink
						key={position}
						href={youtube.videoUrl(videoId, start)!}
						isExternal
						rel="noopener noreferrer"
						color="var(--obs-accent)"
					>
						{part}
					</CustomLink>
				);
			}),
		[comment, videoId],
	);

	return (
		<Box
			as="section"
			aria-label="댓글 원문"
			bg={bgCard}
			border="1px solid"
			borderColor={borderColor}
			rounded="xl"
			minW={0}
			alignSelf="start"
			position={{ xl: "sticky" }}
			top={{ xl: "-8px" }}
		>
			<Box bg={headerBg} roundedTop="xl" p={3} borderBottom="1px solid" borderColor={borderColor}>
				<Text fontWeight="semibold" fontSize="sm">
					댓글 원문
				</Text>
				{comment && (
					<Text fontSize="xs" color={mutedColor}>
						{formatUtcToKst(comment.expiresAt, "date")}에 지워집니다
					</Text>
				)}
				{comments.length > 1 && (
					<Flex gap={2} mt={3} wrap="wrap">
						{comments.map((item, position) => (
							<Button
								key={item.commentId}
								size="xs"
								aria-pressed={position === index}
								colorScheme="purple"
								variant={position === index ? "solid" : "outline"}
								onClick={() => setIndex(position)}
							>
								{position + 1}번 · {item.timestampCount}줄
							</Button>
						))}
					</Flex>
				)}
			</Box>
			{comment ? (
				<>
					<Box
						key={comment.commentId}
						p={3}
						minH="160px"
						maxH={{ base: "320px", xl: "calc(100dvh - 340px)" }}
						overflowY="auto"
						whiteSpace="pre-wrap"
						fontSize="sm"
						lineHeight="1.8"
						tabIndex={0}
						aria-label={`${index + 1}번 댓글 내용`}
					>
						{content}
					</Box>
					<Flex
						p={3}
						gap={3}
						borderTop="1px solid"
						borderColor={borderColor}
						justify="space-between"
						align="center"
						wrap="wrap"
					>
						<Checkbox
							size="sm"
							isChecked={selected.includes(comment.commentId)}
							isDisabled={!canRebuild}
							onChange={(event) =>
								setSelected((previous) =>
									event.target.checked
										? [...previous, comment.commentId]
										: previous.filter((id) => id !== comment.commentId),
								)
							}
						>
							이 댓글 사용
						</Checkbox>
						<Button
							size="sm"
							variant="outline"
							isDisabled={!canRebuild || !selected.length}
							isLoading={isRebuilding}
							onClick={() => onRebuild(selected)}
						>
							{comments.length > 1 ? `댓글 ${selected.length}개로 초안 다시 만들기` : "초안 다시 만들기"}
						</Button>
					</Flex>
				</>
			) : (
				<Flex minH="160px" p={4} align="center" justify="center">
					<Text fontSize="sm" color={mutedColor}>
						저장된 댓글 원문이 없습니다.
					</Text>
				</Flex>
			)}
		</Box>
	);
}
