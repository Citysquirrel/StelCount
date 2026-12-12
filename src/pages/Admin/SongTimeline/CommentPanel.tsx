import { formatUtcToKst } from "@/lib/functions/date";
import useColor from "@/lib/hooks/useColor";
import { parseStart, TimelineComment } from "@/lib/timeline";
import { Box, Button, Checkbox, Flex, Text } from "@chakra-ui/react";
import { useMemo, useState } from "react";

interface CommentPanelProps {
	comments: TimelineComment[];
	canRebuild: boolean;
	isRebuilding: boolean;
	onRebuild: (commentIds: string[]) => void;
	onSeek: (seconds: number) => void;
}

const TIMESTAMP = /((?:\d{1,2}:)?\d{1,3}:[0-5]\d)/;

/** 후보 댓글 원문. 작성자 정보는 표시하지 않는다. */
export default function CommentPanel({
	comments,
	canRebuild,
	isRebuilding,
	onRebuild,
	onSeek,
}: CommentPanelProps) {
	const { bgCard, borderColor, headerBg, mutedColor } = useColor();
	const [index, setIndex] = useState(0);
	const [selected, setSelected] = useState(() =>
		comments.filter((comment) => comment.isSelected).map((comment) => comment.commentId),
	);
	const comment = comments[index];
	// 원문의 시간을 누르면 위 영상이 그 시점부터 재생된다.
	const content = useMemo(
		() =>
			comment?.text.split(TIMESTAMP).map((part, position) => {
				const start = position % 2 ? parseStart(part) : null;
				if (start === null) return part;
				return (
					<Button
						key={position}
						variant="link"
						fontSize="inherit"
						fontWeight="inherit"
						lineHeight="inherit"
						minW={0}
						verticalAlign="baseline"
						color="var(--obs-accent)"
						aria-label={`${part}부터 재생`}
						onClick={() => onSeek(start)}
					>
						{part}
					</Button>
				);
			}),
		[comment, onSeek],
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
			minH={{ xl: 0 }}
			display="flex"
			flexDirection="column"
		>
			<Box bg={headerBg} roundedTop="xl" p={3} borderBottom="1px solid" borderColor={borderColor} flexShrink={0}>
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
						// 넓은 화면에서는 높이가 정해져 있어 본문이 줄어야 아래 버튼이 패널 안에 남는다.
						minH={{ base: "120px", xl: 0 }}
						flex={{ xl: "1 1 auto" }}
						maxH={{ base: "320px", xl: "none" }}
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
						flexShrink={0}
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
